import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { invalidateUserCache } from "@/lib/cache";
import { enforceBodySize, enforceRateLimit, validateStrongPassword } from "@/lib/security";
import {
  canManageUser,
  generateApiKey,
  getPermissionOverrides,
  getUserPermissions,
  hashPassword,
  hashUserApiKey,
  isPermissionOverrides,
  isUserRole,
  requireUser,
  revokeCachedSessions,
} from "@/lib/auth";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, { params }: Context) {
  const sizeError = enforceBodySize(req, 32 * 1024);
  if (sizeError) return sizeError;
  try {
    const auth = await requireUser(req, "manage_users");
    if (auth.error) return auth.error;
    const limited = await enforceRateLimit(`users-write:${auth.user.id}`, 20, 60_000);
    if (limited) return limited;

    const { id } = await params;
    const patch = await req.json();
    if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
      return NextResponse.json({ success: false, error: "User changes must be a JSON object" }, { status: 400 });
    }
    const { name, role, permissions, isActive, password, resetApiKey } = patch;
    if (
      (name !== undefined && (typeof name !== "string" || !name.trim() || name.length > 160)) ||
      (role !== undefined && !isUserRole(role)) ||
      (permissions != null && !isPermissionOverrides(permissions)) ||
      (isActive !== undefined && typeof isActive !== "boolean") ||
      (resetApiKey !== undefined && typeof resetApiKey !== "boolean")
    ) {
      return NextResponse.json({ success: false, error: "Invalid user changes" }, { status: 400 });
    }

    const target = await prisma.user.findUnique({ where: { id }, select: { email: true, name: true, role: true, permissions: true } });
    if (!target) return NextResponse.json({ success: false, error: "User not found" }, { status: 404 });

    if (password !== undefined) {
      const policy = validateStrongPassword(password, {
        email: target.email,
        name: typeof name === "string" ? name.trim() : target.name,
      });
      if (!policy.ok) {
        return NextResponse.json({ success: false, error: policy.error }, { status: 400 });
      }
    }

    const selfRotation = auth.user.id === id && resetApiKey === true && Object.keys(patch).length === 1;
    const nextRole = role ?? target.role;
    const nextPermissions = permissions === undefined ? target.permissions : permissions;
    if (
      !selfRotation &&
      (!canManageUser(auth.user, target) || !canManageUser(auth.user, { role: nextRole, permissions: nextPermissions }))
    ) {
      return NextResponse.json(
        { success: false, error: "You cannot manage this role or permissions" },
        { status: 403 },
      );
    }

    const passwordHash = password === undefined ? undefined : await hashPassword(password);
    const apiKey = resetApiKey ? generateApiKey() : undefined;
    const result = await prisma.$transaction(async (transaction) => {
      const current = await transaction.user.findUnique({ where: { id } });
      if (!current) {
        return {
          invalidated: false,
          deletedTokens: [] as string[],
          response: NextResponse.json({ success: false, error: "User not found" }, { status: 404 }),
        };
      }
      if (current.role !== target.role || current.permissions !== target.permissions) {
        return {
          invalidated: false,
          deletedTokens: [] as string[],
          response: NextResponse.json(
            { success: false, error: "The user changed. Reload and try again" },
            { status: 409 },
          ),
        };
      }
      if (current.role === "SUPER_ADMIN" && current.isActive && (nextRole !== "SUPER_ADMIN" || isActive === false)) {
        const otherAdmins = await transaction.user.count({
          where: { role: "SUPER_ADMIN", isActive: true, id: { not: id } },
        });
        if (!otherAdmins) {
          return {
            invalidated: false,
            deletedTokens: [] as string[],
            response: NextResponse.json(
              { success: false, error: "At least one active Super Admin is required" },
              { status: 409 },
            ),
          };
        }
      }

      const user = await transaction.user.update({
        where: { id },
        data: {
          name: name?.trim(),
          role,
          permissions:
            permissions === undefined ? undefined : permissions === null ? null : JSON.stringify(permissions),
          isActive,
          passwordHash,
          apiKey: apiKey ? hashUserApiKey(apiKey) : undefined,
        },
      });
      let deletedTokens: string[] = [];
      if (passwordHash || isActive === false) {
        const existingSessions = await transaction.session.findMany({
          where: { userId: id },
          select: { token: true },
        });
        deletedTokens = existingSessions.map((session) => session.token);
        await transaction.session.deleteMany({ where: { userId: id } });
      }
      await transaction.auditLog.create({
        data: {
          action: "USER_UPDATE",
          target: user.email,
          details: JSON.stringify({ actorId: auth.user.id, fields: Object.keys(patch) }),
        },
      });
      return {
        invalidated: true,
        deletedTokens,
        response: NextResponse.json({
          success: true,
          user: {
            id: user.id,
            email: user.email,
            name: user.name,
            role: user.role,
            isActive: user.isActive,
            apiKey,
            permissions: getUserPermissions(user),
            permissionOverrides: getPermissionOverrides(user.permissions),
          },
        }),
      };
    });
    if (result.invalidated) {
      await revokeCachedSessions(result.deletedTokens);
      await invalidateUserCache(id);
    }
    return result.response;
  } catch (error) {
    if (error instanceof SyntaxError) {
      return NextResponse.json({ success: false, error: "Invalid JSON" }, { status: 400 });
    }
    return NextResponse.json({ success: false, error: "Could not update the user" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: Context) {
  try {
    const auth = await requireUser(req, "manage_users");
    if (auth.error) return auth.error;

    const { id } = await params;
    if (auth.user.id === id) {
      return NextResponse.json({ success: false, error: "You cannot delete your own account" }, { status: 400 });
    }

    const result = await prisma.$transaction(async (transaction) => {
      const target = await transaction.user.findUnique({ where: { id } });
      if (!target) {
        return {
          invalidated: false,
          deletedTokens: [] as string[],
          response: NextResponse.json({ success: false, error: "User not found" }, { status: 404 }),
        };
      }
      if (!canManageUser(auth.user, target)) {
        return {
          invalidated: false,
          deletedTokens: [] as string[],
          response: NextResponse.json(
            { success: false, error: "You cannot manage this role or permissions" },
            { status: 403 },
          ),
        };
      }
      if (target.role === "SUPER_ADMIN" && target.isActive) {
        const otherAdmins = await transaction.user.count({
          where: { role: "SUPER_ADMIN", isActive: true, id: { not: id } },
        });
        if (!otherAdmins) {
          return {
            invalidated: false,
            deletedTokens: [] as string[],
            response: NextResponse.json(
              { success: false, error: "At least one active Super Admin is required" },
              { status: 409 },
            ),
          };
        }
      }
      const existingSessions = await transaction.session.findMany({
        where: { userId: id },
        select: { token: true },
      });
      await transaction.user.delete({ where: { id } });
      await transaction.auditLog.create({
        data: { action: "USER_DELETE", target: target.email, details: JSON.stringify({ actorId: auth.user.id }) },
      });
      return {
        invalidated: true,
        deletedTokens: existingSessions.map((session) => session.token),
        response: NextResponse.json({ success: true, id }),
      };
    });
    if (result.invalidated) {
      await revokeCachedSessions(result.deletedTokens);
      await invalidateUserCache(id);
    }
    return result.response;
  } catch {
    return NextResponse.json({ success: false, error: "Could not delete the user" }, { status: 500 });
  }
}

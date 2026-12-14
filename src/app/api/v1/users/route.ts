import { digest } from "@/lib/vault";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  canManageUser,
  generateApiKey,
  getPermissionOverrides,
  getUserPermissions,
  hashPassword,
  isPermissionOverrides,
  isUserRole,
  requireUser,
} from "@/lib/auth";

export async function GET(req: NextRequest) {
  try {
    const auth = await requireUser(req, "manage_users");
    if (auth.error) return auth.error;

    const users = await prisma.user.findMany({
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        isActive: true,
        permissions: true,
        createdAt: true,
        updatedAt: true,
      },
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json({
      success: true,
      users: users.map((user) => ({
        ...user,
        permissions: getUserPermissions(user),
        permissionOverrides: getPermissionOverrides(user.permissions),
      })),
    });
  } catch {
    return NextResponse.json({ success: false, error: "Could not load users" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireUser(req, "manage_users");
    if (auth.error) return auth.error;

    const body = await req.json();
    const { email, name, password, role = "DEVELOPER", permissions, isActive = true } = body ?? {};
    if (
      typeof email !== "string" ||
      !email.trim() ||
      email.length > 254 ||
      typeof name !== "string" ||
      !name.trim() ||
      name.length > 160 ||
      typeof password !== "string" ||
      password.length < 8 ||
      password.length > 256
    ) {
      return NextResponse.json(
        { success: false, error: "A name, email, and password of 8–256 characters are required" },
        { status: 400 },
      );
    }
    if (
      !isUserRole(role) ||
      typeof isActive !== "boolean" ||
      (permissions != null && !isPermissionOverrides(permissions))
    ) {
      return NextResponse.json(
        { success: false, error: "Invalid role, status, or permission overrides" },
        { status: 400 },
      );
    }
    if (!canManageUser(auth.user, { role, permissions })) {
      return NextResponse.json(
        { success: false, error: "You cannot assign this role or permissions" },
        { status: 403 },
      );
    }

    const normalizedEmail = email.toLowerCase().trim();
    const existing = await prisma.user.findUnique({ where: { email: normalizedEmail }, select: { id: true } });
    if (existing) {
      return NextResponse.json({ success: false, error: "User with this email already exists" }, { status: 409 });
    }

    const passwordHash = await hashPassword(password);
    const apiKey = generateApiKey();
    const user = await prisma.$transaction(async (transaction) => {
      const created = await transaction.user.create({
        data: {
          email: normalizedEmail,
          name: name.trim(),
          role,
          isActive,
          passwordHash,
          apiKey: apiKey ? digest(apiKey) : undefined,
          permissions: permissions ? JSON.stringify(permissions) : null,
        },
      });
      await transaction.auditLog.create({
        data: {
          action: "USER_CREATE",
          target: created.email,
          details: JSON.stringify({ role: created.role, actorId: auth.user.id }),
        },
      });
      return created;
    });

    return NextResponse.json(
      {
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
      },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof SyntaxError) {
      return NextResponse.json({ success: false, error: "Invalid JSON" }, { status: 400 });
    }
    return NextResponse.json({ success: false, error: "Could not create the user" }, { status: 500 });
  }
}

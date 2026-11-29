import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getCurrentUser, hasPermission, hashPassword, generateApiKey, getUserPermissions } from "@/lib/auth";

// PATCH /api/v1/users/[id] - Update user, role, permissions, status
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { user: currentUser } = await getCurrentUser(req);
    if (!currentUser) {
      return NextResponse.json(
        { success: false, error: "Authentication required" },
        { status: 401 }
      );
    }
    if (!hasPermission(currentUser, "manage_users")) {
      return NextResponse.json(
        { success: false, error: "Access Denied: manage_users permission required" },
        { status: 403 }
      );
    }

    const { id } = await params;
    const body = await req.json();
    const { name, role, permissions, isActive, password, resetApiKey } = body;

    const targetUser = await prisma.user.findUnique({ where: { id } });
    if (!targetUser) {
      return NextResponse.json({ success: false, error: "User not found" }, { status: 404 });
    }

    // Safety: Enforce strict RBAC role hierarchy and prevent vertical privilege escalation
    const validRoles = new Set(["SUPER_ADMIN", "ADMIN", "DEVELOPER", "VIEWER"]);
    if (role !== undefined && !validRoles.has(role)) {
      return NextResponse.json(
        { success: false, error: "Invalid role specified" },
        { status: 400 }
      );
    }

    if (
      (targetUser.role === "SUPER_ADMIN" || role === "SUPER_ADMIN") &&
      currentUser.role !== "SUPER_ADMIN"
    ) {
      return NextResponse.json(
        { success: false, error: "Only Super Admins can modify or assign Super Admin accounts" },
        { status: 403 }
      );
    }

    if (targetUser.role === "ADMIN" && currentUser.role !== "SUPER_ADMIN" && id !== currentUser.id) {
      return NextResponse.json(
        { success: false, error: "Only Super Admins can modify other Admin accounts" },
        { status: 403 }
      );
    }

    if (id === currentUser.id && isActive === false) {
      return NextResponse.json(
        { success: false, error: "You cannot deactivate your own active account" },
        { status: 400 }
      );
    }

    if (permissions !== undefined && typeof permissions === "object" && currentUser.role !== "SUPER_ADMIN") {
      for (const [permKey, granted] of Object.entries(permissions)) {
        if (granted === true && !hasPermission(currentUser, permKey as any)) {
          return NextResponse.json(
            { success: false, error: `Access Denied: Cannot grant privilege '${permKey}' above your level` },
            { status: 403 }
          );
        }
      }
    }

    if (password !== undefined && password !== "" && (typeof password !== "string" || password.length < 6 || password.length > 128)) {
      return NextResponse.json(
        { success: false, error: "Password must be between 6 and 128 characters" },
        { status: 400 }
      );
    }

    const updateData: any = {};
    if (name && typeof name === "string") updateData.name = name.trim();
    if (role) updateData.role = role;
    if (permissions !== undefined) updateData.permissions = JSON.stringify(permissions);
    if (isActive !== undefined) updateData.isActive = !!isActive;
    if (password) updateData.passwordHash = hashPassword(password);
    if (resetApiKey) updateData.apiKey = generateApiKey();

    const updated = await prisma.user.update({
      where: { id },
      data: updateData,
    });

    // Sanitized audit log (never log passwordHash or apiKey!)
    const safeAuditDetails = {
      updatedFields: Object.keys(updateData).filter((k) => k !== "passwordHash" && k !== "apiKey"),
      ...(role ? { role } : {}),
      ...(isActive !== undefined ? { isActive: !!isActive } : {}),
      passwordReset: Boolean(password),
      apiKeyRotated: Boolean(resetApiKey),
    };

    await prisma.auditLog.create({
      data: {
        action: "USER_UPDATE",
        target: updated.email,
        details: JSON.stringify(safeAuditDetails),
      },
    });

    return NextResponse.json({
      success: true,
      user: {
        id: updated.id,
        email: updated.email,
        name: updated.name,
        role: updated.role,
        isActive: updated.isActive,
        apiKey: updated.apiKey,
        permissions: getUserPermissions(updated),
      },
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

// DELETE /api/v1/users/[id] - Delete user
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { user: currentUser } = await getCurrentUser(req);
    if (!currentUser) {
      return NextResponse.json(
        { success: false, error: "Authentication required" },
        { status: 401 }
      );
    }
    if (!hasPermission(currentUser, "manage_users")) {
      return NextResponse.json(
        { success: false, error: "Access Denied: manage_users permission required" },
        { status: 403 }
      );
    }

    const { id } = await params;
    if (id === currentUser.id) {
      return NextResponse.json(
        { success: false, error: "You cannot delete your own account" },
        { status: 400 }
      );
    }

    const targetUser = await prisma.user.findUnique({ where: { id } });
    if (!targetUser) {
      return NextResponse.json({ success: false, error: "User not found" }, { status: 404 });
    }

    if (
      (targetUser.role === "SUPER_ADMIN" || targetUser.role === "ADMIN") &&
      currentUser.role !== "SUPER_ADMIN"
    ) {
      return NextResponse.json(
        { success: false, error: "Only Super Admins can delete Super Admin or Admin accounts" },
        { status: 403 }
      );
    }

    // Safety: prevent deleting the last Super Admin
    if (targetUser.role === "SUPER_ADMIN") {
      const superAdminCount = await prisma.user.count({
        where: { role: "SUPER_ADMIN" },
      });
      if (superAdminCount <= 1) {
        return NextResponse.json(
          { success: false, error: "Cannot delete the sole Super Admin of the platform" },
          { status: 400 }
        );
      }
    }

    await prisma.user.delete({ where: { id } });

    await prisma.auditLog.create({
      data: {
        action: "USER_DELETE",
        target: targetUser.email,
      },
    });

    return NextResponse.json({ success: true, id });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

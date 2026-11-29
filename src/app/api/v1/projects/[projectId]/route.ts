import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getCurrentUser, hasPermission } from "@/lib/auth";

interface RouteParams {
  params: Promise<{ projectId: string }>;
}

// GET /api/v1/projects/:projectId - Get single project details
export async function GET(req: NextRequest, { params }: RouteParams) {
  try {
    const [{ user }, usersCount] = await Promise.all([
      getCurrentUser(req),
      prisma.user.count(),
    ]);

    if (usersCount > 0 && !user) {
      return NextResponse.json({ success: false, error: "Authentication required" }, { status: 401 });
    }

    const { projectId } = await params;
    const project = await prisma.project.findUnique({
      where: { id: projectId },
      include: {
        tables: {
          include: {
            columns: true,
            _count: { select: { records: true } },
          },
        },
      },
    });

    if (!project) {
      return NextResponse.json({ success: false, error: "Project not found" }, { status: 404 });
    }

    return NextResponse.json({ success: true, project });
  } catch {
    return NextResponse.json({ success: false, error: "Failed to fetch project" }, { status: 500 });
  }
}

// PATCH /api/v1/projects/:projectId - Update project (status, name, description)
export async function PATCH(req: NextRequest, { params }: RouteParams) {
  try {
    const { projectId } = await params;
    const [{ user }, usersCount] = await Promise.all([
      getCurrentUser(req),
      prisma.user.count(),
    ]);

    if (usersCount > 0) {
      if (!user) {
        return NextResponse.json(
          { success: false, error: "Authentication required" },
          { status: 401 }
        );
      }
      if (!hasPermission(user, "create_project")) {
        return NextResponse.json(
          { success: false, error: "Access Denied: Permission required" },
          { status: 403 }
        );
      }
    }

    const existing = await prisma.project.findUnique({ where: { id: projectId } });
    if (!existing) {
      return NextResponse.json({ success: false, error: "Project not found" }, { status: 404 });
    }

    const body = await req.json();
    const { name, description, status } = body;

    if (status !== undefined && !["active", "paused", "archived"].includes(status)) {
      return NextResponse.json(
        { success: false, error: "Invalid project status" },
        { status: 400 }
      );
    }

    const dataToUpdate: any = {};
    if (name !== undefined && typeof name === "string") dataToUpdate.name = name.trim();
    if (description !== undefined) dataToUpdate.description = description;
    if (status !== undefined) dataToUpdate.status = status;

    const updated = await prisma.project.update({
      where: { id: projectId },
      data: dataToUpdate,
      include: {
        tables: {
          include: {
            columns: true,
            _count: { select: { records: true } },
          },
        },
      },
    });

    // Audit log
    await prisma.auditLog.create({
      data: {
        projectId: updated.id,
        action: "PROJECT_UPDATE",
        target: updated.name,
        details: JSON.stringify(dataToUpdate),
      },
    });

    return NextResponse.json({ success: true, project: updated });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

// DELETE /api/v1/projects/:projectId - Delete project
export async function DELETE(req: NextRequest, { params }: RouteParams) {
  try {
    const { projectId } = await params;
    const { user } = await getCurrentUser(req);
    const usersCount = await prisma.user.count();

    if (usersCount > 0) {
      if (!user) {
        return NextResponse.json({ success: false, error: "Authentication required" }, { status: 401 });
      }
      if (!hasPermission(user, "delete_project")) {
        return NextResponse.json(
          { success: false, error: "Access Denied: delete_project permission required" },
          { status: 403 }
        );
      }
    }

    const project = await prisma.project.findUnique({ where: { id: projectId } });
    if (!project) {
      return NextResponse.json({ success: false, error: "Project not found" }, { status: 404 });
    }

    await prisma.project.delete({ where: { id: projectId } });

    await prisma.auditLog.create({
      data: {
        projectId: null,
        action: "PROJECT_DELETE",
        target: project.name,
        details: user ? `Deleted by ${user.email}` : "Deleted anonymously",
      },
    });

    return NextResponse.json({ success: true, message: "Project deleted successfully" });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

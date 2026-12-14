import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function GET(req: NextRequest) {
  try {
    const projectId = req.nextUrl.searchParams.get("projectId");
    const auth = await requireUser(req, "view_monitoring", projectId ? { projectId, human: true } : undefined);
    if (auth.error) return auth.error;
    const logs = await prisma.auditLog.findMany({
      where: projectId
        ? { projectId }
        : auth.user.role === "SUPER_ADMIN"
          ? {}
          : { project: { is: { memberships: { some: { userId: auth.user.id, allowedTables: null } } } } },
      take: 100,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        actorId: true,
        projectId: true,
        action: true,
        target: true,
        ipAddress: true,
        createdAt: true,
        project: {
          select: { name: true, slug: true },
        },
      },
    });

    return NextResponse.json({ success: true, logs });
  } catch {
    return NextResponse.json({ success: false, error: "Could not load audit logs" }, { status: 500 });
  }
}

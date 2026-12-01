import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function GET(req: NextRequest) {
  try {
    const auth = await requireUser(req, "view_monitoring");
    if (auth.error) return auth.error;
    const logs = await prisma.auditLog.findMany({
      take: 100,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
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

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getCurrentUser, hasPermission } from "@/lib/auth";

export async function GET(req: NextRequest) {
  try {
    const [{ user }, usersCount] = await Promise.all([
      getCurrentUser(req),
      prisma.user.count(),
    ]);

    if (usersCount > 0) {
      if (!user) {
        return NextResponse.json(
          { success: false, error: "Authentication required for live logs" },
          { status: 401 }
        );
      }
      if (!hasPermission(user, "view_monitoring")) {
        return NextResponse.json(
          { success: false, error: "Access Denied: view_monitoring permission required" },
          { status: 403 }
        );
      }
    }

    const logs = await prisma.auditLog.findMany({
      take: 100,
      orderBy: { createdAt: "desc" },
      include: {
        project: {
          select: { name: true, slug: true },
        },
      },
    });

    return NextResponse.json({ success: true, logs });
  } catch {
    return NextResponse.json({ success: false, error: "Failed to fetch logs" }, { status: 500 });
  }
}

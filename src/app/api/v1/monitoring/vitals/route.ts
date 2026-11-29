import { NextRequest, NextResponse } from "next/server";
import { getFullServerTelemetry } from "@/lib/monitoring-service";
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
          { success: false, error: "Authentication required for server telemetry" },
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

    const telemetry = await getFullServerTelemetry();

    return NextResponse.json({
      success: true,
      ...telemetry,
      telemetry,
    });
  } catch {
    return NextResponse.json({ success: false, error: "Telemetry unavailable" }, { status: 500 });
  }
}

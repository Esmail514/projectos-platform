import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { getPlatformTelemetrySummary, windows } from "@/lib/monitoring-service";
import { getServerMonitorSnapshot } from "@/lib/server-monitor";

export const dynamic = "force-dynamic";

const allowedPeriods = new Set<keyof typeof windows>(["5m", "1h", "24h", "7d"]);

export async function GET(req: NextRequest) {
  try {
    const auth = await requireUser(req, "view_monitoring", { human: true });
    if (auth.error) return auth.error;
    if (auth.user.role !== "SUPER_ADMIN") {
      return NextResponse.json(
        { success: false, error: "Access denied: platform administrator privileges required" },
        { status: 403, headers: { "Cache-Control": "private, no-store" } },
      );
    }

    const requested = req.nextUrl.searchParams.get("period") ?? "1h";
    const period: keyof typeof windows = allowedPeriods.has(requested as keyof typeof windows)
      ? (requested as keyof typeof windows)
      : "1h";

    const [snapshot, telemetry] = await Promise.all([
      getServerMonitorSnapshot(),
      getPlatformTelemetrySummary(period),
    ]);

    return NextResponse.json(
      {
        success: true,
        period,
        snapshot,
        telemetry,
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch {
    return NextResponse.json(
      { success: false, error: "Could not load system and server telemetry" },
      { status: 500, headers: { "Cache-Control": "private, no-store" } },
    );
  }
}

import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { trend, windows, getSystemVitals, getTelemetryStats } from "@/lib/monitoring-service";

export async function GET(req: NextRequest) {
  try {
    const projectId = req.nextUrl.searchParams.get("projectId");
    if (projectId !== null && !/^[a-z0-9-]{1,100}$/i.test(projectId)) {
      return NextResponse.json({ success: false, error: "Invalid project identifier" }, { status: 400 });
    }
    const auth = await requireUser(req, "view_monitoring", projectId ? { projectId } : undefined);
    if (auth.error) return auth.error;
    const vitals = getSystemVitals();
    const requested = req.nextUrl.searchParams.get("period") ?? "5m";
    const period = Object.hasOwn(windows, requested) ? (requested as keyof typeof windows) : "5m";
    if (!projectId && auth.user.role !== "SUPER_ADMIN")
      return NextResponse.json({ error: "Select a project" }, { status: 403 });
    const [stats, points] = await Promise.all([
      getTelemetryStats(projectId ?? undefined, windows[period]),
      projectId && req.nextUrl.searchParams.has("period") ? trend(projectId, period) : [],
    ]);

    return NextResponse.json({
      success: true,
      vitals,
      stats,
      points,
      period,
    });
  } catch {
    return NextResponse.json({ success: false, error: "Could not load observability metrics" }, { status: 500 });
  }
}

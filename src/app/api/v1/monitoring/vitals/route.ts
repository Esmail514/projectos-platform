import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { getSystemVitals, getTelemetryStats } from "@/lib/monitoring-service";

export async function GET(req: NextRequest) {
  try {
    const projectId = req.nextUrl.searchParams.get("projectId");
    if (projectId !== null && !/^[a-z0-9-]{1,100}$/i.test(projectId)) {
      return NextResponse.json({ success: false, error: "Invalid project identifier" }, { status: 400 });
    }
    const auth = await requireUser(req, "view_monitoring", projectId ? { projectId } : undefined);
    if (auth.error) return auth.error;
    const vitals = getSystemVitals();
    const stats = await getTelemetryStats(projectId ?? undefined);

    return NextResponse.json({
      success: true,
      vitals,
      stats,
    });
  } catch {
    return NextResponse.json({ success: false, error: "Could not load observability metrics" }, { status: 500 });
  }
}

import { NextRequest, NextResponse } from "next/server";
import { hasPermission, requireUser } from "@/lib/auth";
import { clickhouseConfigured } from "@/lib/clickhouse";
import {
  exportCleanDataset,
  getProjectDashboard,
  type AnalyticsMode,
  type AnalyticsRange,
  type ExportDataset,
} from "@/lib/analytics-queries";
import { syncProjectToClickHouse } from "@/lib/analytics-sync";
import { enforceRateLimit, TooManyConcurrentError, withConcurrencyLimit } from "@/lib/security";

export const dynamic = "force-dynamic";

const MODES = new Set<AnalyticsMode>(["clean", "all", "noise"]);
const RANGES = new Set<AnalyticsRange>(["24h", "7d", "30d", "all"]);
const DATASETS = new Set<ExportDataset>(["requests", "sessions", "events", "visitors", "contacts"]);

function csvCell(value: unknown): string {
  const raw = Array.isArray(value) ? value.join("|") : value === null || value === undefined ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? "'" + raw : raw;
  return `"${safe.replaceAll('"', '""')}"`;
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ projectId: string }> }) {
  try {
    const { projectId } = await params;
    const auth = await requireUser(req, undefined, { projectId });
    if (auth.error) return auth.error;
    if (auth.user.allowedTables) {
      return NextResponse.json({ error: "Access denied" }, { status: 403 });
    }

    const q = req.nextUrl.searchParams;
    const rawMode = q.get("mode") as AnalyticsMode | null;
    const rawRange = q.get("range") as AnalyticsRange | null;
    const mode: AnalyticsMode = rawMode && MODES.has(rawMode) ? rawMode : "clean";
    const range: AnalyticsRange = rawRange && RANGES.has(rawRange) ? rawRange : "all";

    const exportDataset = q.get("export") as ExportDataset | null;
    if (exportDataset) {
      const exportLimited = await enforceRateLimit(`ch-export:${projectId}:${auth.user.id}`, 10, 60_000);
      if (exportLimited) return exportLimited;
      if (!DATASETS.has(exportDataset)) {
        return NextResponse.json({ error: "Invalid export dataset" }, { status: 400 });
      }
      if (!clickhouseConfigured()) {
        return NextResponse.json({ error: "ClickHouse is not configured" }, { status: 503 });
      }
      const format = q.get("format") === "json" ? "json" : "csv";
      const rows = await exportCleanDataset(projectId, exportDataset, mode, range);
      const filename = `${exportDataset}-${mode}-${range}.${format}`;
      if (format === "json") {
        return new NextResponse(JSON.stringify(rows, null, 2), {
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Content-Disposition": `attachment; filename="${filename}"`,
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
          },
        });
      }
      const headers = rows.length ? Object.keys(rows[0]) : [];
      const csv = [headers.join(","), ...rows.map((r) => headers.map((h) => csvCell(r[h])).join(","))].join("\n");
      return new NextResponse(csv, {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${filename}"`,
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }

    const readLimited = await enforceRateLimit(`ch-read:${projectId}:${auth.user.id}`, 60, 60_000);
    if (readLimited) return readLimited;
    const dashboard = await withConcurrencyLimit(`ch-read:${projectId}`, 6, () =>
      getProjectDashboard(projectId, mode, range, true),
    );
    return NextResponse.json({ success: true, dashboard }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof TooManyConcurrentError) {
      return NextResponse.json(
        { success: false, error: error.message },
        { status: 429, headers: { "Retry-After": "2", "Cache-Control": "private, no-store" } },
      );
    }
    console.error("Analytics GET failed:", error instanceof Error ? error.message : "unknown");
    return NextResponse.json(
      { success: false, error: "Could not load ClickHouse analytics" },
      { status: 500, headers: { "Cache-Control": "private, no-store" } },
    );
  }
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ projectId: string }> }) {
  try {
    const { projectId } = await params;
    const auth = await requireUser(req, undefined, { projectId, human: true });
    if (auth.error) return auth.error;
    if (auth.user.allowedTables || !hasPermission(auth.user, "view_monitoring")) {
      return NextResponse.json({ error: "Access denied" }, { status: 403 });
    }
    if (!clickhouseConfigured()) {
      return NextResponse.json({ error: "ClickHouse is not configured" }, { status: 503 });
    }
    const body = (await req.json().catch(() => ({}))) ?? {};
    const action = typeof body.action === "string" ? body.action : "sync";
    if (action !== "sync") {
      return NextResponse.json({ error: "Unsupported analytics action" }, { status: 400 });
    }
    const syncLimited = await enforceRateLimit(`ch-sync:${projectId}`, 4, 60_000);
    if (syncLimited) return syncLimited;
    const run = await withConcurrencyLimit(`ch-sync:${projectId}`, 1, () => syncProjectToClickHouse(projectId));
    return NextResponse.json({ success: true, run }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof TooManyConcurrentError) {
      return NextResponse.json(
        { success: false, error: error.message },
        { status: 429, headers: { "Retry-After": "5", "Cache-Control": "private, no-store" } },
      );
    }
    console.error("Analytics POST failed:", error instanceof Error ? error.message : "unknown");
    return NextResponse.json(
      { success: false, error: "Could not sync project data to ClickHouse" },
      { status: 500, headers: { "Cache-Control": "private, no-store" } },
    );
  }
}

import { NextRequest, NextResponse } from "next/server";
import { hasPermission, requireUser } from "@/lib/auth";
import { clickhouseConfigured } from "@/lib/clickhouse";
import {
  exportCleanDataset,
  getDashboardMeta,
  getLivePulse,
  getProjectContacts,
  getProjectDashboard,
  getProjectDashboardSection,
  getProjectJourneys,
  getSessionTimeline,
  type AnalyticsMode,
  type AnalyticsRange,
  type DashboardSectionKey,
  type ExportDataset,
} from "@/lib/analytics-queries";
import { syncProjectToClickHouse } from "@/lib/analytics-sync";
import {
  deleteWidget,
  provisionWebAnalyticsTables,
  runAllWidgets,
  saveWidget,
  verifyProjectConnection,
} from "@/lib/analytics-widgets";
import { enforceRateLimit, TooManyConcurrentError, withConcurrencyLimit } from "@/lib/security";

export const dynamic = "force-dynamic";

const MODES = new Set<AnalyticsMode>(["clean", "all", "noise"]);
const RANGES = new Set<AnalyticsRange>(["24h", "7d", "30d", "all"]);
const SECTIONS = new Set<string>([
  "meta",
  "overview",
  "audience",
  "behavior",
  "performance",
  "security",
  "hygiene",
  "live",
  "journeys",
  "session",
  "contacts",
  "widgets",
  "all",
]);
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

    const readLimited = await enforceRateLimit(`ch-read:${projectId}:${auth.user.id}`, 120, 60_000);
    if (readLimited) return readLimited;

    const rawSection = q.get("section");
    const section = rawSection && SECTIONS.has(rawSection) ? rawSection : "all";
    const includeMeta = q.get("meta") === "1" || q.get("meta") === "true";

    if (section === "meta") {
      const meta = await withConcurrencyLimit(`ch-read:${projectId}`, 8, () => getDashboardMeta(projectId, true));
      return NextResponse.json({ success: true, meta }, { headers: { "Cache-Control": "private, no-store" } });
    }

    if (section === "live") {
      const data = await withConcurrencyLimit(`ch-read:${projectId}`, 8, () => getLivePulse(projectId));
      return NextResponse.json({ success: true, section: "live", data }, { headers: { "Cache-Control": "private, no-store" } });
    }

    if (section === "journeys") {
      const data = await withConcurrencyLimit(`ch-read:${projectId}`, 8, () =>
        getProjectJourneys(projectId, mode, range),
      );
      return NextResponse.json(
        { success: true, section: "journeys", mode, range, data },
        { headers: { "Cache-Control": "private, no-store" } },
      );
    }

    if (section === "session") {
      const sessionId = q.get("sessionId") ?? "";
      if (!sessionId.trim()) {
        return NextResponse.json({ error: "sessionId is required" }, { status: 400 });
      }
      const data = await withConcurrencyLimit(`ch-read:${projectId}`, 8, () =>
        getSessionTimeline(projectId, sessionId),
      );
      return NextResponse.json(
        { success: true, section: "session", data },
        { headers: { "Cache-Control": "private, no-store" } },
      );
    }

    if (section === "contacts") {
      const data = await withConcurrencyLimit(`ch-read:${projectId}`, 8, () => getProjectContacts(projectId, range));
      return NextResponse.json(
        { success: true, section: "contacts", range, data },
        { headers: { "Cache-Control": "private, no-store" } },
      );
    }

    if (section === "widgets") {
      const widgetId = q.get("widgetId") || undefined;
      const widgets = await withConcurrencyLimit(`ch-read:${projectId}`, 8, () => runAllWidgets(projectId, widgetId));
      return NextResponse.json(
        { success: true, section: "widgets", data: { widgets } },
        { headers: { "Cache-Control": "private, no-store" } },
      );
    }

    if (section !== "all") {
      const result = await withConcurrencyLimit(`ch-read:${projectId}`, 8, () =>
        getProjectDashboardSection(projectId, section as DashboardSectionKey, mode, range, {
          autoSync: true,
          includeMeta,
        }),
      );
      return NextResponse.json(
        { success: true, ...result },
        { headers: { "Cache-Control": "private, no-store" } },
      );
    }

    const dashboard = await withConcurrencyLimit(`ch-read:${projectId}`, 8, () =>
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
    if (auth.user.allowedTables) {
      return NextResponse.json({ error: "Access denied" }, { status: 403 });
    }
    const body = (await req.json().catch(() => ({}))) ?? {};
    const action = typeof body.action === "string" ? body.action : "sync";

    if (action === "verify-connection") {
      const limited = await enforceRateLimit(`ch-verify:${projectId}:${auth.user.id}`, 30, 60_000);
      if (limited) return limited;
      const status = await verifyProjectConnection(projectId);
      return NextResponse.json({ success: true, status }, { headers: { "Cache-Control": "private, no-store" } });
    }

    if (action === "provision-web-tables") {
      if (!hasPermission(auth.user, "manage_schema")) {
        return NextResponse.json({ error: "Schema permission required" }, { status: 403 });
      }
      const limited = await enforceRateLimit(`ch-prov:${projectId}`, 10, 60_000);
      if (limited) return limited;
      const provisioned = await provisionWebAnalyticsTables(projectId, auth.user.id);
      return NextResponse.json({ success: true, ...provisioned }, { headers: { "Cache-Control": "private, no-store" } });
    }

    if (action === "save-widget") {
      if (!hasPermission(auth.user, "manage_schema")) {
        return NextResponse.json({ error: "Schema permission required" }, { status: 403 });
      }
      const limited = await enforceRateLimit(`ch-widget:${projectId}:${auth.user.id}`, 30, 60_000);
      if (limited) return limited;
      const widget = await saveWidget(projectId, auth.user.id, body);
      const [executed] = await runAllWidgets(projectId, widget.id);
      return NextResponse.json(
        { success: true, widget: executed ?? { config: widget, result: { id: widget.id, ok: true, durationMs: 0 } } },
        { status: 201, headers: { "Cache-Control": "private, no-store" } },
      );
    }

    if (action === "delete-widget") {
      if (!hasPermission(auth.user, "manage_schema")) {
        return NextResponse.json({ error: "Schema permission required" }, { status: 403 });
      }
      await deleteWidget(projectId, auth.user.id, String(body.id ?? ""));
      return NextResponse.json({ success: true }, { headers: { "Cache-Control": "private, no-store" } });
    }

    if (action !== "sync") {
      return NextResponse.json({ error: "Unsupported analytics action" }, { status: 400 });
    }
    if (!hasPermission(auth.user, "view_monitoring")) {
      return NextResponse.json({ error: "Access denied" }, { status: 403 });
    }
    if (!clickhouseConfigured()) {
      return NextResponse.json({ error: "ClickHouse is not configured" }, { status: 503 });
    }
    const syncLimited = await enforceRateLimit(`ch-sync:${projectId}`, 4, 60_000);
    if (syncLimited) return syncLimited;
    const run = await withConcurrencyLimit(`ch-sync:${projectId}`, 1, () =>
      syncProjectToClickHouse(projectId, { force: true }),
    );
    return NextResponse.json({ success: true, run }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof TooManyConcurrentError) {
      return NextResponse.json(
        { success: false, error: error.message },
        { status: 429, headers: { "Retry-After": "5", "Cache-Control": "private, no-store" } },
      );
    }
    const status = typeof (error as { status?: number })?.status === "number" ? (error as { status: number }).status : 500;
    const message = status < 500 && error instanceof Error ? error.message : "Could not complete analytics action";
    console.error("Analytics POST failed:", error instanceof Error ? error.message : "unknown");
    return NextResponse.json(
      { success: false, error: message },
      { status, headers: { "Cache-Control": "private, no-store" } },
    );
  }
}

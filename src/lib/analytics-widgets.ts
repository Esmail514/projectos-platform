import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { analyticsCacheVersion, bumpCacheVersion, cacheKey, cacheRemember, cacheVersion } from "./cache";
import { clickhouseStatus } from "./clickhouse";
import { invalidateProjectTables } from "./catalog-cache";
import { listProjectTables, ProjectDatabaseError, runProjectDatabase } from "./project-database";
import { audit, check, field, identifier, putResource, resources } from "./service";

export type WidgetChartType = "kpi" | "bar" | "line" | "donut" | "table";
export type WidgetSourceType = "catalog" | "postgresql";
export type WidgetAggregation = "count" | "sum" | "avg";

export interface CustomWidgetConfig {
  id: string;
  title: string;
  description?: string;
  chartType: WidgetChartType;
  source: WidgetSourceType;
  // For catalog source:
  tableName?: string;
  aggregation?: WidgetAggregation;
  valueColumn?: string;
  groupByColumn?: string;
  // For postgresql source:
  sql?: string;
  createdAt: string;
}

export interface CustomWidgetResult {
  id: string;
  ok: boolean;
  error?: string;
  durationMs: number;
  kpiValue?: number;
  kpiLabel?: string;
  items?: { label: string; value: number }[];
  columns?: string[];
  rows?: unknown[][];
}

export interface CustomWidgetWithResult {
  config: CustomWidgetConfig;
  result: CustomWidgetResult;
}

const VALID_CHARTS = new Set<WidgetChartType>(["kpi", "bar", "line", "donut", "table"]);
const VALID_SOURCES = new Set<WidgetSourceType>(["catalog", "postgresql"]);
const VALID_AGGS = new Set<WidgetAggregation>(["count", "sum", "avg"]);
const READ_ONLY_SQL_RE = /^\s*(?:--[^\n]*\n|\s|\/\*[\s\S]*?\*\/)*(?:SELECT|WITH)\b/i;
const MUTATION_SQL_RE = /\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|TRUNCATE|GRANT|REVOKE|MERGE|COPY)\b/i;

export async function listWidgets(projectId: string): Promise<CustomWidgetConfig[]> {
  const rows = await resources(projectId, "widget");
  const widgets: CustomWidgetConfig[] = [];
  for (const row of rows) {
    const d = row.data as Partial<CustomWidgetConfig> | undefined;
    if (!d || typeof d.title !== "string" || !VALID_CHARTS.has(d.chartType as WidgetChartType)) continue;
    widgets.push({
      id: row.name,
      title: d.title,
      description: typeof d.description === "string" ? d.description : undefined,
      chartType: d.chartType as WidgetChartType,
      source: VALID_SOURCES.has(d.source as WidgetSourceType) ? (d.source as WidgetSourceType) : "catalog",
      tableName: typeof d.tableName === "string" ? d.tableName : undefined,
      aggregation: VALID_AGGS.has(d.aggregation as WidgetAggregation) ? (d.aggregation as WidgetAggregation) : "count",
      valueColumn: typeof d.valueColumn === "string" ? d.valueColumn : undefined,
      groupByColumn: typeof d.groupByColumn === "string" ? d.groupByColumn : undefined,
      sql: typeof d.sql === "string" ? d.sql : undefined,
      createdAt: typeof d.createdAt === "string" ? d.createdAt : row.updatedAt.toISOString(),
    });
  }
  return widgets.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function saveWidget(
  projectId: string,
  actorId: string,
  input: Record<string, unknown>,
): Promise<CustomWidgetConfig> {
  const existing = await listWidgets(projectId);
  const widgetId =
    typeof input.id === "string" && /^[a-z0-9-]{4,64}$/i.test(input.id) ? input.id : `w-${randomUUID().slice(0, 12)}`;
  const isUpdate = existing.some((w) => w.id === widgetId);
  check(isUpdate || existing.length < 24, "Maximum 24 custom widgets per project", 400);

  const title = field(input.title, 120);
  const description = typeof input.description === "string" ? input.description.trim().slice(0, 240) : undefined;
  const chartType = input.chartType as WidgetChartType;
  const source = input.source as WidgetSourceType;
  check(VALID_CHARTS.has(chartType), "Invalid chart type");
  check(VALID_SOURCES.has(source), "Invalid widget data source");

  let config: CustomWidgetConfig;
  if (source === "catalog") {
    const tableName = identifier(input.tableName);
    const aggregation = (VALID_AGGS.has(input.aggregation as WidgetAggregation)
      ? input.aggregation
      : "count") as WidgetAggregation;
    const valueColumn = input.valueColumn ? identifier(input.valueColumn) : undefined;
    const groupByColumn =
      input.groupByColumn === "__day__"
        ? "__day__"
        : input.groupByColumn
          ? identifier(input.groupByColumn)
          : undefined;

    const table = await prisma.tableSchema.findUnique({
      where: { projectId_name: { projectId, name: tableName } },
      include: { columns: { select: { name: true, type: true } } },
    });
    check(table, "Selected table was not found in this project", 404);
    if (aggregation !== "count") {
      check(valueColumn && table.columns.some((c) => c.name === valueColumn && c.type === "number"), "Choose a numeric column for sum/avg");
    }
    if (groupByColumn && groupByColumn !== "__day__") {
      check(table.columns.some((c) => c.name === groupByColumn), "Invalid group-by column");
    }
    config = {
      id: widgetId,
      title,
      description,
      chartType,
      source: "catalog",
      tableName,
      aggregation,
      valueColumn,
      groupByColumn,
      createdAt: new Date().toISOString(),
    };
  } else {
    const sql = typeof input.sql === "string" ? input.sql.trim() : "";
    check(sql.length >= 6 && sql.length <= 4000, "Enter a SELECT SQL query (up to 4,000 chars)");
    check(READ_ONLY_SQL_RE.test(sql) && !MUTATION_SQL_RE.test(sql), "Custom widgets only allow read-only SELECT queries");
    check(!sql.replace(/;\s*$/, "").includes(";"), "Use a single SELECT statement per widget");
    config = {
      id: widgetId,
      title,
      description,
      chartType,
      source: "postgresql",
      sql,
      createdAt: new Date().toISOString(),
    };
  }

  await putResource(projectId, "widget", widgetId, config);
  await bumpCacheVersion(analyticsCacheVersion(projectId));
  await audit(projectId, actorId, "WIDGET_SAVE", title);
  return config;
}

export async function deleteWidget(projectId: string, actorId: string, widgetId: string): Promise<void> {
  const id = field(widgetId, 80);
  await prisma.resource.deleteMany({ where: { projectId, kind: "widget", name: id } });
  await bumpCacheVersion(analyticsCacheVersion(projectId));
  await audit(projectId, actorId, "WIDGET_DELETE", id);
}

export async function executeWidget(projectId: string, config: CustomWidgetConfig): Promise<CustomWidgetResult> {
  const start = performance.now();
  try {
    if (config.source === "catalog") {
      const table = await prisma.tableSchema.findUnique({
        where: { projectId_name: { projectId, name: config.tableName ?? "" } },
        select: { id: true, name: true },
      });
      if (!table) {
        return { id: config.id, ok: false, error: "Table not found", durationMs: Math.round(performance.now() - start) };
      }

      const agg = config.aggregation ?? "count";
      const numericExpr = Prisma.sql`CASE WHEN ("data"::jsonb ->> ${config.valueColumn ?? ""}) ~ '^-?[0-9]+(\\.[0-9]+)?$' THEN ("data"::jsonb ->> ${config.valueColumn ?? ""})::double precision ELSE NULL END`;
      const valExpr =
        agg === "count"
          ? Prisma.sql`COUNT(*)::double precision`
          : agg === "sum"
            ? Prisma.sql`COALESCE(SUM(${numericExpr}), 0)`
            : Prisma.sql`COALESCE(AVG(${numericExpr}), 0)`;

      if (config.chartType === "kpi" && !config.groupByColumn) {
        const rows = await prisma.$queryRaw<{ val: number }[]>`
          SELECT ${valExpr} AS val FROM "RecordRow" WHERE "tableId" = ${table.id}
        `;
        const rawVal = Number(rows[0]?.val ?? 0);
        return {
          id: config.id,
          ok: true,
          durationMs: Math.round(performance.now() - start),
          kpiValue: Math.round(rawVal * 100) / 100,
          kpiLabel: `${agg.toUpperCase()}(${config.valueColumn || "*"})`,
        };
      }

      if (config.groupByColumn === "__day__" || config.chartType === "line") {
        const rows = await prisma.$queryRaw<{ label: string; val: number }[]>`
          SELECT to_char(date_trunc('day', "createdAt"), 'YYYY-MM-DD') AS label,
                 ${valExpr} AS val
          FROM "RecordRow"
          WHERE "tableId" = ${table.id}
          GROUP BY 1
          ORDER BY 1 ASC
          LIMIT 60
        `;
        const items = rows.map((r) => ({ label: String(r.label), value: Math.round(Number(r.val ?? 0) * 100) / 100 }));
        return {
          id: config.id,
          ok: true,
          durationMs: Math.round(performance.now() - start),
          kpiValue: items.reduce((sum, i) => sum + i.value, 0),
          items,
          columns: ["day", agg],
          rows: items.map((i) => [i.label, i.value]),
        };
      }

      if (config.groupByColumn) {
        const rows = await prisma.$queryRaw<{ label: string; val: number }[]>`
          SELECT COALESCE(NULLIF(("data"::jsonb ->> ${config.groupByColumn}), ''), 'Unknown') AS label,
                 ${valExpr} AS val
          FROM "RecordRow"
          WHERE "tableId" = ${table.id}
          GROUP BY 1
          ORDER BY val DESC
          LIMIT 20
        `;
        const items = rows.map((r) => ({ label: String(r.label), value: Math.round(Number(r.val ?? 0) * 100) / 100 }));
        return {
          id: config.id,
          ok: true,
          durationMs: Math.round(performance.now() - start),
          kpiValue: items.reduce((sum, i) => sum + i.value, 0),
          items,
          columns: [config.groupByColumn, agg],
          rows: items.map((i) => [i.label, i.value]),
        };
      }

      // Default compact table preview (latest 20 rows)
      const latest = await prisma.recordRow.findMany({
        where: { tableId: table.id },
        orderBy: { createdAt: "desc" },
        take: 20,
        select: { id: true, data: true, createdAt: true },
      });
      const parsed = latest.map((r) => {
        try {
          return JSON.parse(r.data) as Record<string, unknown>;
        } catch {
          return {};
        }
      });
      const colSet = new Set<string>();
      for (const p of parsed) for (const k of Object.keys(p)) if (colSet.size < 6) colSet.add(k);
      const columns = [...colSet];
      return {
        id: config.id,
        ok: true,
        durationMs: Math.round(performance.now() - start),
        columns,
        rows: parsed.map((p) => columns.map((c) => p[c] ?? null)),
      };
    }

    // PostgreSQL read-only SQL widget
    const sql = config.sql?.trim() ?? "";
    if (!READ_ONLY_SQL_RE.test(sql) || MUTATION_SQL_RE.test(sql)) {
      return {
        id: config.id,
        ok: false,
        error: "Only read-only SELECT queries are permitted",
        durationMs: Math.round(performance.now() - start),
      };
    }
    const output = await runProjectDatabase<{
      results: ({ columns?: string[]; rows?: unknown[][]; changes?: number } | undefined)[];
    }>(projectId, { action: "sql", sql });
    const first = output.results[0];
    const columns = first?.columns ?? [];
    const rows = (first?.rows ?? []).slice(0, 50);

    if (config.chartType === "kpi") {
      const val = Number(rows[0]?.[0] ?? 0);
      return {
        id: config.id,
        ok: true,
        durationMs: Math.round(performance.now() - start),
        kpiValue: Number.isFinite(val) ? Math.round(val * 100) / 100 : 0,
        kpiLabel: columns[0] ?? "value",
        columns,
        rows,
      };
    }

    const items =
      columns.length >= 2
        ? rows.map((row) => ({
            label: String(row[0] ?? "—"),
            value: Number.isFinite(Number(row[1])) ? Math.round(Number(row[1]) * 100) / 100 : 0,
          }))
        : rows.map((row, idx) => ({
            label: `#${idx + 1}`,
            value: Number.isFinite(Number(row[0])) ? Math.round(Number(row[0]) * 100) / 100 : 0,
          }));

    return {
      id: config.id,
      ok: true,
      durationMs: Math.round(performance.now() - start),
      kpiValue: items.reduce((s, i) => s + i.value, 0),
      items,
      columns,
      rows,
    };
  } catch (error) {
    const msg = error instanceof ProjectDatabaseError ? error.message : error instanceof Error ? error.message : "Query failed";
    return { id: config.id, ok: false, error: msg.slice(0, 180), durationMs: Math.round(performance.now() - start) };
  }
}

export async function runAllWidgets(projectId: string, singleId?: string): Promise<CustomWidgetWithResult[]> {
  const version = await cacheVersion(analyticsCacheVersion(projectId));
  const widgets = await listWidgets(projectId);
  const targets = singleId ? widgets.filter((w) => w.id === singleId) : widgets;
  return Promise.all(
    targets.map(async (config) => {
      const result = singleId
        ? await executeWidget(projectId, config)
        : await cacheRemember(cacheKey("ch", "widget", version, projectId, config.id), 30_000, () =>
            executeWidget(projectId, config),
          );
      return { config, result };
    }),
  );
}

const STANDARD_WEB_TABLES: {
  name: string;
  displayName: string;
  columns: { name: string; type: string; isRequired?: boolean }[];
}[] = [
  {
    name: "http_requests",
    displayName: "HTTP Requests",
    columns: [
      { name: "request_id", type: "string" },
      { name: "received_at", type: "datetime" },
      { name: "host", type: "string" },
      { name: "method", type: "string" },
      { name: "path", type: "string", isRequired: true },
      { name: "status_code", type: "number" },
      { name: "response_bytes", type: "number" },
      { name: "country", type: "string" },
      { name: "country_code", type: "string" },
      { name: "city", type: "string" },
      { name: "ip_address", type: "string" },
      { name: "user_agent", type: "string" },
      { name: "referer", type: "string" },
      { name: "is_hosting", type: "boolean" },
    ],
  },
  {
    name: "visitor_sessions",
    displayName: "Visitor Sessions",
    columns: [
      { name: "session_id", type: "string", isRequired: true },
      { name: "visitor_id", type: "string" },
      { name: "started_at", type: "datetime" },
      { name: "duration_ms", type: "number" },
      { name: "page_views", type: "number" },
      { name: "total_clicks", type: "number" },
      { name: "max_scroll_pct", type: "number" },
      { name: "entry_path", type: "string" },
      { name: "country", type: "string" },
      { name: "country_code", type: "string" },
      { name: "city", type: "string" },
      { name: "device_type", type: "string" },
      { name: "browser_name", type: "string" },
      { name: "os_name", type: "string" },
      { name: "locale", type: "string" },
      { name: "referrer_host", type: "string" },
      { name: "is_engaged_reader", type: "boolean" },
      { name: "has_hiring_intent", type: "boolean" },
      { name: "bot_risk", type: "boolean" },
    ],
  },
  {
    name: "visitor_events",
    displayName: "Visitor Events",
    columns: [
      { name: "event_id", type: "string" },
      { name: "session_id", type: "string" },
      { name: "visitor_id", type: "string" },
      { name: "occurred_at", type: "datetime" },
      { name: "event_name", type: "string", isRequired: true },
      { name: "path", type: "string" },
      { name: "section", type: "string" },
      { name: "target", type: "string" },
      { name: "metric_name", type: "string" },
      { name: "metric_value", type: "number" },
      { name: "properties_json", type: "json" },
    ],
  },
  {
    name: "visitors",
    displayName: "Visitors",
    columns: [
      { name: "visitor_id", type: "string", isRequired: true },
      { name: "first_seen_at", type: "datetime" },
      { name: "last_seen_at", type: "datetime" },
      { name: "visit_count", type: "number" },
      { name: "last_country", type: "string" },
      { name: "last_country_code", type: "string" },
      { name: "last_city", type: "string" },
      { name: "browser", type: "string" },
      { name: "os", type: "string" },
      { name: "device", type: "string" },
    ],
  },
  {
    name: "contact_submissions",
    displayName: "Contact Submissions",
    columns: [
      { name: "contact_id", type: "string" },
      { name: "received_at", type: "datetime" },
      { name: "name", type: "string" },
      { name: "email", type: "string" },
      { name: "country", type: "string" },
      { name: "city", type: "string" },
      { name: "page_url", type: "string" },
      { name: "message", type: "string" },
      { name: "ip_address", type: "string" },
    ],
  },
];

export async function provisionWebAnalyticsTables(projectId: string, actorId: string) {
  const existing = await prisma.tableSchema.findMany({
    where: { projectId, name: { in: STANDARD_WEB_TABLES.map((t) => t.name) } },
    select: { name: true },
  });
  const existingSet = new Set(existing.map((e) => e.name));
  const created: string[] = [];

  await prisma.$transaction(async (tx) => {
    for (const def of STANDARD_WEB_TABLES) {
      if (existingSet.has(def.name)) continue;
      await tx.tableSchema.create({
        data: {
          projectId,
          name: def.name,
          displayName: def.displayName,
          publicRead: false,
          columns: {
            create: def.columns.map((c) => ({
              name: c.name,
              displayName: c.name,
              type: c.type,
              isRequired: c.isRequired === true,
            })),
          },
        },
      });
      created.push(def.name);
    }
    if (created.length) {
      await tx.auditLog.create({
        data: {
          projectId,
          actorId,
          action: "TABLE_CREATE",
          target: created.join(","),
          details: "Provisioned standard web analytics tables",
        },
      });
    }
  });

  await invalidateProjectTables(projectId);
  return { created, alreadyPresent: [...existingSet] };
}

export async function verifyProjectConnection(projectId: string) {
  const started = performance.now();
  const [tableCount, recordAgg, nativeTables, chStatus] = await Promise.all([
    prisma.tableSchema.count({ where: { projectId } }),
    prisma.$queryRaw<{ cnt: number; latest: Date | null }[]>`
      SELECT count(*)::int AS cnt, max(r."createdAt") AS latest
      FROM "RecordRow" r
      INNER JOIN "TableSchema" t ON t."id" = r."tableId"
      WHERE t."projectId" = ${projectId}
    `,
    listProjectTables(projectId).catch(() => []),
    clickhouseStatus(),
  ]);
  const agg = recordAgg[0];
  return {
    ok: true,
    latencyMs: Math.round(performance.now() - started),
    catalogTables: tableCount,
    catalogRecords: Number(agg?.cnt ?? 0),
    nativeTables: nativeTables.length,
    latestRecordAt: agg?.latest ? new Date(agg.latest).toISOString() : null,
    clickhouseConnected: chStatus.connected,
  };
}

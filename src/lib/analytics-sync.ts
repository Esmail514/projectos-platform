import { randomUUID } from "node:crypto";
import { prisma } from "./db";
import { listProjectTables } from "./project-database";
import {
  cleanContactRow,
  cleanEventRow,
  cleanHttpRequestRow,
  cleanSessionRow,
  cleanVisitorRow,
  dedupByKey,
  tallyIssues,
  type CleanContact,
  type CleanEvent,
  type CleanHttpRequest,
  type CleanSession,
  type CleanVisitor,
} from "./analytics-clean";
import { clickhouseConfigured, clickhouseInsert, clickhouseQuery, ensureClickHouseSchema } from "./clickhouse";
import { analyticsCacheVersion, bumpCacheVersion, cacheGet, cacheKey, cacheSet } from "./cache";

export interface SyncRunSummary {
  projectId: string;
  syncId: string;
  startedAt: string;
  durationMs: number;
  status: "ok" | "error" | "skipped";
  rawRows: number;
  cleanRows: number;
  noiseRows: number;
  duplicatesRemoved: number;
  issuesFixed: number;
  sourceTables: string[];
  issueBreakdown: Record<string, number>;
  errorMessage?: string;
}

const syncLocks = globalThis as typeof globalThis & { __projectosChSyncLocks?: Map<string, Promise<SyncRunSummary>> };
const activeSyncs = (syncLocks.__projectosChSyncLocks ??= new Map());
const SYNC_FINGERPRINT_TTL_MS = 24 * 60 * 60 * 1000;

function parseRecordData(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

async function computeProjectDataFingerprint(projectId: string): Promise<string> {
  const [recordAgg, tableAgg, nativeTables] = await Promise.all([
    prisma.$queryRaw<{ cnt: number; max_upd: Date | null }[]>`
      SELECT count(*)::int AS cnt, max(r."updatedAt") AS max_upd
      FROM "RecordRow" r
      INNER JOIN "TableSchema" t ON t."id" = r."tableId"
      WHERE t."projectId" = ${projectId}
    `,
    prisma.$queryRaw<{ cnt: number; max_upd: Date | null }[]>`
      SELECT count(*)::int AS cnt, max("updatedAt") AS max_upd
      FROM "TableSchema"
      WHERE "projectId" = ${projectId}
    `,
    listProjectTables(projectId).catch(() => []),
  ]);
  const r = recordAgg[0];
  const t = tableAgg[0];
  const nativeSig = nativeTables.map((n) => `${n.name}:${n.rowCount}:${n.columns.length}`).join(",");
  return `r=${r?.cnt ?? 0}:${r?.max_upd ? new Date(r.max_upd).getTime() : 0}|t=${t?.cnt ?? 0}:${t?.max_upd ? new Date(t.max_upd).getTime() : 0}|n=${nativeSig}`;
}

export function syncProjectToClickHouse(
  projectId: string,
  options?: { force?: boolean },
): Promise<SyncRunSummary> {
  const existing = activeSyncs.get(projectId);
  if (existing) return existing;
  const promise = runSync(projectId, options?.force !== false).finally(() => activeSyncs.delete(projectId));
  activeSyncs.set(projectId, promise);
  return promise;
}

function detectCanonicalHost(rawRequests: { data: Record<string, unknown> }[]): string {
  const counts = new Map<string, number>();
  for (const row of rawRequests) {
    const raw = typeof row.data.host === "string" ? row.data.host.trim().toLowerCase() : "";
    if (!raw || raw.startsWith("127.0.0.1") || raw.startsWith("localhost")) continue;
    const host = raw.replace(/:\d+$/, "").replace(/^www\./, "");
    if (!host) continue;
    counts.set(host, (counts.get(host) ?? 0) + 1);
  }
  let top = "";
  let topCount = 0;
  for (const [host, count] of counts) {
    if (count > topCount) {
      top = host;
      topCount = count;
    }
  }
  return top;
}

async function runSync(projectId: string, force = true): Promise<SyncRunSummary> {
  const syncId = randomUUID();
  const startedMs = Date.now();
  const startedAt = new Date(startedMs).toISOString().replace("T", " ").replace("Z", "");

  if (!clickhouseConfigured()) {
    throw new Error("ClickHouse is not configured");
  }

  await ensureClickHouseSchema();

  const fingerprintKey = cacheKey("ch", "sync-fp", projectId);
  const fingerprint = await computeProjectDataFingerprint(projectId);
  if (!force) {
    const lastFingerprint = await cacheGet<string>(fingerprintKey);
    if (lastFingerprint && lastFingerprint === fingerprint) {
      const existingRun = await clickhouseQuery<Record<string, unknown>>(
        `SELECT sync_id, started_at, raw_rows, clean_rows, noise_rows, duplicates_removed, issues_fixed
         FROM analytics_sync_runs
         WHERE project_id = {projectId:String} AND status = 'ok'
         ORDER BY started_at DESC LIMIT 1`,
        { projectId },
      ).catch(() => []);
      if (existingRun.length > 0) {
        const last = existingRun[0];
        return {
          projectId,
          syncId: String(last.sync_id || syncId),
          startedAt: String(last.started_at || startedAt),
          durationMs: Date.now() - startedMs,
          status: "skipped",
          rawRows: Number(last.raw_rows ?? 0),
          cleanRows: Number(last.clean_rows ?? 0),
          noiseRows: Number(last.noise_rows ?? 0),
          duplicatesRemoved: Number(last.duplicates_removed ?? 0),
          issuesFixed: Number(last.issues_fixed ?? 0),
          sourceTables: [],
          issueBreakdown: {},
        };
      }
    }
  }

  const [tables, nativeTables] = await Promise.all([
    prisma.tableSchema.findMany({
      where: { projectId },
      include: {
        columns: { select: { name: true, type: true } },
        records: { select: { id: true, data: true, createdAt: true } },
      },
      orderBy: { name: "asc" },
    }),
    listProjectTables(projectId).catch(() => []),
  ]);
  const byName = new Map(tables.map((t) => [t.name, t]));
  const sourceTables: string[] = [];
  const issueTotals: Record<string, number> = {};
  const mergeIssues = (map: Record<string, number>) => {
    for (const [key, value] of Object.entries(map)) {
      issueTotals[key] = (issueTotals[key] ?? 0) + value;
    }
  };

  let rawRows = 0;
  let cleanRows = 0;
  let noiseRows = 0;
  let duplicatesRemoved = 0;
  let issuesFixed = 0;

  const profiles: Record<string, unknown>[] = [];
  const botSessionIds = new Set<string>();
  const botVisitorIds = new Set<string>();

  const rawHttp = (byName.get("http_requests")?.records ?? []).map((r) => ({
    id: r.id,
    createdAt: r.createdAt,
    data: parseRecordData(r.data),
  }));
  const canonicalHost = detectCanonicalHost(rawHttp);

  const countNulls = (rows: Record<string, unknown>[], cols: string[]) => {
    let nulls = 0;
    for (const row of rows) {
      for (const col of cols) {
        const value = row[col];
        if (value === null || value === undefined || (typeof value === "string" && value.trim() === "")) nulls++;
      }
    }
    return nulls;
  };

  try {
    const insertPromises: Promise<void>[] = [];

    // 1. Sessions first (establishes botSessionIds and botVisitorIds for events/visitors)
    let cleanSessions: CleanSession[] = [];
    const sessTable = byName.get("visitor_sessions");
    if (sessTable) {
      sourceTables.push("visitor_sessions");
      const parsed = sessTable.records.map((r) => ({
        id: r.id,
        createdAt: r.createdAt,
        data: parseRecordData(r.data),
      }));
      const transformed = parsed.map((r) =>
        cleanSessionRow(projectId, r.id, r.createdAt, r.data, startedAt, canonicalHost),
      );
      const deduped = dedupByKey(transformed, (row) => row.session_id);
      cleanSessions = deduped.rows;
      for (const s of cleanSessions) {
        if (s.is_bot_session) {
          botSessionIds.add(s.session_id);
          if (s.visitor_id) botVisitorIds.add(s.visitor_id);
        }
      }
      const sessIssues = tallyIssues(cleanSessions);
      const sessNoise = cleanSessions.filter((s) => s.is_bot_session === 1).length;
      const sessClean = cleanSessions.length - sessNoise;
      const sessFixed =
        (sessIssues.self_referral ?? 0) + (sessIssues.duration_outlier ?? 0) + (sessIssues.scroll_clamped ?? 0);
      rawRows += parsed.length;
      cleanRows += sessClean;
      noiseRows += sessNoise;
      duplicatesRemoved += deduped.duplicatesRemoved;
      issuesFixed += sessFixed;
      mergeIssues(sessIssues);
      insertPromises.push(clickhouseInsert("analytics_sessions", cleanSessions as unknown as Record<string, unknown>[]));
      profiles.push({
        project_id: projectId,
        table_name: "visitor_sessions",
        source_type: "catalog",
        synced_at: startedAt,
        raw_rows: parsed.length,
        clean_rows: sessClean,
        noise_rows: sessNoise,
        duplicates_removed: deduped.duplicatesRemoved,
        null_cells: countNulls(
          parsed.map((p) => p.data),
          sessTable.columns.map((c) => c.name),
        ),
        column_count: sessTable.columns.length,
        columns_json: JSON.stringify(sessTable.columns),
      });
    }

    // 2. HTTP Requests
    let cleanRequests: CleanHttpRequest[] = [];
    const reqTable = byName.get("http_requests");
    if (reqTable) {
      sourceTables.push("http_requests");
      const transformed = rawHttp.map((r) => cleanHttpRequestRow(projectId, r.id, r.createdAt, r.data, startedAt));
      const deduped = dedupByKey(transformed, (row) => row.request_id);
      cleanRequests = deduped.rows;
      const reqIssues = tallyIssues(cleanRequests);
      const reqClean = cleanRequests.filter((r) => r.is_clean === 1).length;
      const reqNoise = cleanRequests.length - reqClean;
      const reqFixed =
        (reqIssues.host_normalized ?? 0) + (reqIssues.path_normalized ?? 0) + (reqIssues.self_referral ?? 0);
      rawRows += rawHttp.length;
      cleanRows += reqClean;
      noiseRows += reqNoise;
      duplicatesRemoved += deduped.duplicatesRemoved;
      issuesFixed += reqFixed;
      mergeIssues(reqIssues);
      insertPromises.push(
        clickhouseInsert("analytics_http_requests", cleanRequests as unknown as Record<string, unknown>[]),
      );
      profiles.push({
        project_id: projectId,
        table_name: "http_requests",
        source_type: "catalog",
        synced_at: startedAt,
        raw_rows: rawHttp.length,
        clean_rows: reqClean,
        noise_rows: reqNoise,
        duplicates_removed: deduped.duplicatesRemoved,
        null_cells: countNulls(
          rawHttp.map((p) => p.data),
          reqTable.columns.map((c) => c.name),
        ),
        column_count: reqTable.columns.length,
        columns_json: JSON.stringify(reqTable.columns),
      });
    }

    // 3. Events (with properties_json backfilling!)
    let cleanEvents: CleanEvent[] = [];
    const evTable = byName.get("visitor_events");
    if (evTable) {
      sourceTables.push("visitor_events");
      const parsed = evTable.records.map((r) => ({
        id: r.id,
        createdAt: r.createdAt,
        data: parseRecordData(r.data),
      }));
      const transformed = parsed.map((r) =>
        cleanEventRow(projectId, r.id, r.createdAt, r.data, botSessionIds, startedAt, canonicalHost),
      );
      const deduped = dedupByKey(transformed, (row) => row.event_id);
      cleanEvents = deduped.rows;
      const evIssues = tallyIssues(cleanEvents);
      const evNoise = cleanEvents.filter((e) => e.is_bot_session === 1).length;
      const evClean = cleanEvents.length - evNoise;
      const evFixed =
        (evIssues.section_backfilled ?? 0) +
        (evIssues.target_backfilled ?? 0) +
        (evIssues.coords_backfilled ?? 0) +
        (evIssues.self_referral ?? 0);
      rawRows += parsed.length;
      cleanRows += evClean;
      noiseRows += evNoise;
      duplicatesRemoved += deduped.duplicatesRemoved;
      issuesFixed += evFixed;
      mergeIssues(evIssues);
      insertPromises.push(clickhouseInsert("analytics_events", cleanEvents as unknown as Record<string, unknown>[]));
      profiles.push({
        project_id: projectId,
        table_name: "visitor_events",
        source_type: "catalog",
        synced_at: startedAt,
        raw_rows: parsed.length,
        clean_rows: evClean,
        noise_rows: evNoise,
        duplicates_removed: deduped.duplicatesRemoved,
        null_cells: countNulls(
          parsed.map((p) => p.data),
          evTable.columns.map((c) => c.name),
        ),
        column_count: evTable.columns.length,
        columns_json: JSON.stringify(evTable.columns),
      });
    }

    // 4. Visitors
    let cleanVisitors: CleanVisitor[] = [];
    const visTable = byName.get("visitors");
    if (visTable) {
      sourceTables.push("visitors");
      const parsed = visTable.records.map((r) => ({
        id: r.id,
        createdAt: r.createdAt,
        data: parseRecordData(r.data),
      }));
      const transformed = parsed.map((r) =>
        cleanVisitorRow(projectId, r.id, r.createdAt, r.data, botVisitorIds, startedAt),
      );
      const deduped = dedupByKey(transformed, (row) => row.visitor_id);
      cleanVisitors = deduped.rows;
      const visIssues = tallyIssues(cleanVisitors);
      const visNoise = cleanVisitors.filter((v) => v.is_bot_visitor === 1).length;
      const visClean = cleanVisitors.length - visNoise;
      rawRows += parsed.length;
      cleanRows += visClean;
      noiseRows += visNoise;
      duplicatesRemoved += deduped.duplicatesRemoved;
      mergeIssues(visIssues);
      insertPromises.push(clickhouseInsert("analytics_visitors", cleanVisitors as unknown as Record<string, unknown>[]));
      profiles.push({
        project_id: projectId,
        table_name: "visitors",
        source_type: "catalog",
        synced_at: startedAt,
        raw_rows: parsed.length,
        clean_rows: visClean,
        noise_rows: visNoise,
        duplicates_removed: deduped.duplicatesRemoved,
        null_cells: countNulls(
          parsed.map((p) => p.data),
          visTable.columns.map((c) => c.name),
        ),
        column_count: visTable.columns.length,
        columns_json: JSON.stringify(visTable.columns),
      });
    }

    // 5. Contacts
    let cleanContacts: CleanContact[] = [];
    const contactTable = byName.get("contact_submissions");
    if (contactTable) {
      sourceTables.push("contact_submissions");
      const parsed = contactTable.records.map((r) => ({
        id: r.id,
        createdAt: r.createdAt,
        data: parseRecordData(r.data),
      }));
      const transformed = parsed.map((r) => cleanContactRow(projectId, r.id, r.createdAt, r.data, startedAt));
      const deduped = dedupByKey(transformed, (row) => row.contact_id);
      cleanContacts = deduped.rows;
      rawRows += parsed.length;
      cleanRows += cleanContacts.length;
      duplicatesRemoved += deduped.duplicatesRemoved;
      insertPromises.push(clickhouseInsert("analytics_contacts", cleanContacts as unknown as Record<string, unknown>[]));
      profiles.push({
        project_id: projectId,
        table_name: "contact_submissions",
        source_type: "catalog",
        synced_at: startedAt,
        raw_rows: parsed.length,
        clean_rows: cleanContacts.length,
        noise_rows: 0,
        duplicates_removed: deduped.duplicatesRemoved,
        null_cells: countNulls(
          parsed.map((p) => p.data),
          contactTable.columns.map((c) => c.name),
        ),
        column_count: contactTable.columns.length,
        columns_json: JSON.stringify(contactTable.columns),
      });
    }

    // 6. Profile any remaining catalog tables (generic projects)
    const handled = new Set([
      "http_requests",
      "visitor_sessions",
      "visitor_events",
      "visitors",
      "contact_submissions",
    ]);
    for (const table of tables) {
      if (handled.has(table.name)) continue;
      sourceTables.push(table.name);
      const parsed = table.records.map((r) => parseRecordData(r.data));
      rawRows += parsed.length;
      cleanRows += parsed.length;
      profiles.push({
        project_id: projectId,
        table_name: table.name,
        source_type: "catalog",
        synced_at: startedAt,
        raw_rows: parsed.length,
        clean_rows: parsed.length,
        noise_rows: 0,
        duplicates_removed: 0,
        null_cells: countNulls(
          parsed,
          table.columns.map((c) => c.name),
        ),
        column_count: table.columns.length,
        columns_json: JSON.stringify(table.columns),
      });
    }

    // 7. Profile native PostgreSQL tables
    for (const native of nativeTables) {
      sourceTables.push(`pg:${native.name}`);
      profiles.push({
        project_id: projectId,
        table_name: native.name,
        source_type: "postgresql",
        synced_at: startedAt,
        raw_rows: native.rowCount,
        clean_rows: native.rowCount,
        noise_rows: 0,
        duplicates_removed: 0,
        null_cells: 0,
        column_count: native.columns.length,
        columns_json: JSON.stringify(native.columns.map((c) => ({ name: c.name, type: c.type }))),
      });
    }

    insertPromises.push(clickhouseInsert("analytics_table_profiles", profiles));
    await Promise.all(insertPromises);

    const durationMs = Date.now() - startedMs;
    await clickhouseInsert("analytics_sync_runs", [
      {
        project_id: projectId,
        sync_id: syncId,
        started_at: startedAt,
        duration_ms: durationMs,
        status: "ok",
        raw_rows: rawRows,
        clean_rows: cleanRows,
        noise_rows: noiseRows,
        duplicates_removed: duplicatesRemoved,
        issues_fixed: issuesFixed,
        source_tables_json: JSON.stringify(sourceTables),
        issue_breakdown_json: JSON.stringify(issueTotals),
        error_message: "",
      },
    ]);

    await Promise.all([
      cacheSet(fingerprintKey, fingerprint, SYNC_FINGERPRINT_TTL_MS),
      bumpCacheVersion(analyticsCacheVersion(projectId)),
    ]);

    return {
      projectId,
      syncId,
      startedAt,
      durationMs,
      status: "ok",
      rawRows,
      cleanRows,
      noiseRows,
      duplicatesRemoved,
      issuesFixed,
      sourceTables,
      issueBreakdown: issueTotals,
    };
  } catch (error) {
    const durationMs = Date.now() - startedMs;
    const message = error instanceof Error ? error.message.slice(0, 400) : "Unknown sync error";
    await clickhouseInsert("analytics_sync_runs", [
      {
        project_id: projectId,
        sync_id: syncId,
        started_at: startedAt,
        duration_ms: durationMs,
        status: "error",
        raw_rows: rawRows,
        clean_rows: cleanRows,
        noise_rows: noiseRows,
        duplicates_removed: duplicatesRemoved,
        issues_fixed: issuesFixed,
        source_tables_json: JSON.stringify(sourceTables),
        issue_breakdown_json: JSON.stringify(issueTotals),
        error_message: message,
      },
    ]).catch(() => {});
    throw error;
  }
}

export async function syncAllActiveProjects(): Promise<void> {
  if (!clickhouseConfigured()) return;
  const projects = await prisma.project.findMany({
    where: {
      status: "active",
      tables: { some: { records: { some: {} } } },
    },
    select: { id: true },
  });
  for (const project of projects) {
    await syncProjectToClickHouse(project.id, { force: false }).catch((err) => {
      console.error("ClickHouse sync failed for project", project.id, err instanceof Error ? err.message : "");
    });
  }
}

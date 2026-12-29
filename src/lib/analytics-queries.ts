import { analyticsCacheVersion, cacheKey, cacheRemember, cacheVersion } from "./cache";
import { clickhouseConfigured, clickhouseQuery, ensureClickHouseSchema } from "./clickhouse";
import { syncProjectToClickHouse } from "./analytics-sync";

export type AnalyticsMode = "clean" | "all" | "noise";
export type AnalyticsRange = "24h" | "7d" | "30d" | "all";
export type AnalyticsSection =
  | "meta"
  | "overview"
  | "audience"
  | "behavior"
  | "performance"
  | "security"
  | "hygiene"
  | "live"
  | "journeys"
  | "session"
  | "contacts"
  | "all";
export type DashboardSectionKey = "overview" | "audience" | "behavior" | "performance" | "security" | "hygiene";
export type ExportDataset = "requests" | "sessions" | "events" | "visitors" | "contacts";

export interface NamedCount {
  label: string;
  count: number;
  extra?: number;
  code?: string;
}

export interface LiveFeedItem {
  kind: "request" | "event" | "attack";
  at: string;
  title: string;
  detail: string;
  country: string;
  countryCode: string;
  statusCode?: number;
}

export interface LivePulsePayload {
  activeVisitors15m: number;
  cleanRequests15m: number;
  blockedAttacks15m: number;
  feed: LiveFeedItem[];
}

export interface FunnelStep {
  id: string;
  count: number;
  conversionPct: number;
  dropoffPct: number;
}

export interface SessionSummaryItem {
  sessionId: string;
  visitorId: string;
  startedAt: string;
  durationSec: number;
  pageViews: number;
  totalClicks: number;
  maxScrollPct: number;
  entryPath: string;
  exitPath: string;
  country: string;
  countryCode: string;
  city: string;
  deviceType: string;
  browserName: string;
  osName: string;
  referrerHost: string;
  isEngagedReader: boolean;
  hasHiringIntent: boolean;
  isBotSession: boolean;
}

export interface DashboardJourneys {
  funnel: FunnelStep[];
  sessions: SessionSummaryItem[];
}

export interface SessionTimelineEvent {
  eventId: string;
  occurredAt: string;
  eventName: string;
  path: string;
  section: string;
  target: string;
  metricName: string;
  metricValue: number | null;
  percent: number | null;
  durationMs: number | null;
}

export interface SessionTimelinePayload {
  session: SessionSummaryItem | null;
  events: SessionTimelineEvent[];
}

export interface ContactLeadItem {
  contactId: string;
  receivedAt: string;
  name: string;
  emailMasked: string;
  country: string;
  city: string;
  locale: string;
  pageUrl: string;
  messagePreview: string;
  matchedSession?: {
    sessionId: string;
    durationSec: number;
    maxScrollPct: number;
    deviceType: string;
    browserName: string;
    hasHiringIntent: boolean;
    isEngagedReader: boolean;
    referrerHost: string;
  } | null;
}

export interface DashboardContacts {
  total: number;
  hiringCount: number;
  leads: ContactLeadItem[];
}

export interface SyncRunItem {
  syncId: string;
  startedAt: string;
  durationMs: number;
  status: string;
  rawRows: number;
  cleanRows: number;
  noiseRows: number;
  duplicatesRemoved: number;
  issuesFixed: number;
  sourceTables: string[];
  issueBreakdown: Record<string, number>;
  errorMessage: string;
}

export interface TableProfileItem {
  tableName: string;
  sourceType: string;
  rawRows: number;
  cleanRows: number;
  noiseRows: number;
  duplicatesRemoved: number;
  nullCells: number;
  columnCount: number;
  columns: { name: string; type: string }[];
  syncedAt: string;
}

export interface WebVitalStat {
  metric: string;
  count: number;
  avg: number;
  p50: number;
  p75: number;
  p95: number;
  min: number;
  max: number;
  good: number;
  needsImprovement: number;
  poor: number;
  rating: "good" | "needs_improvement" | "poor";
}

export interface DashboardMeta {
  configured: boolean;
  hasWebAnalytics: boolean;
  lastSync: SyncRunItem | null;
  syncHistory: SyncRunItem[];
  tableProfiles: TableProfileItem[];
}

export interface DashboardOverview {
  rawRequests: number;
  cleanRequests: number;
  noiseRequests: number;
  noisePct: number;
  displayedRequests: number;
  status2xx: number;
  status404: number;
  status5xx: number;
  uniqueIps: number;
  totalBytesOut: number;
  sessionsTotal: number;
  sessionsClean: number;
  sessionsBot: number;
  engagedReaders: number;
  hiringIntent: number;
  avgDurationSec: number;
  avgScrollPct: number;
  totalClicks: number;
  visitorsTotal: number;
  returningVisitors: number;
  returningRatePct: number;
  eventsTotal: number;
  contactsTotal: number;
  dailyTrend: {
    day: string;
    humanRequests: number;
    noiseRequests: number;
    sessions: number;
    events: number;
  }[];
  deltas?: {
    displayedRequests: number | null;
    sessionsClean: number | null;
    engagedReaders: number | null;
    eventsTotal: number | null;
    noiseRequests: number | null;
  };
  topCleanPages: NamedCount[];
  topCountries: NamedCount[];
}

export interface DashboardAudience {
  countries: NamedCount[];
  cities: NamedCount[];
  locales: NamedCount[];
  devices: NamedCount[];
  browsers: NamedCount[];
  operatingSystems: NamedCount[];
  screens: NamedCount[];
  referrers: NamedCount[];
  utmSources: NamedCount[];
  networkTypes: NamedCount[];
  hardwareSummary: {
    avgCpuCores: number;
    avgRamGb: number;
    avgRttMs: number;
    avgDownlinkMbps: number;
    highTechCount: number;
    touchCount: number;
    hdrCount: number;
    darkModeCount: number;
    lightModeCount: number;
    reducedMotionCount: number;
  };
  visitorLoyalty: { newVisitors: number; returningVisitors: number };
}

export interface DashboardBehavior {
  eventBreakdown: NamedCount[];
  topSections: NamedCount[];
  topProjectsOpened: NamedCount[];
  topCertificates: NamedCount[];
  scrollHistogram: NamedCount[];
  clickHeatmap: { x: number; y: number; count: number; section: string }[];
  languageSwitches: NamedCount[];
  themeToggles: number;
  tabHiddenCount: number;
  idleCount: number;
}

export interface DashboardPerformance {
  vitals: WebVitalStat[];
}

export interface DashboardSecurity {
  trafficClasses: NamedCount[];
  topAttackPaths: NamedCount[];
  portProbes: NamedCount[];
  topNoiseCountries: NamedCount[];
  topAsns: NamedCount[];
  statusCodes: NamedCount[];
  tlsProtocols: NamedCount[];
  httpVersions: NamedCount[];
  flags: {
    hosting: number;
    vpnOrProxy: number;
    tor: number;
    webdriver: number;
    botRisk: number;
    localTest: number;
    nonStandardPort: number;
  };
}

export interface DashboardHygiene {
  rawTotal: number;
  cleanTotal: number;
  noiseTotal: number;
  duplicatesRemoved: number;
  issuesFixed: number;
  issues: NamedCount[];
}

export interface DashboardPayload extends DashboardMeta {
  mode: AnalyticsMode;
  range: AnalyticsRange;
  overview: DashboardOverview;
  audience: DashboardAudience;
  behavior: DashboardBehavior;
  performance: DashboardPerformance;
  security: DashboardSecurity;
  hygiene: DashboardHygiene;
}

export type DashboardSectionDataMap = {
  overview: DashboardOverview;
  audience: DashboardAudience;
  behavior: DashboardBehavior;
  performance: DashboardPerformance;
  security: DashboardSecurity;
  hygiene: DashboardHygiene;
};

export interface DashboardSectionPayload<K extends DashboardSectionKey = DashboardSectionKey> {
  section: K;
  mode: AnalyticsMode;
  range: AnalyticsRange;
  meta?: DashboardMeta;
  data: DashboardSectionDataMap[K] | null;
}

const ANALYTICS_CACHE_TTL_MS = 5 * 60_000;
const WEB_ANALYTICS_TABLES = new Set([
  "http_requests",
  "visitor_sessions",
  "visitor_events",
  "visitors",
  "contact_submissions",
]);

function rangeClause(column: string, range: AnalyticsRange): string {
  switch (range) {
    case "24h":
      return `AND ${column} >= now64(3) - INTERVAL 24 HOUR`;
    case "7d":
      return `AND ${column} >= now64(3) - INTERVAL 7 DAY`;
    case "30d":
      return `AND ${column} >= now64(3) - INTERVAL 30 DAY`;
    default:
      return "";
  }
}

function reqModeClause(mode: AnalyticsMode): string {
  if (mode === "clean") return "AND is_clean = 1";
  if (mode === "noise") return "AND is_bot_or_noise = 1";
  return "";
}

function sessModeClause(mode: AnalyticsMode): string {
  if (mode === "clean") return "AND is_bot_session = 0";
  if (mode === "noise") return "AND is_bot_session = 1";
  return "";
}

function visModeClause(mode: AnalyticsMode): string {
  if (mode === "clean") return "AND is_bot_visitor = 0";
  if (mode === "noise") return "AND is_bot_visitor = 1";
  return "";
}

const VITAL_THRESHOLDS: Record<string, [number, number]> = {
  TTFB: [800, 1800],
  FCP: [1800, 3000],
  LCP: [2500, 4000],
  CLS: [0.1, 0.25],
  INP: [200, 500],
};

function rateVital(metric: string, p75: number): "good" | "needs_improvement" | "poor" {
  const [goodMax, poorMin] = VITAL_THRESHOLDS[metric] ?? [1000, 2500];
  if (p75 <= goodMax) return "good";
  if (p75 <= poorMin) return "needs_improvement";
  return "poor";
}

function parseSyncRow(row: Record<string, unknown>): SyncRunItem {
  let sourceTables: string[] = [];
  let issueBreakdown: Record<string, number> = {};
  try {
    sourceTables = JSON.parse(String(row.source_tables_json || "[]"));
  } catch {
    sourceTables = [];
  }
  try {
    issueBreakdown = JSON.parse(String(row.issue_breakdown_json || "{}"));
  } catch {
    issueBreakdown = {};
  }
  return {
    syncId: String(row.sync_id || ""),
    startedAt: String(row.started_at || ""),
    durationMs: Number(row.duration_ms || 0),
    status: String(row.status || "ok"),
    rawRows: Number(row.raw_rows || 0),
    cleanRows: Number(row.clean_rows || 0),
    noiseRows: Number(row.noise_rows || 0),
    duplicatesRemoved: Number(row.duplicates_removed || 0),
    issuesFixed: Number(row.issues_fixed || 0),
    sourceTables,
    issueBreakdown,
    errorMessage: String(row.error_message || ""),
  };
}

function toNamed(rows: Record<string, unknown>[]): NamedCount[] {
  return rows.map((r) => ({
    label: String(r.label ?? "Unknown"),
    count: Number(r.count ?? 0),
    ...(r.extra !== undefined && r.extra !== null ? { extra: Number(r.extra) } : {}),
  }));
}

function prevRangeClause(column: string, range: AnalyticsRange): string | null {
  switch (range) {
    case "24h":
      return `AND ${column} >= now64(3) - INTERVAL 48 HOUR AND ${column} < now64(3) - INTERVAL 24 HOUR`;
    case "7d":
      return `AND ${column} >= now64(3) - INTERVAL 14 DAY AND ${column} < now64(3) - INTERVAL 7 DAY`;
    case "30d":
      return `AND ${column} >= now64(3) - INTERVAL 60 DAY AND ${column} < now64(3) - INTERVAL 30 DAY`;
    default:
      return null;
  }
}

function calcDeltaPct(current: number, previous: number): number | null {
  if (previous <= 0) return current > 0 ? 100 : null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

function groupByKind(rows: Record<string, unknown>[]): Map<string, NamedCount[]> {
  const map = new Map<string, NamedCount[]>();
  for (const r of rows) {
    const k = String(r.k ?? "");
    let list = map.get(k);
    if (!list) {
      list = [];
      map.set(k, list);
    }
    const item: NamedCount = {
      label: String(r.label ?? "Unknown"),
      count: Number(r.count ?? 0),
    };
    if (r.extra !== undefined && r.extra !== null && Number(r.extra) > 0) {
      item.extra = Number(r.extra);
    }
    if (typeof r.code === "string" && r.code.trim()) {
      item.code = r.code.trim().toUpperCase();
    }
    list.push(item);
  }
  return map;
}

export async function getDashboardMeta(projectId: string, autoSync = true): Promise<DashboardMeta> {
  if (!clickhouseConfigured()) {
    return { configured: false, hasWebAnalytics: false, lastSync: null, syncHistory: [], tableProfiles: [] };
  }

  const version = await cacheVersion(analyticsCacheVersion(projectId));
  const key = cacheKey("ch", "meta", version, projectId);

  const meta = await cacheRemember<DashboardMeta>(key, ANALYTICS_CACHE_TTL_MS, async () => {
    await ensureClickHouseSchema();
    const params = { projectId };
    let [syncRows, profileRows] = await Promise.all([
      clickhouseQuery<Record<string, unknown>>(
        `SELECT * FROM analytics_sync_runs WHERE project_id = {projectId:String} ORDER BY started_at DESC LIMIT 10`,
        params,
      ),
      clickhouseQuery<Record<string, unknown>>(
        `SELECT * FROM analytics_table_profiles FINAL WHERE project_id = {projectId:String} ORDER BY raw_rows DESC, table_name ASC`,
        params,
      ),
    ]);

    if (!syncRows.length && autoSync) {
      await syncProjectToClickHouse(projectId, { force: true });
      [syncRows, profileRows] = await Promise.all([
        clickhouseQuery<Record<string, unknown>>(
          `SELECT * FROM analytics_sync_runs WHERE project_id = {projectId:String} ORDER BY started_at DESC LIMIT 10`,
          params,
        ),
        clickhouseQuery<Record<string, unknown>>(
          `SELECT * FROM analytics_table_profiles FINAL WHERE project_id = {projectId:String} ORDER BY raw_rows DESC, table_name ASC`,
          params,
        ),
      ]);
    }

    const syncHistory = syncRows.map(parseSyncRow);
    const lastSync = syncHistory[0] ?? null;
    const tableProfiles: TableProfileItem[] = profileRows.map((r) => {
      let columns: { name: string; type: string }[] = [];
      try {
        columns = JSON.parse(String(r.columns_json || "[]"));
      } catch {
        columns = [];
      }
      return {
        tableName: String(r.table_name || ""),
        sourceType: String(r.source_type || "catalog"),
        rawRows: Number(r.raw_rows || 0),
        cleanRows: Number(r.clean_rows || 0),
        noiseRows: Number(r.noise_rows || 0),
        duplicatesRemoved: Number(r.duplicates_removed || 0),
        nullCells: Number(r.null_cells || 0),
        columnCount: Number(r.column_count || 0),
        columns,
        syncedAt: String(r.synced_at || ""),
      };
    });

    const hasWebAnalytics = tableProfiles.some((t) => WEB_ANALYTICS_TABLES.has(t.tableName) && t.rawRows > 0);
    return {
      configured: true,
      hasWebAnalytics,
      lastSync,
      syncHistory,
      tableProfiles,
    };
  });

  return meta;
}

async function queryOverview(
  projectId: string,
  version: number,
  mode: AnalyticsMode,
  range: AnalyticsRange,
): Promise<DashboardOverview> {
  const key = cacheKey("ch", "overview", version, projectId, mode, range);
  return cacheRemember(key, ANALYTICS_CACHE_TTL_MS, async () => {
    await ensureClickHouseSchema();
    const params = { projectId };
    const reqRange = rangeClause("received_at", range);
    const sessRange = rangeClause("started_at", range);
    const evRange = rangeClause("occurred_at", range);
    const reqMode = reqModeClause(mode);
    const sessMode = sessModeClause(mode);
    const visMode = visModeClause(mode);

    const reqPrevRange = prevRangeClause("received_at", range);
    const sessPrevRange = prevRangeClause("started_at", range);
    const evPrevRange = prevRangeClause("occurred_at", range);

    const [reqKpiRows, sessKpiRows, scalarCountsRows, dailyRows, topListsRows, prevPeriodRows] = await Promise.all([
      clickhouseQuery<Record<string, unknown>>(
        `SELECT
          count() AS raw_requests,
          countIf(is_clean = 1) AS clean_requests,
          countIf(is_bot_or_noise = 1) AS noise_requests,
          countIf(1 = 1 ${reqMode}) AS displayed_requests,
          countIf(status_class = '2xx' ${reqMode}) AS status_2xx,
          countIf(status_code = 404 ${reqMode}) AS status_404,
          countIf(status_class = '5xx' ${reqMode}) AS status_5xx,
          uniqExactIf(ip_hash, ip_hash != '' ${reqMode}) AS unique_ips,
          sumIf(response_bytes, 1 = 1 ${reqMode}) AS total_bytes_out
         FROM analytics_http_requests FINAL
         WHERE project_id = {projectId:String} ${reqRange}`,
        params,
      ),
      clickhouseQuery<Record<string, unknown>>(
        `SELECT
          count() AS total,
          countIf(is_bot_session = 0) AS clean_count,
          countIf(is_bot_session = 1) AS bot_count,
          countIf(is_engaged_reader = 1 ${sessMode}) AS engaged,
          countIf(has_hiring_intent = 1 ${sessMode}) AS hiring,
          avgIf(duration_clean_ms, duration_clean_ms > 0 ${sessMode}) AS avg_dur_ms,
          avgIf(max_scroll_pct, 1 = 1 ${sessMode}) AS avg_scroll,
          sumIf(total_clicks, 1 = 1 ${sessMode}) AS total_clicks
         FROM analytics_sessions FINAL
         WHERE project_id = {projectId:String} ${sessRange}`,
        params,
      ),
      clickhouseQuery<Record<string, unknown>>(
        `SELECT 'vis' AS k, countIf(1 = 1 ${visMode}) AS c1, countIf(is_returning = 1 ${visMode}) AS c2
         FROM analytics_visitors FINAL WHERE project_id = {projectId:String}
         UNION ALL
         SELECT 'ev' AS k, count() AS c1, toUInt64(0) AS c2
         FROM analytics_events FINAL WHERE project_id = {projectId:String} ${evRange} ${sessMode}
         UNION ALL
         SELECT 'contact' AS k, count() AS c1, toUInt64(0) AS c2
         FROM analytics_contacts FINAL WHERE project_id = {projectId:String}`,
        params,
      ),
      clickhouseQuery<Record<string, unknown>>(
        `SELECT 'req' AS k, toString(toDate(received_at)) AS day, countIf(is_clean = 1) AS c1, countIf(is_bot_or_noise = 1) AS c2
         FROM analytics_http_requests FINAL
         WHERE project_id = {projectId:String} ${reqRange}
         GROUP BY day
         UNION ALL
         SELECT 'sess' AS k, toString(toDate(started_at)) AS day, count() AS c1, toUInt64(0) AS c2
         FROM analytics_sessions FINAL
         WHERE project_id = {projectId:String} ${sessRange} ${sessMode}
         GROUP BY day
         UNION ALL
         SELECT 'ev' AS k, toString(toDate(occurred_at)) AS day, count() AS c1, toUInt64(0) AS c2
         FROM analytics_events FINAL
         WHERE project_id = {projectId:String} ${evRange} ${sessMode}
         GROUP BY day`,
        params,
      ),
      clickhouseQuery<Record<string, unknown>>(
        `SELECT * FROM (
           SELECT 'pages' AS k, path_clean AS label, count() AS count, toUInt64(0) AS extra, '' AS code
           FROM analytics_http_requests FINAL
           WHERE project_id = {projectId:String} ${reqRange} AND traffic_class = 'human_candidate'
           GROUP BY label ORDER BY count DESC LIMIT 12
         )
         UNION ALL
         SELECT * FROM (
           SELECT 'countries' AS k, country AS label, count() AS count, uniqExact(ip_hash) AS extra, any(country_code) AS code
           FROM analytics_sessions FINAL
           WHERE project_id = {projectId:String} ${sessRange} ${sessMode}
           GROUP BY label ORDER BY count DESC LIMIT 12
         )`,
        params,
      ),
      reqPrevRange && sessPrevRange && evPrevRange
        ? clickhouseQuery<Record<string, unknown>>(
            `SELECT 'req' AS k, countIf(1 = 1 ${reqMode}) AS c1, countIf(is_bot_or_noise = 1) AS c2
             FROM analytics_http_requests FINAL WHERE project_id = {projectId:String} ${reqPrevRange}
             UNION ALL
             SELECT 'sess' AS k, countIf(is_bot_session = 0) AS c1, countIf(is_engaged_reader = 1 ${sessMode}) AS c2
             FROM analytics_sessions FINAL WHERE project_id = {projectId:String} ${sessPrevRange}
             UNION ALL
             SELECT 'ev' AS k, count() AS c1, toUInt64(0) AS c2
             FROM analytics_events FINAL WHERE project_id = {projectId:String} ${evPrevRange} ${sessMode}`,
            params,
          )
        : Promise.resolve<Record<string, unknown>[]>([]),
    ]);

    const reqKpi = reqKpiRows[0] ?? {};
    const sessKpi = sessKpiRows[0] ?? {};
    const scalars = new Map(scalarCountsRows.map((r) => [String(r.k), r]));
    const visRow = scalars.get("vis");
    const evRow = scalars.get("ev");
    const contactRow = scalars.get("contact");

    const rawRequests = Number(reqKpi.raw_requests ?? 0);
    const cleanRequests = Number(reqKpi.clean_requests ?? 0);
    const noiseRequests = Number(reqKpi.noise_requests ?? 0);
    const visitorsTotal = Number(visRow?.c1 ?? 0);
    const returningVisitors = Number(visRow?.c2 ?? 0);

    const dayMap = new Map<
      string,
      { day: string; humanRequests: number; noiseRequests: number; sessions: number; events: number }
    >();
    const ensureDay = (day: string) => {
      let entry = dayMap.get(day);
      if (!entry) {
        entry = { day, humanRequests: 0, noiseRequests: 0, sessions: 0, events: 0 };
        dayMap.set(day, entry);
      }
      return entry;
    };
    for (const r of dailyRows) {
      const d = ensureDay(String(r.day));
      const kind = String(r.k);
      if (kind === "req") {
        d.humanRequests = Number(r.c1 ?? 0);
        d.noiseRequests = Number(r.c2 ?? 0);
      } else if (kind === "sess") {
        d.sessions = Number(r.c1 ?? 0);
      } else if (kind === "ev") {
        d.events = Number(r.c1 ?? 0);
      }
    }

    const lists = groupByKind(topListsRows);
    const sortedTrend = [...dayMap.values()].sort((a, b) => a.day.localeCompare(b.day));
    const displayedRequests = Number(reqKpi.displayed_requests ?? 0);
    const sessionsClean = Number(sessKpi.clean_count ?? 0);
    const engagedReaders = Number(sessKpi.engaged ?? 0);
    const eventsTotal = Number(evRow?.c1 ?? 0);

    let deltas: DashboardOverview["deltas"];
    if (prevPeriodRows.length) {
      const prevMap = new Map(prevPeriodRows.map((r) => [String(r.k), r]));
      deltas = {
        displayedRequests: calcDeltaPct(displayedRequests, Number(prevMap.get("req")?.c1 ?? 0)),
        noiseRequests: calcDeltaPct(noiseRequests, Number(prevMap.get("req")?.c2 ?? 0)),
        sessionsClean: calcDeltaPct(sessionsClean, Number(prevMap.get("sess")?.c1 ?? 0)),
        engagedReaders: calcDeltaPct(engagedReaders, Number(prevMap.get("sess")?.c2 ?? 0)),
        eventsTotal: calcDeltaPct(eventsTotal, Number(prevMap.get("ev")?.c1 ?? 0)),
      };
    } else if (sortedTrend.length >= 4) {
      // For "all" range, compare second half of the observed timeline against first half.
      const half = Math.floor(sortedTrend.length / 2);
      const first = sortedTrend.slice(0, half);
      const second = sortedTrend.slice(half);
      const sum = <T extends keyof (typeof sortedTrend)[number]>(arr: typeof sortedTrend, k: T) =>
        arr.reduce((acc, d) => acc + Number(d[k]), 0);
      const reqKey = mode === "noise" ? "noiseRequests" : "humanRequests";
      deltas = {
        displayedRequests: calcDeltaPct(sum(second, reqKey), sum(first, reqKey)),
        noiseRequests: calcDeltaPct(sum(second, "noiseRequests"), sum(first, "noiseRequests")),
        sessionsClean: calcDeltaPct(sum(second, "sessions"), sum(first, "sessions")),
        engagedReaders: null,
        eventsTotal: calcDeltaPct(sum(second, "events"), sum(first, "events")),
      };
    }

    return {
      rawRequests,
      cleanRequests,
      noiseRequests,
      noisePct: rawRequests > 0 ? Math.round((noiseRequests / rawRequests) * 1000) / 10 : 0,
      displayedRequests,
      status2xx: Number(reqKpi.status_2xx ?? 0),
      status404: Number(reqKpi.status_404 ?? 0),
      status5xx: Number(reqKpi.status_5xx ?? 0),
      uniqueIps: Number(reqKpi.unique_ips ?? 0),
      totalBytesOut: Number(reqKpi.total_bytes_out ?? 0),
      sessionsTotal: Number(sessKpi.total ?? 0),
      sessionsClean,
      sessionsBot: Number(sessKpi.bot_count ?? 0),
      engagedReaders,
      hiringIntent: Number(sessKpi.hiring ?? 0),
      avgDurationSec: Math.round(Number(sessKpi.avg_dur_ms ?? 0) / 1000),
      avgScrollPct: Math.round(Number(sessKpi.avg_scroll ?? 0)),
      totalClicks: Number(sessKpi.total_clicks ?? 0),
      visitorsTotal,
      returningVisitors,
      returningRatePct: visitorsTotal > 0 ? Math.round((returningVisitors / visitorsTotal) * 1000) / 10 : 0,
      eventsTotal,
      contactsTotal: Number(contactRow?.c1 ?? 0),
      dailyTrend: sortedTrend,
      deltas,
      topCleanPages: lists.get("pages") ?? [],
      topCountries: lists.get("countries") ?? [],
    };
  });
}

async function queryAudience(
  projectId: string,
  version: number,
  mode: AnalyticsMode,
  range: AnalyticsRange,
): Promise<DashboardAudience> {
  const key = cacheKey("ch", "audience", version, projectId, mode, range);
  return cacheRemember(key, ANALYTICS_CACHE_TTL_MS, async () => {
    await ensureClickHouseSchema();
    const params = { projectId };
    const sessRange = rangeClause("started_at", range);
    const sessMode = sessModeClause(mode);
    const visMode = visModeClause(mode);
    const sessWhere = `WHERE project_id = {projectId:String} ${sessRange} ${sessMode}`;

    const [breakdownRows, hardwareRows, visRows] = await Promise.all([
      clickhouseQuery<Record<string, unknown>>(
        `SELECT * FROM (
           SELECT 'countries' AS k, country AS label, count() AS count, uniqExact(ip_hash) AS extra, any(country_code) AS code
           FROM analytics_sessions FINAL ${sessWhere} GROUP BY label ORDER BY count DESC LIMIT 30
         )
         UNION ALL
         SELECT * FROM (
           SELECT 'cities' AS k, concat(city, ' · ', country) AS label, count() AS count, toUInt64(0) AS extra, '' AS code
           FROM analytics_sessions FINAL ${sessWhere} AND city != 'Unknown' GROUP BY label ORDER BY count DESC LIMIT 12
         )
         UNION ALL
         SELECT * FROM (
           SELECT 'locales' AS k, locale AS label, count() AS count, toUInt64(0) AS extra, '' AS code
           FROM analytics_sessions FINAL ${sessWhere} GROUP BY label ORDER BY count DESC LIMIT 10
         )
         UNION ALL
         SELECT * FROM (
           SELECT 'devices' AS k, device_type AS label, count() AS count, toUInt64(0) AS extra, '' AS code
           FROM analytics_sessions FINAL ${sessWhere} GROUP BY label ORDER BY count DESC LIMIT 8
         )
         UNION ALL
         SELECT * FROM (
           SELECT 'browsers' AS k, browser_name AS label, count() AS count, toUInt64(0) AS extra, '' AS code
           FROM analytics_sessions FINAL ${sessWhere} GROUP BY label ORDER BY count DESC LIMIT 8
         )
         UNION ALL
         SELECT * FROM (
           SELECT 'os' AS k, os_name AS label, count() AS count, toUInt64(0) AS extra, '' AS code
           FROM analytics_sessions FINAL ${sessWhere} GROUP BY label ORDER BY count DESC LIMIT 8
         )
         UNION ALL
         SELECT * FROM (
           SELECT 'screens' AS k, concat(toString(screen_w), '×', toString(screen_h)) AS label, count() AS count, toUInt64(0) AS extra, '' AS code
           FROM analytics_sessions FINAL ${sessWhere} AND screen_w > 0 GROUP BY label ORDER BY count DESC LIMIT 8
         )
         UNION ALL
         SELECT * FROM (
           SELECT 'referrers' AS k, referrer_host AS label, count() AS count, toUInt64(0) AS extra, '' AS code
           FROM analytics_sessions FINAL ${sessWhere} GROUP BY label ORDER BY count DESC LIMIT 10
         )
         UNION ALL
         SELECT * FROM (
           SELECT 'utm' AS k, utm_source AS label, count() AS count, toUInt64(0) AS extra, '' AS code
           FROM analytics_sessions FINAL ${sessWhere} AND utm_source != 'none' GROUP BY label ORDER BY count DESC LIMIT 8
         )
         UNION ALL
         SELECT * FROM (
           SELECT 'network' AS k, effective_type AS label, count() AS count, toUInt64(0) AS extra, '' AS code
           FROM analytics_sessions FINAL ${sessWhere} AND effective_type != 'unknown' GROUP BY label ORDER BY count DESC LIMIT 8
         )`,
        params,
      ),
      clickhouseQuery<Record<string, unknown>>(
        `SELECT
          avgIf(cpu_cores, cpu_cores > 0) AS avg_cpu,
          avgIf(ram_gb, ram_gb > 0) AS avg_ram,
          avgIf(rtt_ms, rtt_ms > 0) AS avg_rtt,
          avgIf(downlink_mbps, downlink_mbps > 0) AS avg_downlink,
          countIf(is_high_tech = 1) AS high_tech,
          countIf(touch_support = 1) AS touch,
          countIf(hdr_support = 1) AS hdr,
          countIf(color_scheme = 'dark') AS dark_mode,
          countIf(color_scheme = 'light') AS light_mode,
          countIf(reduced_motion = 1) AS reduced_motion
         FROM analytics_sessions FINAL
         ${sessWhere}`,
        params,
      ),
      clickhouseQuery<Record<string, unknown>>(
        `SELECT
          countIf(1 = 1 ${visMode}) AS total,
          countIf(is_returning = 1 ${visMode}) AS returning_count
         FROM analytics_visitors FINAL
         WHERE project_id = {projectId:String}`,
        params,
      ),
    ]);

    const lists = groupByKind(breakdownRows);
    const hw = hardwareRows[0] ?? {};
    const vis = visRows[0] ?? {};
    const visitorsTotal = Number(vis.total ?? 0);
    const returningVisitors = Number(vis.returning_count ?? 0);

    return {
      countries: lists.get("countries") ?? [],
      cities: lists.get("cities") ?? [],
      locales: lists.get("locales") ?? [],
      devices: lists.get("devices") ?? [],
      browsers: lists.get("browsers") ?? [],
      operatingSystems: lists.get("os") ?? [],
      screens: lists.get("screens") ?? [],
      referrers: lists.get("referrers") ?? [],
      utmSources: lists.get("utm") ?? [],
      networkTypes: lists.get("network") ?? [],
      hardwareSummary: {
        avgCpuCores: Math.round(Number(hw.avg_cpu ?? 0) * 10) / 10,
        avgRamGb: Math.round(Number(hw.avg_ram ?? 0) * 10) / 10,
        avgRttMs: Math.round(Number(hw.avg_rtt ?? 0)),
        avgDownlinkMbps: Math.round(Number(hw.avg_downlink ?? 0) * 10) / 10,
        highTechCount: Number(hw.high_tech ?? 0),
        touchCount: Number(hw.touch ?? 0),
        hdrCount: Number(hw.hdr ?? 0),
        darkModeCount: Number(hw.dark_mode ?? 0),
        lightModeCount: Number(hw.light_mode ?? 0),
        reducedMotionCount: Number(hw.reduced_motion ?? 0),
      },
      visitorLoyalty: {
        newVisitors: Math.max(0, visitorsTotal - returningVisitors),
        returningVisitors,
      },
    };
  });
}

async function queryBehavior(
  projectId: string,
  version: number,
  mode: AnalyticsMode,
  range: AnalyticsRange,
): Promise<DashboardBehavior> {
  const key = cacheKey("ch", "behavior", version, projectId, mode, range);
  return cacheRemember(key, ANALYTICS_CACHE_TTL_MS, async () => {
    await ensureClickHouseSchema();
    const params = { projectId };
    const sessRange = rangeClause("started_at", range);
    const evRange = rangeClause("occurred_at", range);
    const sessMode = sessModeClause(mode);
    const evWhere = `WHERE project_id = {projectId:String} ${evRange} ${sessMode}`;

    const [breakdownRows, miscEvRows, scrollHistRows, heatmapRows] = await Promise.all([
      clickhouseQuery<Record<string, unknown>>(
        `SELECT * FROM (
           SELECT 'events' AS k, event_name AS label, count() AS count
           FROM analytics_events FINAL ${evWhere} GROUP BY label ORDER BY count DESC LIMIT 20
         )
         UNION ALL
         SELECT * FROM (
           SELECT 'sections' AS k, section_resolved AS label, count() AS count
           FROM analytics_events FINAL ${evWhere} AND event_name = 'section_view' AND section_resolved != ''
           GROUP BY label ORDER BY count DESC LIMIT 12
         )
         UNION ALL
         SELECT * FROM (
           SELECT 'projects' AS k, target_resolved AS label, count() AS count
           FROM analytics_events FINAL ${evWhere} AND event_name = 'project_open' AND target_resolved != ''
           GROUP BY label ORDER BY count DESC LIMIT 10
         )
         UNION ALL
         SELECT * FROM (
           SELECT 'certs' AS k, target_resolved AS label, count() AS count
           FROM analytics_events FINAL ${evWhere} AND event_name IN ('certificate_verify', 'certificate_filter', 'certificates_expand') AND target_resolved != ''
           GROUP BY label ORDER BY count DESC LIMIT 10
         )
         UNION ALL
         SELECT * FROM (
           SELECT 'lang' AS k, target_resolved AS label, count() AS count
           FROM analytics_events FINAL ${evWhere} AND event_name = 'language_switch' AND target_resolved != ''
           GROUP BY label ORDER BY count DESC LIMIT 6
         )`,
        params,
      ),
      clickhouseQuery<Record<string, unknown>>(
        `SELECT
          countIf(event_name = 'theme_toggle') AS theme_toggles,
          countIf(event_name = 'tab_hidden') AS tab_hidden,
          countIf(event_name = 'idle') AS idle_count
         FROM analytics_events FINAL
         ${evWhere}`,
        params,
      ),
      clickhouseQuery<Record<string, unknown>>(
        `SELECT
          multiIf(max_scroll_pct < 25, '0–24%', max_scroll_pct < 50, '25–49%', max_scroll_pct < 75, '50–74%', max_scroll_pct < 100, '75–99%', '100%') AS label,
          count() AS count
         FROM analytics_sessions FINAL
         WHERE project_id = {projectId:String} ${sessRange} ${sessMode}
         GROUP BY label`,
        params,
      ),
      clickhouseQuery<Record<string, unknown>>(
        `SELECT round(x_pct, 0) AS x, round(y_pct, 0) AS y, section_resolved AS section, count() AS count
         FROM analytics_events FINAL
         ${evWhere} AND x_pct IS NOT NULL AND y_pct IS NOT NULL
         GROUP BY x, y, section ORDER BY count DESC LIMIT 120`,
        params,
      ),
    ]);

    const lists = groupByKind(breakdownRows);
    const miscEv = miscEvRows[0] ?? {};
    const scrollOrder = ["0–24%", "25–49%", "50–74%", "75–99%", "100%"];
    const scrollMap = new Map(scrollHistRows.map((r) => [String(r.label), Number(r.count ?? 0)]));

    return {
      eventBreakdown: lists.get("events") ?? [],
      topSections: lists.get("sections") ?? [],
      topProjectsOpened: lists.get("projects") ?? [],
      topCertificates: lists.get("certs") ?? [],
      scrollHistogram: scrollOrder.map((label) => ({ label, count: scrollMap.get(label) ?? 0 })),
      clickHeatmap: heatmapRows.map((r) => ({
        x: Number(r.x ?? 0),
        y: Number(r.y ?? 0),
        count: Number(r.count ?? 0),
        section: String(r.section ?? ""),
      })),
      languageSwitches: lists.get("lang") ?? [],
      themeToggles: Number(miscEv.theme_toggles ?? 0),
      tabHiddenCount: Number(miscEv.tab_hidden ?? 0),
      idleCount: Number(miscEv.idle_count ?? 0),
    };
  });
}

async function queryPerformance(
  projectId: string,
  version: number,
  mode: AnalyticsMode,
  range: AnalyticsRange,
): Promise<DashboardPerformance> {
  const key = cacheKey("ch", "performance", version, projectId, mode, range);
  return cacheRemember(key, ANALYTICS_CACHE_TTL_MS, async () => {
    await ensureClickHouseSchema();
    const params = { projectId };
    const evRange = rangeClause("occurred_at", range);
    const sessMode = sessModeClause(mode);

    const vitalsRows = await clickhouseQuery<Record<string, unknown>>(
      `SELECT
        metric_name AS metric,
        count() AS count,
        avg(metric_value) AS avg,
        quantile(0.50)(metric_value) AS p50,
        quantile(0.75)(metric_value) AS p75,
        quantile(0.95)(metric_value) AS p95,
        min(metric_value) AS min,
        max(metric_value) AS max,
        countIf(
          (metric_name = 'TTFB' AND metric_value <= 800) OR
          (metric_name = 'FCP' AND metric_value <= 1800) OR
          (metric_name = 'LCP' AND metric_value <= 2500) OR
          (metric_name = 'CLS' AND metric_value <= 0.1) OR
          (metric_name = 'INP' AND metric_value <= 200)
        ) AS good,
        countIf(
          (metric_name = 'TTFB' AND metric_value > 800 AND metric_value <= 1800) OR
          (metric_name = 'FCP' AND metric_value > 1800 AND metric_value <= 3000) OR
          (metric_name = 'LCP' AND metric_value > 2500 AND metric_value <= 4000) OR
          (metric_name = 'CLS' AND metric_value > 0.1 AND metric_value <= 0.25) OR
          (metric_name = 'INP' AND metric_value > 200 AND metric_value <= 500)
        ) AS needs_improvement,
        countIf(
          (metric_name = 'TTFB' AND metric_value > 1800) OR
          (metric_name = 'FCP' AND metric_value > 3000) OR
          (metric_name = 'LCP' AND metric_value > 4000) OR
          (metric_name = 'CLS' AND metric_value > 0.25) OR
          (metric_name = 'INP' AND metric_value > 500)
        ) AS poor
       FROM analytics_events FINAL
       WHERE project_id = {projectId:String} ${evRange} ${sessMode} AND event_name = 'web_vital' AND metric_name != '' AND metric_value IS NOT NULL
       GROUP BY metric ORDER BY count DESC`,
      params,
    );

    const vitals: WebVitalStat[] = vitalsRows.map((r) => {
      const metric = String(r.metric);
      const p75 = Number(r.p75 ?? 0);
      const round = (v: unknown) =>
        metric === "CLS" ? Math.round(Number(v ?? 0) * 1000) / 1000 : Math.round(Number(v ?? 0));
      return {
        metric,
        count: Number(r.count ?? 0),
        avg: round(r.avg),
        p50: round(r.p50),
        p75: round(p75),
        p95: round(r.p95),
        min: round(r.min),
        max: round(r.max),
        good: Number(r.good ?? 0),
        needsImprovement: Number(r.needs_improvement ?? 0),
        poor: Number(r.poor ?? 0),
        rating: rateVital(metric, p75),
      };
    });

    return { vitals };
  });
}

async function querySecurity(
  projectId: string,
  version: number,
  range: AnalyticsRange,
): Promise<DashboardSecurity> {
  // Security metrics do NOT depend on `mode`, so omit `mode` from the cache key!
  const key = cacheKey("ch", "security", version, projectId, range);
  return cacheRemember(key, ANALYTICS_CACHE_TTL_MS, async () => {
    await ensureClickHouseSchema();
    const params = { projectId };
    const reqRange = rangeClause("received_at", range);
    const sessRange = rangeClause("started_at", range);
    const reqWhere = `WHERE project_id = {projectId:String} ${reqRange}`;

    const [breakdownRows, flagRows, sessBotRows] = await Promise.all([
      clickhouseQuery<Record<string, unknown>>(
        `SELECT * FROM (
           SELECT 'traffic' AS k, traffic_class AS label, count() AS count, '' AS code
           FROM analytics_http_requests FINAL ${reqWhere} GROUP BY label ORDER BY count DESC
         )
         UNION ALL
         SELECT * FROM (
           SELECT 'attacks' AS k, path_clean AS label, count() AS count, '' AS code
           FROM analytics_http_requests FINAL ${reqWhere} AND traffic_class = 'attack_probe'
           GROUP BY label ORDER BY count DESC LIMIT 15
         )
         UNION ALL
         SELECT * FROM (
           SELECT 'ports' AS k, raw_host AS label, count() AS count, '' AS code
           FROM analytics_http_requests FINAL ${reqWhere} AND is_non_standard_port = 1
           GROUP BY label ORDER BY count DESC LIMIT 10
         )
         UNION ALL
         SELECT * FROM (
           SELECT 'noiseCountries' AS k, country AS label, count() AS count, any(country_code) AS code
           FROM analytics_http_requests FINAL ${reqWhere} AND is_bot_or_noise = 1
           GROUP BY label ORDER BY count DESC LIMIT 30
         )
         UNION ALL
         SELECT * FROM (
           SELECT 'asns' AS k, if(asn != '', concat('AS', asn, if(isp != '', concat(' · ', isp), '')), if(isp != '', isp, 'Unknown')) AS label, count() AS count, '' AS code
           FROM analytics_http_requests FINAL ${reqWhere}
           GROUP BY label ORDER BY count DESC LIMIT 10
         )
         UNION ALL
         SELECT * FROM (
           SELECT 'status' AS k, toString(status_code) AS label, count() AS count, '' AS code
           FROM analytics_http_requests FINAL ${reqWhere}
           GROUP BY label ORDER BY count DESC LIMIT 10
         )
         UNION ALL
         SELECT * FROM (
           SELECT 'tls' AS k, if(tls_protocol != '', tls_protocol, 'none') AS label, count() AS count, '' AS code
           FROM analytics_http_requests FINAL ${reqWhere}
           GROUP BY label ORDER BY count DESC LIMIT 8
         )
         UNION ALL
         SELECT * FROM (
           SELECT 'httpVer' AS k, if(http_version != '', http_version, 'unknown') AS label, count() AS count, '' AS code
           FROM analytics_http_requests FINAL ${reqWhere}
           GROUP BY label ORDER BY count DESC LIMIT 8
         )`,
        params,
      ),
      clickhouseQuery<Record<string, unknown>>(
        `SELECT
          countIf(is_hosting = 1) AS hosting,
          countIf(is_vpn_or_proxy = 1) AS vpn,
          countIf(is_tor = 1) AS tor,
          countIf(is_local_test = 1) AS local_test,
          countIf(is_non_standard_port = 1) AS non_standard_port
         FROM analytics_http_requests FINAL
         ${reqWhere}`,
        params,
      ),
      clickhouseQuery<Record<string, unknown>>(
        `SELECT countIf(webdriver = 1) AS webdriver, countIf(bot_risk = 1) AS bot_risk
         FROM analytics_sessions FINAL
         WHERE project_id = {projectId:String} ${sessRange}`,
        params,
      ),
    ]);

    const lists = groupByKind(breakdownRows);
    const flags = flagRows[0] ?? {};
    const sessBotFlags = sessBotRows[0] ?? {};

    return {
      trafficClasses: lists.get("traffic") ?? [],
      topAttackPaths: lists.get("attacks") ?? [],
      portProbes: lists.get("ports") ?? [],
      topNoiseCountries: lists.get("noiseCountries") ?? [],
      topAsns: lists.get("asns") ?? [],
      statusCodes: lists.get("status") ?? [],
      tlsProtocols: lists.get("tls") ?? [],
      httpVersions: lists.get("httpVer") ?? [],
      flags: {
        hosting: Number(flags.hosting ?? 0),
        vpnOrProxy: Number(flags.vpn ?? 0),
        tor: Number(flags.tor ?? 0),
        webdriver: Number(sessBotFlags.webdriver ?? 0),
        botRisk: Number(sessBotFlags.bot_risk ?? 0),
        localTest: Number(flags.local_test ?? 0),
        nonStandardPort: Number(flags.non_standard_port ?? 0),
      },
    };
  });
}

async function queryHygiene(
  projectId: string,
  version: number,
  lastSync: SyncRunItem | null,
): Promise<DashboardHygiene> {
  // Hygiene metrics do NOT depend on `mode` OR `range`, so cache solely by project + sync version!
  const key = cacheKey("ch", "hygiene", version, projectId);
  return cacheRemember(key, ANALYTICS_CACHE_TTL_MS, async () => {
    await ensureClickHouseSchema();
    const params = { projectId };
    const [hygieneIssuesRows, fallbackReqRows] = await Promise.all([
      clickhouseQuery<Record<string, unknown>>(
        `SELECT issue AS label, count() AS count
         FROM (
           SELECT arrayJoin(quality_issues) AS issue FROM analytics_http_requests FINAL WHERE project_id = {projectId:String}
           UNION ALL
           SELECT arrayJoin(quality_issues) AS issue FROM analytics_sessions FINAL WHERE project_id = {projectId:String}
           UNION ALL
           SELECT arrayJoin(quality_issues) AS issue FROM analytics_events FINAL WHERE project_id = {projectId:String}
           UNION ALL
           SELECT arrayJoin(quality_issues) AS issue FROM analytics_visitors FINAL WHERE project_id = {projectId:String}
         )
         GROUP BY issue ORDER BY count DESC LIMIT 25`,
        params,
      ),
      lastSync
        ? Promise.resolve<Record<string, unknown>[]>([])
        : clickhouseQuery<Record<string, unknown>>(
            `SELECT count() AS raw_requests, countIf(is_clean = 1) AS clean_requests, countIf(is_bot_or_noise = 1) AS noise_requests
             FROM analytics_http_requests FINAL WHERE project_id = {projectId:String}`,
            params,
          ),
    ]);
    const fb = fallbackReqRows[0] ?? {};
    return {
      rawTotal: lastSync?.rawRows ?? Number(fb.raw_requests ?? 0),
      cleanTotal: lastSync?.cleanRows ?? Number(fb.clean_requests ?? 0),
      noiseTotal: lastSync?.noiseRows ?? Number(fb.noise_requests ?? 0),
      duplicatesRemoved: lastSync?.duplicatesRemoved ?? 0,
      issuesFixed: lastSync?.issuesFixed ?? 0,
      issues: toNamed(hygieneIssuesRows),
    };
  });
}

export async function getProjectDashboardSection<K extends DashboardSectionKey>(
  projectId: string,
  section: K,
  mode: AnalyticsMode = "clean",
  range: AnalyticsRange = "all",
  options?: { autoSync?: boolean; includeMeta?: boolean },
): Promise<DashboardSectionPayload<K>> {
  const autoSync = options?.autoSync !== false;
  const includeMeta = options?.includeMeta === true;

  if (!clickhouseConfigured()) {
    return {
      section,
      mode,
      range,
      ...(includeMeta
        ? {
            meta: {
              configured: false,
              hasWebAnalytics: false,
              lastSync: null,
              syncHistory: [],
              tableProfiles: [],
            },
          }
        : {}),
      data: null,
    };
  }

  let meta: DashboardMeta | undefined;
  if (includeMeta || section === "hygiene") {
    meta = await getDashboardMeta(projectId, autoSync);
    if (!meta.hasWebAnalytics) {
      return {
        section,
        mode,
        range,
        ...(includeMeta ? { meta } : {}),
        data: null,
      };
    }
  }

  const version = await cacheVersion(analyticsCacheVersion(projectId));
  let data: DashboardSectionDataMap[K];
  switch (section) {
    case "overview":
      data = (await queryOverview(projectId, version, mode, range)) as DashboardSectionDataMap[K];
      break;
    case "audience":
      data = (await queryAudience(projectId, version, mode, range)) as DashboardSectionDataMap[K];
      break;
    case "behavior":
      data = (await queryBehavior(projectId, version, mode, range)) as DashboardSectionDataMap[K];
      break;
    case "performance":
      data = (await queryPerformance(projectId, version, mode, range)) as DashboardSectionDataMap[K];
      break;
    case "security":
      data = (await querySecurity(projectId, version, range)) as DashboardSectionDataMap[K];
      break;
    case "hygiene":
      data = (await queryHygiene(projectId, version, meta?.lastSync ?? null)) as DashboardSectionDataMap[K];
      break;
  }

  return {
    section,
    mode,
    range,
    ...(includeMeta && meta ? { meta } : {}),
    data,
  };
}

export async function getProjectDashboard(
  projectId: string,
  mode: AnalyticsMode = "clean",
  range: AnalyticsRange = "all",
  autoSync = true,
): Promise<DashboardPayload> {
  if (!clickhouseConfigured()) {
    return emptyDashboard(mode, range, false);
  }

  const meta = await getDashboardMeta(projectId, autoSync);
  if (!meta.hasWebAnalytics) {
    return {
      ...emptyDashboard(mode, range, true),
      ...meta,
    };
  }

  const version = await cacheVersion(analyticsCacheVersion(projectId));
  const [overview, audience, behavior, performance, security, hygiene] = await Promise.all([
    queryOverview(projectId, version, mode, range),
    queryAudience(projectId, version, mode, range),
    queryBehavior(projectId, version, mode, range),
    queryPerformance(projectId, version, mode, range),
    querySecurity(projectId, version, range),
    queryHygiene(projectId, version, meta.lastSync),
  ]);

  return {
    ...meta,
    mode,
    range,
    overview,
    audience,
    behavior,
    performance,
    security,
    hygiene,
  };
}

export async function getLivePulse(projectId: string): Promise<LivePulsePayload> {
  if (!clickhouseConfigured()) {
    return { activeVisitors15m: 0, cleanRequests15m: 0, blockedAttacks15m: 0, feed: [] };
  }
  return cacheRemember(cacheKey("ch", "live", projectId), 10_000, async () => {
    await ensureClickHouseSchema();
    const params = { projectId };
    const [kpiRows, feedRows] = await Promise.all([
      clickhouseQuery<Record<string, unknown>>(
        `SELECT
          uniqExactIf(ip_hash, is_clean = 1 AND ip_hash != '') AS active_visitors,
          countIf(is_clean = 1) AS clean_reqs,
          countIf(is_bot_or_noise = 1) AS blocked_attacks
         FROM analytics_http_requests FINAL
         WHERE project_id = {projectId:String} AND received_at >= now64(3) - INTERVAL 15 MINUTE`,
        params,
      ),
      clickhouseQuery<Record<string, unknown>>(
        `SELECT * FROM (
           SELECT * FROM (
             SELECT
               if(is_bot_or_noise = 1, 'attack', 'request') AS kind,
               toString(received_at) AS at,
               concat(method, ' ', path_clean) AS title,
               if(is_bot_or_noise = 1, traffic_class, concat(city, ' · ', toString(status_code))) AS detail,
               country,
               country_code,
               toUInt16(status_code) AS status_code
             FROM analytics_http_requests FINAL
             WHERE project_id = {projectId:String}
             ORDER BY received_at DESC LIMIT 18
           )
           UNION ALL
           SELECT * FROM (
             SELECT
               'event' AS kind,
               toString(occurred_at) AS at,
               event_name AS title,
               if(section_resolved != '', section_resolved, if(target_resolved != '', target_resolved, path)) AS detail,
               country,
               country_code,
               toUInt16(0) AS status_code
             FROM analytics_events FINAL
             WHERE project_id = {projectId:String} AND is_bot_session = 0
             ORDER BY occurred_at DESC LIMIT 12
           )
         )
         ORDER BY at DESC LIMIT 25`,
        params,
      ),
    ]);
    const kpi = kpiRows[0] ?? {};
    return {
      activeVisitors15m: Number(kpi.active_visitors ?? 0),
      cleanRequests15m: Number(kpi.clean_reqs ?? 0),
      blockedAttacks15m: Number(kpi.blocked_attacks ?? 0),
      feed: feedRows.map((r) => ({
        kind: (String(r.kind) === "attack" ? "attack" : String(r.kind) === "event" ? "event" : "request") as LiveFeedItem["kind"],
        at: String(r.at ?? ""),
        title: String(r.title ?? ""),
        detail: String(r.detail ?? ""),
        country: String(r.country ?? "Unknown"),
        countryCode: String(r.country_code ?? "").toUpperCase(),
        statusCode: Number(r.status_code ?? 0) || undefined,
      })),
    };
  });
}

function mapSessionRow(r: Record<string, unknown>): SessionSummaryItem {
  return {
    sessionId: String(r.session_id ?? ""),
    visitorId: String(r.visitor_id ?? ""),
    startedAt: String(r.started_at ?? ""),
    durationSec: Math.round(Number(r.duration_clean_ms ?? 0) / 1000),
    pageViews: Number(r.page_views ?? 0),
    totalClicks: Number(r.total_clicks ?? 0),
    maxScrollPct: Number(r.max_scroll_pct ?? 0),
    entryPath: String(r.entry_path ?? "/"),
    exitPath: String(r.exit_path ?? "/"),
    country: String(r.country ?? "Unknown"),
    countryCode: String(r.country_code ?? "").toUpperCase(),
    city: String(r.city ?? "Unknown"),
    deviceType: String(r.device_type ?? "unknown"),
    browserName: String(r.browser_name ?? "unknown"),
    osName: String(r.os_name ?? "unknown"),
    referrerHost: String(r.referrer_host ?? "direct"),
    isEngagedReader: Number(r.is_engaged_reader ?? 0) === 1,
    hasHiringIntent: Number(r.has_hiring_intent ?? 0) === 1,
    isBotSession: Number(r.is_bot_session ?? 0) === 1,
  };
}

export async function getProjectJourneys(
  projectId: string,
  mode: AnalyticsMode = "clean",
  range: AnalyticsRange = "all",
): Promise<DashboardJourneys> {
  if (!clickhouseConfigured()) return { funnel: [], sessions: [] };
  const version = await cacheVersion(analyticsCacheVersion(projectId));
  return cacheRemember(cacheKey("ch", "journeys", version, projectId, mode, range), ANALYTICS_CACHE_TTL_MS, async () => {
    await ensureClickHouseSchema();
    const params = { projectId };
    const sessRange = rangeClause("started_at", range);
    const evRange = rangeClause("occurred_at", range);
    const sessMode = sessModeClause(mode);

    const [funnelSessRows, funnelEvRows, contactCountRows, sessionRows] = await Promise.all([
      clickhouseQuery<Record<string, unknown>>(
        `SELECT
          count() AS total_sessions,
          countIf(max_scroll_pct >= 50) AS scrolled_50,
          countIf(is_engaged_reader = 1) AS engaged,
          countIf(has_hiring_intent = 1) AS hiring
         FROM analytics_sessions FINAL
         WHERE project_id = {projectId:String} ${sessRange} ${sessMode}`,
        params,
      ),
      clickhouseQuery<Record<string, unknown>>(
        `SELECT
          uniqExactIf(session_id, event_name = 'section_view' AND session_id != '') AS viewed_sections,
          uniqExactIf(session_id, event_name = 'project_open' AND session_id != '') AS opened_project
         FROM analytics_events FINAL
         WHERE project_id = {projectId:String} ${evRange} ${sessMode}`,
        params,
      ),
      clickhouseQuery<Record<string, unknown>>(
        `SELECT count() AS total FROM analytics_contacts FINAL WHERE project_id = {projectId:String}`,
        params,
      ),
      clickhouseQuery<Record<string, unknown>>(
        `SELECT session_id, visitor_id, toString(started_at) AS started_at, duration_clean_ms,
                page_views, total_clicks, max_scroll_pct, entry_path, exit_path,
                country, country_code, city, device_type, browser_name, os_name,
                referrer_host, is_engaged_reader, has_hiring_intent, is_bot_session
         FROM analytics_sessions FINAL
         WHERE project_id = {projectId:String} ${sessRange} ${sessMode}
         ORDER BY started_at DESC LIMIT 40`,
        params,
      ),
    ]);

    const fs = funnelSessRows[0] ?? {};
    const fe = funnelEvRows[0] ?? {};
    const rawSteps = [
      { id: "visited", count: Number(fs.total_sessions ?? 0) },
      { id: "viewed_sections", count: Number(fe.viewed_sections ?? 0) },
      { id: "engaged_reader", count: Number(fs.engaged ?? 0) },
      { id: "scrolled_50", count: Number(fs.scrolled_50 ?? 0) },
      { id: "opened_project", count: Number(fe.opened_project ?? 0) },
      { id: "contact_lead", count: Number(contactCountRows[0]?.total ?? 0) },
    ];
    const topCount = Math.max(1, rawSteps[0].count);
    const funnel: FunnelStep[] = rawSteps.map((step, idx) => {
      const prev = idx === 0 ? topCount : Math.max(1, rawSteps[idx - 1].count);
      const conversionPct = Math.min(100, Math.round((step.count / topCount) * 1000) / 10);
      const dropoffPct = idx === 0 ? 0 : Math.max(0, Math.round(((prev - step.count) / prev) * 1000) / 10);
      return { id: step.id, count: step.count, conversionPct, dropoffPct };
    });

    return {
      funnel,
      sessions: sessionRows.map(mapSessionRow),
    };
  });
}

export async function getSessionTimeline(projectId: string, sessionId: string): Promise<SessionTimelinePayload> {
  if (!clickhouseConfigured() || !sessionId.trim()) return { session: null, events: [] };
  const cleanId = sessionId.trim().slice(0, 140);
  const version = await cacheVersion(analyticsCacheVersion(projectId));
  return cacheRemember(cacheKey("ch", "session", version, projectId, cleanId), ANALYTICS_CACHE_TTL_MS, async () => {
    await ensureClickHouseSchema();
    const params = { projectId, sessionId: cleanId };
    const [sessRows, evRows] = await Promise.all([
      clickhouseQuery<Record<string, unknown>>(
        `SELECT session_id, visitor_id, toString(started_at) AS started_at, duration_clean_ms,
                page_views, total_clicks, max_scroll_pct, entry_path, exit_path,
                country, country_code, city, device_type, browser_name, os_name,
                referrer_host, is_engaged_reader, has_hiring_intent, is_bot_session
         FROM analytics_sessions FINAL
         WHERE project_id = {projectId:String} AND session_id = {sessionId:String}
         LIMIT 1`,
        params,
      ),
      clickhouseQuery<Record<string, unknown>>(
        `SELECT event_id, toString(occurred_at) AS occurred_at, event_name, path,
                section_resolved, target_resolved, metric_name, metric_value, percent, duration_ms
         FROM analytics_events FINAL
         WHERE project_id = {projectId:String} AND session_id = {sessionId:String}
         ORDER BY occurred_at ASC LIMIT 200`,
        params,
      ),
    ]);

    return {
      session: sessRows[0] ? mapSessionRow(sessRows[0]) : null,
      events: evRows.map((r) => ({
        eventId: String(r.event_id ?? ""),
        occurredAt: String(r.occurred_at ?? ""),
        eventName: String(r.event_name ?? ""),
        path: String(r.path ?? "/"),
        section: String(r.section_resolved ?? ""),
        target: String(r.target_resolved ?? ""),
        metricName: String(r.metric_name ?? ""),
        metricValue: r.metric_value !== null && r.metric_value !== undefined ? Number(r.metric_value) : null,
        percent: r.percent !== null && r.percent !== undefined ? Number(r.percent) : null,
        durationMs: r.duration_ms !== null && r.duration_ms !== undefined ? Number(r.duration_ms) : null,
      })),
    };
  });
}

export async function getProjectContacts(
  projectId: string,
  range: AnalyticsRange = "all",
): Promise<DashboardContacts> {
  if (!clickhouseConfigured()) return { total: 0, hiringCount: 0, leads: [] };
  const version = await cacheVersion(analyticsCacheVersion(projectId));
  return cacheRemember(cacheKey("ch", "contacts", version, projectId, range), ANALYTICS_CACHE_TTL_MS, async () => {
    await ensureClickHouseSchema();
    const params = { projectId };
    const contactRange = rangeClause("received_at", range);

    const [contactRows, sessionRows] = await Promise.all([
      clickhouseQuery<Record<string, unknown>>(
        `SELECT contact_id, toString(received_at) AS received_at, name, email_masked,
                country, city, locale, page_url, message_preview, ip_hash
         FROM analytics_contacts FINAL
         WHERE project_id = {projectId:String} ${contactRange}
         ORDER BY received_at DESC LIMIT 100`,
        params,
      ),
      clickhouseQuery<Record<string, unknown>>(
        `SELECT ip_hash, session_id, duration_clean_ms, max_scroll_pct, device_type,
                browser_name, has_hiring_intent, is_engaged_reader, referrer_host
         FROM analytics_sessions FINAL
         WHERE project_id = {projectId:String} AND ip_hash != ''
         ORDER BY started_at DESC LIMIT 200`,
        params,
      ),
    ]);

    const sessByIp = new Map<string, NonNullable<ContactLeadItem["matchedSession"]>>();
    for (const r of sessionRows) {
      const ip = String(r.ip_hash ?? "");
      if (!ip || sessByIp.has(ip)) continue;
      sessByIp.set(ip, {
        sessionId: String(r.session_id ?? ""),
        durationSec: Math.round(Number(r.duration_clean_ms ?? 0) / 1000),
        maxScrollPct: Number(r.max_scroll_pct ?? 0),
        deviceType: String(r.device_type ?? "unknown"),
        browserName: String(r.browser_name ?? "unknown"),
        hasHiringIntent: Number(r.has_hiring_intent ?? 0) === 1,
        isEngagedReader: Number(r.is_engaged_reader ?? 0) === 1,
        referrerHost: String(r.referrer_host ?? "direct"),
      });
    }

    const leads: ContactLeadItem[] = contactRows.map((r) => {
      const ipHash = String(r.ip_hash ?? "");
      return {
        contactId: String(r.contact_id ?? ""),
        receivedAt: String(r.received_at ?? ""),
        name: String(r.name ?? ""),
        emailMasked: String(r.email_masked ?? ""),
        country: String(r.country ?? "Unknown"),
        city: String(r.city ?? "Unknown"),
        locale: String(r.locale ?? ""),
        pageUrl: String(r.page_url ?? ""),
        messagePreview: String(r.message_preview ?? ""),
        matchedSession: ipHash ? (sessByIp.get(ipHash) ?? null) : null,
      };
    });

    const hiringCount = leads.filter(
      (l) => l.matchedSession?.hasHiringIntent || /\b(hire|hiring|job|role|position|freelance|توظيف|عمل|مشروع)\b/i.test(l.messagePreview),
    ).length;

    return { total: leads.length, hiringCount, leads };
  });
}

export async function exportCleanDataset(
  projectId: string,
  dataset: ExportDataset,
  mode: AnalyticsMode = "clean",
  range: AnalyticsRange = "all",
  limit = 5000,
): Promise<Record<string, unknown>[]> {
  await ensureClickHouseSchema();
  const safeLimit = Math.max(1, Math.min(20_000, Math.round(limit)));
  const params = { projectId, limit: safeLimit };
  if (dataset === "requests") {
    return clickhouseQuery(
      `SELECT request_id, received_at, host_canonical, method, path_clean, status_code, response_bytes, country, country_code, city, isp, asn, ip_masked, traffic_class, is_clean, referer_host, tls_protocol, http_version, quality_issues
       FROM analytics_http_requests FINAL
       WHERE project_id = {projectId:String} ${rangeClause("received_at", range)} ${reqModeClause(mode)}
       ORDER BY received_at DESC LIMIT {limit:UInt32}`,
      params,
    );
  }
  if (dataset === "sessions") {
    return clickhouseQuery(
      `SELECT session_id, visitor_id, started_at, duration_clean_ms, page_views, total_clicks, max_scroll_pct, entry_path, exit_path, country, country_code, city, device_type, browser_name, os_name, locale, referrer_host, is_engaged_reader, has_hiring_intent, is_bot_session, quality_issues
       FROM analytics_sessions FINAL
       WHERE project_id = {projectId:String} ${rangeClause("started_at", range)} ${sessModeClause(mode)}
       ORDER BY started_at DESC LIMIT {limit:UInt32}`,
      params,
    );
  }
  if (dataset === "events") {
    return clickhouseQuery(
      `SELECT event_id, session_id, visitor_id, occurred_at, event_name, path, section_resolved, target_resolved, metric_name, metric_value, percent, duration_ms, x_pct, y_pct, device, browser, country, city, is_bot_session, quality_issues
       FROM analytics_events FINAL
       WHERE project_id = {projectId:String} ${rangeClause("occurred_at", range)} ${sessModeClause(mode)}
       ORDER BY occurred_at DESC LIMIT {limit:UInt32}`,
      params,
    );
  }
  if (dataset === "visitors") {
    return clickhouseQuery(
      `SELECT visitor_id, first_seen_at, last_seen_at, visit_count, is_returning, country, country_code, city, browser, os, device, locale, last_path, is_bot_visitor, quality_issues
       FROM analytics_visitors FINAL
       WHERE project_id = {projectId:String} ${visModeClause(mode)}
       ORDER BY last_seen_at DESC LIMIT {limit:UInt32}`,
      params,
    );
  }
  return clickhouseQuery(
    `SELECT contact_id, received_at, name, email_masked, country, city, locale, page_url, message_preview
     FROM analytics_contacts FINAL
     WHERE project_id = {projectId:String}
     ORDER BY received_at DESC LIMIT {limit:UInt32}`,
    params,
  );
}

function emptyDashboard(mode: AnalyticsMode, range: AnalyticsRange, configured: boolean): DashboardPayload {
  return {
    configured,
    hasWebAnalytics: false,
    mode,
    range,
    lastSync: null,
    syncHistory: [],
    tableProfiles: [],
    overview: {
      rawRequests: 0,
      cleanRequests: 0,
      noiseRequests: 0,
      noisePct: 0,
      displayedRequests: 0,
      status2xx: 0,
      status404: 0,
      status5xx: 0,
      uniqueIps: 0,
      totalBytesOut: 0,
      sessionsTotal: 0,
      sessionsClean: 0,
      sessionsBot: 0,
      engagedReaders: 0,
      hiringIntent: 0,
      avgDurationSec: 0,
      avgScrollPct: 0,
      totalClicks: 0,
      visitorsTotal: 0,
      returningVisitors: 0,
      returningRatePct: 0,
      eventsTotal: 0,
      contactsTotal: 0,
      dailyTrend: [],
      topCleanPages: [],
      topCountries: [],
    },
    audience: {
      countries: [],
      cities: [],
      locales: [],
      devices: [],
      browsers: [],
      operatingSystems: [],
      screens: [],
      referrers: [],
      utmSources: [],
      networkTypes: [],
      hardwareSummary: {
        avgCpuCores: 0,
        avgRamGb: 0,
        avgRttMs: 0,
        avgDownlinkMbps: 0,
        highTechCount: 0,
        touchCount: 0,
        hdrCount: 0,
        darkModeCount: 0,
        lightModeCount: 0,
        reducedMotionCount: 0,
      },
      visitorLoyalty: { newVisitors: 0, returningVisitors: 0 },
    },
    behavior: {
      eventBreakdown: [],
      topSections: [],
      topProjectsOpened: [],
      topCertificates: [],
      scrollHistogram: [],
      clickHeatmap: [],
      languageSwitches: [],
      themeToggles: 0,
      tabHiddenCount: 0,
      idleCount: 0,
    },
    performance: { vitals: [] },
    security: {
      trafficClasses: [],
      topAttackPaths: [],
      portProbes: [],
      topNoiseCountries: [],
      topAsns: [],
      statusCodes: [],
      tlsProtocols: [],
      httpVersions: [],
      flags: {
        hosting: 0,
        vpnOrProxy: 0,
        tor: 0,
        webdriver: 0,
        botRisk: 0,
        localTest: 0,
        nonStandardPort: 0,
      },
    },
    hygiene: {
      rawTotal: 0,
      cleanTotal: 0,
      noiseTotal: 0,
      duplicatesRemoved: 0,
      issuesFixed: 0,
      issues: [],
    },
  };
}

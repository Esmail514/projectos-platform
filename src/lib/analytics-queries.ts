import { clickhouseConfigured, clickhouseQuery, ensureClickHouseSchema } from "./clickhouse";
import { syncProjectToClickHouse } from "./analytics-sync";

export type AnalyticsMode = "clean" | "all" | "noise";
export type AnalyticsRange = "24h" | "7d" | "30d" | "all";
export type ExportDataset = "requests" | "sessions" | "events" | "visitors" | "contacts";

export interface NamedCount {
  label: string;
  count: number;
  extra?: number;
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

export interface DashboardPayload {
  configured: boolean;
  hasWebAnalytics: boolean;
  mode: AnalyticsMode;
  range: AnalyticsRange;
  lastSync: SyncRunItem | null;
  syncHistory: SyncRunItem[];
  tableProfiles: TableProfileItem[];
  overview: {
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
    topCleanPages: NamedCount[];
    topCountries: NamedCount[];
  };
  audience: {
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
  };
  behavior: {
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
  };
  performance: {
    vitals: WebVitalStat[];
  };
  security: {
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
  };
  hygiene: {
    rawTotal: number;
    cleanTotal: number;
    noiseTotal: number;
    duplicatesRemoved: number;
    issuesFixed: number;
    issues: NamedCount[];
  };
}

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

export async function getProjectDashboard(
  projectId: string,
  mode: AnalyticsMode = "clean",
  range: AnalyticsRange = "all",
  autoSync = true,
): Promise<DashboardPayload> {
  if (!clickhouseConfigured()) {
    return emptyDashboard(mode, range, false);
  }

  await ensureClickHouseSchema();
  const params = { projectId };

  let syncRows = await clickhouseQuery<Record<string, unknown>>(
    `SELECT * FROM analytics_sync_runs WHERE project_id = {projectId:String} ORDER BY started_at DESC LIMIT 10`,
    params,
  );

  if (!syncRows.length && autoSync) {
    await syncProjectToClickHouse(projectId);
    syncRows = await clickhouseQuery<Record<string, unknown>>(
      `SELECT * FROM analytics_sync_runs WHERE project_id = {projectId:String} ORDER BY started_at DESC LIMIT 10`,
      params,
    );
  }

  const syncHistory = syncRows.map(parseSyncRow);
  const lastSync = syncHistory[0] ?? null;

  const profileRows = await clickhouseQuery<Record<string, unknown>>(
    `SELECT * FROM analytics_table_profiles FINAL WHERE project_id = {projectId:String} ORDER BY raw_rows DESC, table_name ASC`,
    params,
  );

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

  const webNames = new Set(["http_requests", "visitor_sessions", "visitor_events", "visitors", "contact_submissions"]);
  const hasWebAnalytics = tableProfiles.some((t) => webNames.has(t.tableName) && t.rawRows > 0);
  if (!hasWebAnalytics) {
    return {
      ...emptyDashboard(mode, range, true),
      lastSync,
      syncHistory,
      tableProfiles,
    };
  }

  const reqRange = rangeClause("received_at", range);
  const sessRange = rangeClause("started_at", range);
  const evRange = rangeClause("occurred_at", range);
  const reqMode = reqModeClause(mode);
  const sessMode = sessModeClause(mode);
  const visMode = visModeClause(mode);

  const [
    reqKpiRows,
    sessKpiRows,
    visKpiRows,
    evCountRows,
    contactCountRows,
    reqDailyRows,
    sessDailyRows,
    evDailyRows,
    topCleanPagesRows,
    topCountriesRows,
    citiesRows,
    localesRows,
    devicesRows,
    browsersRows,
    osRows,
    screensRows,
    referrersRows,
    utmRows,
    networkRows,
    hardwareRows,
    eventBreakdownRows,
    sectionsRows,
    projectsOpenRows,
    certsRows,
    scrollHistRows,
    heatmapRows,
    langSwitchRows,
    miscEvRows,
    vitalsRows,
    trafficClassRows,
    attackPathsRows,
    portProbesRows,
    noiseCountriesRows,
    asnsRows,
    statusCodesRows,
    tlsRows,
    httpVerRows,
    flagRows,
    hygieneIssuesRows,
  ] = await Promise.all([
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
      `SELECT
        countIf(1 = 1 ${visMode}) AS total,
        countIf(is_returning = 1 ${visMode}) AS returning_count
       FROM analytics_visitors FINAL
       WHERE project_id = {projectId:String}`,
      params,
    ),
    clickhouseQuery<Record<string, unknown>>(
      `SELECT count() AS total FROM analytics_events FINAL WHERE project_id = {projectId:String} ${evRange} ${sessMode}`,
      params,
    ),
    clickhouseQuery<Record<string, unknown>>(
      `SELECT count() AS total FROM analytics_contacts FINAL WHERE project_id = {projectId:String}`,
      params,
    ),
    clickhouseQuery<Record<string, unknown>>(
      `SELECT toString(toDate(received_at)) AS day, countIf(is_clean = 1) AS human, countIf(is_bot_or_noise = 1) AS noise
       FROM analytics_http_requests FINAL
       WHERE project_id = {projectId:String} ${reqRange}
       GROUP BY day ORDER BY day ASC`,
      params,
    ),
    clickhouseQuery<Record<string, unknown>>(
      `SELECT toString(toDate(started_at)) AS day, count() AS cnt
       FROM analytics_sessions FINAL
       WHERE project_id = {projectId:String} ${sessRange} ${sessMode}
       GROUP BY day ORDER BY day ASC`,
      params,
    ),
    clickhouseQuery<Record<string, unknown>>(
      `SELECT toString(toDate(occurred_at)) AS day, count() AS cnt
       FROM analytics_events FINAL
       WHERE project_id = {projectId:String} ${evRange} ${sessMode}
       GROUP BY day ORDER BY day ASC`,
      params,
    ),
    clickhouseQuery<Record<string, unknown>>(
      `SELECT path_clean AS label, count() AS count
       FROM analytics_http_requests FINAL
       WHERE project_id = {projectId:String} ${reqRange} AND traffic_class = 'human_candidate'
       GROUP BY label ORDER BY count DESC LIMIT 12`,
      params,
    ),
    clickhouseQuery<Record<string, unknown>>(
      `SELECT country AS label, count() AS count, uniqExact(ip_hash) AS extra
       FROM analytics_sessions FINAL
       WHERE project_id = {projectId:String} ${sessRange} ${sessMode}
       GROUP BY label ORDER BY count DESC LIMIT 12`,
      params,
    ),
    clickhouseQuery<Record<string, unknown>>(
      `SELECT concat(city, ' · ', country) AS label, count() AS count
       FROM analytics_sessions FINAL
       WHERE project_id = {projectId:String} ${sessRange} ${sessMode} AND city != 'Unknown'
       GROUP BY label ORDER BY count DESC LIMIT 12`,
      params,
    ),
    clickhouseQuery<Record<string, unknown>>(
      `SELECT locale AS label, count() AS count
       FROM analytics_sessions FINAL
       WHERE project_id = {projectId:String} ${sessRange} ${sessMode}
       GROUP BY label ORDER BY count DESC LIMIT 10`,
      params,
    ),
    clickhouseQuery<Record<string, unknown>>(
      `SELECT device_type AS label, count() AS count
       FROM analytics_sessions FINAL
       WHERE project_id = {projectId:String} ${sessRange} ${sessMode}
       GROUP BY label ORDER BY count DESC LIMIT 8`,
      params,
    ),
    clickhouseQuery<Record<string, unknown>>(
      `SELECT browser_name AS label, count() AS count
       FROM analytics_sessions FINAL
       WHERE project_id = {projectId:String} ${sessRange} ${sessMode}
       GROUP BY label ORDER BY count DESC LIMIT 8`,
      params,
    ),
    clickhouseQuery<Record<string, unknown>>(
      `SELECT os_name AS label, count() AS count
       FROM analytics_sessions FINAL
       WHERE project_id = {projectId:String} ${sessRange} ${sessMode}
       GROUP BY label ORDER BY count DESC LIMIT 8`,
      params,
    ),
    clickhouseQuery<Record<string, unknown>>(
      `SELECT concat(toString(screen_w), '×', toString(screen_h)) AS label, count() AS count
       FROM analytics_sessions FINAL
       WHERE project_id = {projectId:String} ${sessRange} ${sessMode} AND screen_w > 0
       GROUP BY label ORDER BY count DESC LIMIT 8`,
      params,
    ),
    clickhouseQuery<Record<string, unknown>>(
      `SELECT referrer_host AS label, count() AS count
       FROM analytics_sessions FINAL
       WHERE project_id = {projectId:String} ${sessRange} ${sessMode}
       GROUP BY label ORDER BY count DESC LIMIT 10`,
      params,
    ),
    clickhouseQuery<Record<string, unknown>>(
      `SELECT utm_source AS label, count() AS count
       FROM analytics_sessions FINAL
       WHERE project_id = {projectId:String} ${sessRange} ${sessMode} AND utm_source != 'none'
       GROUP BY label ORDER BY count DESC LIMIT 8`,
      params,
    ),
    clickhouseQuery<Record<string, unknown>>(
      `SELECT effective_type AS label, count() AS count
       FROM analytics_sessions FINAL
       WHERE project_id = {projectId:String} ${sessRange} ${sessMode} AND effective_type != 'unknown'
       GROUP BY label ORDER BY count DESC LIMIT 8`,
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
       WHERE project_id = {projectId:String} ${sessRange} ${sessMode}`,
      params,
    ),
    clickhouseQuery<Record<string, unknown>>(
      `SELECT event_name AS label, count() AS count
       FROM analytics_events FINAL
       WHERE project_id = {projectId:String} ${evRange} ${sessMode}
       GROUP BY label ORDER BY count DESC LIMIT 20`,
      params,
    ),
    clickhouseQuery<Record<string, unknown>>(
      `SELECT section_resolved AS label, count() AS count
       FROM analytics_events FINAL
       WHERE project_id = {projectId:String} ${evRange} ${sessMode} AND event_name = 'section_view' AND section_resolved != ''
       GROUP BY label ORDER BY count DESC LIMIT 12`,
      params,
    ),
    clickhouseQuery<Record<string, unknown>>(
      `SELECT target_resolved AS label, count() AS count
       FROM analytics_events FINAL
       WHERE project_id = {projectId:String} ${evRange} ${sessMode} AND event_name = 'project_open' AND target_resolved != ''
       GROUP BY label ORDER BY count DESC LIMIT 10`,
      params,
    ),
    clickhouseQuery<Record<string, unknown>>(
      `SELECT target_resolved AS label, count() AS count
       FROM analytics_events FINAL
       WHERE project_id = {projectId:String} ${evRange} ${sessMode} AND event_name IN ('certificate_verify', 'certificate_filter', 'certificates_expand') AND target_resolved != ''
       GROUP BY label ORDER BY count DESC LIMIT 10`,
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
       WHERE project_id = {projectId:String} ${evRange} ${sessMode} AND x_pct IS NOT NULL AND y_pct IS NOT NULL
       GROUP BY x, y, section ORDER BY count DESC LIMIT 120`,
      params,
    ),
    clickhouseQuery<Record<string, unknown>>(
      `SELECT target_resolved AS label, count() AS count
       FROM analytics_events FINAL
       WHERE project_id = {projectId:String} ${evRange} ${sessMode} AND event_name = 'language_switch' AND target_resolved != ''
       GROUP BY label ORDER BY count DESC LIMIT 6`,
      params,
    ),
    clickhouseQuery<Record<string, unknown>>(
      `SELECT
        countIf(event_name = 'theme_toggle') AS theme_toggles,
        countIf(event_name = 'tab_hidden') AS tab_hidden,
        countIf(event_name = 'idle') AS idle_count
       FROM analytics_events FINAL
       WHERE project_id = {projectId:String} ${evRange} ${sessMode}`,
      params,
    ),
    clickhouseQuery<Record<string, unknown>>(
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
    ),
    clickhouseQuery<Record<string, unknown>>(
      `SELECT traffic_class AS label, count() AS count
       FROM analytics_http_requests FINAL
       WHERE project_id = {projectId:String} ${reqRange}
       GROUP BY label ORDER BY count DESC`,
      params,
    ),
    clickhouseQuery<Record<string, unknown>>(
      `SELECT path_clean AS label, count() AS count
       FROM analytics_http_requests FINAL
       WHERE project_id = {projectId:String} ${reqRange} AND traffic_class = 'attack_probe'
       GROUP BY label ORDER BY count DESC LIMIT 15`,
      params,
    ),
    clickhouseQuery<Record<string, unknown>>(
      `SELECT raw_host AS label, count() AS count
       FROM analytics_http_requests FINAL
       WHERE project_id = {projectId:String} ${reqRange} AND is_non_standard_port = 1
       GROUP BY label ORDER BY count DESC LIMIT 10`,
      params,
    ),
    clickhouseQuery<Record<string, unknown>>(
      `SELECT country AS label, count() AS count
       FROM analytics_http_requests FINAL
       WHERE project_id = {projectId:String} ${reqRange} AND is_bot_or_noise = 1
       GROUP BY label ORDER BY count DESC LIMIT 12`,
      params,
    ),
    clickhouseQuery<Record<string, unknown>>(
      `SELECT if(asn != '', concat('AS', asn, if(isp != '', concat(' · ', isp), '')), if(isp != '', isp, 'Unknown')) AS label, count() AS count
       FROM analytics_http_requests FINAL
       WHERE project_id = {projectId:String} ${reqRange}
       GROUP BY label ORDER BY count DESC LIMIT 10`,
      params,
    ),
    clickhouseQuery<Record<string, unknown>>(
      `SELECT toString(status_code) AS label, count() AS count
       FROM analytics_http_requests FINAL
       WHERE project_id = {projectId:String} ${reqRange}
       GROUP BY label ORDER BY count DESC LIMIT 10`,
      params,
    ),
    clickhouseQuery<Record<string, unknown>>(
      `SELECT if(tls_protocol != '', tls_protocol, 'none') AS label, count() AS count
       FROM analytics_http_requests FINAL
       WHERE project_id = {projectId:String} ${reqRange}
       GROUP BY label ORDER BY count DESC LIMIT 8`,
      params,
    ),
    clickhouseQuery<Record<string, unknown>>(
      `SELECT if(http_version != '', http_version, 'unknown') AS label, count() AS count
       FROM analytics_http_requests FINAL
       WHERE project_id = {projectId:String} ${reqRange}
       GROUP BY label ORDER BY count DESC LIMIT 8`,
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
       WHERE project_id = {projectId:String} ${reqRange}`,
      params,
    ),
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
  ]);

  const toNamed = (rows: Record<string, unknown>[]): NamedCount[] =>
    rows.map((r) => ({
      label: String(r.label ?? "Unknown"),
      count: Number(r.count ?? 0),
      ...(r.extra !== undefined ? { extra: Number(r.extra) } : {}),
    }));

  const reqKpi = reqKpiRows[0] ?? {};
  const sessKpi = sessKpiRows[0] ?? {};
  const visKpi = visKpiRows[0] ?? {};
  const hw = hardwareRows[0] ?? {};
  const miscEv = miscEvRows[0] ?? {};
  const flags = flagRows[0] ?? {};

  const rawRequests = Number(reqKpi.raw_requests ?? 0);
  const cleanRequests = Number(reqKpi.clean_requests ?? 0);
  const noiseRequests = Number(reqKpi.noise_requests ?? 0);
  const visitorsTotal = Number(visKpi.total ?? 0);
  const returningVisitors = Number(visKpi.returning_count ?? 0);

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
  for (const r of reqDailyRows) {
    const d = ensureDay(String(r.day));
    d.humanRequests = Number(r.human ?? 0);
    d.noiseRequests = Number(r.noise ?? 0);
  }
  for (const r of sessDailyRows) ensureDay(String(r.day)).sessions = Number(r.cnt ?? 0);
  for (const r of evDailyRows) ensureDay(String(r.day)).events = Number(r.cnt ?? 0);

  const scrollOrder = ["0–24%", "25–49%", "50–74%", "75–99%", "100%"];
  const scrollMap = new Map(scrollHistRows.map((r) => [String(r.label), Number(r.count ?? 0)]));

  const sessBotRows = await clickhouseQuery<Record<string, unknown>>(
    `SELECT countIf(webdriver = 1) AS webdriver, countIf(bot_risk = 1) AS bot_risk
     FROM analytics_sessions FINAL WHERE project_id = {projectId:String} ${sessRange}`,
    params,
  );
  const sessBotFlags = sessBotRows[0] ?? {};

  const vitals: WebVitalStat[] = vitalsRows.map((r) => {
    const metric = String(r.metric);
    const p75 = Number(r.p75 ?? 0);
    const round = (v: unknown) => (metric === "CLS" ? Math.round(Number(v ?? 0) * 1000) / 1000 : Math.round(Number(v ?? 0)));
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

  return {
    configured: true,
    hasWebAnalytics: true,
    mode,
    range,
    lastSync,
    syncHistory,
    tableProfiles,
    overview: {
      rawRequests,
      cleanRequests,
      noiseRequests,
      noisePct: rawRequests > 0 ? Math.round((noiseRequests / rawRequests) * 1000) / 10 : 0,
      displayedRequests: Number(reqKpi.displayed_requests ?? 0),
      status2xx: Number(reqKpi.status_2xx ?? 0),
      status404: Number(reqKpi.status_404 ?? 0),
      status5xx: Number(reqKpi.status_5xx ?? 0),
      uniqueIps: Number(reqKpi.unique_ips ?? 0),
      totalBytesOut: Number(reqKpi.total_bytes_out ?? 0),
      sessionsTotal: Number(sessKpi.total ?? 0),
      sessionsClean: Number(sessKpi.clean_count ?? 0),
      sessionsBot: Number(sessKpi.bot_count ?? 0),
      engagedReaders: Number(sessKpi.engaged ?? 0),
      hiringIntent: Number(sessKpi.hiring ?? 0),
      avgDurationSec: Math.round(Number(sessKpi.avg_dur_ms ?? 0) / 1000),
      avgScrollPct: Math.round(Number(sessKpi.avg_scroll ?? 0)),
      totalClicks: Number(sessKpi.total_clicks ?? 0),
      visitorsTotal,
      returningVisitors,
      returningRatePct: visitorsTotal > 0 ? Math.round((returningVisitors / visitorsTotal) * 1000) / 10 : 0,
      eventsTotal: Number(evCountRows[0]?.total ?? 0),
      contactsTotal: Number(contactCountRows[0]?.total ?? 0),
      dailyTrend: [...dayMap.values()].sort((a, b) => a.day.localeCompare(b.day)),
      topCleanPages: toNamed(topCleanPagesRows),
      topCountries: toNamed(topCountriesRows),
    },
    audience: {
      countries: toNamed(topCountriesRows),
      cities: toNamed(citiesRows),
      locales: toNamed(localesRows),
      devices: toNamed(devicesRows),
      browsers: toNamed(browsersRows),
      operatingSystems: toNamed(osRows),
      screens: toNamed(screensRows),
      referrers: toNamed(referrersRows),
      utmSources: toNamed(utmRows),
      networkTypes: toNamed(networkRows),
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
      visitorLoyalty: { newVisitors: Math.max(0, visitorsTotal - returningVisitors), returningVisitors },
    },
    behavior: {
      eventBreakdown: toNamed(eventBreakdownRows),
      topSections: toNamed(sectionsRows),
      topProjectsOpened: toNamed(projectsOpenRows),
      topCertificates: toNamed(certsRows),
      scrollHistogram: scrollOrder.map((label) => ({ label, count: scrollMap.get(label) ?? 0 })),
      clickHeatmap: heatmapRows.map((r) => ({
        x: Number(r.x ?? 0),
        y: Number(r.y ?? 0),
        count: Number(r.count ?? 0),
        section: String(r.section ?? ""),
      })),
      languageSwitches: toNamed(langSwitchRows),
      themeToggles: Number(miscEv.theme_toggles ?? 0),
      tabHiddenCount: Number(miscEv.tab_hidden ?? 0),
      idleCount: Number(miscEv.idle_count ?? 0),
    },
    performance: { vitals },
    security: {
      trafficClasses: toNamed(trafficClassRows),
      topAttackPaths: toNamed(attackPathsRows),
      portProbes: toNamed(portProbesRows),
      topNoiseCountries: toNamed(noiseCountriesRows),
      topAsns: toNamed(asnsRows),
      statusCodes: toNamed(statusCodesRows),
      tlsProtocols: toNamed(tlsRows),
      httpVersions: toNamed(httpVerRows),
      flags: {
        hosting: Number(flags.hosting ?? 0),
        vpnOrProxy: Number(flags.vpn ?? 0),
        tor: Number(flags.tor ?? 0),
        webdriver: Number(sessBotFlags.webdriver ?? 0),
        botRisk: Number(sessBotFlags.bot_risk ?? 0),
        localTest: Number(flags.local_test ?? 0),
        nonStandardPort: Number(flags.non_standard_port ?? 0),
      },
    },
    hygiene: {
      rawTotal: lastSync?.rawRows ?? rawRequests,
      cleanTotal: lastSync?.cleanRows ?? cleanRequests,
      noiseTotal: lastSync?.noiseRows ?? noiseRequests,
      duplicatesRemoved: lastSync?.duplicatesRemoved ?? 0,
      issuesFixed: lastSync?.issuesFixed ?? 0,
      issues: toNamed(hygieneIssuesRows),
    },
  };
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

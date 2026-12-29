const IDENTIFIER_RE = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

export interface ClickHouseConfig {
  url: string;
  user: string;
  password: string;
  database: string;
}

export function getClickHouseConfig(): ClickHouseConfig | null {
  const rawUrl = process.env.CLICKHOUSE_URL?.trim();
  if (!rawUrl) return null;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  const database = process.env.CLICKHOUSE_DATABASE?.trim() || "projectos_analytics";
  if (!IDENTIFIER_RE.test(database)) return null;
  return {
    url: parsed.origin + parsed.pathname.replace(/\/+$/, ""),
    user: process.env.CLICKHOUSE_USER?.trim() || "default",
    password: process.env.CLICKHOUSE_PASSWORD ?? "",
    database,
  };
}

export function clickhouseConfigured(): boolean {
  return getClickHouseConfig() !== null;
}

let cachedAuthKey = "";
let cachedAuthHeader = "";

function authHeaders(config: ClickHouseConfig): Record<string, string> {
  const key = `${config.user}:${config.password}`;
  if (key !== cachedAuthKey) {
    cachedAuthKey = key;
    cachedAuthHeader = `Basic ${Buffer.from(key).toString("base64")}`;
  }
  return { Authorization: cachedAuthHeader };
}

function buildUrl(
  config: ClickHouseConfig,
  params?: Record<string, string | number>,
  includeDatabase = true,
): string {
  const url = new URL(config.url + "/");
  if (includeDatabase) url.searchParams.set("database", config.database);
  url.searchParams.set("date_time_input_format", "best_effort");
  url.searchParams.set("output_format_json_quote_64bit_integers", "0");
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      url.searchParams.set(`param_${key}`, String(value));
    }
  }
  return url.toString();
}

export async function clickhouseExec(
  sql: string,
  params?: Record<string, string | number>,
  options?: { includeDatabase?: boolean; timeoutMs?: number },
): Promise<void> {
  const config = getClickHouseConfig();
  if (!config) throw new Error("ClickHouse is not configured");
  const res = await fetch(buildUrl(config, params, options?.includeDatabase ?? true), {
    method: "POST",
    headers: { ...authHeaders(config), "Content-Type": "text/plain; charset=utf-8" },
    body: sql,
    signal: AbortSignal.timeout(options?.timeoutMs ?? 20_000),
    cache: "no-store",
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`ClickHouse error (${res.status}): ${body.slice(0, 300)}`);
  }
}

export async function clickhouseQuery<T = Record<string, unknown>>(
  sql: string,
  params?: Record<string, string | number>,
  options?: { timeoutMs?: number },
): Promise<T[]> {
  const config = getClickHouseConfig();
  if (!config) throw new Error("ClickHouse is not configured");
  const query = `${sql.trim().replace(/;+\s*$/, "")}\nFORMAT JSONEachRow`;
  const res = await fetch(buildUrl(config, params, true), {
    method: "POST",
    headers: { ...authHeaders(config), "Content-Type": "text/plain; charset=utf-8" },
    body: query,
    signal: AbortSignal.timeout(options?.timeoutMs ?? 20_000),
    cache: "no-store",
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`ClickHouse query failed (${res.status}): ${body.slice(0, 300)}`);
  }
  const text = await res.text();
  if (!text.trim()) return [];
  return text
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as T);
}

export async function clickhouseInsert(
  table: string,
  rows: Record<string, unknown>[],
  chunkSize = 1_000,
): Promise<void> {
  if (!rows.length) return;
  if (!IDENTIFIER_RE.test(table)) throw new Error("Invalid ClickHouse table name");
  const config = getClickHouseConfig();
  if (!config) throw new Error("ClickHouse is not configured");
  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize);
    const payload = chunk.map((row) => JSON.stringify(row)).join("\n") + "\n";
    const url = new URL(config.url + "/");
    url.searchParams.set("database", config.database);
    url.searchParams.set("query", `INSERT INTO ${config.database}.${table} FORMAT JSONEachRow`);
    url.searchParams.set("date_time_input_format", "best_effort");
    const res = await fetch(url.toString(), {
      method: "POST",
      headers: { ...authHeaders(config), "Content-Type": "application/x-ndjson; charset=utf-8" },
      body: payload,
      signal: AbortSignal.timeout(30_000),
      cache: "no-store",
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`ClickHouse insert failed (${res.status}): ${body.slice(0, 300)}`);
    }
  }
}

export interface ClickHouseStatus {
  enabled: boolean;
  connected: boolean;
  database?: string;
  version?: string;
}

export interface ClickHouseTableStat {
  table: string;
  rows: number;
  bytesOnDisk: number;
  parts: number;
}

export interface ClickHouseDiagnostics extends ClickHouseStatus {
  uptimeSeconds?: number;
  activeQueries?: number;
  httpConnections?: number;
  memoryTrackingBytes?: number;
  totalRows?: number;
  bytesOnDisk?: number;
  uncompressedBytes?: number;
  activeParts?: number;
  tableCount?: number;
  tables?: ClickHouseTableStat[];
}

export async function clickhouseStatus(): Promise<ClickHouseStatus> {
  const config = getClickHouseConfig();
  if (!config) return { enabled: false, connected: false };
  try {
    const url = new URL(config.url + "/");
    url.searchParams.set("query", "SELECT version() AS version FORMAT JSONEachRow");
    const res = await fetch(url.toString(), {
      method: "GET",
      headers: authHeaders(config),
      signal: AbortSignal.timeout(3_000),
      cache: "no-store",
    });
    if (!res.ok) return { enabled: true, connected: false, database: config.database };
    const line = (await res.text()).trim().split("\n")[0];
    const parsed = line ? (JSON.parse(line) as { version?: string }) : {};
    return {
      enabled: true,
      connected: true,
      database: config.database,
      version: parsed.version,
    };
  } catch {
    return { enabled: true, connected: false, database: config.database };
  }
}

export async function clickhouseDiagnostics(): Promise<ClickHouseDiagnostics> {
  const status = await clickhouseStatus();
  if (!status.enabled || !status.connected || !status.database) return status;
  try {
    const [uptimeRows, metricRows, summaryRows, tableRows] = await Promise.all([
      clickhouseQuery<{ uptime_seconds: number }>("SELECT uptime() AS uptime_seconds", undefined, {
        timeoutMs: 3_000,
      }),
      clickhouseQuery<{ metric: string; value: number }>(
        "SELECT metric, value FROM system.metrics WHERE metric IN ('Query', 'HTTPConnection', 'MemoryTracking')",
        undefined,
        { timeoutMs: 3_000 },
      ),
      clickhouseQuery<{
        active_parts: number;
        total_rows: number;
        bytes_on_disk: number;
        uncompressed_bytes: number;
        table_count: number;
      }>(
        "SELECT count() AS active_parts, sum(rows) AS total_rows, sum(bytes_on_disk) AS bytes_on_disk, sum(data_uncompressed_bytes) AS uncompressed_bytes, uniqExact(table) AS table_count FROM system.parts WHERE database = {db:String} AND active = 1",
        { db: status.database },
        { timeoutMs: 3_000 },
      ),
      clickhouseQuery<{ table: string; rows: number; bytes_on_disk: number; parts: number }>(
        "SELECT table, sum(rows) AS rows, sum(bytes_on_disk) AS bytes_on_disk, count() AS parts FROM system.parts WHERE database = {db:String} AND active = 1 GROUP BY table ORDER BY bytes_on_disk DESC LIMIT 12",
        { db: status.database },
        { timeoutMs: 3_000 },
      ),
    ]);
    const metrics = new Map(metricRows.map((row) => [row.metric, Number(row.value) || 0]));
    const summary = summaryRows[0];
    return {
      ...status,
      uptimeSeconds: Number(uptimeRows[0]?.uptime_seconds ?? 0),
      activeQueries: metrics.get("Query") ?? 0,
      httpConnections: metrics.get("HTTPConnection") ?? 0,
      memoryTrackingBytes: metrics.get("MemoryTracking") ?? 0,
      totalRows: Number(summary?.total_rows ?? 0),
      bytesOnDisk: Number(summary?.bytes_on_disk ?? 0),
      uncompressedBytes: Number(summary?.uncompressed_bytes ?? 0),
      activeParts: Number(summary?.active_parts ?? 0),
      tableCount: Number(summary?.table_count ?? 0),
      tables: tableRows.map((row) => ({
        table: row.table,
        rows: Number(row.rows ?? 0),
        bytesOnDisk: Number(row.bytes_on_disk ?? 0),
        parts: Number(row.parts ?? 0),
      })),
    };
  } catch {
    return status;
  }
}

const schemaState = globalThis as typeof globalThis & {
  __projectosChSchemaDb?: string;
  __projectosChSchemaPromise?: Promise<void>;
};

export async function ensureClickHouseSchema(force = false): Promise<void> {
  const config = getClickHouseConfig();
  if (!config) throw new Error("ClickHouse is not configured");
  if (!force && schemaState.__projectosChSchemaDb === config.database) return;
  if (!force && schemaState.__projectosChSchemaPromise) return schemaState.__projectosChSchemaPromise;

  const task = (async () => {
    const db = config.database;
    await clickhouseExec(`CREATE DATABASE IF NOT EXISTS ${db}`, undefined, { includeDatabase: false });

    const statements = [
    `CREATE TABLE IF NOT EXISTS ${db}.analytics_http_requests (
      project_id String,
      request_id String,
      received_at DateTime64(3, 'UTC'),
      synced_at DateTime64(3, 'UTC'),
      raw_host String,
      host_canonical LowCardinality(String),
      is_local_test UInt8,
      is_non_standard_port UInt8,
      method LowCardinality(String),
      raw_path String,
      path_clean String,
      status_code UInt16,
      status_class LowCardinality(String),
      request_bytes UInt64,
      response_bytes UInt64,
      country LowCardinality(String),
      country_code LowCardinality(String),
      region String,
      city String,
      isp String,
      asn String,
      ip_version LowCardinality(String),
      ip_masked String,
      ip_hash String,
      http_version LowCardinality(String),
      tls_protocol LowCardinality(String),
      tls_cipher String,
      tls_encrypted UInt8,
      accept_language String,
      referer String,
      referer_host LowCardinality(String),
      sec_ch_ua_platform LowCardinality(String),
      sec_fetch_site LowCardinality(String),
      user_agent String,
      visitor_cookie String,
      is_hosting UInt8,
      is_vpn_or_proxy UInt8,
      is_tor UInt8,
      traffic_class LowCardinality(String),
      is_clean UInt8,
      is_bot_or_noise UInt8,
      quality_issues Array(String)
    ) ENGINE = ReplacingMergeTree(synced_at)
    ORDER BY (project_id, toDate(received_at), request_id)`,

    `CREATE TABLE IF NOT EXISTS ${db}.analytics_sessions (
      project_id String,
      session_id String,
      visitor_id String,
      started_at DateTime64(3, 'UTC'),
      ended_at Nullable(DateTime64(3, 'UTC')),
      synced_at DateTime64(3, 'UTC'),
      duration_ms UInt64,
      duration_clean_ms UInt64,
      page_views UInt32,
      total_clicks UInt32,
      max_scroll_pct UInt8,
      entry_path String,
      exit_path String,
      country LowCardinality(String),
      country_code LowCardinality(String),
      region String,
      city String,
      timezone String,
      geo_timezone String,
      latitude Nullable(Float64),
      longitude Nullable(Float64),
      isp String,
      org String,
      asn String,
      ip_version LowCardinality(String),
      ip_hash String,
      device_type LowCardinality(String),
      browser_name LowCardinality(String),
      browser_version String,
      browser_engine LowCardinality(String),
      os_name LowCardinality(String),
      os_version String,
      screen_w UInt16,
      screen_h UInt16,
      viewport_w UInt16,
      viewport_h UInt16,
      dpr Float32,
      cpu_cores UInt16,
      ram_gb Float32,
      color_scheme LowCardinality(String),
      locale LowCardinality(String),
      reduced_motion UInt8,
      touch_support UInt8,
      hdr_support UInt8,
      effective_type LowCardinality(String),
      rtt_ms UInt32,
      downlink_mbps Float32,
      referrer_host LowCardinality(String),
      utm_source LowCardinality(String),
      utm_medium LowCardinality(String),
      utm_campaign String,
      is_engaged_reader UInt8,
      has_hiring_intent UInt8,
      is_high_tech UInt8,
      bot_risk UInt8,
      webdriver UInt8,
      is_hosting UInt8,
      is_vpn_or_proxy UInt8,
      is_tor UInt8,
      is_bot_session UInt8,
      quality_issues Array(String)
    ) ENGINE = ReplacingMergeTree(synced_at)
    ORDER BY (project_id, toDate(started_at), session_id)`,

    `CREATE TABLE IF NOT EXISTS ${db}.analytics_events (
      project_id String,
      event_id String,
      session_id String,
      visitor_id String,
      occurred_at DateTime64(3, 'UTC'),
      synced_at DateTime64(3, 'UTC'),
      event_name LowCardinality(String),
      path String,
      section_resolved LowCardinality(String),
      target_resolved String,
      metric_name LowCardinality(String),
      metric_value Nullable(Float64),
      percent Nullable(Float64),
      duration_ms Nullable(Float64),
      x_pct Nullable(Float32),
      y_pct Nullable(Float32),
      click_tag LowCardinality(String),
      click_count UInt32,
      device LowCardinality(String),
      browser LowCardinality(String),
      os LowCardinality(String),
      country LowCardinality(String),
      country_code LowCardinality(String),
      city String,
      locale LowCardinality(String),
      language LowCardinality(String),
      referrer_host LowCardinality(String),
      is_bot_session UInt8,
      quality_issues Array(String)
    ) ENGINE = ReplacingMergeTree(synced_at)
    ORDER BY (project_id, toDate(occurred_at), event_id)`,

    `CREATE TABLE IF NOT EXISTS ${db}.analytics_visitors (
      project_id String,
      visitor_id String,
      first_seen_at DateTime64(3, 'UTC'),
      last_seen_at DateTime64(3, 'UTC'),
      synced_at DateTime64(3, 'UTC'),
      visit_count UInt32,
      is_returning UInt8,
      country LowCardinality(String),
      country_code LowCardinality(String),
      city String,
      browser LowCardinality(String),
      os LowCardinality(String),
      device LowCardinality(String),
      isp String,
      locale LowCardinality(String),
      last_path String,
      is_bot_visitor UInt8,
      quality_issues Array(String)
    ) ENGINE = ReplacingMergeTree(synced_at)
    ORDER BY (project_id, visitor_id)`,

    `CREATE TABLE IF NOT EXISTS ${db}.analytics_contacts (
      project_id String,
      contact_id String,
      received_at DateTime64(3, 'UTC'),
      synced_at DateTime64(3, 'UTC'),
      name String,
      email_masked String,
      country LowCardinality(String),
      city String,
      locale LowCardinality(String),
      page_url String,
      message_preview String,
      ip_hash String
    ) ENGINE = ReplacingMergeTree(synced_at)
    ORDER BY (project_id, contact_id)`,

    `CREATE TABLE IF NOT EXISTS ${db}.analytics_table_profiles (
      project_id String,
      table_name String,
      source_type LowCardinality(String),
      synced_at DateTime64(3, 'UTC'),
      raw_rows UInt64,
      clean_rows UInt64,
      noise_rows UInt64,
      duplicates_removed UInt64,
      null_cells UInt64,
      column_count UInt32,
      columns_json String
    ) ENGINE = ReplacingMergeTree(synced_at)
    ORDER BY (project_id, source_type, table_name)`,

    `CREATE TABLE IF NOT EXISTS ${db}.analytics_sync_runs (
      project_id String,
      sync_id String,
      started_at DateTime64(3, 'UTC'),
      duration_ms UInt32,
      status LowCardinality(String),
      raw_rows UInt64,
      clean_rows UInt64,
      noise_rows UInt64,
      duplicates_removed UInt64,
      issues_fixed UInt64,
      source_tables_json String,
      issue_breakdown_json String,
      error_message String
    ) ENGINE = MergeTree()
    ORDER BY (project_id, started_at)`,
  ];

    for (const statement of statements) {
      await clickhouseExec(statement);
    }
    schemaState.__projectosChSchemaDb = config.database;
  })().finally(() => {
    schemaState.__projectosChSchemaPromise = undefined;
  });

  schemaState.__projectosChSchemaPromise = task;
  return task;
}

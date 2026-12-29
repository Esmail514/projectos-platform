import { createHash } from "node:crypto";

export type TrafficClass =
  | "human_candidate"
  | "static_asset"
  | "bot_crawler"
  | "datacenter"
  | "port_probe"
  | "attack_probe"
  | "local_test";

const BOT_UA_RE =
  /(bot|crawl|spider|slurp|curl|wget|python|httpx|go-http-client|censys|shodan|zgrab|nikto|nuclei|masscan|gptbot|bytespider|ahrefs|semrush|mj12|bingpreview|facebookexternalhit|twitterbot|whatsapp|telegrambot|headless|lighthouse|uptime|pingdom|httpclient|axios|node-fetch|libwww|scrapy|petalbot|claudebot|anthropic|perplexity|amazonbot|applebot|yandex)/i;

const ATTACK_PATH_RE =
  /(\/wp-admin|\/wp-includes|\/wp-login|\/wp-content|\/wp-json|\/wp-config|\/wp-cron|\/wordpress|wlwmanifest\.xml|xmlrpc\.php|\/\.env|\/\.git|\/\.aws|\/\.ds_store|\/phpmyadmin|\/pma\/|\/phpinfo|\/server-status|\/cgi-bin|\/actuator|\/vendor\/|\/etc\/passwd|\/solr|\/eval|\/shell|\/admin\.php|\/setup\.php|\/install\.php|\/config\.json|\/backup|\.(php|asp|aspx|jsp|bak|ini|sql|env|conf|swp)(\/|$|\?))/i;

const CRAWLER_PATH_RE = /^\/(robots\.txt|sitemap\.xml|sitemap_index\.xml|ads\.txt|security\.txt|\.well-known\/)/i;

const STATIC_EXT_RE = /\.(css|js|mjs|cjs|map|png|jpe?g|webp|avif|gif|svg|ico|woff2?|ttf|otf|eot|pdf|mp4|webm)$/i;

const LOCAL_HOST_RE = /^(localhost|127\.0\.0\.1|0\.0\.0\.0|::1|\[::1\])$/i;

function str(value: unknown, max = 500): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, max);
}

function nullableNum(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function num(value: unknown, fallback = 0): number {
  return nullableNum(value) ?? fallback;
}

function bool(value: unknown): boolean {
  if (value === true || value === 1 || value === "true" || value === "1") return true;
  return false;
}

function asObject(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
  if (typeof value === "string" && value.trim().startsWith("{")) {
    try {
      const parsed = JSON.parse(value);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
    } catch {
      return {};
    }
  }
  return {};
}

export function hashIp(ip: string): string {
  const clean = ip.trim();
  if (!clean) return "";
  return createHash("sha256").update(clean).digest("hex").slice(0, 16);
}

export function maskIp(ip: string): string {
  const clean = ip.trim();
  if (!clean) return "";
  if (clean.includes(":")) {
    const parts = clean.split(":").slice(0, 3).join(":");
    return `${parts}::*`;
  }
  const parts = clean.split(".");
  if (parts.length === 4) return `${parts[0]}.${parts[1]}.${parts[2]}.x`;
  return clean.slice(0, 6) + "*";
}

export function toClickHouseDateTime(value: unknown, fallback: Date): string {
  let date: Date | null = null;
  if (value instanceof Date && Number.isFinite(value.getTime())) date = value;
  else if (typeof value === "string" && value.trim()) {
    const parsed = new Date(value);
    if (Number.isFinite(parsed.getTime())) date = parsed;
  }
  const chosen = date ?? fallback;
  return chosen.toISOString().replace("T", " ").replace("Z", "");
}

export function canonicalizeHost(rawHost: string): {
  hostCanonical: string;
  isLocalTest: boolean;
  isNonStandardPort: boolean;
} {
  const trimmed = rawHost.trim().toLowerCase();
  if (!trimmed) return { hostCanonical: "unknown", isLocalTest: false, isNonStandardPort: false };
  let hostname = trimmed;
  let port = "";
  const ipv6Match = trimmed.match(/^(\[[^\]]+\])(?::(\d+))?$/);
  if (ipv6Match) {
    hostname = ipv6Match[1];
    port = ipv6Match[2] ?? "";
  } else {
    const idx = trimmed.lastIndexOf(":");
    if (idx > -1 && /^\d+$/.test(trimmed.slice(idx + 1))) {
      hostname = trimmed.slice(0, idx);
      port = trimmed.slice(idx + 1);
    }
  }
  const isLocalTest = LOCAL_HOST_RE.test(hostname);
  const isNonStandardPort = !isLocalTest && port !== "" && port !== "80" && port !== "443";
  const hostCanonical = hostname.replace(/^www\./, "") || "unknown";
  return { hostCanonical, isLocalTest, isNonStandardPort };
}

export function cleanPath(rawPath: string): string {
  const stripped = rawPath.split("?")[0]?.split("#")[0] ?? "/";
  let normalized = stripped.replace(/\/{2,}/g, "/").trim();
  if (!normalized) return "/";
  if (!normalized.startsWith("/")) normalized = "/" + normalized;
  if (normalized.length > 1) normalized = normalized.replace(/\/+$/, "");
  return normalized.slice(0, 500);
}

export function cleanRefererHost(
  rawReferer: string,
  canonicalHost: string,
): { refererHost: string; selfReferral: boolean } {
  const trimmed = rawReferer.trim();
  if (!trimmed || trimmed === "-" || trimmed.toLowerCase() === "direct") {
    return { refererHost: "direct", selfReferral: false };
  }
  let host = trimmed.toLowerCase();
  try {
    const parsed = new URL(trimmed.includes("://") ? trimmed : `https://${trimmed}`);
    host = parsed.hostname.toLowerCase();
  } catch {
    host = host.split("/")[0]?.split(":")[0] ?? "";
  }
  host = host.replace(/^www\./, "");
  if (!host) return { refererHost: "direct", selfReferral: false };
  if (canonicalHost && host === canonicalHost) {
    return { refererHost: "direct", selfReferral: true };
  }
  return { refererHost: host.slice(0, 120), selfReferral: false };
}

export function normalizeCountry(raw: string): { value: string; missing: boolean } {
  const trimmed = raw.trim();
  if (!trimmed || ["unknown", "-", "n/a", "null", "none"].includes(trimmed.toLowerCase())) {
    return { value: "Unknown", missing: true };
  }
  return { value: trimmed.slice(0, 80), missing: false };
}

export function classifyTraffic(input: {
  pathClean: string;
  userAgent: string;
  isLocalTest: boolean;
  isNonStandardPort: boolean;
  isHosting: boolean;
  isTor: boolean;
  statusCode: number;
}): TrafficClass {
  if (input.isLocalTest) return "local_test";
  if (input.isNonStandardPort) return "port_probe";
  if (ATTACK_PATH_RE.test(input.pathClean)) return "attack_probe";
  if (CRAWLER_PATH_RE.test(input.pathClean) || BOT_UA_RE.test(input.userAgent)) return "bot_crawler";
  if (input.statusCode === 404 && !/^\/(favicon\.ico|favicon\.png|apple-touch-icon)/i.test(input.pathClean)) {
    return "attack_probe";
  }
  if (STATIC_EXT_RE.test(input.pathClean)) return "static_asset";
  if (input.isHosting || input.isTor) return "datacenter";
  return "human_candidate";
}

export interface CleanHttpRequest {
  project_id: string;
  request_id: string;
  received_at: string;
  synced_at: string;
  raw_host: string;
  host_canonical: string;
  is_local_test: number;
  is_non_standard_port: number;
  method: string;
  raw_path: string;
  path_clean: string;
  status_code: number;
  status_class: string;
  request_bytes: number;
  response_bytes: number;
  country: string;
  country_code: string;
  region: string;
  city: string;
  isp: string;
  asn: string;
  ip_version: string;
  ip_masked: string;
  ip_hash: string;
  http_version: string;
  tls_protocol: string;
  tls_cipher: string;
  tls_encrypted: number;
  accept_language: string;
  referer: string;
  referer_host: string;
  sec_ch_ua_platform: string;
  sec_fetch_site: string;
  user_agent: string;
  visitor_cookie: string;
  is_hosting: number;
  is_vpn_or_proxy: number;
  is_tor: number;
  traffic_class: TrafficClass;
  is_clean: number;
  is_bot_or_noise: number;
  quality_issues: string[];
}

export function cleanHttpRequestRow(
  projectId: string,
  fallbackId: string,
  createdAt: Date,
  data: Record<string, unknown>,
  syncedAt: string,
): CleanHttpRequest {
  const issues: string[] = [];
  const rawHost = str(data.host, 200);
  const { hostCanonical, isLocalTest, isNonStandardPort } = canonicalizeHost(rawHost);
  if (isLocalTest) issues.push("local_host");
  if (isNonStandardPort) issues.push("non_standard_port");
  if (rawHost.toLowerCase().startsWith("www.")) issues.push("host_normalized");

  const rawPath = str(data.path, 500) || "/";
  const pathClean = cleanPath(rawPath);
  if (rawPath !== pathClean) issues.push("path_normalized");

  const userAgent = str(data.user_agent, 600);
  if (!userAgent) issues.push("missing_ua");

  const statusCode = Math.max(0, Math.min(599, Math.round(num(data.status_code, 0))));
  const statusClass = statusCode >= 100 ? `${Math.floor(statusCode / 100)}xx` : "0xx";
  if (statusCode === 404) issues.push("error_404");
  else if (statusCode >= 500) issues.push("error_5xx");

  const isHosting = bool(data.is_hosting);
  const isVpn = bool(data.is_vpn_or_proxy);
  const isTor = bool(data.is_tor);
  if (isHosting) issues.push("hosting_ip");
  if (isVpn) issues.push("vpn_proxy");
  if (isTor) issues.push("tor_ip");

  const trafficClass = classifyTraffic({
    pathClean,
    userAgent,
    isLocalTest,
    isNonStandardPort,
    isHosting,
    isTor,
    statusCode,
  });
  if (trafficClass === "attack_probe") issues.push("attack_probe");
  if (trafficClass === "bot_crawler") issues.push("bot_ua");

  const country = normalizeCountry(str(data.country, 80));
  if (country.missing) issues.push("missing_country");

  const rawReferer = str(data.referer, 400);
  const { refererHost, selfReferral } = cleanRefererHost(rawReferer, hostCanonical);
  if (selfReferral) issues.push("self_referral");

  const ipRaw = str(data.ip_address, 80);
  const isClean = !isLocalTest && !isNonStandardPort && (trafficClass === "human_candidate" || trafficClass === "static_asset");

  return {
    project_id: projectId,
    request_id: str(data.request_id, 120) || fallbackId,
    received_at: toClickHouseDateTime(data.received_at, createdAt),
    synced_at: syncedAt,
    raw_host: rawHost,
    host_canonical: hostCanonical,
    is_local_test: isLocalTest ? 1 : 0,
    is_non_standard_port: isNonStandardPort ? 1 : 0,
    method: (str(data.method, 16) || "GET").toUpperCase(),
    raw_path: rawPath,
    path_clean: pathClean,
    status_code: statusCode,
    status_class: statusClass,
    request_bytes: Math.max(0, Math.round(num(data.request_bytes, 0))),
    response_bytes: Math.max(0, Math.round(num(data.response_bytes, 0))),
    country: country.value,
    country_code: str(data.country_code, 8).toUpperCase(),
    region: str(data.region, 80),
    city: str(data.city, 80) || "Unknown",
    isp: str(data.isp, 160),
    asn: str(data.asn, 40),
    ip_version: str(data.ip_version, 16),
    ip_masked: maskIp(ipRaw),
    ip_hash: hashIp(ipRaw),
    http_version: str(data.http_version, 24),
    tls_protocol: str(data.tls_protocol, 24),
    tls_cipher: str(data.tls_cipher, 80),
    tls_encrypted: bool(data.tls_encrypted) ? 1 : 0,
    accept_language: str(data.accept_language, 120),
    referer: rawReferer,
    referer_host: refererHost,
    sec_ch_ua_platform: str(data.sec_ch_ua_platform, 40).replaceAll('"', ""),
    sec_fetch_site: str(data.sec_fetch_site, 40),
    user_agent: userAgent,
    visitor_cookie: str(data.visitor_cookie, 120),
    is_hosting: isHosting ? 1 : 0,
    is_vpn_or_proxy: isVpn ? 1 : 0,
    is_tor: isTor ? 1 : 0,
    traffic_class: trafficClass,
    is_clean: isClean ? 1 : 0,
    is_bot_or_noise: isClean ? 0 : 1,
    quality_issues: issues,
  };
}

export interface CleanSession {
  project_id: string;
  session_id: string;
  visitor_id: string;
  started_at: string;
  ended_at: string | null;
  synced_at: string;
  duration_ms: number;
  duration_clean_ms: number;
  page_views: number;
  total_clicks: number;
  max_scroll_pct: number;
  entry_path: string;
  exit_path: string;
  country: string;
  country_code: string;
  region: string;
  city: string;
  timezone: string;
  geo_timezone: string;
  latitude: number | null;
  longitude: number | null;
  isp: string;
  org: string;
  asn: string;
  ip_version: string;
  ip_hash: string;
  device_type: string;
  browser_name: string;
  browser_version: string;
  browser_engine: string;
  os_name: string;
  os_version: string;
  screen_w: number;
  screen_h: number;
  viewport_w: number;
  viewport_h: number;
  dpr: number;
  cpu_cores: number;
  ram_gb: number;
  color_scheme: string;
  locale: string;
  reduced_motion: number;
  touch_support: number;
  hdr_support: number;
  effective_type: string;
  rtt_ms: number;
  downlink_mbps: number;
  referrer_host: string;
  utm_source: string;
  utm_medium: string;
  utm_campaign: string;
  is_engaged_reader: number;
  has_hiring_intent: number;
  is_high_tech: number;
  bot_risk: number;
  webdriver: number;
  is_hosting: number;
  is_vpn_or_proxy: number;
  is_tor: number;
  is_bot_session: number;
  quality_issues: string[];
}

const MAX_REASONABLE_SESSION_MS = 4 * 60 * 60 * 1_000;

export function cleanSessionRow(
  projectId: string,
  fallbackId: string,
  createdAt: Date,
  data: Record<string, unknown>,
  syncedAt: string,
  canonicalHost = "",
): CleanSession {
  const issues: string[] = [];
  const rawDuration = Math.max(0, Math.round(num(data.duration_ms, 0)));
  let durationClean = rawDuration;
  if (rawDuration === 0) issues.push("zero_duration");
  else if (rawDuration > MAX_REASONABLE_SESSION_MS) {
    durationClean = MAX_REASONABLE_SESSION_MS;
    issues.push("duration_outlier");
  }

  const rawScroll = num(data.max_scroll_pct, 0);
  const maxScroll = Math.max(0, Math.min(100, Math.round(rawScroll)));
  if (rawScroll < 0 || rawScroll > 100) issues.push("scroll_clamped");

  const botRisk = bool(data.bot_risk);
  const webdriver = bool(data.webdriver);
  const isHosting = bool(data.is_hosting);
  const isVpn = bool(data.is_vpn_or_proxy);
  const isTor = bool(data.is_tor);
  if (botRisk) issues.push("bot_risk");
  if (webdriver) issues.push("webdriver");
  if (isHosting) issues.push("hosting_ip");
  if (isVpn) issues.push("vpn_proxy");
  if (isTor) issues.push("tor_ip");

  const country = normalizeCountry(str(data.country, 80));
  if (country.missing) issues.push("missing_country");

  const { refererHost, selfReferral } = cleanRefererHost(str(data.referrer_host, 200), canonicalHost);
  if (selfReferral) issues.push("self_referral");

  const isBotSession = botRisk || webdriver || isHosting || isTor;
  const endedRaw = str(data.ended_at, 64);

  return {
    project_id: projectId,
    session_id: str(data.session_id, 120) || fallbackId,
    visitor_id: str(data.visitor_id, 120),
    started_at: toClickHouseDateTime(data.started_at, createdAt),
    ended_at: endedRaw ? toClickHouseDateTime(endedRaw, createdAt) : null,
    synced_at: syncedAt,
    duration_ms: rawDuration,
    duration_clean_ms: durationClean,
    page_views: Math.max(0, Math.round(num(data.page_views, 0))),
    total_clicks: Math.max(0, Math.round(num(data.total_clicks, 0))),
    max_scroll_pct: maxScroll,
    entry_path: cleanPath(str(data.entry_path, 300) || "/"),
    exit_path: cleanPath(str(data.exit_path, 300) || "/"),
    country: country.value,
    country_code: str(data.country_code, 8).toUpperCase(),
    region: str(data.region, 80),
    city: str(data.city, 80) || "Unknown",
    timezone: str(data.timezone, 80),
    geo_timezone: str(data.geo_timezone, 80),
    latitude: nullableNum(data.latitude),
    longitude: nullableNum(data.longitude),
    isp: str(data.isp, 160),
    org: str(data.org, 160),
    asn: str(data.asn, 40),
    ip_version: str(data.ip_version, 16),
    ip_hash: hashIp(str(data.ip_address, 80)),
    device_type: (str(data.device_type, 32) || "unknown").toLowerCase(),
    browser_name: str(data.browser_name, 64) || "Unknown",
    browser_version: str(data.browser_version, 40),
    browser_engine: str(data.browser_engine, 40),
    os_name: str(data.os_name, 64) || "Unknown",
    os_version: str(data.os_version, 40),
    screen_w: Math.max(0, Math.min(65535, Math.round(num(data.screen_w, 0)))),
    screen_h: Math.max(0, Math.min(65535, Math.round(num(data.screen_h, 0)))),
    viewport_w: Math.max(0, Math.min(65535, Math.round(num(data.viewport_w, 0)))),
    viewport_h: Math.max(0, Math.min(65535, Math.round(num(data.viewport_h, 0)))),
    dpr: Math.max(0, num(data.dpr, 1)),
    cpu_cores: Math.max(0, Math.min(65535, Math.round(num(data.cpu_cores, 0)))),
    ram_gb: Math.max(0, num(data.ram_gb, 0)),
    color_scheme: (str(data.color_scheme, 24) || "unknown").toLowerCase(),
    locale: str(data.locale, 24) || "unknown",
    reduced_motion: bool(data.reduced_motion) ? 1 : 0,
    touch_support: bool(data.touch_support) ? 1 : 0,
    hdr_support: bool(data.hdr_support) ? 1 : 0,
    effective_type: (str(data.effective_type, 24) || "unknown").toLowerCase(),
    rtt_ms: Math.max(0, Math.round(num(data.rtt_ms, 0))),
    downlink_mbps: Math.max(0, num(data.downlink_mbps, 0)),
    referrer_host: refererHost,
    utm_source: str(data.utm_source, 80) || "none",
    utm_medium: str(data.utm_medium, 80) || "none",
    utm_campaign: str(data.utm_campaign, 120) || "none",
    is_engaged_reader: bool(data.is_engaged_reader) ? 1 : 0,
    has_hiring_intent: bool(data.has_hiring_intent) ? 1 : 0,
    is_high_tech: bool(data.is_high_tech) ? 1 : 0,
    bot_risk: botRisk ? 1 : 0,
    webdriver: webdriver ? 1 : 0,
    is_hosting: isHosting ? 1 : 0,
    is_vpn_or_proxy: isVpn ? 1 : 0,
    is_tor: isTor ? 1 : 0,
    is_bot_session: isBotSession ? 1 : 0,
    quality_issues: issues,
  };
}

export interface CleanEvent {
  project_id: string;
  event_id: string;
  session_id: string;
  visitor_id: string;
  occurred_at: string;
  synced_at: string;
  event_name: string;
  path: string;
  section_resolved: string;
  target_resolved: string;
  metric_name: string;
  metric_value: number | null;
  percent: number | null;
  duration_ms: number | null;
  x_pct: number | null;
  y_pct: number | null;
  click_tag: string;
  click_count: number;
  device: string;
  browser: string;
  os: string;
  country: string;
  country_code: string;
  city: string;
  locale: string;
  language: string;
  referrer_host: string;
  is_bot_session: number;
  quality_issues: string[];
}

export function cleanEventRow(
  projectId: string,
  fallbackId: string,
  createdAt: Date,
  data: Record<string, unknown>,
  botSessionIds: Set<string>,
  syncedAt: string,
  canonicalHost = "",
): CleanEvent {
  const issues: string[] = [];
  const props = asObject(data.properties_json);
  const eventName = str(data.event_name, 64) || "unknown";
  const rawSection = str(data.section, 80);
  const rawTarget = str(data.target, 160);
  const propSection = str(props.section, 80);
  const propTarget = str(props.target, 160);

  let sectionResolved = rawSection || propSection;
  if (!sectionResolved && eventName === "section_view" && propTarget) {
    sectionResolved = propTarget;
  }
  if (!rawSection && sectionResolved) issues.push("section_backfilled");

  const targetResolved = rawTarget || propTarget;
  if (!rawTarget && targetResolved) issues.push("target_backfilled");

  const metricName = eventName === "web_vital" ? targetResolved.toUpperCase() : "";
  const metricValue = nullableNum(data.metric_value) ?? nullableNum(props.value);
  const percent = nullableNum(data.percent) ?? nullableNum(props.percent);
  const durationMs = nullableNum(data.duration_ms) ?? nullableNum(props.duration_ms);
  const xPct = nullableNum(data.x_pct) ?? nullableNum(props.x_pct);
  const yPct = nullableNum(data.y_pct) ?? nullableNum(props.y_pct);
  if ((data.x_pct == null && xPct !== null) || (data.y_pct == null && yPct !== null)) {
    issues.push("coords_backfilled");
  }

  const sessionId = str(data.session_id, 120);
  const isBot = sessionId !== "" && botSessionIds.has(sessionId);
  if (isBot) issues.push("bot_session_event");

  const country = normalizeCountry(str(data.country, 80));
  if (country.missing) issues.push("missing_country");
  const { refererHost, selfReferral } = cleanRefererHost(str(data.referrer_host, 200), canonicalHost);
  if (selfReferral) issues.push("self_referral");

  return {
    project_id: projectId,
    event_id: str(data.event_id, 120) || fallbackId,
    session_id: sessionId,
    visitor_id: str(data.visitor_id, 120),
    occurred_at: toClickHouseDateTime(data.occurred_at, createdAt),
    synced_at: syncedAt,
    event_name: eventName,
    path: cleanPath(str(data.path, 300) || "/"),
    section_resolved: sectionResolved || "",
    target_resolved: targetResolved || "",
    metric_name: metricName,
    metric_value: metricValue,
    percent: percent === null ? null : Math.max(0, Math.min(100, percent)),
    duration_ms: durationMs === null ? null : Math.max(0, durationMs),
    x_pct: xPct === null ? null : Math.max(0, Math.min(100, xPct)),
    y_pct: yPct === null ? null : Math.max(0, Math.min(100, yPct)),
    click_tag: str(props.tag, 40).toLowerCase(),
    click_count: Math.max(1, Math.round(num(props.count, 1))),
    device: (str(data.device, 32) || "unknown").toLowerCase(),
    browser: str(data.browser, 64) || "Unknown",
    os: str(data.os, 64) || "Unknown",
    country: country.value,
    country_code: str(data.country_code, 8).toUpperCase(),
    city: str(data.city, 80) || "Unknown",
    locale: str(data.locale, 24) || "unknown",
    language: str(data.language, 24) || "unknown",
    referrer_host: refererHost,
    is_bot_session: isBot ? 1 : 0,
    quality_issues: issues,
  };
}

export interface CleanVisitor {
  project_id: string;
  visitor_id: string;
  first_seen_at: string;
  last_seen_at: string;
  synced_at: string;
  visit_count: number;
  is_returning: number;
  country: string;
  country_code: string;
  city: string;
  browser: string;
  os: string;
  device: string;
  isp: string;
  locale: string;
  last_path: string;
  is_bot_visitor: number;
  quality_issues: string[];
}

export function cleanVisitorRow(
  projectId: string,
  fallbackId: string,
  createdAt: Date,
  data: Record<string, unknown>,
  botVisitorIds: Set<string>,
  syncedAt: string,
): CleanVisitor {
  const issues: string[] = [];
  const visitorId = str(data.visitor_id, 120) || fallbackId;
  const country = normalizeCountry(str(data.last_country ?? data.country, 80));
  if (country.missing) issues.push("missing_country");
  const isBot = botVisitorIds.has(visitorId);
  if (isBot) issues.push("bot_visitor");
  return {
    project_id: projectId,
    visitor_id: visitorId,
    first_seen_at: toClickHouseDateTime(data.first_seen_at, createdAt),
    last_seen_at: toClickHouseDateTime(data.last_seen_at ?? data.updated_at, createdAt),
    synced_at: syncedAt,
    visit_count: Math.max(1, Math.round(num(data.visit_count, 1))),
    is_returning: bool(data.is_returning) || num(data.visit_count, 1) > 1 ? 1 : 0,
    country: country.value,
    country_code: str(data.last_country_code ?? data.country_code, 8).toUpperCase(),
    city: str(data.last_city ?? data.city, 80) || "Unknown",
    browser: str(data.last_browser ?? data.browser, 64) || "Unknown",
    os: str(data.last_os ?? data.os, 64) || "Unknown",
    device: (str(data.last_device ?? data.device, 32) || "unknown").toLowerCase(),
    isp: str(data.last_isp ?? data.isp, 160),
    locale: str(data.last_locale ?? data.locale, 24) || "unknown",
    last_path: cleanPath(str(data.last_path, 300) || "/"),
    is_bot_visitor: isBot ? 1 : 0,
    quality_issues: issues,
  };
}

export interface CleanContact {
  project_id: string;
  contact_id: string;
  received_at: string;
  synced_at: string;
  name: string;
  email_masked: string;
  country: string;
  city: string;
  locale: string;
  page_url: string;
  message_preview: string;
  ip_hash: string;
}

export function maskEmail(email: string): string {
  const clean = email.trim();
  const [local, domain] = clean.split("@");
  if (!local || !domain) return clean ? "***" : "";
  const prefix = local.slice(0, Math.min(2, local.length));
  return `${prefix}***@${domain}`;
}

export function cleanContactRow(
  projectId: string,
  fallbackId: string,
  createdAt: Date,
  data: Record<string, unknown>,
  syncedAt: string,
): CleanContact {
  const country = normalizeCountry(str(data.country, 80));
  return {
    project_id: projectId,
    contact_id: str(data.contact_id, 120) || fallbackId,
    received_at: toClickHouseDateTime(data.received_at, createdAt),
    synced_at: syncedAt,
    name: str(data.name, 160),
    email_masked: maskEmail(str(data.email, 200)),
    country: country.value,
    city: str(data.city, 80) || "Unknown",
    locale: str(data.locale, 24) || "unknown",
    page_url: str(data.page_url, 300),
    message_preview: str(data.message, 240),
    ip_hash: hashIp(str(data.ip_address, 80)),
  };
}

export function dedupByKey<T>(rows: T[], keyOf: (row: T) => string): { rows: T[]; duplicatesRemoved: number } {
  const map = new Map<string, T>();
  let duplicatesRemoved = 0;
  for (const row of rows) {
    const key = keyOf(row);
    if (map.has(key)) duplicatesRemoved++;
    map.set(key, row);
  }
  return { rows: [...map.values()], duplicatesRemoved };
}

export function tallyIssues(rows: { quality_issues: string[] }[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const row of rows) {
    for (const issue of row.quality_issues) {
      counts[issue] = (counts[issue] ?? 0) + 1;
    }
  }
  return counts;
}

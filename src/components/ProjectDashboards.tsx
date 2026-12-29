"use client";

import { memo, startTransition, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  BarChart3,
  CheckCircle2,
  Database,
  Download,
  Gauge,
  Globe2,
  LayoutGrid,
  Mail,
  Maximize2,
  Minimize2,
  MousePointerClick,
  Printer,
  RefreshCw,
  RotateCw,
  Route,
  ShieldAlert,
  Sparkles,
  Table2,
  TrendingDown,
  TrendingUp,
  Users,
} from "lucide-react";
import { ShimmerBlock, ShimmerCardGrid, ShimmerStatus } from "@/components/Shimmer";
import { useToast } from "@/components/ToastProvider";
import { DonutChart, SmoothAreaChart, Sparkline } from "@/components/analytics/Charts";
import { ContactsSection, JourneysSection, LivePulseBar } from "@/components/analytics/JourneysAndLeads";
import { WidgetsSection } from "@/components/analytics/WidgetsSection";
import { WorldMap } from "@/components/analytics/WorldMap";
import type {
  AnalyticsMode,
  AnalyticsRange,
  DashboardAudience,
  DashboardBehavior,
  DashboardHygiene,
  DashboardMeta,
  DashboardOverview,
  DashboardPerformance,
  DashboardSectionDataMap,
  DashboardSectionKey,
  DashboardSecurity,
  ExportDataset,
  NamedCount,
  WebVitalStat,
} from "@/lib/analytics-queries";
import type { Language } from "@/lib/i18n";
import type { Project } from "@/types";

type SubTab = DashboardSectionKey | "journeys" | "contacts" | "widgets";
type CoreSection = DashboardSectionKey;

const CORE_SECTIONS = new Set<string>(["overview", "audience", "behavior", "performance", "security", "hygiene"]);
const isCoreSection = (tab: SubTab): tab is CoreSection => CORE_SECTIONS.has(tab);

const fmt = (n: number) => n.toLocaleString("en-US");
const fmtBytes = (bytes: number) => {
  if (!bytes) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
};
const fmtDuration = (sec: number) => {
  if (!sec) return "0s";
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
};

const ISSUE_LABELS: Record<string, { ar: string; en: string }> = {
  error_404: { ar: "طلبات 404 غير موجودة", en: "404 Not Found" },
  error_5xx: { ar: "أخطاء خادم 5xx", en: "5xx Server Error" },
  attack_probe: { ar: "محاولات فحص وهجمات (WP/.env/PHP)", en: "Attack & Exploit Probes" },
  bot_ua: { ar: "بوتات وزواحف (User-Agent / robots)", en: "Bot & Crawler User-Agents" },
  hosting_ip: { ar: "عناوين مراكز بيانات / استضافة", en: "Datacenter / Hosting IPs" },
  vpn_proxy: { ar: "اتصالات VPN أو Proxy", en: "VPN / Proxy Connections" },
  tor_ip: { ar: "شبكة Tor", en: "Tor Exit Nodes" },
  local_host: { ar: "اختبارات محلية (127.0.0.1)", en: "Localhost Test Traffic" },
  non_standard_port: { ar: "مسح منافذ غير قياسية", en: "Non-Standard Port Probes" },
  host_normalized: { ar: "توحيد النطاق (إزالة www)", en: "Canonicalized Host (www)" },
  path_normalized: { ar: "تنظيف وتوحيد المسار", en: "Normalized URL Path" },
  self_referral: { ar: "إزالة الإحالات الذاتية", en: "Stripped Self-Referrals" },
  missing_country: { ar: "دولة مفقودة تم توحيدها لـ Unknown", en: "Missing Country -> Unknown" },
  missing_ua: { ar: "User-Agent مفقود", en: "Missing User-Agent" },
  bot_risk: { ar: "جلسات مشبوهة (bot_risk)", en: "Flagged bot_risk Sessions" },
  webdriver: { ar: "متصفح آلي (WebDriver)", en: "Automated WebDriver" },
  bot_session_event: { ar: "أحداث تابعة لجلسات بوت", en: "Events from Bot Sessions" },
  bot_visitor: { ar: "زوار مصنفون كآليين", en: "Automated Visitor Profiles" },
  section_backfilled: { ar: "استخراج section من properties_json", en: "Backfilled section from JSON" },
  target_backfilled: { ar: "استخراج target من properties_json", en: "Backfilled target from JSON" },
  coords_backfilled: { ar: "استخراج إحداثيات النقرات x/y", en: "Backfilled Click Coords x/y" },
  duration_outlier: { ar: "تحديد سقف للقيم الشاذة للمدة", en: "Capped Duration Outliers" },
  zero_duration: { ar: "جلسات مدتها صفر", en: "Zero-Duration Sessions" },
  scroll_clamped: { ar: "تصحيح نسبة التمرير (0–100%)", en: "Clamped Scroll % (0–100)" },
};

const TRAFFIC_CLASS_LABELS: Record<string, { ar: string; en: string; color: string }> = {
  human_candidate: { ar: "زيارات بشرية نظيفة", en: "Clean Human", color: "bg-emerald-500" },
  static_asset: { ar: "ملفات ثابتة", en: "Static Assets", color: "bg-sky-500" },
  attack_probe: { ar: "محاولات هجوم/مسح", en: "Attack Probes", color: "bg-rose-500" },
  bot_crawler: { ar: "بوتات وزواحف", en: "Bots & Crawlers", color: "bg-amber-500" },
  datacenter: { ar: "مراكز بيانات / استضافة", en: "Datacenter IPs", color: "bg-violet-500" },
  port_probe: { ar: "مسح منافذ غير قياسية", en: "Port Probes", color: "bg-orange-500" },
  local_test: { ar: "اختبارات محلية", en: "Local Tests", color: "bg-zinc-500" },
};

// Granular client-side LRU cache so switching tabs/filters never reloads unchanged data.
const CLIENT_CACHE_TTL_MS = 60_000;
const CLIENT_CACHE_MAX = 120;
const sectionCache = new Map<string, { value: DashboardSectionDataMap[CoreSection]; expiresAt: number }>();
const metaCache = new Map<string, { value: DashboardMeta; expiresAt: number }>();
const inFlightRequests = new Map<
  string,
  Promise<{ meta?: DashboardMeta; data: DashboardSectionDataMap[CoreSection] | null }>
>();

function sectionCacheKey(projectId: string, section: CoreSection, mode: AnalyticsMode, range: AnalyticsRange): string {
  if (section === "hygiene") return `${projectId}:hygiene`;
  if (section === "security") return `${projectId}:security:${range}`;
  return `${projectId}:${section}:${mode}:${range}`;
}

function readCache<T>(map: Map<string, { value: T; expiresAt: number }>, key: string): T | undefined {
  const entry = map.get(key);
  if (!entry) return undefined;
  if (entry.expiresAt <= Date.now()) {
    map.delete(key);
    return undefined;
  }
  map.delete(key);
  map.set(key, entry);
  return entry.value;
}

function readSectionCache<K extends CoreSection>(key: string): DashboardSectionDataMap[K] | undefined {
  return readCache(sectionCache, key) as DashboardSectionDataMap[K] | undefined;
}

function writeCache<T>(map: Map<string, { value: T; expiresAt: number }>, key: string, value: T) {
  map.delete(key);
  map.set(key, { value, expiresAt: Date.now() + CLIENT_CACHE_TTL_MS });
  while (map.size > CLIENT_CACHE_MAX) {
    const oldest = map.keys().next().value;
    if (oldest === undefined) break;
    map.delete(oldest);
  }
}

function invalidateProjectClientCache(projectId: string) {
  metaCache.delete(projectId);
  const prefix = `${projectId}:`;
  for (const key of [...sectionCache.keys()]) {
    if (key.startsWith(prefix)) sectionCache.delete(key);
  }
}

async function fetchSectionApi<K extends CoreSection>(
  projectId: string,
  section: K,
  mode: AnalyticsMode,
  range: AnalyticsRange,
  includeMeta: boolean,
): Promise<{ meta?: DashboardMeta; data: DashboardSectionDataMap[K] | null }> {
  const key = `${sectionCacheKey(projectId, section, mode, range)}:${includeMeta ? "m" : "s"}`;
  const pending = inFlightRequests.get(key);
  if (pending) return pending as Promise<{ meta?: DashboardMeta; data: DashboardSectionDataMap[K] | null }>;

  const promise = (async () => {
    const qs = new URLSearchParams({ section, mode, range });
    if (includeMeta) qs.set("meta", "1");
    const res = await fetch(`/api/v1/projects/${encodeURIComponent(projectId)}/analytics?${qs.toString()}`, {
      cache: "no-store",
    });
    const out = (await res.json().catch(() => null)) as {
      meta?: DashboardMeta;
      data?: DashboardSectionDataMap[K] | null;
      error?: string;
    } | null;
    if (!res.ok || !out) throw new Error(out?.error ?? String(res.status));
    if (out.meta) writeCache(metaCache, projectId, out.meta);
    if (out.data !== undefined && out.data !== null) {
      writeCache(sectionCache, sectionCacheKey(projectId, section, mode, range), out.data);
    }
    return { meta: out.meta, data: out.data ?? null };
  })().finally(() => {
    inFlightRequests.delete(key);
  });

  inFlightRequests.set(key, promise);
  return promise;
}

const BarList = memo(function BarList({
  title,
  items,
  ar,
  color = "bg-emerald-500",
  emptyText,
}: {
  title: string;
  items: NamedCount[];
  ar: boolean;
  color?: string;
  emptyText?: string;
}) {
  const max = Math.max(1, ...items.map((i) => i.count));
  const total = items.reduce((sum, i) => sum + i.count, 0);
  return (
    <div className="min-w-0 rounded-xl border border-cyber-border bg-cyber-dark p-4">
      <h3 className="mb-3 text-sm font-semibold text-white">{title}</h3>
      {!items.length ? (
        <p className="py-4 text-xs text-slate-400">
          {emptyText ?? (ar ? "لا توجد بيانات في هذا النطاق." : "No data in this range.")}
        </p>
      ) : (
        <ul className="space-y-2.5">
          {items.map((item) => {
            const pct = (item.count / max) * 100;
            const share = total > 0 ? Math.round((item.count / total) * 1000) / 10 : 0;
            return (
              <li key={item.label} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="min-w-0 truncate font-mono text-slate-200" dir="ltr" title={item.label}>
                    {item.label}
                  </span>
                  <span className="shrink-0 tabular-nums text-slate-400">
                    <strong className="text-white">{fmt(item.count)}</strong> · {share}%
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                  <div
                    className={`h-full rounded-full transition-[width] duration-300 ${color}`}
                    style={{ width: `${Math.max(2, pct)}%` }}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
});

const KpiCard = memo(function KpiCard({
  label,
  value,
  sub,
  accent = "text-white",
  delta,
  invertDelta = false,
  sparkline,
  sparkColor = "#3ECF8E",
}: {
  label: string;
  value: string;
  sub?: string;
  accent?: string;
  delta?: number | null;
  invertDelta?: boolean;
  sparkline?: number[];
  sparkColor?: string;
}) {
  const showDelta = typeof delta === "number" && Number.isFinite(delta);
  const positive = showDelta ? (invertDelta ? delta <= 0 : delta >= 0) : true;
  return (
    <div className="flex flex-col justify-between rounded-xl border border-cyber-border bg-cyber-dark p-4">
      <div>
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-medium text-slate-400">{label}</p>
          {showDelta && (
            <span
              className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                positive ? "bg-emerald-500/15 text-emerald-300" : "bg-rose-500/15 text-rose-300"
              }`}
              dir="ltr"
            >
              {delta >= 0 ? (
                <TrendingUp className="size-2.5" aria-hidden="true" />
              ) : (
                <TrendingDown className="size-2.5" aria-hidden="true" />
              )}
              {delta > 0 ? `+${delta}%` : `${delta}%`}
            </span>
          )}
        </div>
        <p
          dir="ltr"
          className={`mt-1.5 w-fit text-2xl font-bold tabular-nums tracking-tight ${accent}`}
        >
          {value}
        </p>
        {sub && <p className="mt-1 text-[11px] text-slate-400">{sub}</p>}
      </div>
      {sparkline && sparkline.length >= 2 && (
        <div className="mt-2.5">
          <Sparkline values={sparkline} color={sparkColor} height={26} />
        </div>
      )}
    </div>
  );
});

const VitalCard = memo(function VitalCard({ vital, ar }: { vital: WebVitalStat; ar: boolean }) {
  const unit = vital.metric === "CLS" ? "" : " ms";
  const badge =
    vital.rating === "good"
      ? { cls: "border-emerald-400/30 bg-emerald-500/15 text-emerald-300", label: ar ? "ممتاز" : "Good" }
      : vital.rating === "needs_improvement"
        ? { cls: "border-amber-400/30 bg-amber-500/15 text-amber-300", label: ar ? "يحتاج تحسين" : "Needs Work" }
        : { cls: "border-rose-400/30 bg-rose-500/15 text-rose-300", label: ar ? "بطيء" : "Poor" };
  const total = Math.max(1, vital.good + vital.needsImprovement + vital.poor);
  const tip =
    vital.metric === "TTFB" && vital.rating !== "good"
      ? ar
        ? "تحسين استجابة الخادم (Edge Cache / SSR / CDN)."
        : "Improve TTFB via Edge Caching / CDN / lighter SSR."
      : vital.metric === "LCP" && vital.rating !== "good"
        ? ar
          ? "حسّن تحميل العنصر الرئيسي (preload للصور والخطوط)."
          : "Optimize hero image/font preload to lower LCP."
        : vital.metric === "FCP" && vital.rating !== "good"
          ? ar
            ? "قلّل ملفات CSS/JS الحاجزة لأول رسم."
            : "Reduce render-blocking CSS/JS for faster FCP."
          : ar
            ? "الأداء ضمن النطاق الصحي."
            : "Within healthy Core Web Vitals target.";

  return (
    <div className="space-y-3 rounded-xl border border-cyber-border bg-cyber-dark p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-base font-bold text-white">{vital.metric}</span>
        <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${badge.cls}`}>{badge.label}</span>
      </div>
      <div className="flex items-baseline justify-between">
        <div>
          <p className="text-[11px] text-slate-400">p75</p>
          <p className="text-2xl font-bold tabular-nums text-white" dir="ltr">
            {fmt(vital.p75)}
            {unit}
          </p>
        </div>
        <div className="text-end text-[11px] tabular-nums text-slate-400" dir="ltr">
          <p>
            avg {fmt(vital.avg)}
            {unit}
          </p>
          <p>
            p50 {fmt(vital.p50)}
            {unit}
          </p>
          <p>
            p95 {fmt(vital.p95)}
            {unit}
          </p>
        </div>
      </div>
      <div className="flex h-2 w-full overflow-hidden rounded-full bg-white/[0.06]" dir="ltr">
        <div className="bg-emerald-500" style={{ width: `${(vital.good / total) * 100}%` }} />
        <div className="bg-amber-400" style={{ width: `${(vital.needsImprovement / total) * 100}%` }} />
        <div className="bg-rose-500" style={{ width: `${(vital.poor / total) * 100}%` }} />
      </div>
      <div className="flex justify-between text-[10px] tabular-nums text-slate-400">
        <span className="text-emerald-300">
          {ar ? "ممتاز" : "Good"}: {vital.good}
        </span>
        <span className="text-amber-300">
          {ar ? "متوسط" : "Fair"}: {vital.needsImprovement}
        </span>
        <span className="text-rose-300">
          {ar ? "بطيء" : "Poor"}: {vital.poor}
        </span>
      </div>
      <p className="text-[11px] text-slate-400">{tip}</p>
    </div>
  );
});

const ClickHeatmap = memo(function ClickHeatmap({
  points,
  ar,
}: {
  points: DashboardBehavior["clickHeatmap"];
  ar: boolean;
}) {
  const max = Math.max(1, ...points.map((p) => p.count));
  return (
    <div className="rounded-xl border border-cyber-border bg-cyber-dark p-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-white">
          {ar ? "خريطة التفاعل والنقرات (x% × y%)" : "Click & Interaction Heatmap (x% × y%)"}
        </h3>
        <span className="text-[11px] text-slate-400">
          {points.length} {ar ? "نقطة" : "points"}
        </span>
      </div>
      {!points.length ? (
        <p className="py-6 text-center text-xs text-slate-400">
          {ar ? "لا توجد إحداثيات نقر مسجلة." : "No click coordinates recorded yet."}
        </p>
      ) : (
        <div
          className="relative h-64 w-full overflow-hidden rounded-lg border border-white/[0.08] bg-[radial-gradient(circle_at_center,rgba(16,185,129,0.06),#0a0a0a)]"
          dir="ltr"
        >
          <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,rgba(255,255,255,0.03)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.03)_1px,transparent_1px)] bg-[size:20%_20%]" />
          {points.map((pt, idx) => {
            const intensity = pt.count / max;
            const size = 10 + Math.round(intensity * 26);
            const color =
              intensity > 0.65
                ? "rgba(244,63,94,0.75)"
                : intensity > 0.35
                  ? "rgba(245,158,11,0.7)"
                  : "rgba(16,185,129,0.65)";
            return (
              <div
                key={`${pt.x}-${pt.y}-${idx}`}
                title={`${pt.section || "page"} · (${pt.x}%, ${pt.y}%) · ${pt.count}`}
                className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full blur-[2px]"
                style={{
                  left: `${pt.x}%`,
                  top: `${pt.y}%`,
                  width: `${size}px`,
                  height: `${size}px`,
                  background: color,
                }}
              />
            );
          })}
        </div>
      )}
    </div>
  );
});

const SectionShimmer = memo(function SectionShimmer({ ar }: { ar: boolean }) {
  return (
    <ShimmerStatus label={ar ? "جارٍ تحميل القسم…" : "Loading section…"} className="space-y-4">
      <ShimmerCardGrid count={4} />
      <ShimmerBlock className="h-52 w-full rounded-xl" />
    </ShimmerStatus>
  );
});

const VALID_SUBTABS = new Set<SubTab>([
  "overview",
  "audience",
  "behavior",
  "journeys",
  "performance",
  "security",
  "contacts",
  "widgets",
  "hygiene",
]);
const VALID_MODES = new Set<AnalyticsMode>(["clean", "all", "noise"]);
const VALID_RANGES = new Set<AnalyticsRange>(["24h", "7d", "30d", "all"]);

function initialQueryParam<T extends string>(key: string, allowed: Set<T>, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  const val = new URLSearchParams(window.location.search).get(key) as T | null;
  return val && allowed.has(val) ? val : fallback;
}

export function ProjectDashboards({
  lang,
  project,
  canSync,
  canManageSchema = false,
  isActive = true,
}: {
  lang: Language;
  project: Project;
  canSync: boolean;
  canManageSchema?: boolean;
  isActive?: boolean;
}) {
  const ar = lang === "ar";
  const { notify } = useToast();
  const [subTab, setSubTab] = useState<SubTab>(() => initialQueryParam("tab", VALID_SUBTABS, "overview"));
  const [mode, setMode] = useState<AnalyticsMode>(() => initialQueryParam("mode", VALID_MODES, "clean"));
  const [range, setRange] = useState<AnalyticsRange>(() => initialQueryParam("range", VALID_RANGES, "all"));
  const [focusMode, setFocusMode] = useState(false);

  // Reflect active dashboard sub-tab & filters in URL query params without history spam
  useEffect(() => {
    if (!isActive || typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (subTab === "overview") url.searchParams.delete("tab");
    else url.searchParams.set("tab", subTab);
    if (mode === "clean") url.searchParams.delete("mode");
    else url.searchParams.set("mode", mode);
    if (range === "all") url.searchParams.delete("range");
    else url.searchParams.set("range", range);
    if (url.href !== window.location.href) {
      window.history.replaceState(window.history.state, "", url);
    }
  }, [subTab, mode, range, isActive]);

  // Escape key exits full-screen focus mode
  useEffect(() => {
    if (!focusMode) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFocusMode(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [focusMode]);

  const [meta, setMeta] = useState<DashboardMeta | null>(() => readCache(metaCache, project.id) ?? null);
  const [sections, setSections] = useState<Partial<DashboardSectionDataMap>>(() => {
    const initialOverview = readSectionCache<"overview">(sectionCacheKey(project.id, "overview", "clean", "all"));
    return initialOverview ? { overview: initialOverview } : {};
  });
  const [loadingSection, setLoadingSection] = useState<CoreSection | null>(null);
  const [sectionErrors, setSectionErrors] = useState<Partial<Record<CoreSection, string>>>({});
  const [syncing, setSyncing] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const requestSeq = useRef(0);
  const metaRef = useRef(meta);
  metaRef.current = meta;

  const activeCore: CoreSection | null = isCoreSection(subTab) ? subTab : null;
  const activeCacheKey = activeCore ? sectionCacheKey(project.id, activeCore, mode, range) : null;

  const loadSection = useCallback(
    async (
      targetSection: CoreSection,
      targetMode: AnalyticsMode,
      targetRange: AnalyticsRange,
      opts?: { force?: boolean; includeMeta?: boolean },
    ) => {
      const force = opts?.force === true;
      const needMeta = opts?.includeMeta === true || !metaRef.current;
      const cacheKeyStr = sectionCacheKey(project.id, targetSection, targetMode, targetRange);

      if (!force) {
        const cachedData = readSectionCache(cacheKeyStr);
        const cachedMeta = readCache(metaCache, project.id);
        if (cachedData !== undefined && (!needMeta || cachedMeta !== undefined)) {
          if (cachedMeta && !metaRef.current) setMeta(cachedMeta);
          setSections((prev) =>
            prev[targetSection] === cachedData ? prev : { ...prev, [targetSection]: cachedData },
          );
          setSectionErrors((prev) => (prev[targetSection] ? { ...prev, [targetSection]: undefined } : prev));
          setLoadingSection((curr) => (curr === targetSection ? null : curr));
          return;
        }
      }

      const seq = ++requestSeq.current;
      setLoadingSection(targetSection);
      setSectionErrors((prev) => (prev[targetSection] ? { ...prev, [targetSection]: undefined } : prev));
      setGlobalError(null);

      try {
        const res = await fetchSectionApi(project.id, targetSection, targetMode, targetRange, needMeta);
        if (seq !== requestSeq.current) return;
        if (res.meta) setMeta(res.meta);
        if (res.data !== null) {
          setSections((prev) => ({ ...prev, [targetSection]: res.data }));
        }
      } catch (e) {
        if (seq !== requestSeq.current) return;
        const message = e instanceof Error ? e.message : "Failed to load analytics";
        if (!metaRef.current) setGlobalError(message);
        else setSectionErrors((prev) => ({ ...prev, [targetSection]: message }));
      } finally {
        if (seq === requestSeq.current) {
          setLoadingSection((curr) => (curr === targetSection ? null : curr));
        }
      }
    },
    [project.id],
  );

  const filterRef = useRef({ activeCore, mode, range });
  filterRef.current = { activeCore, mode, range };

  useEffect(() => {
    const { activeCore: target, mode: targetMode, range: targetRange } = filterRef.current;
    if (!target) return;
    void loadSection(target, targetMode, targetRange);
  }, [activeCacheKey, loadSection]);

  const prefetchSection = useCallback(
    (target: SubTab) => {
      if (!metaRef.current?.hasWebAnalytics || !isCoreSection(target)) return;
      const key = sectionCacheKey(project.id, target, mode, range);
      if (readCache(sectionCache, key) !== undefined) return;
      void fetchSectionApi(project.id, target, mode, range, false).catch(() => {});
    },
    [project.id, mode, range],
  );

  const refreshActiveSection = useCallback(() => {
    if (!activeCore) return;
    sectionCache.delete(sectionCacheKey(project.id, activeCore, mode, range));
    void loadSection(activeCore, mode, range, { force: true, includeMeta: activeCore === "hygiene" });
  }, [project.id, activeCore, mode, range, loadSection]);

  async function runSync() {
    if (syncing) return;
    setSyncing(true);
    setGlobalError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/v1/projects/${encodeURIComponent(project.id)}/analytics`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "sync" }),
      });
      const out = await res.json().catch(() => null);
      if (!res.ok || !out?.run) throw new Error(out?.error ?? "Sync failed");
      const r = out.run;
      const msg = ar
        ? `تم التنظيف والمزامنة في ClickHouse (${r.durationMs}ms): ${fmt(r.rawRows)} خام → ${fmt(r.cleanRows)} نظيف`
        : `Cleaned & synced to ClickHouse (${r.durationMs}ms): ${fmt(r.rawRows)} raw → ${fmt(r.cleanRows)} clean`;
      setNotice(msg);
      notify(msg, "success");
      invalidateProjectClientCache(project.id);
      await loadSection(activeCore ?? "overview", mode, range, { force: true, includeMeta: true });
    } catch (e) {
      const err = e instanceof Error ? e.message : "Sync failed";
      setGlobalError(err);
      notify(err, "error");
    } finally {
      setSyncing(false);
    }
  }

  const exportUrl = (dataset: ExportDataset, format: "csv" | "json") =>
    `/api/v1/projects/${encodeURIComponent(project.id)}/analytics?export=${dataset}&mode=${mode}&range=${range}&format=${format}`;

  const subTabs: { id: SubTab; label: string; icon: typeof BarChart3 }[] = useMemo(
    () => [
      { id: "overview", label: ar ? "الملخص" : "Overview", icon: BarChart3 },
      { id: "audience", label: ar ? "الجمهور" : "Audience", icon: Users },
      { id: "behavior", label: ar ? "السلوك" : "Behavior", icon: MousePointerClick },
      { id: "journeys", label: ar ? "الرحلات" : "Journeys", icon: Route },
      { id: "performance", label: ar ? "الأداء" : "Vitals", icon: Gauge },
      { id: "security", label: ar ? "الأمن" : "Security", icon: ShieldAlert },
      { id: "contacts", label: ar ? "العملاء" : "Leads", icon: Mail },
      { id: "widgets", label: ar ? "لوحتي" : "Widgets", icon: LayoutGrid },
      { id: "hygiene", label: ar ? "جودة البيانات" : "Hygiene", icon: Sparkles },
    ],
    [ar],
  );

  const overview = sections.overview as DashboardOverview | undefined;
  const audience = sections.audience as DashboardAudience | undefined;
  const behavior = sections.behavior as DashboardBehavior | undefined;
  const performance = sections.performance as DashboardPerformance | undefined;
  const security = sections.security as DashboardSecurity | undefined;
  const hygiene = sections.hygiene as DashboardHygiene | undefined;

  const trafficClassItems = useMemo(
    () =>
      (security?.trafficClasses ?? []).map((i) => ({
        ...i,
        label: TRAFFIC_CLASS_LABELS[i.label]
          ? ar
            ? TRAFFIC_CLASS_LABELS[i.label].ar
            : TRAFFIC_CLASS_LABELS[i.label].en
          : i.label,
      })),
    [security?.trafficClasses, ar],
  );

  const hygieneIssueItems = useMemo(
    () =>
      (hygiene?.issues ?? []).map((i) => ({
        ...i,
        label: ISSUE_LABELS[i.label] ? (ar ? ISSUE_LABELS[i.label].ar : ISSUE_LABELS[i.label].en) : i.label,
      })),
    [hygiene?.issues, ar],
  );

  const trendCleanSpark = useMemo(() => (overview?.dailyTrend ?? []).map((d) => d.humanRequests), [overview?.dailyTrend]);
  const trendNoiseSpark = useMemo(() => (overview?.dailyTrend ?? []).map((d) => d.noiseRequests), [overview?.dailyTrend]);
  const trendSessSpark = useMemo(() => (overview?.dailyTrend ?? []).map((d) => d.sessions), [overview?.dailyTrend]);
  const trendEventsSpark = useMemo(() => (overview?.dailyTrend ?? []).map((d) => d.events), [overview?.dailyTrend]);

  const modeAffectsTab = subTab !== "security" && subTab !== "hygiene" && subTab !== "contacts" && subTab !== "widgets";
  const rangeAffectsTab = subTab !== "hygiene" && subTab !== "widgets";
  const activeUpdating = Boolean(activeCore && loadingSection === activeCore);
  const activeSectionError = activeCore ? sectionErrors[activeCore] : undefined;

  return (
    <section
      className={
        focusMode
          ? "fixed inset-0 z-40 space-y-5 overflow-y-auto overscroll-contain bg-cyber-darker p-5 sm:p-7"
          : "mx-auto max-w-7xl space-y-5"
      }
    >
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold text-white">
              {ar ? "لوحة البيانات والتحليلات" : "Dashboards"}
            </h1>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
              <Database className="size-3" aria-hidden="true" />
              ClickHouse
            </span>
            {meta?.lastSync && (
              <span
                className="rounded-full border border-cyber-border bg-cyber-dark px-2.5 py-0.5 text-[11px] text-slate-400"
                dir="ltr"
              >
                Synced {meta.lastSync.startedAt.slice(0, 16)} UTC
              </span>
            )}
            {activeUpdating && meta && (
              <span
                role="status"
                className="inline-flex items-center gap-1 rounded-full border border-sky-400/30 bg-sky-500/10 px-2 py-0.5 text-[11px] text-sky-300 print:hidden"
              >
                <RotateCw className="size-3 animate-spin" aria-hidden="true" />
                {ar ? "تحديث القسم…" : "Updating section…"}
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-slate-400">
            {ar
              ? `تنظيف وتحليل فوري لبيانات مشروع ${project.name} عبر ClickHouse مع عزل البوتات والهجمات.`
              : `Real-time cleaned analytics for ${project.name} powered by ClickHouse with bot & attack isolation.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <div
            className={`flex rounded-lg border border-cyber-border bg-cyber-dark p-0.5 text-xs transition-opacity ${
              modeAffectsTab ? "opacity-100" : "opacity-55"
            }`}
          >
            {(
              [
                ["clean", ar ? "نظيف" : "Clean"],
                ["all", ar ? "الكل" : "All"],
                ["noise", ar ? "ضوضاء/هجمات" : "Noise"],
              ] as [AnalyticsMode, string][]
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => startTransition(() => setMode(value))}
                className={`rounded-md px-2.5 py-1.5 font-medium transition-colors ${
                  mode === value ? "bg-emerald-600 text-white" : "text-slate-400 hover:text-white"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div
            className={`flex rounded-lg border border-cyber-border bg-cyber-dark p-0.5 text-xs transition-opacity ${
              rangeAffectsTab ? "opacity-100" : "opacity-55"
            }`}
            dir="ltr"
          >
            {(["24h", "7d", "30d", "all"] as AnalyticsRange[]).map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => startTransition(() => setRange(value))}
                className={`rounded-md px-2 py-1.5 font-mono font-medium transition-colors ${
                  range === value ? "bg-[#2a2a2a] text-white" : "text-slate-400 hover:text-white"
                }`}
              >
                {value}
              </button>
            ))}
          </div>

          {activeCore && meta?.hasWebAnalytics && (
            <button
              type="button"
              onClick={refreshActiveSection}
              disabled={activeUpdating || syncing}
              title={ar ? "تحديث القسم الحالي فقط" : "Refresh current section only"}
              aria-label={ar ? "تحديث القسم الحالي فقط" : "Refresh current section only"}
              className="inline-flex min-h-9 items-center justify-center rounded-lg border border-cyber-border bg-cyber-dark px-2.5 text-xs text-slate-200 hover:border-slate-500 hover:text-white disabled:opacity-50"
            >
              <RotateCw className={`size-3.5 ${activeUpdating ? "animate-spin" : ""}`} aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            onClick={() => window.print()}
            title={ar ? "تصدير تقرير PDF" : "Export PDF Report"}
            aria-label={ar ? "تصدير تقرير PDF" : "Export PDF Report"}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-cyber-border bg-cyber-dark px-2.5 text-xs text-slate-200 hover:border-slate-500 hover:text-white"
          >
            <Printer className="size-3.5 text-sky-400" aria-hidden="true" />
            <span className="hidden sm:inline">PDF</span>
          </button>

          <button
            type="button"
            onClick={() => setFocusMode((v) => !v)}
            title={focusMode ? (ar ? "إنهاء وضع التركيز" : "Exit Focus Mode") : ar ? "وضع ملء الشاشة" : "Full-Screen Focus"}
            aria-label={focusMode ? (ar ? "إنهاء وضع التركيز" : "Exit Focus Mode") : ar ? "وضع ملء الشاشة" : "Full-Screen Focus"}
            className="inline-flex min-h-9 items-center justify-center rounded-lg border border-cyber-border bg-cyber-dark px-2.5 text-xs text-slate-200 hover:border-slate-500 hover:text-white"
          >
            {focusMode ? <Minimize2 className="size-3.5" aria-hidden="true" /> : <Maximize2 className="size-3.5" aria-hidden="true" />}
          </button>

          {canSync && (
            <button
              type="button"
              onClick={() => void runSync()}
              disabled={syncing}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white transition-colors hover:bg-emerald-500 disabled:opacity-60"
            >
              <RefreshCw className={`size-3.5 ${syncing ? "animate-spin" : ""}`} aria-hidden="true" />
              {syncing ? (ar ? "جارٍ التنظيف…" : "Syncing…") : ar ? "تنظيف ومزامنة الآن" : "Clean & Sync"}
            </button>
          )}
        </div>
      </header>

      {notice && (
        <p
          role="status"
          className="flex items-center gap-2 rounded-lg border border-emerald-400/30 bg-emerald-500/10 p-3 text-xs text-emerald-200 print:hidden"
        >
          <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
          <span>{notice}</span>
        </p>
      )}
      {globalError && (
        <p role="alert" className="rounded-lg border border-rose-400/30 bg-rose-500/10 p-3 text-xs text-rose-200">
          {globalError}
        </p>
      )}

      {!meta ? (
        <ShimmerStatus
          label={ar ? "جارٍ تحميل لوحة ClickHouse…" : "Loading ClickHouse dashboard…"}
          className="space-y-4"
        >
          <ShimmerCardGrid count={4} />
          <ShimmerBlock className="h-56 w-full rounded-xl" />
          <ShimmerCardGrid count={2} />
        </ShimmerStatus>
      ) : !meta.configured ? (
        <div className="space-y-6">
          <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-6 text-sm text-amber-100">
            {ar
              ? "ClickHouse غير مفعّل في هذه البيئة بعد. يمكنك إنشاء Widgets مخصّصة من جداول المشروع أدناه."
              : "ClickHouse is not configured in this environment yet. You can still build Custom Widgets from project tables below."}
          </div>
          <WidgetsSection project={project} ar={ar} canEdit={canManageSchema} />
        </div>
      ) : !meta.hasWebAnalytics ? (
        <div className="space-y-6">
          <div className="rounded-xl border border-cyber-border bg-cyber-dark p-6">
            <h2 className="text-lg font-semibold text-white">
              {ar ? "المشروع متصل بـ ClickHouse وجاهز للتحليلات والـ Widgets المخصّصة" : "Connected to ClickHouse & ready for analytics"}
            </h2>
            <p className="mt-1.5 text-sm text-slate-400">
              {ar
                ? "يمكنك بناء Widgets ورسوم بيانية مخصّصة لأي جدول أدناه فوراً، أو تهيئة جداول تحليلات الويب بضغطة زر من تبويب «الربط والـ API»."
                : "Build custom widgets from any table below immediately, or provision standard web analytics tables in 1 click from Connect & API."}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <a href="#tables" className="studio-button">
                <Table2 className="size-4" aria-hidden="true" />
                {ar ? "فتح الجداول" : "Open Tables"}
              </a>
              <a href="#connect" className="studio-button">
                <Activity className="size-4" aria-hidden="true" />
                {ar ? "الربط وتهيئة التتبع" : "Connect & Provision Tracker"}
              </a>
            </div>
          </div>

          <WidgetsSection project={project} ar={ar} canEdit={canManageSchema} />

          {meta.tableProfiles.length > 0 && (
            <div className="overflow-x-auto rounded-xl border border-cyber-border bg-cyber-dark">
              <table className="w-full text-start text-xs">
                <thead className="border-b border-cyber-border text-slate-400">
                  <tr>
                    <th className="p-3 text-start">{ar ? "الجدول" : "Table"}</th>
                    <th className="p-3 text-start">{ar ? "المصدر" : "Source"}</th>
                    <th className="p-3 text-start">{ar ? "الصفوف" : "Rows"}</th>
                    <th className="p-3 text-start">{ar ? "الأعمدة" : "Columns"}</th>
                    <th className="p-3 text-start">{ar ? "قيم فارغة" : "Null Cells"}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-cyber-border/60">
                  {meta.tableProfiles.map((tp) => (
                    <tr key={`${tp.sourceType}-${tp.tableName}`}>
                      <td className="p-3 font-mono text-emerald-300" dir="ltr">
                        {tp.tableName}
                      </td>
                      <td className="p-3 uppercase text-slate-400">{tp.sourceType}</td>
                      <td className="p-3 tabular-nums text-white">{fmt(tp.rawRows)}</td>
                      <td className="p-3 tabular-nums text-slate-300">{tp.columnCount}</td>
                      <td className="p-3 tabular-nums text-amber-300">{fmt(tp.nullCells)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <>
          <LivePulseBar projectId={project.id} ar={ar} isActive={isActive} />

          <nav
            aria-label={ar ? "أقسام لوحة البيانات" : "Dashboard sections"}
            className="flex gap-1 overflow-x-auto border-b border-cyber-border pb-2.5 print:hidden"
          >
            {subTabs.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                aria-current={subTab === id ? "page" : undefined}
                onMouseEnter={() => prefetchSection(id)}
                onFocus={() => prefetchSection(id)}
                onClick={() => startTransition(() => setSubTab(id))}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                  subTab === id
                    ? "border-emerald-500/30 bg-emerald-500/10 text-white"
                    : "border-transparent text-slate-400 hover:bg-[#1B1B1B] hover:text-slate-100"
                }`}
              >
                <Icon
                  className={`size-3.5 ${subTab === id ? "text-emerald-400" : "text-slate-400"}`}
                  aria-hidden="true"
                />
                {label}
              </button>
            ))}
          </nav>

          {activeSectionError && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-400/30 bg-rose-500/10 p-3 text-xs text-rose-200"
            >
              <span>{activeSectionError}</span>
              <button type="button" onClick={refreshActiveSection} className="underline">
                {ar ? "إعادة المحاولة" : "Retry"}
              </button>
            </div>
          )}

          <div className={activeUpdating ? "opacity-75 transition-opacity duration-150" : "transition-opacity duration-150"}>
            {subTab === "overview" &&
              (!overview ? (
                <SectionShimmer ar={ar} />
              ) : (
                <div className="space-y-5">
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <KpiCard
                      label={
                        mode === "clean"
                          ? ar
                            ? "الطلبات النظيفة"
                            : "Clean Requests"
                          : mode === "noise"
                            ? ar
                              ? "البوتات والهجمات"
                              : "Noise Requests"
                            : ar
                              ? "إجمالي الطلبات"
                              : "Total Requests"
                      }
                      value={fmt(overview.displayedRequests)}
                      sub={`${ar ? "من أصل" : "of"} ${fmt(overview.rawRequests)} · ${fmtBytes(overview.totalBytesOut)}`}
                      accent={mode === "noise" ? "text-rose-300" : "text-emerald-300"}
                      delta={overview.deltas?.displayedRequests}
                      sparkline={mode === "noise" ? trendNoiseSpark : trendCleanSpark}
                      sparkColor={mode === "noise" ? "#F43F5E" : "#3ECF8E"}
                    />
                    <KpiCard
                      label={ar ? "ضوضاء وهجمات معزولة" : "Noise & Attacks Isolated"}
                      value={`${overview.noisePct}%`}
                      sub={`${fmt(overview.noiseRequests)} ${ar ? "طلب" : "requests"} · 404: ${fmt(overview.status404)}`}
                      accent="text-rose-300"
                      delta={overview.deltas?.noiseRequests}
                      invertDelta
                      sparkline={trendNoiseSpark}
                      sparkColor="#F43F5E"
                    />
                    <KpiCard
                      label={ar ? "الجلسات البشرية الحقيقية" : "Human Sessions"}
                      value={fmt(overview.sessionsClean)}
                      sub={`${ar ? "إجمالي" : "Total"}: ${fmt(overview.sessionsTotal)} · ${ar ? "بوتات" : "Bots"}: ${fmt(overview.sessionsBot)}`}
                      accent="text-sky-300"
                      delta={overview.deltas?.sessionsClean}
                      sparkline={trendSessSpark}
                      sparkColor="#38BDF8"
                    />
                    <KpiCard
                      label={ar ? "قرّاء متفاعلون" : "Engaged Readers"}
                      value={fmt(overview.engagedReaders)}
                      sub={`${ar ? "متوسط المدة" : "Avg time"}: ${fmtDuration(overview.avgDurationSec)} · ${ar ? "تمرير" : "Scroll"}: ${overview.avgScrollPct}%`}
                      accent="text-amber-300"
                      delta={overview.deltas?.engagedReaders}
                      sparkline={trendEventsSpark}
                      sparkColor="#F59E0B"
                    />
                    <KpiCard
                      label={ar ? "الزوار الفريدون" : "Unique Visitors"}
                      value={fmt(overview.visitorsTotal)}
                      sub={`${ar ? "العائدون" : "Returning"}: ${fmt(overview.returningVisitors)} (${overview.returningRatePct}%)`}
                    />
                    <KpiCard
                      label={ar ? "إجمالي الأحداث والتفاعلات" : "Tracked Events"}
                      value={fmt(overview.eventsTotal)}
                      sub={`${ar ? "النقرات" : "Clicks"}: ${fmt(overview.totalClicks)}`}
                      delta={overview.deltas?.eventsTotal}
                    />
                    <KpiCard
                      label={ar ? "نجاح الاستجابات (2xx)" : "HTTP 2xx Responses"}
                      value={fmt(overview.status2xx)}
                      sub={`5xx: ${fmt(overview.status5xx)} · IP: ${fmt(overview.uniqueIps)}`}
                      accent="text-emerald-300"
                    />
                    <KpiCard
                      label={ar ? "رسائل التواصل" : "Contact Leads"}
                      value={fmt(overview.contactsTotal)}
                      sub={`${ar ? "نية توظيف" : "Hiring intent"}: ${fmt(overview.hiringIntent)}`}
                    />
                  </div>

                  <SmoothAreaChart data={overview.dailyTrend} ar={ar} />

                  <div className="grid gap-4 lg:grid-cols-2">
                    <BarList
                      title={ar ? "أكثر الصفحات النظيفة زيارةً" : "Top Clean Pages"}
                      items={overview.topCleanPages}
                      ar={ar}
                      color="bg-emerald-500"
                    />
                    <BarList
                      title={ar ? "أهم الدول (حسب الجلسات)" : "Top Countries (Sessions)"}
                      items={overview.topCountries}
                      ar={ar}
                      color="bg-sky-500"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-cyber-border bg-cyber-dark p-4 print:hidden">
                    <div className="text-xs text-slate-300">
                      <strong className="text-white">
                        {ar ? "تصدير البيانات المنظّفة من ClickHouse:" : "Export cleaned data from ClickHouse:"}
                      </strong>{" "}
                      <span className="text-slate-400">
                        ({mode} · {range})
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {(["requests", "sessions", "events", "visitors", "contacts"] as ExportDataset[]).map((ds) => (
                        <a
                          key={ds}
                          href={exportUrl(ds, "csv")}
                          className="inline-flex items-center gap-1 rounded-lg border border-cyber-border bg-cyber-card px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:border-emerald-500/50 hover:text-white"
                        >
                          <Download className="size-3 text-emerald-400" aria-hidden="true" />
                          {ds}.csv
                        </a>
                      ))}
                    </div>
                  </div>
                </div>
              ))}

            {subTab === "audience" &&
              (!audience ? (
                <SectionShimmer ar={ar} />
              ) : (
                <div className="space-y-4">
                  <WorldMap
                    title={ar ? "خريطة الجمهور الجغرافية" : "Global Audience Map"}
                    subtitle={
                      ar
                        ? "توزيع الجلسات البشرية حسب الدولة مع عدد عناوين الـ IP الفريدة."
                        : "Geographic distribution of real visitor sessions and unique IPs."
                    }
                    items={audience.countries}
                    tone="emerald"
                    ar={ar}
                  />

                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                    <KpiCard
                      label={ar ? "متوسط أنوية CPU" : "Avg CPU Cores"}
                      value={String(audience.hardwareSummary.avgCpuCores || "—")}
                    />
                    <KpiCard
                      label={ar ? "متوسط الذاكرة RAM" : "Avg RAM"}
                      value={audience.hardwareSummary.avgRamGb ? `${audience.hardwareSummary.avgRamGb} GB` : "—"}
                    />
                    <KpiCard
                      label={ar ? "زمن الوصول RTT" : "Avg RTT"}
                      value={audience.hardwareSummary.avgRttMs ? `${audience.hardwareSummary.avgRttMs} ms` : "—"}
                    />
                    <KpiCard
                      label={ar ? "سرعة التنزيل" : "Avg Downlink"}
                      value={
                        audience.hardwareSummary.avgDownlinkMbps
                          ? `${audience.hardwareSummary.avgDownlinkMbps} Mbps`
                          : "—"
                      }
                    />
                    <KpiCard
                      label={ar ? "المظهر المفضّل" : "Theme Preference"}
                      value={`${audience.hardwareSummary.darkModeCount} / ${audience.hardwareSummary.lightModeCount}`}
                      sub={ar ? "داكن / فاتح" : "Dark / Light"}
                    />
                  </div>

                  <div className="grid gap-4 lg:grid-cols-2">
                    <DonutChart title={ar ? "توزيع الأجهزة" : "Device Share"} items={audience.devices} ar={ar} />
                    <DonutChart title={ar ? "توزيع المتصفحات" : "Browser Share"} items={audience.browsers} ar={ar} />
                  </div>

                  <div className="grid gap-4 lg:grid-cols-3">
                    <BarList title={ar ? "الدول" : "Countries"} items={audience.countries.slice(0, 12)} ar={ar} color="bg-sky-500" />
                    <BarList title={ar ? "المدن" : "Cities"} items={audience.cities} ar={ar} color="bg-indigo-400" />
                    <BarList
                      title={ar ? "اللغات (Locales)" : "Locales"}
                      items={audience.locales}
                      ar={ar}
                      color="bg-emerald-500"
                    />
                    <BarList
                      title={ar ? "أنظمة التشغيل" : "Operating Systems"}
                      items={audience.operatingSystems}
                      ar={ar}
                      color="bg-cyan-400"
                    />
                    <BarList
                      title={ar ? "دقة الشاشات" : "Screen Resolutions"}
                      items={audience.screens}
                      ar={ar}
                      color="bg-violet-400"
                    />
                    <BarList
                      title={ar ? "مصادر الزيارات (منظّفة)" : "Referrers (Cleaned)"}
                      items={audience.referrers}
                      ar={ar}
                      color="bg-emerald-500"
                    />
                    <BarList
                      title={ar ? "نوع الشبكة" : "Network Type"}
                      items={audience.networkTypes}
                      ar={ar}
                      color="bg-sky-400"
                    />
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <KpiCard
                      label={ar ? "زوار جدد" : "New Visitors"}
                      value={fmt(audience.visitorLoyalty.newVisitors)}
                      accent="text-sky-300"
                    />
                    <KpiCard
                      label={ar ? "زوار عائدون" : "Returning Visitors"}
                      value={fmt(audience.visitorLoyalty.returningVisitors)}
                      accent="text-emerald-300"
                    />
                    <KpiCard
                      label={ar ? "أجهزة Touch / HDR" : "Touch / HDR"}
                      value={`${audience.hardwareSummary.touchCount} / ${audience.hardwareSummary.hdrCount}`}
                    />
                    <KpiCard
                      label={ar ? "أجهزة عالية التقنية" : "High-Tech Devices"}
                      value={fmt(audience.hardwareSummary.highTechCount)}
                      sub={`${ar ? "تقليل الحركة" : "Reduced motion"}: ${audience.hardwareSummary.reducedMotionCount}`}
                    />
                  </div>
                  {audience.utmSources.length > 0 && (
                    <BarList title={ar ? "حملات UTM" : "UTM Sources"} items={audience.utmSources} ar={ar} color="bg-amber-500" />
                  )}
                </div>
              ))}

            {subTab === "behavior" &&
              (!behavior ? (
                <SectionShimmer ar={ar} />
              ) : (
                <div className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-3">
                    <KpiCard label={ar ? "تبديل المظهر" : "Theme Toggles"} value={fmt(behavior.themeToggles)} />
                    <KpiCard
                      label={ar ? "مغادرة التبويب (tab_hidden)" : "Tab Hidden Events"}
                      value={fmt(behavior.tabHiddenCount)}
                    />
                    <KpiCard label={ar ? "فترات خمول (idle)" : "Idle Events"} value={fmt(behavior.idleCount)} />
                  </div>
                  <div className="grid gap-4 lg:grid-cols-2">
                    <BarList
                      title={ar ? "توزيع جميع الأحداث" : "Event Breakdown"}
                      items={behavior.eventBreakdown}
                      ar={ar}
                      color="bg-emerald-500"
                    />
                    <BarList
                      title={ar ? "أكثر الأقسام مشاهدةً (مستخرجة من JSON)" : "Top Viewed Sections (Backfilled)"}
                      items={behavior.topSections}
                      ar={ar}
                      color="bg-sky-500"
                    />
                    <BarList
                      title={ar ? "المشاريع الأكثر فتحاً" : "Top Projects Opened"}
                      items={behavior.topProjectsOpened}
                      ar={ar}
                      color="bg-amber-400"
                    />
                    <BarList
                      title={ar ? "تفاعل الشهادات" : "Certificate Interactions"}
                      items={behavior.topCertificates}
                      ar={ar}
                      color="bg-violet-400"
                    />
                    <BarList
                      title={ar ? "عمق التمرير (Scroll Depth)" : "Scroll Depth Distribution"}
                      items={behavior.scrollHistogram}
                      ar={ar}
                      color="bg-cyan-400"
                    />
                    <BarList
                      title={ar ? "تبديل اللغة" : "Language Switches"}
                      items={behavior.languageSwitches}
                      ar={ar}
                      color="bg-emerald-400"
                    />
                  </div>
                  <ClickHeatmap points={behavior.clickHeatmap} ar={ar} />
                </div>
              ))}

            {subTab === "journeys" && (
              <JourneysSection projectId={project.id} mode={mode} range={range} ar={ar} />
            )}

            {subTab === "performance" &&
              (!performance ? (
                <SectionShimmer ar={ar} />
              ) : (
                <div className="space-y-4">
                  {!performance.vitals.length ? (
                    <div className="rounded-xl border border-cyber-border bg-cyber-dark p-6 text-sm text-slate-400">
                      {ar
                        ? "لا توجد قياسات Core Web Vitals مسجلة في هذا النطاق."
                        : "No Core Web Vitals recorded in this range."}
                    </div>
                  ) : (
                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      {performance.vitals.map((vital) => (
                        <VitalCard key={vital.metric} vital={vital} ar={ar} />
                      ))}
                    </div>
                  )}
                </div>
              ))}

            {subTab === "security" &&
              (!security ? (
                <SectionShimmer ar={ar} />
              ) : (
                <div className="space-y-4">
                  <WorldMap
                    title={ar ? "خريطة مصادر الهجمات والبوتات" : "Global Attack & Noise Origin Map"}
                    subtitle={
                      ar
                        ? "الدول الأكثر إرسالاً لطلبات المسح والهجمات ومراكز البيانات المعزولة."
                        : "Top countries sending exploit probes, bots, and datacenter noise."
                    }
                    items={security.topNoiseCountries}
                    tone="rose"
                    ar={ar}
                  />

                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <KpiCard
                      label={ar ? "مراكز بيانات / استضافة" : "Hosting / Datacenter"}
                      value={fmt(security.flags.hosting)}
                      accent="text-violet-300"
                    />
                    <KpiCard
                      label={ar ? "VPN / Proxy" : "VPN / Proxy"}
                      value={fmt(security.flags.vpnOrProxy)}
                      accent="text-amber-300"
                    />
                    <KpiCard
                      label={ar ? "WebDriver / bot_risk" : "WebDriver / bot_risk"}
                      value={`${fmt(security.flags.webdriver)} / ${fmt(security.flags.botRisk)}`}
                      accent="text-rose-300"
                    />
                    <KpiCard
                      label={ar ? "محلي / منافذ غير قياسية" : "Local / Port Probes"}
                      value={`${fmt(security.flags.localTest)} / ${fmt(security.flags.nonStandardPort)}`}
                      accent="text-orange-300"
                    />
                  </div>

                  <div className="grid gap-4 lg:grid-cols-2">
                    <DonutChart
                      title={ar ? "تصنيف حركة المرور" : "Traffic Classification"}
                      items={trafficClassItems}
                      ar={ar}
                      palette={["#F43F5E", "#3ECF8E", "#F59E0B", "#A78BFA", "#38BDF8", "#FB923C"]}
                    />
                    <BarList
                      title={ar ? "أكثر مسارات الهجوم والمسح" : "Top Attack & Exploit Paths"}
                      items={security.topAttackPaths}
                      ar={ar}
                      color="bg-rose-500"
                    />
                    <BarList
                      title={ar ? "أعلى دول الضوضاء والهجمات" : "Top Noise & Attack Countries"}
                      items={security.topNoiseCountries.slice(0, 12)}
                      ar={ar}
                      color="bg-orange-400"
                    />
                    <BarList
                      title={ar ? "أعلى الشبكات والمزودين (ASN / ISP)" : "Top ASNs / ISPs"}
                      items={security.topAsns}
                      ar={ar}
                      color="bg-violet-400"
                    />
                    <BarList
                      title={ar ? "محاولات منافذ غير قياسية" : "Non-Standard Port Probes"}
                      items={security.portProbes}
                      ar={ar}
                      color="bg-amber-500"
                    />
                    <BarList
                      title={ar ? "أكواد الحالة HTTP" : "HTTP Status Codes"}
                      items={security.statusCodes}
                      ar={ar}
                      color="bg-sky-500"
                    />
                    <BarList
                      title={ar ? "بروتوكول TLS" : "TLS Protocols"}
                      items={security.tlsProtocols}
                      ar={ar}
                      color="bg-emerald-500"
                    />
                    <BarList
                      title={ar ? "إصدار HTTP" : "HTTP Versions"}
                      items={security.httpVersions}
                      ar={ar}
                      color="bg-cyan-400"
                    />
                  </div>
                </div>
              ))}

            {subTab === "contacts" && <ContactsSection projectId={project.id} range={range} ar={ar} />}

            {subTab === "widgets" && (
              <WidgetsSection project={project} ar={ar} canEdit={canManageSchema} />
            )}

            {subTab === "hygiene" &&
              (!hygiene ? (
                <SectionShimmer ar={ar} />
              ) : (
                <div className="space-y-5">
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                    <KpiCard label={ar ? "إجمالي الصفوف الخام" : "Raw Rows Ingested"} value={fmt(hygiene.rawTotal)} />
                    <KpiCard
                      label={ar ? "الصفوف النظيفة" : "Clean Rows"}
                      value={fmt(hygiene.cleanTotal)}
                      accent="text-emerald-300"
                    />
                    <KpiCard
                      label={ar ? "ضوضاء وبوتات معزولة" : "Noise Isolated"}
                      value={fmt(hygiene.noiseTotal)}
                      accent="text-rose-300"
                    />
                    <KpiCard
                      label={ar ? "حقول تم إصلاحها واستخراجها" : "Fields Fixed / Backfilled"}
                      value={fmt(hygiene.issuesFixed)}
                      accent="text-sky-300"
                    />
                    <KpiCard
                      label={ar ? "تكرارات تمت إزالتها" : "Duplicates Removed"}
                      value={fmt(hygiene.duplicatesRemoved)}
                      accent="text-amber-300"
                    />
                  </div>

                  <div className="grid gap-4 lg:grid-cols-2">
                    <BarList
                      title={ar ? "مشاكل جودة البيانات المكتشفة والمعالجة" : "Detected & Processed Data Quality Issues"}
                      items={hygieneIssueItems}
                      ar={ar}
                      color="bg-amber-400"
                    />
                    <div className="overflow-x-auto rounded-xl border border-cyber-border bg-cyber-dark p-4">
                      <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-white">
                        <Globe2 className="size-4 text-emerald-400" aria-hidden="true" />
                        {ar ? "ملف جودة الجداول في ClickHouse" : "Per-Table ClickHouse Hygiene Profile"}
                      </h3>
                      <table className="w-full text-start text-xs">
                        <thead className="border-b border-cyber-border text-slate-400">
                          <tr>
                            <th className="py-2 text-start">{ar ? "الجدول" : "Table"}</th>
                            <th className="py-2 text-start">{ar ? "خام" : "Raw"}</th>
                            <th className="py-2 text-start">{ar ? "نظيف" : "Clean"}</th>
                            <th className="py-2 text-start">{ar ? "ضوضاء" : "Noise"}</th>
                            <th className="py-2 text-start">{ar ? "فارغ" : "Nulls"}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-cyber-border/50">
                          {meta.tableProfiles.map((tp) => (
                            <tr key={`${tp.sourceType}-${tp.tableName}`}>
                              <td className="py-2 font-mono text-emerald-300" dir="ltr">
                                {tp.tableName}
                              </td>
                              <td className="py-2 tabular-nums text-white">{fmt(tp.rawRows)}</td>
                              <td className="py-2 tabular-nums text-emerald-300">{fmt(tp.cleanRows)}</td>
                              <td className="py-2 tabular-nums text-rose-300">{fmt(tp.noiseRows)}</td>
                              <td className="py-2 tabular-nums text-amber-300">{fmt(tp.nullCells)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="overflow-x-auto rounded-xl border border-cyber-border bg-cyber-dark p-4">
                    <h3 className="mb-3 text-sm font-semibold text-white">
                      {ar ? "سجل عمليات التنظيف والمزامنة (ETL)" : "ClickHouse Cleaning & Sync History"}
                    </h3>
                    <table className="w-full text-start text-xs">
                      <thead className="border-b border-cyber-border text-slate-400">
                        <tr>
                          <th className="py-2 text-start">{ar ? "الوقت (UTC)" : "Started (UTC)"}</th>
                          <th className="py-2 text-start">{ar ? "الحالة" : "Status"}</th>
                          <th className="py-2 text-start">{ar ? "المدة" : "Duration"}</th>
                          <th className="py-2 text-start">{ar ? "خام" : "Raw"}</th>
                          <th className="py-2 text-start">{ar ? "نظيف" : "Clean"}</th>
                          <th className="py-2 text-start">{ar ? "ضوضاء" : "Noise"}</th>
                          <th className="py-2 text-start">{ar ? "إصلاحات" : "Fixed"}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-cyber-border/50">
                        {meta.syncHistory.map((run) => (
                          <tr key={run.syncId}>
                            <td className="py-2 font-mono text-slate-300" dir="ltr">
                              {run.startedAt.slice(0, 19)}
                            </td>
                            <td
                              className={`py-2 font-semibold ${run.status === "ok" ? "text-emerald-300" : "text-rose-300"}`}
                            >
                              {run.status}
                            </td>
                            <td className="py-2 tabular-nums text-slate-300" dir="ltr">
                              {run.durationMs} ms
                            </td>
                            <td className="py-2 tabular-nums text-white">{fmt(run.rawRows)}</td>
                            <td className="py-2 tabular-nums text-emerald-300">{fmt(run.cleanRows)}</td>
                            <td className="py-2 tabular-nums text-rose-300">{fmt(run.noiseRows)}</td>
                            <td className="py-2 tabular-nums text-sky-300">{fmt(run.issuesFixed)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
          </div>
        </>
      )}
    </section>
  );
}

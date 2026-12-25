"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  BarChart3,
  CheckCircle2,
  Database,
  Download,
  Gauge,
  Globe2,
  MousePointerClick,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Table2,
  Users,
} from "lucide-react";
import { ShimmerBlock, ShimmerCardGrid, ShimmerStatus } from "@/components/Shimmer";
import type {
  AnalyticsMode,
  AnalyticsRange,
  DashboardPayload,
  ExportDataset,
  NamedCount,
  WebVitalStat,
} from "@/lib/analytics-queries";
import type { Language } from "@/lib/i18n";
import type { Project } from "@/types";

type SubTab = "overview" | "audience" | "behavior" | "performance" | "security" | "hygiene";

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

function BarList({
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
        <p className="py-4 text-xs text-slate-400">{emptyText ?? (ar ? "لا توجد بيانات في هذا النطاق." : "No data in this range.")}</p>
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
                  <div className={`h-full rounded-full transition-all duration-300 ${color}`} style={{ width: `${Math.max(2, pct)}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function KpiCard({
  label,
  value,
  sub,
  accent = "text-white",
}: {
  label: string;
  value: string;
  sub?: string;
  accent?: string;
}) {
  return (
    <div className="rounded-xl border border-cyber-border bg-cyber-dark p-4">
      <p className="text-xs font-medium text-slate-400">{label}</p>
      <p className={`mt-1.5 text-2xl font-bold tabular-nums tracking-tight ${accent}`}>{value}</p>
      {sub && <p className="mt-1 text-[11px] text-slate-400">{sub}</p>}
    </div>
  );
}

function DailyTrendChart({
  data,
  ar,
}: {
  data: DashboardPayload["overview"]["dailyTrend"];
  ar: boolean;
}) {
  const [hovered, setHovered] = useState<number | null>(null);
  if (!data.length) {
    return (
      <div className="rounded-xl border border-cyber-border bg-cyber-dark p-5 text-sm text-slate-400">
        {ar ? "لا توجد سلسلة زمنية كافية بعد." : "No daily trend data yet."}
      </div>
    );
  }
  const max = Math.max(1, ...data.map((d) => d.humanRequests + d.noiseRequests));
  const active = hovered !== null ? data[hovered] : null;
  return (
    <div className="rounded-xl border border-cyber-border bg-cyber-dark p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-white">
            {ar ? "الزيارات النظيفة مقابل البوتات والهجمات يومياً" : "Daily Clean Traffic vs Noise & Attacks"}
          </h3>
          <p className="mt-0.5 text-xs text-slate-400">
            {active
              ? `${active.day} · ${ar ? "نظيف" : "Clean"}: ${fmt(active.humanRequests)} · ${ar ? "ضوضاء/هجمات" : "Noise"}: ${fmt(active.noiseRequests)} · ${ar ? "جلسات" : "Sessions"}: ${fmt(active.sessions)} · ${ar ? "أحداث" : "Events"}: ${fmt(active.events)}`
              : ar
                ? "مرّر فوق أي يوم لعرض التفاصيل الدقيقة."
                : "Hover any day to inspect exact counts."}
          </p>
        </div>
        <div className="flex items-center gap-3 text-[11px] text-slate-300">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm bg-emerald-500" />
            {ar ? "نظيف" : "Clean"}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm bg-rose-500/80" />
            {ar ? "بوتات/هجمات" : "Noise/Attacks"}
          </span>
        </div>
      </div>

      <div className="flex h-48 items-end gap-1.5 border-b border-cyber-border px-1 pt-2" dir="ltr">
        {data.map((d, idx) => {
          const total = d.humanRequests + d.noiseRequests;
          const totalPct = (total / max) * 100;
          const humanPct = total > 0 ? (d.humanRequests / total) * 100 : 0;
          const noisePct = total > 0 ? (d.noiseRequests / total) * 100 : 0;
          return (
            <button
              key={d.day}
              type="button"
              onMouseEnter={() => setHovered(idx)}
              onFocus={() => setHovered(idx)}
              onMouseLeave={() => setHovered(null)}
              className={`group flex h-full min-w-[20px] flex-1 flex-col items-center justify-end gap-1 rounded-t transition-opacity ${
                hovered !== null && hovered !== idx ? "opacity-55" : "opacity-100"
              }`}
              aria-label={`${d.day}: ${d.humanRequests} clean, ${d.noiseRequests} noise`}
            >
              <div className="flex w-full max-w-12 flex-col justify-end overflow-hidden rounded-t-md bg-white/[0.03]" style={{ height: `${Math.max(4, totalPct)}%` }}>
                {noisePct > 0 && <div className="w-full bg-rose-500/80" style={{ height: `${noisePct}%` }} />}
                {humanPct > 0 && <div className="w-full bg-emerald-500" style={{ height: `${humanPct}%` }} />}
              </div>
            </button>
          );
        })}
      </div>
      <div className="mt-2 flex items-center justify-between gap-2 overflow-x-auto text-[10px] font-mono text-slate-400" dir="ltr">
        {data.map((d) => (
          <span key={d.day} className="min-w-[20px] flex-1 text-center">
            {d.day.slice(5)}
          </span>
        ))}
      </div>
    </div>
  );
}

function VitalCard({ vital, ar }: { vital: WebVitalStat; ar: boolean }) {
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
          <p>avg {fmt(vital.avg)}{unit}</p>
          <p>p50 {fmt(vital.p50)}{unit}</p>
          <p>p95 {fmt(vital.p95)}{unit}</p>
        </div>
      </div>
      <div className="flex h-2 w-full overflow-hidden rounded-full bg-white/[0.06]" dir="ltr">
        <div className="bg-emerald-500" style={{ width: `${(vital.good / total) * 100}%` }} />
        <div className="bg-amber-400" style={{ width: `${(vital.needsImprovement / total) * 100}%` }} />
        <div className="bg-rose-500" style={{ width: `${(vital.poor / total) * 100}%` }} />
      </div>
      <div className="flex justify-between text-[10px] tabular-nums text-slate-400">
        <span className="text-emerald-300">{ar ? "ممتاز" : "Good"}: {vital.good}</span>
        <span className="text-amber-300">{ar ? "متوسط" : "Fair"}: {vital.needsImprovement}</span>
        <span className="text-rose-300">{ar ? "بطيء" : "Poor"}: {vital.poor}</span>
      </div>
      <p className="text-[11px] text-slate-400">{tip}</p>
    </div>
  );
}

function ClickHeatmap({
  points,
  ar,
}: {
  points: DashboardPayload["behavior"]["clickHeatmap"];
  ar: boolean;
}) {
  const max = Math.max(1, ...points.map((p) => p.count));
  return (
    <div className="rounded-xl border border-cyber-border bg-cyber-dark p-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-white">
          {ar ? "خريطة التفاعل والنقرات (x% × y%)" : "Click & Interaction Heatmap (x% × y%)"}
        </h3>
        <span className="text-[11px] text-slate-400">{points.length} {ar ? "نقطة" : "points"}</span>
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
}

export function ProjectDashboards({
  lang,
  project,
  canSync,
}: {
  lang: Language;
  project: Project;
  canSync: boolean;
}) {
  const ar = lang === "ar";
  const [subTab, setSubTab] = useState<SubTab>("overview");
  const [mode, setMode] = useState<AnalyticsMode>("clean");
  const [range, setRange] = useState<AnalyticsRange>("all");
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `/api/v1/projects/${encodeURIComponent(project.id)}/analytics?mode=${mode}&range=${range}`,
          { signal, cache: "no-store" },
        );
        const out = (await res.json().catch(() => null)) as { dashboard?: DashboardPayload; error?: string } | null;
        if (!res.ok || !out?.dashboard) throw new Error(out?.error ?? String(res.status));
        if (!signal?.aborted) setData(out.dashboard);
      } catch (e) {
        if (!signal?.aborted) setError(e instanceof Error ? e.message : "Failed to load analytics");
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [project.id, mode, range],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function runSync() {
    if (syncing) return;
    setSyncing(true);
    setError(null);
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
      setNotice(
        ar
          ? `تم التنظيف والمزامنة في ClickHouse (${r.durationMs}ms): ${fmt(r.rawRows)} خام → ${fmt(r.cleanRows)} نظيف · عُزل ${fmt(r.noiseRows)} ضوضاء · أُصلح ${fmt(r.issuesFixed)} حقل`
          : `Cleaned & synced to ClickHouse (${r.durationMs}ms): ${fmt(r.rawRows)} raw → ${fmt(r.cleanRows)} clean · ${fmt(r.noiseRows)} noise isolated · ${fmt(r.issuesFixed)} fields fixed`,
      );
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sync failed");
    } finally {
      setSyncing(false);
    }
  }

  const exportUrl = (dataset: ExportDataset, format: "csv" | "json") =>
    `/api/v1/projects/${encodeURIComponent(project.id)}/analytics?export=${dataset}&mode=${mode}&range=${range}&format=${format}`;

  const subTabs: { id: SubTab; label: string; icon: typeof BarChart3 }[] = useMemo(
    () => [
      { id: "overview", label: ar ? "الملخص" : "Overview", icon: BarChart3 },
      { id: "audience", label: ar ? "الجمهور والأجهزة" : "Audience", icon: Users },
      { id: "behavior", label: ar ? "السلوك والأحداث" : "Behavior", icon: MousePointerClick },
      { id: "performance", label: ar ? "الأداء (Web Vitals)" : "Performance", icon: Gauge },
      { id: "security", label: ar ? "الأمن والهجمات" : "Security", icon: ShieldAlert },
      { id: "hygiene", label: ar ? "تنظيف البيانات" : "Data Hygiene", icon: Sparkles },
    ],
    [ar],
  );

  const issueDisplay = (items: NamedCount[]) =>
    items.map((i) => ({
      ...i,
      label: ISSUE_LABELS[i.label] ? (ar ? ISSUE_LABELS[i.label].ar : ISSUE_LABELS[i.label].en) : i.label,
    }));

  const classDisplay = (items: NamedCount[]) =>
    items.map((i) => ({
      ...i,
      label: TRAFFIC_CLASS_LABELS[i.label]
        ? ar
          ? TRAFFIC_CLASS_LABELS[i.label].ar
          : TRAFFIC_CLASS_LABELS[i.label].en
        : i.label,
    }));

  return (
    <section className="mx-auto max-w-7xl space-y-5">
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
            {data?.lastSync && (
              <span className="rounded-full border border-cyber-border bg-cyber-dark px-2.5 py-0.5 text-[11px] text-slate-400" dir="ltr">
                Synced {data.lastSync.startedAt.slice(0, 16)} UTC
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-slate-400">
            {ar
              ? `تنظيف وتحليل فوري لبيانات مشروع ${project.name} عبر ClickHouse مع عزل البوتات والهجمات.`
              : `Real-time cleaned analytics for ${project.name} powered by ClickHouse with bot & attack isolation.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border border-cyber-border bg-cyber-dark p-0.5 text-xs">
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
                onClick={() => setMode(value)}
                className={`rounded-md px-2.5 py-1.5 font-medium transition-colors ${
                  mode === value ? "bg-emerald-600 text-white" : "text-slate-400 hover:text-white"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex rounded-lg border border-cyber-border bg-cyber-dark p-0.5 text-xs" dir="ltr">
            {(["24h", "7d", "30d", "all"] as AnalyticsRange[]).map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setRange(value)}
                className={`rounded-md px-2 py-1.5 font-mono font-medium transition-colors ${
                  range === value ? "bg-[#2a2a2a] text-white" : "text-slate-400 hover:text-white"
                }`}
              >
                {value}
              </button>
            ))}
          </div>

          {canSync && (
            <button
              type="button"
              onClick={() => void runSync()}
              disabled={syncing || loading}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white transition-colors hover:bg-emerald-500 disabled:opacity-60"
            >
              <RefreshCw className={`size-3.5 ${syncing ? "animate-spin" : ""}`} aria-hidden="true" />
              {syncing ? (ar ? "جارٍ التنظيف…" : "Syncing…") : ar ? "تنظيف ومزامنة الآن" : "Clean & Sync"}
            </button>
          )}
        </div>
      </header>

      {notice && (
        <p role="status" className="flex items-center gap-2 rounded-lg border border-emerald-400/30 bg-emerald-500/10 p-3 text-xs text-emerald-200">
          <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
          <span>{notice}</span>
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-lg border border-rose-400/30 bg-rose-500/10 p-3 text-xs text-rose-200">
          {error}
        </p>
      )}

      {loading && !data ? (
        <ShimmerStatus label={ar ? "جارٍ تحميل لوحة ClickHouse…" : "Loading ClickHouse dashboard…"} className="space-y-4">
          <ShimmerCardGrid count={4} />
          <ShimmerBlock className="h-56 w-full rounded-xl" />
          <ShimmerCardGrid count={2} />
        </ShimmerStatus>
      ) : !data?.configured ? (
        <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-6 text-sm text-amber-100">
          {ar
            ? "ClickHouse غير مفعّل في هذه البيئة بعد. اضبط CLICKHOUSE_URL في ملف البيئة."
            : "ClickHouse is not configured in this environment yet. Set CLICKHOUSE_URL in the environment."}
        </div>
      ) : !data.hasWebAnalytics ? (
        <div className="space-y-5">
          <div className="rounded-xl border border-cyber-border bg-cyber-dark p-6">
            <h2 className="text-lg font-semibold text-white">
              {ar ? "المشروع متصل بـ ClickHouse وجاهز لاستقبال البيانات" : "Connected to ClickHouse & ready for data"}
            </h2>
            <p className="mt-1.5 text-sm text-slate-400">
              {ar
                ? "أنشئ الجداول واربط مشروعك من تبويب «الربط والـ API»، وبعد تدفق البيانات اضغط «تنظيف ومزامنة الآن» لتظهر الرسوم البيانية تلقائياً هنا."
                : "Create tables and connect your app from Connect & API. Once records arrive, click Clean & Sync to populate analytics charts automatically."}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <a href="#tables" className="studio-button">
                <Table2 className="size-4" aria-hidden="true" />
                {ar ? "فتح الجداول" : "Open Tables"}
              </a>
              <a href="#connect" className="studio-button">
                <Activity className="size-4" aria-hidden="true" />
                {ar ? "مفاتيح الربط والـ API" : "Connect & API"}
              </a>
            </div>
          </div>

          {data.tableProfiles.length > 0 && (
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
                  {data.tableProfiles.map((tp) => (
                    <tr key={`${tp.sourceType}-${tp.tableName}`}>
                      <td className="p-3 font-mono text-emerald-300" dir="ltr">{tp.tableName}</td>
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
          <nav
            aria-label={ar ? "أقسام لوحة البيانات" : "Dashboard sections"}
            className="flex gap-1 overflow-x-auto border-b border-cyber-border pb-2"
          >
            {subTabs.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setSubTab(id)}
                className={`inline-flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                  subTab === id
                    ? "bg-[#252525] text-white"
                    : "text-slate-400 hover:bg-[#1B1B1B] hover:text-slate-100"
                }`}
              >
                <Icon className={`size-3.5 ${subTab === id ? "text-emerald-400" : "text-slate-400"}`} aria-hidden="true" />
                {label}
              </button>
            ))}
          </nav>

          {subTab === "overview" && (
            <div className="space-y-5">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <KpiCard
                  label={mode === "clean" ? (ar ? "الطلبات النظيفة" : "Clean Requests") : mode === "noise" ? (ar ? "البوتات والهجمات" : "Noise Requests") : ar ? "إجمالي الطلبات" : "Total Requests"}
                  value={fmt(data.overview.displayedRequests)}
                  sub={`${ar ? "من أصل" : "of"} ${fmt(data.overview.rawRequests)} · ${fmtBytes(data.overview.totalBytesOut)}`}
                  accent={mode === "noise" ? "text-rose-300" : "text-emerald-300"}
                />
                <KpiCard
                  label={ar ? "ضوضاء وهجمات معزولة" : "Noise & Attacks Isolated"}
                  value={`${data.overview.noisePct}%`}
                  sub={`${fmt(data.overview.noiseRequests)} ${ar ? "طلب" : "requests"} · 404: ${fmt(data.overview.status404)}`}
                  accent="text-rose-300"
                />
                <KpiCard
                  label={ar ? "الجلسات البشرية الحقيقية" : "Human Sessions"}
                  value={fmt(data.overview.sessionsClean)}
                  sub={`${ar ? "إجمالي" : "Total"}: ${fmt(data.overview.sessionsTotal)} · ${ar ? "بوتات" : "Bots"}: ${fmt(data.overview.sessionsBot)}`}
                  accent="text-sky-300"
                />
                <KpiCard
                  label={ar ? "قرّاء متفاعلون" : "Engaged Readers"}
                  value={fmt(data.overview.engagedReaders)}
                  sub={`${ar ? "متوسط المدة" : "Avg time"}: ${fmtDuration(data.overview.avgDurationSec)} · ${ar ? "تمرير" : "Scroll"}: ${data.overview.avgScrollPct}%`}
                  accent="text-amber-300"
                />
                <KpiCard
                  label={ar ? "الزوار الفريدون" : "Unique Visitors"}
                  value={fmt(data.overview.visitorsTotal)}
                  sub={`${ar ? "العائدون" : "Returning"}: ${fmt(data.overview.returningVisitors)} (${data.overview.returningRatePct}%)`}
                />
                <KpiCard
                  label={ar ? "إجمالي الأحداث والتفاعلات" : "Tracked Events"}
                  value={fmt(data.overview.eventsTotal)}
                  sub={`${ar ? "النقرات" : "Clicks"}: ${fmt(data.overview.totalClicks)}`}
                />
                <KpiCard
                  label={ar ? "نجاح الاستجابات (2xx)" : "HTTP 2xx Responses"}
                  value={fmt(data.overview.status2xx)}
                  sub={`5xx: ${fmt(data.overview.status5xx)} · IP: ${fmt(data.overview.uniqueIps)}`}
                  accent="text-emerald-300"
                />
                <KpiCard
                  label={ar ? "رسائل التواصل" : "Contact Leads"}
                  value={fmt(data.overview.contactsTotal)}
                  sub={`${ar ? "نية توظيف" : "Hiring intent"}: ${fmt(data.overview.hiringIntent)}`}
                />
              </div>

              <DailyTrendChart data={data.overview.dailyTrend} ar={ar} />

              <div className="grid gap-4 lg:grid-cols-2">
                <BarList
                  title={ar ? "أكثر الصفحات النظيفة زيارةً" : "Top Clean Pages"}
                  items={data.overview.topCleanPages}
                  ar={ar}
                  color="bg-emerald-500"
                />
                <BarList
                  title={ar ? "أهم الدول (حسب الجلسات)" : "Top Countries (Sessions)"}
                  items={data.overview.topCountries}
                  ar={ar}
                  color="bg-sky-500"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-cyber-border bg-cyber-dark p-4">
                <div className="text-xs text-slate-300">
                  <strong className="text-white">{ar ? "تصدير البيانات المنظّفة من ClickHouse:" : "Export cleaned data from ClickHouse:"}</strong>{" "}
                  <span className="text-slate-400">
                    ({mode} · {range})
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {(["requests", "sessions", "events", "visitors"] as ExportDataset[]).map((ds) => (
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
          )}

          {subTab === "audience" && (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <KpiCard label={ar ? "متوسط أنوية CPU" : "Avg CPU Cores"} value={String(data.audience.hardwareSummary.avgCpuCores || "—")} />
                <KpiCard label={ar ? "متوسط الذاكرة RAM" : "Avg RAM"} value={data.audience.hardwareSummary.avgRamGb ? `${data.audience.hardwareSummary.avgRamGb} GB` : "—"} />
                <KpiCard label={ar ? "زمن الوصول RTT" : "Avg RTT"} value={data.audience.hardwareSummary.avgRttMs ? `${data.audience.hardwareSummary.avgRttMs} ms` : "—"} />
                <KpiCard label={ar ? "سرعة التنزيل" : "Avg Downlink"} value={data.audience.hardwareSummary.avgDownlinkMbps ? `${data.audience.hardwareSummary.avgDownlinkMbps} Mbps` : "—"} />
                <KpiCard
                  label={ar ? "المظهر المفضّل" : "Theme Preference"}
                  value={`${data.audience.hardwareSummary.darkModeCount} / ${data.audience.hardwareSummary.lightModeCount}`}
                  sub={ar ? "داكن / فاتح" : "Dark / Light"}
                />
              </div>

              <div className="grid gap-4 lg:grid-cols-3">
                <BarList title={ar ? "الدول" : "Countries"} items={data.audience.countries} ar={ar} color="bg-sky-500" />
                <BarList title={ar ? "المدن" : "Cities"} items={data.audience.cities} ar={ar} color="bg-indigo-400" />
                <BarList title={ar ? "اللغات (Locales)" : "Locales"} items={data.audience.locales} ar={ar} color="bg-emerald-500" />
                <BarList title={ar ? "أنواع الأجهزة" : "Devices"} items={data.audience.devices} ar={ar} color="bg-amber-400" />
                <BarList title={ar ? "المتصفحات" : "Browsers"} items={data.audience.browsers} ar={ar} color="bg-emerald-400" />
                <BarList title={ar ? "أنظمة التشغيل" : "Operating Systems"} items={data.audience.operatingSystems} ar={ar} color="bg-cyan-400" />
                <BarList title={ar ? "دقة الشاشات" : "Screen Resolutions"} items={data.audience.screens} ar={ar} color="bg-violet-400" />
                <BarList title={ar ? "مصادر الزيارات (منظّفة)" : "Referrers (Cleaned)"} items={data.audience.referrers} ar={ar} color="bg-emerald-500" />
                <BarList title={ar ? "نوع الشبكة" : "Network Type"} items={data.audience.networkTypes} ar={ar} color="bg-sky-400" />
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <KpiCard label={ar ? "زوار جدد" : "New Visitors"} value={fmt(data.audience.visitorLoyalty.newVisitors)} accent="text-sky-300" />
                <KpiCard label={ar ? "زوار عائدون" : "Returning Visitors"} value={fmt(data.audience.visitorLoyalty.returningVisitors)} accent="text-emerald-300" />
                <KpiCard label={ar ? "أجهزة Touch / HDR" : "Touch / HDR"} value={`${data.audience.hardwareSummary.touchCount} / ${data.audience.hardwareSummary.hdrCount}`} />
                <KpiCard label={ar ? "أجهزة عالية التقنية" : "High-Tech Devices"} value={fmt(data.audience.hardwareSummary.highTechCount)} sub={`${ar ? "تقليل الحركة" : "Reduced motion"}: ${data.audience.hardwareSummary.reducedMotionCount}`} />
              </div>
              {data.audience.utmSources.length > 0 && (
                <BarList title={ar ? "حملات UTM" : "UTM Sources"} items={data.audience.utmSources} ar={ar} color="bg-amber-500" />
              )}
            </div>
          )}

          {subTab === "behavior" && (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <KpiCard label={ar ? "تبديل المظهر" : "Theme Toggles"} value={fmt(data.behavior.themeToggles)} />
                <KpiCard label={ar ? "مغادرة التبويب (tab_hidden)" : "Tab Hidden Events"} value={fmt(data.behavior.tabHiddenCount)} />
                <KpiCard label={ar ? "فترات خمول (idle)" : "Idle Events"} value={fmt(data.behavior.idleCount)} />
              </div>
              <div className="grid gap-4 lg:grid-cols-2">
                <BarList title={ar ? "توزيع جميع الأحداث" : "Event Breakdown"} items={data.behavior.eventBreakdown} ar={ar} color="bg-emerald-500" />
                <BarList
                  title={ar ? "أكثر الأقسام مشاهدةً (مستخرجة من JSON)" : "Top Viewed Sections (Backfilled)"}
                  items={data.behavior.topSections}
                  ar={ar}
                  color="bg-sky-500"
                />
                <BarList
                  title={ar ? "المشاريع الأكثر فتحاً" : "Top Projects Opened"}
                  items={data.behavior.topProjectsOpened}
                  ar={ar}
                  color="bg-amber-400"
                />
                <BarList
                  title={ar ? "تفاعل الشهادات" : "Certificate Interactions"}
                  items={data.behavior.topCertificates}
                  ar={ar}
                  color="bg-violet-400"
                />
                <BarList
                  title={ar ? "عمق التمرير (Scroll Depth)" : "Scroll Depth Distribution"}
                  items={data.behavior.scrollHistogram}
                  ar={ar}
                  color="bg-cyan-400"
                />
                <BarList
                  title={ar ? "تبديل اللغة" : "Language Switches"}
                  items={data.behavior.languageSwitches}
                  ar={ar}
                  color="bg-emerald-400"
                />
              </div>
              <ClickHeatmap points={data.behavior.clickHeatmap} ar={ar} />
            </div>
          )}

          {subTab === "performance" && (
            <div className="space-y-4">
              {!data.performance.vitals.length ? (
                <div className="rounded-xl border border-cyber-border bg-cyber-dark p-6 text-sm text-slate-400">
                  {ar ? "لا توجد قياسات Core Web Vitals مسجلة في هذا النطاق." : "No Core Web Vitals recorded in this range."}
                </div>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {data.performance.vitals.map((vital) => (
                    <VitalCard key={vital.metric} vital={vital} ar={ar} />
                  ))}
                </div>
              )}
            </div>
          )}

          {subTab === "security" && (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <KpiCard label={ar ? "مراكز بيانات / استضافة" : "Hosting / Datacenter"} value={fmt(data.security.flags.hosting)} accent="text-violet-300" />
                <KpiCard label={ar ? "VPN / Proxy" : "VPN / Proxy"} value={fmt(data.security.flags.vpnOrProxy)} accent="text-amber-300" />
                <KpiCard label={ar ? "WebDriver / bot_risk" : "WebDriver / bot_risk"} value={`${fmt(data.security.flags.webdriver)} / ${fmt(data.security.flags.botRisk)}`} accent="text-rose-300" />
                <KpiCard label={ar ? "محلي / منافذ غير قياسية" : "Local / Port Probes"} value={`${fmt(data.security.flags.localTest)} / ${fmt(data.security.flags.nonStandardPort)}`} accent="text-orange-300" />
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                <BarList title={ar ? "تصنيف حركة المرور" : "Traffic Classification"} items={classDisplay(data.security.trafficClasses)} ar={ar} color="bg-rose-500" />
                <BarList title={ar ? "أكثر مسارات الهجوم والمسح" : "Top Attack & Exploit Paths"} items={data.security.topAttackPaths} ar={ar} color="bg-rose-500" />
                <BarList title={ar ? "أعلى دول الضوضاء والهجمات" : "Top Noise & Attack Countries"} items={data.security.topNoiseCountries} ar={ar} color="bg-orange-400" />
                <BarList title={ar ? "أعلى الشبكات والمزودين (ASN / ISP)" : "Top ASNs / ISPs"} items={data.security.topAsns} ar={ar} color="bg-violet-400" />
                <BarList title={ar ? "محاولات منافذ غير قياسية" : "Non-Standard Port Probes"} items={data.security.portProbes} ar={ar} color="bg-amber-500" />
                <BarList title={ar ? "أكواد الحالة HTTP" : "HTTP Status Codes"} items={data.security.statusCodes} ar={ar} color="bg-sky-500" />
                <BarList title={ar ? "بروتوكول TLS" : "TLS Protocols"} items={data.security.tlsProtocols} ar={ar} color="bg-emerald-500" />
                <BarList title={ar ? "إصدار HTTP" : "HTTP Versions"} items={data.security.httpVersions} ar={ar} color="bg-cyan-400" />
              </div>
            </div>
          )}

          {subTab === "hygiene" && (
            <div className="space-y-5">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <KpiCard label={ar ? "إجمالي الصفوف الخام" : "Raw Rows Ingested"} value={fmt(data.hygiene.rawTotal)} />
                <KpiCard label={ar ? "الصفوف النظيفة" : "Clean Rows"} value={fmt(data.hygiene.cleanTotal)} accent="text-emerald-300" />
                <KpiCard label={ar ? "ضوضاء وبوتات معزولة" : "Noise Isolated"} value={fmt(data.hygiene.noiseTotal)} accent="text-rose-300" />
                <KpiCard label={ar ? "حقول تم إصلاحها واستخراجها" : "Fields Fixed / Backfilled"} value={fmt(data.hygiene.issuesFixed)} accent="text-sky-300" />
                <KpiCard label={ar ? "تكرارات تمت إزالتها" : "Duplicates Removed"} value={fmt(data.hygiene.duplicatesRemoved)} accent="text-amber-300" />
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                <BarList
                  title={ar ? "مشاكل جودة البيانات المكتشفة والمعالجة" : "Detected & Processed Data Quality Issues"}
                  items={issueDisplay(data.hygiene.issues)}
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
                      {data.tableProfiles.map((tp) => (
                        <tr key={`${tp.sourceType}-${tp.tableName}`}>
                          <td className="py-2 font-mono text-emerald-300" dir="ltr">{tp.tableName}</td>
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
                    {data.syncHistory.map((run) => (
                      <tr key={run.syncId}>
                        <td className="py-2 font-mono text-slate-300" dir="ltr">{run.startedAt.slice(0, 19)}</td>
                        <td className={`py-2 font-semibold ${run.status === "ok" ? "text-emerald-300" : "text-rose-300"}`}>
                          {run.status}
                        </td>
                        <td className="py-2 tabular-nums text-slate-300" dir="ltr">{run.durationMs} ms</td>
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
          )}
        </>
      )}
    </section>
  );
}

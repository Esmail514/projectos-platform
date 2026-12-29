"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Bell,
  CheckCircle2,
  Cpu,
  Database,
  HardDrive,
  Layers,
  Network,
  Pause,
  Play,
  RefreshCw,
  Search,
  Server,
  ShieldAlert,
  Terminal,
  Zap,
} from "lucide-react";
import { ShimmerCardGrid, ShimmerTableRows } from "@/components/Shimmer";
import type { Language } from "@/lib/i18n";
import type { PlatformTelemetrySummary } from "@/lib/monitoring-service";
import type { ProcessStat, ServerHistoryPoint, ServerMonitorSnapshot } from "@/lib/server-monitor";
import type { User } from "@/types";

type MonitorTab = "overview" | "compute" | "engines" | "traffic";
type PeriodKey = "5m" | "1h" | "24h" | "7d";
type ProcessSortKey = "cpuPct" | "rssBytes" | "pid" | "threads" | "name";

interface SystemApiResponse {
  success: boolean;
  period: PeriodKey;
  snapshot: ServerMonitorSnapshot;
  telemetry: PlatformTelemetrySummary;
  error?: string;
}

const POLL_OPTIONS = [
  { value: 2000, labelAr: "كل 2 ثانية", labelEn: "Every 2s" },
  { value: 5000, labelAr: "كل 5 ثوانٍ", labelEn: "Every 5s" },
  { value: 10000, labelAr: "كل 10 ثوانٍ", labelEn: "Every 10s" },
  { value: 30000, labelAr: "كل 30 ثانية", labelEn: "Every 30s" },
  { value: 0, labelAr: "متوقف مؤقتاً", labelEn: "Paused" },
];

const PERIOD_OPTIONS: PeriodKey[] = ["5m", "1h", "24h", "7d"];

function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes)) return "—";
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB", "PB"];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(Math.abs(bytes)) / Math.log(1024)));
  const val = bytes / 1024 ** idx;
  return `${val >= 100 ? val.toFixed(0) : val >= 10 ? val.toFixed(1) : val.toFixed(2)} ${units[idx]}`;
}

function formatRate(bytesPerSec: number): string {
  return `${formatBytes(bytesPerSec)}/s`;
}

function formatDuration(seconds: number | null | undefined, ar: boolean): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return "—";
  const total = Math.max(0, Math.floor(seconds));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (days > 0) return ar ? `${days}ي ${hours}س ${mins}د` : `${days}d ${hours}h ${mins}m`;
  if (hours > 0) return ar ? `${hours}س ${mins}د` : `${hours}h ${mins}m`;
  if (mins > 0) return ar ? `${mins}د ${secs}ث` : `${mins}m ${secs}s`;
  return ar ? `${secs}ث` : `${secs}s`;
}

function formatNumber(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return n.toLocaleString("en-US");
}

function statusColor(pct: number): string {
  if (pct >= 85) return "bg-rose-500";
  if (pct >= 65) return "bg-amber-500";
  return "bg-emerald-500";
}

function statusText(pct: number): string {
  if (pct >= 85) return "text-rose-400";
  if (pct >= 65) return "text-amber-300";
  return "text-emerald-400";
}

function ProgressBar({ pct, barClass, heightClass = "h-2" }: { pct: number; barClass?: string; heightClass?: string }) {
  const clamped = Math.min(100, Math.max(0, pct));
  return (
    <div className={`${heightClass} w-full overflow-hidden rounded-full bg-white/[0.07]`}>
      <div
        className={`h-full rounded-full transition-[width] duration-300 ${barClass ?? statusColor(clamped)}`}
        style={{ width: `${clamped > 0 ? Math.max(2, clamped) : 0}%` }}
      />
    </div>
  );
}

interface SparklineSeries {
  key: string;
  label: string;
  color: string;
  stroke: string;
  values: number[];
  formatValue: (v: number) => string;
}

function LiveMultiChart({
  title,
  subtitle,
  points,
  series,
  maxDomain,
  ar,
}: {
  title: string;
  subtitle: string;
  points: ServerHistoryPoint[];
  series: SparklineSeries[];
  maxDomain?: number;
  ar: boolean;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const width = 640;
  const height = 160;
  const padX = 8;
  const padY = 12;

  const computedMax = useMemo(() => {
    if (maxDomain !== undefined) return maxDomain;
    let peak = 1;
    for (const s of series) {
      for (const v of s.values) {
        if (v > peak) peak = v;
      }
    }
    return peak * 1.15;
  }, [maxDomain, series]);

  const activeIdx = hoveredIdx !== null && hoveredIdx < points.length ? hoveredIdx : points.length - 1;
  const activePoint = points[activeIdx];

  return (
    <div className="min-w-0 rounded-xl border border-cyber-border bg-cyber-dark p-4">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-white">{title}</h3>
          <p className="mt-0.5 text-xs text-slate-400">
            {activePoint ? (
              <span dir="ltr" className="font-mono">
                {new Date(activePoint.timestamp).toLocaleTimeString()} ·{" "}
                {series.map((s) => `${s.label}: ${s.formatValue(s.values[activeIdx] ?? 0)}`).join(" | ")}
              </span>
            ) : (
              subtitle
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-300">
          {series.map((s) => (
            <span key={s.key} className="inline-flex items-center gap-1.5">
              <span className={`size-2.5 rounded-full ${s.color}`} />
              <span>{s.label}</span>
            </span>
          ))}
        </div>
      </div>

      {points.length < 2 ? (
        <div className="flex h-40 items-center justify-center rounded-lg border border-dashed border-white/[0.08] bg-[#141414] text-xs text-slate-400">
          {ar ? "جارٍ تجميع عينات الخط الزمني المباشر…" : "Collecting live timeline samples…"}
        </div>
      ) : (
        <div className="relative" dir="ltr">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="h-40 w-full overflow-visible"
            role="img"
            aria-label={title}
            onMouseLeave={() => setHoveredIdx(null)}
          >
            {[0.25, 0.5, 0.75, 1].map((fraction) => {
              const y = padY + (height - padY * 2) * (1 - fraction);
              return (
                <line
                  key={fraction}
                  x1={padX}
                  x2={width - padX}
                  y1={y}
                  y2={y}
                  stroke="rgba(255,255,255,0.06)"
                  strokeDasharray="3 3"
                />
              );
            })}

            {series.map((s) => {
              const coords = s.values.map((val, idx) => {
                const x =
                  padX + ((width - padX * 2) * idx) / Math.max(1, points.length - 1);
                const ratio = Math.min(1, Math.max(0, val / Math.max(1, computedMax)));
                const y = padY + (height - padY * 2) * (1 - ratio);
                return `${x.toFixed(1)},${y.toFixed(1)}`;
              });
              const linePath = `M ${coords.join(" L ")}`;
              const areaPath = `${linePath} L ${(width - padX).toFixed(1)},${(height - padY).toFixed(1)} L ${padX.toFixed(1)},${(height - padY).toFixed(1)} Z`;
              return (
                <g key={s.key}>
                  <path d={areaPath} fill={s.stroke} fillOpacity="0.08" />
                  <path d={linePath} fill="none" stroke={s.stroke} strokeWidth="2" strokeLinejoin="round" />
                </g>
              );
            })}

            {activeIdx >= 0 && points.length > 1 && (
              <line
                x1={padX + ((width - padX * 2) * activeIdx) / Math.max(1, points.length - 1)}
                x2={padX + ((width - padX * 2) * activeIdx) / Math.max(1, points.length - 1)}
                y1={padY}
                y2={height - padY}
                stroke="rgba(255,255,255,0.22)"
                strokeWidth="1"
              />
            )}

            {points.map((pt, idx) => {
              const sliceWidth = (width - padX * 2) / points.length;
              const x = padX + sliceWidth * idx;
              return (
                <rect
                  key={pt.timestamp + idx}
                  x={x}
                  y={0}
                  width={Math.max(4, sliceWidth)}
                  height={height}
                  fill="transparent"
                  onMouseEnter={() => setHoveredIdx(idx)}
                />
              );
            })}
          </svg>
        </div>
      )}
    </div>
  );
}

function TrafficChart({
  points,
  ar,
}: {
  points: PlatformTelemetrySummary["points"];
  ar: boolean;
}) {
  const [hovered, setHovered] = useState<number | null>(null);
  const max = Math.max(1, ...points.map((p) => p.requests));
  const active = hovered !== null ? points[hovered] : null;
  return (
    <div className="rounded-xl border border-cyber-border bg-cyber-dark p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-white">
            {ar ? "حركة طلبات المنصة والأخطاء" : "Platform API Requests & Errors"}
          </h3>
          <p className="mt-0.5 text-xs text-slate-400" dir="ltr">
            {active
              ? `${new Date(active.at).toLocaleTimeString()} · Req: ${formatNumber(active.requests)} · 4xx: ${active.errors4xx} · 5xx: ${active.errors5xx} · Avg: ${active.avgLatencyMs}ms`
              : ar
                ? "مرّر المؤشر فوق أي عمود لعرض تفاصيل الفترة."
                : "Hover any bucket to inspect exact counts."}
          </p>
        </div>
        <div className="flex items-center gap-3 text-[11px] text-slate-300">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm bg-emerald-500" />
            2xx/3xx
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm bg-amber-500" />
            4xx
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm bg-rose-500" />
            5xx
          </span>
        </div>
      </div>

      <div className="flex h-40 items-end gap-1.5 border-b border-cyber-border px-1 pt-2" dir="ltr">
        {points.map((p, idx) => {
          const totalPct = p.requests > 0 ? Math.max(4, (p.requests / max) * 100) : 0;
          const okCount = Math.max(0, p.requests - p.errors4xx - p.errors5xx);
          const okPct = p.requests > 0 ? (okCount / p.requests) * 100 : 0;
          const e4Pct = p.requests > 0 ? (p.errors4xx / p.requests) * 100 : 0;
          const e5Pct = p.requests > 0 ? (p.errors5xx / p.requests) * 100 : 0;
          return (
            <div
              key={p.at}
              onMouseEnter={() => setHovered(idx)}
              onMouseLeave={() => setHovered(null)}
              className="flex h-full flex-1 flex-col justify-end rounded-t transition-opacity hover:opacity-90"
            >
              {p.requests > 0 ? (
                <div
                  className="flex w-full flex-col overflow-hidden rounded-t-sm"
                  style={{ height: `${totalPct}%` }}
                >
                  {e5Pct > 0 && <div className="w-full bg-rose-500" style={{ height: `${e5Pct}%` }} />}
                  {e4Pct > 0 && <div className="w-full bg-amber-500" style={{ height: `${e4Pct}%` }} />}
                  {okPct > 0 && <div className="w-full bg-emerald-500" style={{ height: `${okPct}%` }} />}
                </div>
              ) : (
                <div className="h-[2px] w-full bg-white/[0.06]" />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function SystemMonitorView({ lang, currentUser }: { lang: Language; currentUser: User }) {
  const ar = lang === "ar";
  const [tab, setTab] = useState<MonitorTab>("overview");
  const [period, setPeriod] = useState<PeriodKey>("1h");
  const [pollMs, setPollMs] = useState<number>(5000);
  const [data, setData] = useState<SystemApiResponse | null>(null);
  const [history, setHistory] = useState<ServerHistoryPoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Filters & sorting
  const [procSearch, setProcSearch] = useState("");
  const [procSort, setProcSort] = useState<ProcessSortKey>("cpuPct");
  const [procAsc, setProcAsc] = useState(false);
  const [showVirtualIfaces, setShowVirtualIfaces] = useState(false);
  const [logFilter, setLogFilter] = useState("");

  // Alert quick controls
  const [cpuThresholdInput, setCpuThresholdInput] = useState<number>(85);
  const [alertBusy, setAlertBusy] = useState(false);
  const [alertNotice, setAlertNotice] = useState<string | null>(null);
  const thresholdSyncedRef = useRef(false);
  const hasDataRef = useRef(false);

  const activeAbortRef = useRef<AbortController | null>(null);

  const fetchMetrics = useCallback(
    async (silent = false) => {
      activeAbortRef.current?.abort();
      const controller = new AbortController();
      activeAbortRef.current = controller;
      if (silent) setRefreshing(true);
      else if (!hasDataRef.current) setLoading(true);

      try {
        const res = await fetch(`/api/v1/monitoring/system?period=${encodeURIComponent(period)}`, {
          signal: controller.signal,
          cache: "no-store",
        });
        const payload = (await res.json().catch(() => null)) as SystemApiResponse | null;
        if (controller.signal.aborted) return;
        if (!res.ok || !payload?.success) {
          setError(payload?.error || (ar ? "تعذّر تحميل بيانات السيرفر." : "Could not load server telemetry."));
          return;
        }
        hasDataRef.current = true;
        setData(payload);
        setError(null);
        if (!thresholdSyncedRef.current) {
          setCpuThresholdInput(payload.snapshot.operations.alerts.cpuThreshold);
          thresholdSyncedRef.current = true;
        }
        setHistory((prev) => {
          const incoming = payload.snapshot.history;
          if (!prev.length) return incoming;
          const map = new Map<string, ServerHistoryPoint>();
          for (const pt of prev) map.set(pt.timestamp, pt);
          for (const pt of incoming) map.set(pt.timestamp, pt);
          return [...map.values()]
            .sort((a, b) => a.timestamp.localeCompare(b.timestamp))
            .slice(-60);
        });
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (!controller.signal.aborted) {
          setError(ar ? "تعذّر الاتصال بخدمة المراقبة." : "Failed to reach monitoring endpoint.");
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [period, ar],
  );

  useEffect(() => {
    void fetchMetrics(hasDataRef.current);
    return () => activeAbortRef.current?.abort();
  }, [fetchMetrics]);

  useEffect(() => {
    if (pollMs <= 0) return;
    let timer: ReturnType<typeof setInterval> | undefined;

    function start() {
      clearInterval(timer);
      timer = setInterval(() => {
        if (!document.hidden) void fetchMetrics(true);
      }, pollMs);
    }

    function onVis() {
      if (!document.hidden) {
        void fetchMetrics(true);
        start();
      } else {
        clearInterval(timer);
      }
    }

    start();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [pollMs, fetchMetrics]);

  const snap = data?.snapshot;
  const telemetry = data?.telemetry;

  const filteredProcesses = useMemo(() => {
    const list = snap?.processes ?? [];
    const q = procSearch.trim().toLowerCase();
    const filtered = q
      ? list.filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            p.user.toLowerCase().includes(q) ||
            String(p.pid).includes(q) ||
            (p.serviceUnit?.toLowerCase().includes(q) ?? false),
        )
      : list;
    return [...filtered].sort((a, b) => {
      const mul = procAsc ? 1 : -1;
      if (procSort === "name") return a.name.localeCompare(b.name) * mul;
      return ((a[procSort] as number) - (b[procSort] as number)) * mul;
    });
  }, [snap?.processes, procSearch, procSort, procAsc]);

  const visibleInterfaces = useMemo(() => {
    const list = snap?.network.interfaces ?? [];
    if (showVirtualIfaces) return list;
    return list.filter((i) => i.kind === "physical" || i.kind === "tunnel");
  }, [snap?.network.interfaces, showVirtualIfaces]);

  const filteredLogs = useMemo(() => {
    const list = snap?.operations.recentAuditLogs ?? [];
    const q = logFilter.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (l) =>
        l.action.toLowerCase().includes(q) ||
        l.target.toLowerCase().includes(q) ||
        (l.projectName?.toLowerCase().includes(q) ?? false) ||
        (l.ipAddress?.toLowerCase().includes(q) ?? false),
    );
  }, [snap?.operations.recentAuditLogs, logFilter]);

  function toggleProcSort(key: ProcessSortKey) {
    if (procSort === key) setProcAsc((v) => !v);
    else {
      setProcSort(key);
      setProcAsc(key === "name");
    }
  }

  async function saveCpuThreshold() {
    if (alertBusy) return;
    setAlertBusy(true);
    setAlertNotice(null);
    try {
      const res = await fetch("/api/v1/monitoring/alerts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cpuThreshold: Math.max(1, Math.min(100, Math.round(cpuThresholdInput))) }),
      });
      const out = await res.json().catch(() => null);
      if (!res.ok || !out?.success) {
        setAlertNotice(out?.error || (ar ? "تعذّر حفظ عتبة التنبيه." : "Could not save threshold."));
        return;
      }
      setAlertNotice(ar ? "تم تحديث عتبة تنبيه المعالج." : "CPU threshold updated.");
      void fetchMetrics(true);
    } finally {
      setAlertBusy(false);
    }
  }

  async function sendTestAlert() {
    if (alertBusy) return;
    setAlertBusy(true);
    setAlertNotice(null);
    try {
      const res = await fetch("/api/v1/monitoring/alerts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "TEST_ALERT" }),
      });
      const out = await res.json().catch(() => null);
      if (!res.ok || !out?.success) {
        setAlertNotice(ar ? "تعذّر إرسال التنبيه التجريبي." : "Test alert failed.");
        return;
      }
      const sentAny = Boolean(out.telegram || out.discord);
      setAlertNotice(
        sentAny
          ? ar
            ? "تم إرسال التنبيه التجريبي بنجاح."
            : "Test alert dispatched successfully."
          : ar
            ? "لم يتم تفعيل أي قناة تنبيه (Telegram أو Discord)."
            : "No alert channels are enabled yet.",
      );
    } finally {
      setAlertBusy(false);
    }
  }

  const rootFs = snap?.storage.filesystems.find((fs) => fs.mountPoint === "/") ?? snap?.storage.filesystems[0];

  if (currentUser.role !== "SUPER_ADMIN") {
    return (
      <section className="mx-auto max-w-2xl rounded-xl border border-cyber-border bg-cyber-dark p-6">
        <p role="alert" className="text-rose-200">
          {ar ? "هذه الشاشة متاحة لمدير النظام الأعلى فقط." : "Platform administrator privileges are required."}
        </p>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-7xl space-y-6 pb-10">
      {/* Breadcrumb & Control Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-cyber-border pb-5">
        <div className="min-w-0 space-y-2">
          <a href="#projects" className="inline-flex min-h-8 items-center text-xs font-medium text-sky-400 hover:underline">
            {ar ? "← العودة إلى المشاريع" : "← Back to all projects"}
          </a>
          <div className="flex flex-wrap items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-emerald-500/30 bg-emerald-500/15 text-emerald-400">
              <Server className="size-5" aria-hidden="true" />
            </span>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-white">
                {ar ? "مراقبة النظام والسيرفر بالكامل" : "Full System & Server Monitor"}
              </h1>
              {snap ? (
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400" dir="ltr">
                  <span className="font-mono font-semibold text-zinc-200">{snap.host.hostname}</span>
                  <span>{snap.host.osName}</span>
                  <span>
                    Kernel {snap.host.kernel} · {snap.host.arch}
                  </span>
                  <span>Node {snap.host.nodeVersion}</span>
                  <span
                    title={snap.host.release}
                    className="rounded border border-white/10 bg-[#1B1B1B] px-1.5 py-0.5 font-mono text-[11px] text-emerald-300"
                  >
                    {snap.host.release === "development" ? "dev" : snap.host.release.slice(0, 7)}
                  </span>
                  <span>
                    {ar ? "التشغيل:" : "Up:"} {formatDuration(snap.host.uptimeSeconds, ar)}
                  </span>
                </div>
              ) : (
                <p className="mt-1 text-xs text-slate-400">
                  {ar ? "رصد العتاد، الشبكة، العمليات، الخدمات وقواعد البيانات…" : "Inspecting hardware, network, processes, services & databases…"}
                </p>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex h-9 items-center gap-2 rounded-lg border border-cyber-border bg-cyber-dark px-3 text-xs">
            <span
              className={`size-2 rounded-full ${pollMs > 0 ? "bg-emerald-400 motion-safe:animate-pulse" : "bg-zinc-500"}`}
            />
            <span className="text-slate-200">{pollMs > 0 ? (ar ? "تحديث مباشر" : "Live") : ar ? "متوقف" : "Paused"}</span>
          </div>

          <button
            type="button"
            onClick={() => setPollMs((v) => (v > 0 ? 0 : 5000))}
            aria-label={pollMs > 0 ? (ar ? "إيقاف التحديث التلقائي" : "Pause live updates") : ar ? "تشغيل التحديث التلقائي" : "Resume live updates"}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-cyber-border bg-cyber-dark px-3 text-xs font-medium text-slate-200 transition-colors hover:border-slate-500 hover:bg-cyber-card"
          >
            {pollMs > 0 ? <Pause className="size-3.5" aria-hidden="true" /> : <Play className="size-3.5 text-emerald-400" aria-hidden="true" />}
            <span>{pollMs > 0 ? (ar ? "إيقاف" : "Pause") : ar ? "استئناف" : "Resume"}</span>
          </button>

          <select
            aria-label={ar ? "سرعة التحديث" : "Polling interval"}
            value={pollMs}
            onChange={(e) => setPollMs(Number(e.target.value))}
            className="h-9 rounded-lg border border-cyber-border bg-cyber-dark px-2.5 text-xs text-slate-200"
          >
            {POLL_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {ar ? opt.labelAr : opt.labelEn}
              </option>
            ))}
          </select>

          <div className="inline-flex rounded-lg border border-cyber-border bg-cyber-dark p-0.5" role="group" aria-label={ar ? "نطاق التليمتري" : "Telemetry window"}>
            {PERIOD_OPTIONS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPeriod(p)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  period === p ? "bg-emerald-500/20 text-emerald-300" : "text-slate-400 hover:text-white"
                }`}
              >
                {p}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void fetchMetrics(true)}
            disabled={refreshing}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#1C1C1C] px-3 text-xs font-medium text-white transition-colors hover:border-white/25 hover:bg-[#252525] disabled:opacity-60"
          >
            <RefreshCw className={`size-3.5 text-emerald-400 ${refreshing ? "animate-spin" : ""}`} aria-hidden="true" />
            <span>{ar ? "تحديث" : "Refresh"}</span>
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          <span>{error}</span>
          <button type="button" onClick={() => void fetchMetrics(true)} className="font-semibold underline">
            {ar ? "إعادة المحاولة" : "Retry"}
          </button>
        </div>
      )}

      {loading && !snap ? (
        <div className="space-y-6">
          <ShimmerCardGrid count={4} columnsClass="sm:grid-cols-2 lg:grid-cols-4" label={ar ? "جارٍ تحميل قياسات السيرفر…" : "Loading server telemetry…"} />
          <ShimmerTableRows columns={6} rows={6} />
        </div>
      ) : snap && telemetry ? (
        <>
          {/* Hero 4 Vital Cards */}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {/* CPU */}
            <div className="rounded-xl border border-cyber-border bg-cyber-dark p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-xs font-medium text-slate-300">
                  <Cpu className="size-4 text-emerald-400" aria-hidden="true" />
                  {ar ? "المعالج والحمل" : "CPU & Load"}
                </span>
                <span className="font-mono text-xs text-slate-400">
                  {snap.cpu.cores} {ar ? "أنوية" : "cores"}
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <p className={`text-3xl font-bold tabular-nums ${statusText(snap.cpu.breakdown.totalPct)}`}>
                  {snap.cpu.breakdown.totalPct}%
                </p>
                <p className="font-mono text-xs tabular-nums text-slate-400" dir="ltr">
                  Load {snap.cpu.loadAvg.join(" / ")}
                </p>
              </div>
              <ProgressBar pct={snap.cpu.breakdown.totalPct} />
              <div className="flex flex-wrap justify-between gap-2 text-[11px] tabular-nums text-slate-400" dir="ltr">
                <span>user {snap.cpu.breakdown.userPct}%</span>
                <span>sys {snap.cpu.breakdown.systemPct}%</span>
                <span>iowait {snap.cpu.breakdown.iowaitPct}%</span>
                <span>
                  tasks {snap.cpu.tasksRunning}/{snap.cpu.tasksTotal}
                </span>
              </div>
            </div>

            {/* Memory */}
            <div className="rounded-xl border border-cyber-border bg-cyber-dark p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-xs font-medium text-slate-300">
                  <Layers className="size-4 text-sky-400" aria-hidden="true" />
                  {ar ? "الذاكرة والـ Swap" : "Memory & Swap"}
                </span>
                <span className="font-mono text-xs text-slate-400" dir="ltr">
                  {formatBytes(snap.memory.totalBytes)}
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <p className={`text-3xl font-bold tabular-nums ${statusText(snap.memory.usagePct)}`}>
                  {snap.memory.usagePct}%
                </p>
                <p className="font-mono text-xs tabular-nums text-slate-300" dir="ltr">
                  {formatBytes(snap.memory.usedBytes)} / {formatBytes(snap.memory.totalBytes)}
                </p>
              </div>
              <ProgressBar pct={snap.memory.usagePct} />
              <div className="flex flex-wrap justify-between gap-2 text-[11px] tabular-nums text-slate-400" dir="ltr">
                <span>avail {formatBytes(snap.memory.availableBytes)}</span>
                <span>cached {formatBytes(snap.memory.cachedBytes)}</span>
                <span>
                  swap {snap.memory.swapTotalBytes > 0 ? `${snap.memory.swapPct}%` : "off"}
                </span>
              </div>
            </div>

            {/* Disk */}
            <div className="rounded-xl border border-cyber-border bg-cyber-dark p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-xs font-medium text-slate-300">
                  <HardDrive className="size-4 text-amber-400" aria-hidden="true" />
                  {ar ? "التخزين والأقراص" : "Storage & Disk I/O"}
                </span>
                <span className="font-mono text-xs text-slate-400" dir="ltr">
                  {rootFs ? rootFs.mountPoint : "/"}
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <p className={`text-3xl font-bold tabular-nums ${statusText(rootFs?.usagePct ?? 0)}`}>
                  {rootFs ? `${rootFs.usagePct}%` : "—"}
                </p>
                <p className="font-mono text-xs tabular-nums text-slate-300" dir="ltr">
                  {rootFs ? `${formatBytes(rootFs.usedBytes)} / ${formatBytes(rootFs.totalBytes)}` : "—"}
                </p>
              </div>
              <ProgressBar pct={rootFs?.usagePct ?? 0} />
              <div className="flex flex-wrap justify-between gap-2 text-[11px] tabular-nums text-slate-400" dir="ltr">
                <span>R {formatRate(snap.storage.totalReadBytesPerSec)}</span>
                <span>W {formatRate(snap.storage.totalWriteBytesPerSec)}</span>
                <span>free {rootFs ? formatBytes(rootFs.availableBytes) : "—"}</span>
              </div>
            </div>

            {/* Network & API */}
            <div className="rounded-xl border border-cyber-border bg-cyber-dark p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-xs font-medium text-slate-300">
                  <Network className="size-4 text-violet-400" aria-hidden="true" />
                  {ar ? "الشبكة وحركة API" : "Network & API"}
                </span>
                <span className="font-mono text-xs text-slate-400" dir="ltr">
                  {period}
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-2" dir="ltr">
                <p className="text-xl font-bold tabular-nums text-white">
                  <span className="text-emerald-400">↓</span> {formatRate(snap.network.totalRxBytesPerSec)}
                </p>
                <p className="text-xl font-bold tabular-nums text-white">
                  <span className="text-sky-400">↑</span> {formatRate(snap.network.totalTxBytesPerSec)}
                </p>
              </div>
              <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#141414] px-2.5 py-2 text-center text-[11px] tabular-nums">
                <div>
                  <span className="block text-slate-400">{ar ? "الطلبات" : "Req"}</span>
                  <strong className="text-white">{formatNumber(telemetry.stats.totalRequests)}</strong>
                </div>
                <div>
                  <span className="block text-slate-400">Avg / P95</span>
                  <strong className="text-sky-300" dir="ltr">
                    {telemetry.stats.avgLatencyMs} / {telemetry.stats.p95LatencyMs}ms
                  </strong>
                </div>
                <div>
                  <span className="block text-slate-400">5xx</span>
                  <strong className={telemetry.stats.status5xx > 0 ? "text-rose-400" : "text-emerald-400"}>
                    {formatNumber(telemetry.stats.status5xx)}
                  </strong>
                </div>
              </div>
            </div>
          </div>

          {/* Sub-Tab Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-cyber-border pb-3">
            <nav className="flex flex-wrap gap-1.5" aria-label={ar ? "أقسام مراقبة النظام" : "System monitor sections"}>
              {(
                [
                  { id: "overview", icon: Activity, ar: "النظرة الشاملة", en: "Overview" },
                  { id: "compute", icon: Cpu, ar: "الموارد والعمليات", en: "Compute & Processes" },
                  { id: "engines", icon: Database, ar: "الخدمات وقواعد البيانات", en: "Services & Engines" },
                  { id: "traffic", icon: Zap, ar: "الـ API والتنبيهات والسجلات", en: "API, Alerts & Logs" },
                ] as const
              ).map(({ id, icon: Icon, ar: labelAr, en: labelEn }) => {
                const active = tab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setTab(id)}
                    className={`inline-flex min-h-9 items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                      active
                        ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                        : "border-transparent bg-cyber-dark text-slate-400 hover:border-cyber-border hover:text-white"
                    }`}
                  >
                    <Icon className="size-3.5" aria-hidden="true" />
                    <span>{ar ? labelAr : labelEn}</span>
                  </button>
                );
              })}
            </nav>
            <span className="font-mono text-[11px] text-slate-400" dir="ltr">
              {ar ? "آخر قراءة:" : "Sampled:"} {new Date(snap.sampledAt).toLocaleTimeString()} ·{" "}
              {snap.host.visibleProcesses} {ar ? "عملية" : "PIDs"}
            </span>
          </div>

          {/* TAB 1: OVERVIEW */}
          {tab === "overview" && (
            <div className="space-y-6">
              {/* Live Timeline Charts */}
              <div className="grid gap-4 lg:grid-cols-2">
                <LiveMultiChart
                  title={ar ? "استهلاك المعالج والذاكرة (مباشر)" : "Live CPU, Memory & I/O Wait (%)"}
                  subtitle={ar ? "سلسلة العينات الحية" : "Live rolling buffer"}
                  points={history}
                  maxDomain={100}
                  ar={ar}
                  series={[
                    {
                      key: "cpu",
                      label: "CPU %",
                      color: "bg-emerald-400",
                      stroke: "#3ECF8E",
                      values: history.map((h) => h.cpuPct),
                      formatValue: (v) => `${v}%`,
                    },
                    {
                      key: "mem",
                      label: "RAM %",
                      color: "bg-sky-400",
                      stroke: "#38BDF8",
                      values: history.map((h) => h.memPct),
                      formatValue: (v) => `${v}%`,
                    },
                    {
                      key: "iowait",
                      label: "IOWait %",
                      color: "bg-amber-400",
                      stroke: "#F59E0B",
                      values: history.map((h) => h.iowaitPct),
                      formatValue: (v) => `${v}%`,
                    },
                  ]}
                />

                <LiveMultiChart
                  title={ar ? "معدل الشبكة والأقراص (مباشر)" : "Live Network & Disk Throughput"}
                  subtitle={ar ? "حركة الإدخال والإخراج بالثانية" : "Real-time I/O throughput"}
                  points={history}
                  ar={ar}
                  series={[
                    {
                      key: "rx",
                      label: "Net RX",
                      color: "bg-emerald-400",
                      stroke: "#3ECF8E",
                      values: history.map((h) => h.rxBytesPerSec),
                      formatValue: (v) => formatRate(v),
                    },
                    {
                      key: "tx",
                      label: "Net TX",
                      color: "bg-violet-400",
                      stroke: "#A78BFA",
                      values: history.map((h) => h.txBytesPerSec),
                      formatValue: (v) => formatRate(v),
                    },
                    {
                      key: "disk",
                      label: "Disk R+W",
                      color: "bg-amber-400",
                      stroke: "#F59E0B",
                      values: history.map((h) => h.diskReadBytesPerSec + h.diskWriteBytesPerSec),
                      formatValue: (v) => formatRate(v),
                    },
                  ]}
                />
              </div>

              {/* Infrastructure Engines Quick Matrix */}
              <div className="grid gap-4 md:grid-cols-3">
                {/* PostgreSQL Card */}
                <div className="rounded-xl border border-cyber-border bg-cyber-dark p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-white">PostgreSQL</span>
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                        snap.engines.postgres.connected
                          ? "bg-emerald-500/15 text-emerald-300"
                          : "bg-rose-500/15 text-rose-300"
                      }`}
                    >
                      <span
                        className={`size-1.5 rounded-full ${snap.engines.postgres.connected ? "bg-emerald-400" : "bg-rose-400"}`}
                      />
                      {snap.engines.postgres.connected ? `${snap.engines.postgres.latencyMs} ms` : "Offline"}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <span className="text-slate-400">{ar ? "الحجم" : "Size"}</span>
                      <p className="font-mono font-semibold text-white" dir="ltr">
                        {formatBytes(snap.engines.postgres.databaseSizeBytes)}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-400">{ar ? "الاتصالات" : "Connections"}</span>
                      <p className="font-mono font-semibold text-white" dir="ltr">
                        {snap.engines.postgres.connections.total} / {snap.engines.postgres.maxConnections}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-400">{ar ? "نسبة الكاش" : "Cache Hit"}</span>
                      <p className="font-mono font-semibold text-emerald-300" dir="ltr">
                        {snap.engines.postgres.cacheHitRatioPct !== null ? `${snap.engines.postgres.cacheHitRatioPct}%` : "—"}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-400">{ar ? "المشاريع / الجداول" : "Projects / Tables"}</span>
                      <p className="font-mono font-semibold text-white" dir="ltr">
                        {snap.engines.postgres.catalog.projectsActive} / {snap.engines.postgres.catalog.tablesTotal}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Redis Card */}
                <div className="rounded-xl border border-cyber-border bg-cyber-dark p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-white">
                      Redis Cache ({snap.engines.redis.driver})
                    </span>
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                        snap.engines.redis.connected
                          ? "bg-emerald-500/15 text-emerald-300"
                          : "bg-rose-500/15 text-rose-300"
                      }`}
                    >
                      <span
                        className={`size-1.5 rounded-full ${snap.engines.redis.connected ? "bg-emerald-400" : "bg-rose-400"}`}
                      />
                      {snap.engines.redis.connected ? (ar ? "متصل" : "Connected") : ar ? "غير متصل" : "Disconnected"}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <span className="text-slate-400">{ar ? "الذاكرة المستخدمة" : "Used Memory"}</span>
                      <p className="font-mono font-semibold text-white" dir="ltr">
                        {formatBytes(snap.engines.redis.usedMemoryBytes)}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-400">{ar ? "العمليات/ث" : "Ops/sec"}</span>
                      <p className="font-mono font-semibold text-sky-300" dir="ltr">
                        {formatNumber(snap.engines.redis.instantaneousOpsPerSec)}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-400">{ar ? "نسبة الإصابة" : "Hit Rate"}</span>
                      <p className="font-mono font-semibold text-emerald-300" dir="ltr">
                        {snap.engines.redis.hitRatePct !== null ? `${snap.engines.redis.hitRatePct}%` : "—"}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-400">{ar ? "المفاتيح / العملاء" : "Keys / Clients"}</span>
                      <p className="font-mono font-semibold text-white" dir="ltr">
                        {formatNumber(snap.engines.redis.keysCount)} / {formatNumber(snap.engines.redis.connectedClients)}
                      </p>
                    </div>
                  </div>
                </div>

                {/* ClickHouse Card */}
                <div className="rounded-xl border border-cyber-border bg-cyber-dark p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-white">ClickHouse</span>
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                        snap.engines.clickhouse.connected
                          ? "bg-emerald-500/15 text-emerald-300"
                          : snap.engines.clickhouse.enabled
                            ? "bg-rose-500/15 text-rose-300"
                            : "bg-zinc-500/15 text-zinc-300"
                      }`}
                    >
                      <span
                        className={`size-1.5 rounded-full ${
                          snap.engines.clickhouse.connected
                            ? "bg-emerald-400"
                            : snap.engines.clickhouse.enabled
                              ? "bg-rose-400"
                              : "bg-zinc-400"
                        }`}
                      />
                      {snap.engines.clickhouse.connected
                        ? `v${snap.engines.clickhouse.version ?? "ok"}`
                        : snap.engines.clickhouse.enabled
                          ? ar
                            ? "غير متاح"
                            : "Unreachable"
                          : ar
                            ? "غير مفعّل"
                            : "Disabled"}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <span className="text-slate-400">{ar ? "إجمالي الصفوف" : "Total Rows"}</span>
                      <p className="font-mono font-semibold text-white" dir="ltr">
                        {formatNumber(snap.engines.clickhouse.totalRows)}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-400">{ar ? "الحجم على القرص" : "On Disk"}</span>
                      <p className="font-mono font-semibold text-white" dir="ltr">
                        {formatBytes(snap.engines.clickhouse.bytesOnDisk)}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-400">{ar ? "الذاكرة النشطة" : "Tracked RAM"}</span>
                      <p className="font-mono font-semibold text-sky-300" dir="ltr">
                        {formatBytes(snap.engines.clickhouse.memoryTrackingBytes)}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-400">{ar ? "استعلامات نشطة" : "Active Queries"}</span>
                      <p className="font-mono font-semibold text-white" dir="ltr">
                        {formatNumber(snap.engines.clickhouse.activeQueries)}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Per-Core CPU & Linux PSI Pressure */}
              <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
                <div className="rounded-xl border border-cyber-border bg-cyber-dark p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-white">
                      {ar ? "توزيع الاستهلاك على أنوية المعالج" : "Per-Core CPU Utilization"}
                    </h3>
                    <span className="truncate font-mono text-xs text-slate-400" dir="ltr">
                      {snap.cpu.model}
                    </span>
                  </div>
                  {snap.cpu.perCore.length === 0 ? (
                    <p className="text-xs text-slate-400">{ar ? "بيانات الأنوية غير متاحة." : "Per-core breakdown unavailable."}</p>
                  ) : (
                    <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3" dir="ltr">
                      {snap.cpu.perCore.map((core) => (
                        <div key={core.core} className="rounded-lg border border-white/[0.06] bg-[#141414] p-2.5 space-y-1.5">
                          <div className="flex items-center justify-between text-xs font-mono">
                            <span className="text-slate-300">{core.core}</span>
                            <span className={`font-semibold tabular-nums ${statusText(core.totalPct)}`}>
                              {core.totalPct}%
                            </span>
                          </div>
                          <ProgressBar pct={core.totalPct} heightClass="h-1.5" />
                          <div className="flex justify-between text-[10px] tabular-nums text-slate-500">
                            <span>u:{core.userPct}%</span>
                            <span>s:{core.systemPct}%</span>
                            <span>io:{core.iowaitPct}%</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Linux PSI Pressure & Active Services */}
                <div className="space-y-4">
                  <div className="rounded-xl border border-cyber-border bg-cyber-dark p-4 space-y-3">
                    <h3 className="text-sm font-semibold text-white">
                      {ar ? "مؤشرات ضغط النواة (Linux PSI)" : "Kernel Pressure Stall Info (PSI)"}
                    </h3>
                    {(
                      [
                        { label: "CPU", metric: snap.cpu.pressure.cpu },
                        { label: "Memory", metric: snap.cpu.pressure.memory },
                        { label: "I/O", metric: snap.cpu.pressure.io },
                      ] as const
                    ).map(({ label, metric }) => (
                      <div key={label} className="space-y-1">
                        <div className="flex items-center justify-between text-xs" dir="ltr">
                          <span className="font-medium text-slate-200">{label}</span>
                          {metric ? (
                            <span className="font-mono tabular-nums text-slate-400">
                              some 10s: <strong className={statusText(metric.someAvg10)}>{metric.someAvg10}%</strong> · 60s:{" "}
                              {metric.someAvg60}% · 5m: {metric.someAvg300}%
                            </span>
                          ) : (
                            <span className="text-slate-500">N/A</span>
                          )}
                        </div>
                        <ProgressBar pct={metric?.someAvg10 ?? 0} heightClass="h-1.5" />
                      </div>
                    ))}
                  </div>

                  {snap.services.length > 0 && (
                    <div className="rounded-xl border border-cyber-border bg-cyber-dark p-4 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-semibold text-white">
                          {ar ? "حالة خدمات السيرفر" : "Systemd Services"}
                        </h3>
                        <span className="text-xs text-slate-400" dir="ltr">
                          {snap.services.filter((s) => s.activeState === "active").length}/{snap.services.length} active
                        </span>
                      </div>
                      <ul className="space-y-1.5" dir="ltr">
                        {snap.services.slice(0, 8).map((svc) => (
                          <li
                            key={`${svc.scope}:${svc.unit}`}
                            className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.05] bg-[#141414] px-2.5 py-1.5 text-xs"
                          >
                            <span className="min-w-0 truncate font-mono text-slate-200">{svc.unit.replace(/\.service$/, "")}</span>
                            <span className="flex shrink-0 items-center gap-2 font-mono text-[11px]">
                              {svc.memoryBytes !== null && <span className="text-slate-400">{formatBytes(svc.memoryBytes)}</span>}
                              <span
                                className={`rounded px-1.5 py-0.5 ${
                                  svc.activeState === "active"
                                    ? "bg-emerald-500/15 text-emerald-300"
                                    : "bg-rose-500/15 text-rose-300"
                                }`}
                              >
                                {svc.subState}
                              </span>
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: COMPUTE & PROCESSES */}
          {tab === "compute" && (
            <div className="space-y-6">
              {/* Memory & Node Process Breakdown */}
              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-xl border border-cyber-border bg-cyber-dark p-4 space-y-3">
                  <h3 className="text-sm font-semibold text-white">
                    {ar ? "تفصيل الذاكرة (RAM & Swap)" : "Memory & Swap Breakdown"}
                  </h3>
                  <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
                    {[
                      { l: ar ? "الإجمالي" : "Total", v: formatBytes(snap.memory.totalBytes) },
                      { l: ar ? "المستخدم" : "Used", v: formatBytes(snap.memory.usedBytes) },
                      { l: ar ? "المتاح" : "Available", v: formatBytes(snap.memory.availableBytes) },
                      { l: ar ? "الكاش" : "Cached", v: formatBytes(snap.memory.cachedBytes) },
                      { l: ar ? "المخازن المؤقتة" : "Buffers", v: formatBytes(snap.memory.buffersBytes) },
                      { l: ar ? "النشطة" : "Active", v: formatBytes(snap.memory.activeBytes) },
                      { l: "Swap Total", v: formatBytes(snap.memory.swapTotalBytes) },
                      { l: "Swap Used", v: formatBytes(snap.memory.swapUsedBytes) },
                      { l: "Swap Free", v: formatBytes(snap.memory.swapFreeBytes) },
                    ].map((item) => (
                      <div key={item.l} className="rounded-lg bg-[#141414] p-2.5">
                        <span className="block text-slate-400">{item.l}</span>
                        <strong className="mt-1 block font-mono text-sm text-white" dir="ltr">
                          {item.v}
                        </strong>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-cyber-border bg-cyber-dark p-4 space-y-3">
                  <h3 className="text-sm font-semibold text-white">
                    {ar ? "ذاكرة عملية تطبيق الويب (Node.js)" : "Node.js Web Process Memory"}
                  </h3>
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div className="rounded-lg bg-[#141414] p-2.5">
                      <span className="block text-slate-400">RSS</span>
                      <strong className="mt-1 block font-mono text-sm text-white" dir="ltr">
                        {formatBytes(snap.memory.nodeProcess.rssBytes)}
                      </strong>
                    </div>
                    <div className="rounded-lg bg-[#141414] p-2.5">
                      <span className="block text-slate-400">Heap Used / Total</span>
                      <strong className="mt-1 block font-mono text-sm text-emerald-300" dir="ltr">
                        {formatBytes(snap.memory.nodeProcess.heapUsedBytes)} / {formatBytes(snap.memory.nodeProcess.heapTotalBytes)}
                      </strong>
                    </div>
                    <div className="rounded-lg bg-[#141414] p-2.5">
                      <span className="block text-slate-400">External Buffers</span>
                      <strong className="mt-1 block font-mono text-sm text-white" dir="ltr">
                        {formatBytes(snap.memory.nodeProcess.externalBytes)}
                      </strong>
                    </div>
                    <div className="rounded-lg bg-[#141414] p-2.5">
                      <span className="block text-slate-400">{ar ? "مدة تشغيل السيرفر / العملية" : "Host / Proc Uptime"}</span>
                      <strong className="mt-1 block font-mono text-sm text-sky-300" dir="ltr">
                        {formatDuration(snap.host.uptimeSeconds, ar)} / {formatDuration(snap.host.processUptimeSeconds, ar)}
                      </strong>
                    </div>
                  </div>
                </div>
              </div>

              {/* Filesystems & Disk I/O */}
              <div className="grid gap-4 lg:grid-cols-2">
                <div className="min-w-0 rounded-xl border border-cyber-border bg-cyber-dark p-4 space-y-3">
                  <h3 className="text-sm font-semibold text-white">
                    {ar ? "أنظمة الملفات والأقسام" : "Mounted Filesystems"}
                  </h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-start text-xs" dir="ltr">
                      <thead className="border-b border-cyber-border text-slate-400">
                        <tr>
                          <th className="py-2 pe-3 text-start">Mount</th>
                          <th className="py-2 pe-3 text-start">Device / FS</th>
                          <th className="py-2 pe-3 text-end">Used / Total</th>
                          <th className="py-2 pe-3 text-end">Avail</th>
                          <th className="py-2 text-end">Use %</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-cyber-border/50 font-mono">
                        {snap.storage.filesystems.map((fs) => (
                          <tr key={fs.mountPoint} className="hover:bg-white/[0.02]">
                            <td className="py-2.5 pe-3 font-semibold text-white">{fs.mountPoint}</td>
                            <td className="py-2.5 pe-3 text-slate-400">
                              {fs.device} ({fs.fsType})
                            </td>
                            <td className="py-2.5 pe-3 text-end tabular-nums text-slate-200">
                              {formatBytes(fs.usedBytes)} / {formatBytes(fs.totalBytes)}
                            </td>
                            <td className="py-2.5 pe-3 text-end tabular-nums text-slate-400">{formatBytes(fs.availableBytes)}</td>
                            <td className={`py-2.5 text-end font-semibold tabular-nums ${statusText(fs.usagePct)}`}>
                              {fs.usagePct}%
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="min-w-0 rounded-xl border border-cyber-border bg-cyber-dark p-4 space-y-3">
                  <h3 className="text-sm font-semibold text-white">
                    {ar ? "أداء القراءة والكتابة للأقراص (Disk I/O)" : "Block Device I/O"}
                  </h3>
                  {snap.storage.diskIo.length === 0 ? (
                    <p className="text-xs text-slate-400">{ar ? "لا توجد إحصائيات أقراص." : "No block device metrics available."}</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-start text-xs" dir="ltr">
                        <thead className="border-b border-cyber-border text-slate-400">
                          <tr>
                            <th className="py-2 pe-3 text-start">Device</th>
                            <th className="py-2 pe-3 text-end">Read/s</th>
                            <th className="py-2 pe-3 text-end">Write/s</th>
                            <th className="py-2 pe-3 text-end">R/W IOPS</th>
                            <th className="py-2 text-end">Util %</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-cyber-border/50 font-mono">
                          {snap.storage.diskIo.map((disk) => (
                            <tr key={disk.device} className="hover:bg-white/[0.02]">
                              <td className="py-2.5 pe-3 font-semibold text-white">{disk.device}</td>
                              <td className="py-2.5 pe-3 text-end tabular-nums text-emerald-300">{formatRate(disk.readBytesPerSec)}</td>
                              <td className="py-2.5 pe-3 text-end tabular-nums text-sky-300">{formatRate(disk.writeBytesPerSec)}</td>
                              <td className="py-2.5 pe-3 text-end tabular-nums text-slate-300">
                                {disk.readIops} / {disk.writeIops}
                              </td>
                              <td className={`py-2.5 text-end font-semibold tabular-nums ${statusText(disk.ioUtilPct)}`}>
                                {disk.ioUtilPct}%
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>

              {/* Network Interfaces */}
              <div className="rounded-xl border border-cyber-border bg-cyber-dark p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-white">
                    {ar ? "واجهات الشبكة (Network Interfaces)" : "Network Interfaces"}
                  </h3>
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-300">
                    <input
                      type="checkbox"
                      checked={showVirtualIfaces}
                      onChange={(e) => setShowVirtualIfaces(e.target.checked)}
                    />
                    <span>{ar ? "إظهار الواجهات الافتراضية (veth / docker / lo)" : "Show virtual interfaces (veth / docker / lo)"}</span>
                  </label>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-start text-xs" dir="ltr">
                    <thead className="border-b border-cyber-border text-slate-400">
                      <tr>
                        <th className="py-2 pe-3 text-start">Interface</th>
                        <th className="py-2 pe-3 text-start">Addresses</th>
                        <th className="py-2 pe-3 text-end">RX /s</th>
                        <th className="py-2 pe-3 text-end">TX /s</th>
                        <th className="py-2 pe-3 text-end">Total RX / TX</th>
                        <th className="py-2 text-end">Err / Drop</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-cyber-border/50 font-mono">
                      {visibleInterfaces.map((iface) => (
                        <tr key={iface.name} className="hover:bg-white/[0.02]">
                          <td className="py-2.5 pe-3">
                            <span className="font-semibold text-white">{iface.name}</span>
                            <span className="ms-2 rounded border border-white/10 bg-[#1B1B1B] px-1.5 py-0.5 text-[10px] text-slate-400">
                              {iface.kind}
                            </span>
                          </td>
                          <td className="py-2.5 pe-3 text-slate-400">
                            {iface.addresses.length ? iface.addresses.join(", ") : "—"}
                          </td>
                          <td className="py-2.5 pe-3 text-end tabular-nums text-emerald-300">
                            {formatRate(iface.rxBytesPerSec)}
                          </td>
                          <td className="py-2.5 pe-3 text-end tabular-nums text-sky-300">
                            {formatRate(iface.txBytesPerSec)}
                          </td>
                          <td className="py-2.5 pe-3 text-end tabular-nums text-slate-300">
                            {formatBytes(iface.totalRxBytes)} / {formatBytes(iface.totalTxBytes)}
                          </td>
                          <td className="py-2.5 text-end tabular-nums text-slate-400">
                            {iface.rxErrors + iface.txErrors} / {iface.rxDrops + iface.txDrops}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Processes Table */}
              <div className="rounded-xl border border-cyber-border bg-cyber-dark p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-white">
                      {ar ? "العمليات النشطة على السيرفر (Top Processes)" : "Top Active Server Processes"}
                    </h3>
                    <p className="text-xs text-slate-400">
                      {ar
                        ? `عرض أهم ${filteredProcesses.length} من أصل ${snap.host.visibleProcesses} عملية`
                        : `Showing ${filteredProcesses.length} top processes out of ${snap.host.visibleProcesses} total`}
                    </p>
                  </div>
                  <label className="relative block w-full sm:w-64">
                    <span className="sr-only">{ar ? "بحث في العمليات" : "Search processes"}</span>
                    <Search className="pointer-events-none absolute start-2.5 top-2.5 size-4 text-slate-400" aria-hidden="true" />
                    <input
                      type="search"
                      value={procSearch}
                      onChange={(e) => setProcSearch(e.target.value)}
                      placeholder={ar ? "بحث بالاسم أو PID أو الخدمة…" : "Filter by name, PID, or unit…"}
                      className="h-9 w-full rounded-lg border border-cyber-border bg-[#141414] pe-3 ps-8 text-xs text-white placeholder:text-slate-500"
                    />
                  </label>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-start text-xs" dir="ltr">
                    <thead className="border-b border-cyber-border text-slate-400">
                      <tr>
                        {(
                          [
                            { key: "pid", label: "PID", align: "text-start" },
                            { key: "name", label: "Process / Service", align: "text-start" },
                            { key: null, label: "User", align: "text-start" },
                            { key: null, label: "State", align: "text-center" },
                            { key: "threads", label: "Threads", align: "text-end" },
                            { key: "cpuPct", label: "CPU %", align: "text-end" },
                            { key: "rssBytes", label: "Memory (RSS)", align: "text-end" },
                          ] as const
                        ).map((col, idx) => (
                          <th key={idx} className={`py-2 pe-3 ${col.align}`}>
                            {col.key ? (
                              <button
                                type="button"
                                onClick={() => toggleProcSort(col.key)}
                                className="inline-flex items-center gap-1 font-semibold hover:text-white"
                              >
                                <span>{col.label}</span>
                                {procSort === col.key &&
                                  (procAsc ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />)}
                              </button>
                            ) : (
                              col.label
                            )}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-cyber-border/50 font-mono">
                      {filteredProcesses.map((proc: ProcessStat) => (
                        <tr key={proc.pid} className="hover:bg-white/[0.02]">
                          <td className="py-2 pe-3 tabular-nums text-slate-400">{proc.pid}</td>
                          <td className="py-2 pe-3">
                            <span className="font-semibold text-white">{proc.name}</span>
                            {proc.serviceUnit && (
                              <span className="ms-2 rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] text-emerald-300">
                                {proc.serviceUnit}
                              </span>
                            )}
                          </td>
                          <td className="py-2 pe-3 text-slate-300">{proc.user}</td>
                          <td className="py-2 pe-3 text-center">
                            <span className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] text-slate-300">
                              {proc.state}
                            </span>
                          </td>
                          <td className="py-2 pe-3 text-end tabular-nums text-slate-400">{proc.threads}</td>
                          <td className={`py-2 pe-3 text-end font-semibold tabular-nums ${statusText(proc.cpuPct)}`}>
                            {proc.cpuPct.toFixed(1)}%
                          </td>
                          <td className="py-2 text-end tabular-nums text-slate-200">
                            {formatBytes(proc.rssBytes)} <span className="text-slate-500">({proc.memPct}%)</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: SERVICES & ENGINES */}
          {tab === "engines" && (
            <div className="space-y-6">
              {/* Systemd Services Table */}
              <div className="rounded-xl border border-cyber-border bg-cyber-dark p-4 space-y-3">
                <h3 className="text-sm font-semibold text-white">
                  {ar ? "خدمات Systemd على السيرفر" : "Systemd Services & Daemons"}
                </h3>
                {snap.services.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    {ar ? "مدير خدمات Systemd غير متاح في بيئة التشغيل الحالية." : "Systemd service details are unavailable in this runtime."}
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-start text-xs" dir="ltr">
                      <thead className="border-b border-cyber-border text-slate-400">
                        <tr>
                          <th className="py-2 pe-3 text-start">Unit</th>
                          <th className="py-2 pe-3 text-start">Scope</th>
                          <th className="py-2 pe-3 text-start">State</th>
                          <th className="py-2 pe-3 text-end">Main PID</th>
                          <th className="py-2 pe-3 text-end">Memory</th>
                          <th className="py-2 pe-3 text-end">CPU Time</th>
                          <th className="py-2 pe-3 text-end">Restarts</th>
                          <th className="py-2 text-start">Active Since</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-cyber-border/50 font-mono">
                        {snap.services.map((svc) => (
                          <tr key={`${svc.scope}:${svc.unit}`} className="hover:bg-white/[0.02]">
                            <td className="py-2.5 pe-3">
                              <span className="font-semibold text-white">{svc.unit}</span>
                              <span className="block font-sans text-[11px] text-slate-400">{svc.description}</span>
                            </td>
                            <td className="py-2.5 pe-3 text-slate-400">{svc.scope}</td>
                            <td className="py-2.5 pe-3">
                              <span
                                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] ${
                                  svc.activeState === "active"
                                    ? "bg-emerald-500/15 text-emerald-300"
                                    : "bg-rose-500/15 text-rose-300"
                                }`}
                              >
                                {svc.activeState} ({svc.subState})
                              </span>
                            </td>
                            <td className="py-2.5 pe-3 text-end tabular-nums text-slate-300">
                              {svc.mainPid > 0 ? svc.mainPid : "—"}
                            </td>
                            <td className="py-2.5 pe-3 text-end tabular-nums text-slate-200">
                              {svc.memoryBytes !== null ? formatBytes(svc.memoryBytes) : "—"}
                            </td>
                            <td className="py-2.5 pe-3 text-end tabular-nums text-slate-300">
                              {svc.cpuSeconds !== null ? formatDuration(svc.cpuSeconds, false) : "—"}
                            </td>
                            <td className="py-2.5 pe-3 text-end tabular-nums text-slate-300">
                              {svc.restarts ?? "—"}
                            </td>
                            <td className="py-2.5 text-slate-400">{svc.activeSince ?? "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* PostgreSQL Deep Diagnostics & Catalog */}
              <div className="grid gap-4 lg:grid-cols-2">
                <div className="rounded-xl border border-cyber-border bg-cyber-dark p-4 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-white">
                      {ar ? "تشخيص PostgreSQL" : "PostgreSQL Engine"}
                    </h3>
                    <span className="font-mono text-xs text-emerald-300" dir="ltr">
                      {snap.engines.postgres.version} · {snap.engines.postgres.database}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-3">
                    {[
                      { l: ar ? "زمن الاستجابة" : "Ping Latency", v: `${snap.engines.postgres.latencyMs} ms` },
                      { l: ar ? "حجم القاعدة" : "DB Size", v: formatBytes(snap.engines.postgres.databaseSizeBytes) },
                      { l: ar ? "نسبة الكاش" : "Cache Hit", v: snap.engines.postgres.cacheHitRatioPct !== null ? `${snap.engines.postgres.cacheHitRatioPct}%` : "—" },
                      { l: ar ? "اتصالات نشطة" : "Active Conn", v: `${snap.engines.postgres.connections.active}` },
                      { l: ar ? "اتصالات خاملة" : "Idle Conn", v: `${snap.engines.postgres.connections.idle}` },
                      { l: ar ? "الحد الأقصى" : "Max Conn", v: `${snap.engines.postgres.maxConnections}` },
                      { l: ar ? "معاملات ناجحة" : "Commits", v: formatNumber(snap.engines.postgres.xactCommit) },
                      { l: ar ? "معاملات متراجعة" : "Rollbacks", v: formatNumber(snap.engines.postgres.xactRollback) },
                      { l: "Deadlocks", v: formatNumber(snap.engines.postgres.deadlocks) },
                    ].map((stat) => (
                      <div key={stat.l} className="rounded-lg bg-[#141414] p-2.5">
                        <span className="block text-slate-400">{stat.l}</span>
                        <strong className="mt-1 block font-mono text-sm text-white" dir="ltr">
                          {stat.v}
                        </strong>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Catalog Counts */}
                <div className="rounded-xl border border-cyber-border bg-cyber-dark p-4 space-y-4">
                  <h3 className="text-sm font-semibold text-white">
                    {ar ? "إحصائيات المنصة والكتالوج" : "Platform Catalog Entities"}
                  </h3>
                  <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-3">
                    {[
                      {
                        l: ar ? "المستخدمون (نشط/كل)" : "Users (Act/Tot)",
                        v: `${snap.engines.postgres.catalog.usersActive} / ${snap.engines.postgres.catalog.usersTotal}`,
                      },
                      { l: ar ? "الجلسات النشطة" : "Active Sessions", v: formatNumber(snap.engines.postgres.catalog.activeSessions) },
                      {
                        l: ar ? "المشاريع (نشط/كل)" : "Projects (Act/Tot)",
                        v: `${snap.engines.postgres.catalog.projectsActive} / ${snap.engines.postgres.catalog.projectsTotal}`,
                      },
                      { l: ar ? "الجداول" : "Tables", v: formatNumber(snap.engines.postgres.catalog.tablesTotal) },
                      { l: ar ? "السجلات" : "Records", v: formatNumber(snap.engines.postgres.catalog.recordsTotal) },
                      {
                        l: ar ? "المهام (قيد/فشل)" : "Jobs (Pend/Fail)",
                        v: `${snap.engines.postgres.catalog.jobsPending} / ${snap.engines.postgres.catalog.jobsFailed}`,
                      },
                      {
                        l: ar ? "النسخ الاحتياطية" : "Backups",
                        v: `${snap.engines.postgres.catalog.backupsTotal} (${formatBytes(snap.engines.postgres.catalog.backupsTotalBytes)})`,
                      },
                      { l: ar ? "تليمتري (24س)" : "Telemetry (24h)", v: formatNumber(snap.engines.postgres.catalog.telemetry24h) },
                      { l: ar ? "سجلات التدقيق" : "Audit Logs", v: formatNumber(snap.engines.postgres.catalog.auditLogsTotal) },
                    ].map((stat) => (
                      <div key={stat.l} className="rounded-lg bg-[#141414] p-2.5">
                        <span className="block text-slate-400">{stat.l}</span>
                        <strong className="mt-1 block font-mono text-sm text-white" dir="ltr">
                          {stat.v}
                        </strong>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Redis & ClickHouse */}
              <div className="grid gap-4 lg:grid-cols-2">
                <div className="rounded-xl border border-cyber-border bg-cyber-dark p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-white">Redis Cache Engine</h3>
                    <span className="font-mono text-xs text-slate-400" dir="ltr">
                      {snap.engines.redis.version ? `v${snap.engines.redis.version}` : snap.engines.redis.driver}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-3">
                    {[
                      { l: ar ? "الحالة" : "Status", v: snap.engines.redis.connected ? "OK" : "Down" },
                      { l: ar ? "الذاكرة المستخدمة" : "Memory", v: formatBytes(snap.engines.redis.usedMemoryBytes) },
                      { l: ar ? "ذروة الذاكرة" : "Peak Memory", v: formatBytes(snap.engines.redis.usedMemoryPeakBytes) },
                      { l: ar ? "العمليات/ث" : "Ops/sec", v: formatNumber(snap.engines.redis.instantaneousOpsPerSec) },
                      { l: ar ? "نسبة الإصابة" : "Hit Rate", v: snap.engines.redis.hitRatePct !== null ? `${snap.engines.redis.hitRatePct}%` : "—" },
                      { l: ar ? "عدد المفاتيح" : "Keys", v: formatNumber(snap.engines.redis.keysCount) },
                      { l: ar ? "العملاء المتصلون" : "Clients", v: formatNumber(snap.engines.redis.connectedClients) },
                      { l: ar ? "المفاتيح المطرودة" : "Evicted", v: formatNumber(snap.engines.redis.evictedKeys) },
                      { l: ar ? "إجمالي الأوامر" : "Commands", v: formatNumber(snap.engines.redis.totalCommandsProcessed) },
                    ].map((stat) => (
                      <div key={stat.l} className="rounded-lg bg-[#141414] p-2.5">
                        <span className="block text-slate-400">{stat.l}</span>
                        <strong className="mt-1 block font-mono text-sm text-white" dir="ltr">
                          {stat.v}
                        </strong>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-cyber-border bg-cyber-dark p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-white">ClickHouse OLAP Engine</h3>
                    <span className="font-mono text-xs text-slate-400" dir="ltr">
                      {snap.engines.clickhouse.database ?? "not configured"}
                    </span>
                  </div>
                  {snap.engines.clickhouse.connected && snap.engines.clickhouse.tables?.length ? (
                    <div className="overflow-x-auto">
                      <table className="w-full text-start text-xs" dir="ltr">
                        <thead className="border-b border-cyber-border text-slate-400">
                          <tr>
                            <th className="py-1.5 pe-3 text-start">Table</th>
                            <th className="py-1.5 pe-3 text-end">Rows</th>
                            <th className="py-1.5 pe-3 text-end">Parts</th>
                            <th className="py-1.5 text-end">Disk Size</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-cyber-border/50 font-mono">
                          {snap.engines.clickhouse.tables.map((t) => (
                            <tr key={t.table}>
                              <td className="py-2 pe-3 font-semibold text-white">{t.table}</td>
                              <td className="py-2 pe-3 text-end tabular-nums text-slate-200">{formatNumber(t.rows)}</td>
                              <td className="py-2 pe-3 text-end tabular-nums text-slate-400">{t.parts}</td>
                              <td className="py-2 text-end tabular-nums text-emerald-300">{formatBytes(t.bytesOnDisk)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400">
                      {snap.engines.clickhouse.connected
                        ? ar
                          ? "لا توجد جداول نشطة في ClickHouse بعد."
                          : "No active ClickHouse tables yet."
                        : ar
                          ? "محرك ClickHouse غير متصل أو غير مفعّل."
                          : "ClickHouse is not connected or disabled."}
                    </p>
                  )}
                </div>
              </div>

              {/* Background Jobs */}
              <div className="rounded-xl border border-cyber-border bg-cyber-dark p-4 space-y-3">
                <h3 className="text-sm font-semibold text-white">
                  {ar ? "المهام المجدولة والخلفيات (Worker Jobs)" : "Background Worker Jobs"}
                </h3>
                {snap.operations.recentJobs.length === 0 ? (
                  <p className="text-xs text-slate-400">{ar ? "لا توجد مهام مجدولة." : "No background jobs configured."}</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-start text-xs" dir="ltr">
                      <thead className="border-b border-cyber-border text-slate-400">
                        <tr>
                          <th className="py-2 pe-3 text-start">Project</th>
                          <th className="py-2 pe-3 text-start">Job</th>
                          <th className="py-2 pe-3 text-start">Kind</th>
                          <th className="py-2 pe-3 text-start">Cron</th>
                          <th className="py-2 pe-3 text-end">Attempts</th>
                          <th className="py-2 pe-3 text-start">Last Run</th>
                          <th className="py-2 text-end">Result</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-cyber-border/50 font-mono">
                        {snap.operations.recentJobs.map((job) => (
                          <tr key={job.id}>
                            <td className="py-2 pe-3 font-sans text-slate-200">{job.projectName}</td>
                            <td className="py-2 pe-3 font-semibold text-white">{job.name}</td>
                            <td className="py-2 pe-3 text-sky-300">{job.kind}</td>
                            <td className="py-2 pe-3 text-slate-400">{job.cron ?? "once"}</td>
                            <td className="py-2 pe-3 text-end tabular-nums text-slate-300">{job.attempts}</td>
                            <td className="py-2 pe-3 text-slate-400">
                              {job.lastRun ? new Date(job.lastRun).toLocaleString() : "—"}
                            </td>
                            <td className="py-2 text-end">
                              {job.ok === true ? (
                                <span className="text-emerald-400">OK</span>
                              ) : job.ok === false ? (
                                <span className="text-rose-400">FAIL</span>
                              ) : (
                                <span className="text-slate-500">pending</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 4: API TRAFFIC, ALERTS & AUDIT LOGS */}
          {tab === "traffic" && (
            <div className="space-y-6">
              {/* Telemetry Chart + Stats */}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <div className="rounded-xl border border-cyber-border bg-cyber-dark p-4">
                  <p className="text-xs text-slate-400">{ar ? "إجمالي الطلبات" : "Total Requests"}</p>
                  <p className="mt-1 text-2xl font-bold tabular-nums text-white">{formatNumber(telemetry.stats.totalRequests)}</p>
                </div>
                <div className="rounded-xl border border-cyber-border bg-cyber-dark p-4">
                  <p className="text-xs text-slate-400">RPS</p>
                  <p className="mt-1 text-2xl font-bold tabular-nums text-sky-300">{telemetry.stats.requestsPerSecond}/s</p>
                </div>
                <div className="rounded-xl border border-cyber-border bg-cyber-dark p-4">
                  <p className="text-xs text-slate-400">{ar ? "نسبة النجاح (2xx)" : "Success Rate"}</p>
                  <p className="mt-1 text-2xl font-bold tabular-nums text-emerald-400">{telemetry.stats.successRate}%</p>
                </div>
                <div className="rounded-xl border border-cyber-border bg-cyber-dark p-4">
                  <p className="text-xs text-slate-400">Avg / P95</p>
                  <p className="mt-1 text-2xl font-bold tabular-nums text-white" dir="ltr">
                    {telemetry.stats.avgLatencyMs} / {telemetry.stats.p95LatencyMs}ms
                  </p>
                </div>
                <div className="rounded-xl border border-cyber-border bg-cyber-dark p-4">
                  <p className="text-xs text-slate-400">4xx / 5xx</p>
                  <p className="mt-1 text-2xl font-bold tabular-nums" dir="ltr">
                    <span className="text-amber-300">{telemetry.stats.status4xx}</span>
                    <span className="text-slate-500"> / </span>
                    <span className={telemetry.stats.status5xx > 0 ? "text-rose-400" : "text-emerald-400"}>
                      {telemetry.stats.status5xx}
                    </span>
                  </p>
                </div>
              </div>

              <TrafficChart points={telemetry.points} ar={ar} />

              {/* Top Endpoints & Recent Failures */}
              <div className="grid gap-4 lg:grid-cols-2">
                <div className="min-w-0 rounded-xl border border-cyber-border bg-cyber-dark p-4 space-y-3">
                  <h3 className="text-sm font-semibold text-white">
                    {ar ? "أكثر المسارات طلباً" : "Top API Endpoints"}
                  </h3>
                  {telemetry.topEndpoints.length === 0 ? (
                    <p className="text-xs text-slate-400">{ar ? "لا توجد طلبات مسجلة في هذه الفترة." : "No recorded requests in this period."}</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-start text-xs" dir="ltr">
                        <thead className="border-b border-cyber-border text-slate-400">
                          <tr>
                            <th className="py-2 pe-2 text-start">Endpoint</th>
                            <th className="py-2 pe-2 text-end">Hits</th>
                            <th className="py-2 pe-2 text-end">Err</th>
                            <th className="py-2 text-end">Avg</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-cyber-border/50 font-mono">
                          {telemetry.topEndpoints.map((ep) => (
                            <tr key={`${ep.method}:${ep.path}`}>
                              <td className="max-w-xs truncate py-2 pe-2 text-slate-200" title={ep.path}>
                                <span className="me-1.5 rounded bg-white/[0.06] px-1 py-0.5 text-[10px] text-emerald-300">
                                  {ep.method}
                                </span>
                                {ep.path}
                              </td>
                              <td className="py-2 pe-2 text-end tabular-nums text-white">{formatNumber(ep.count)}</td>
                              <td className={`py-2 pe-2 text-end tabular-nums ${ep.errors > 0 ? "text-rose-400" : "text-slate-400"}`}>
                                {ep.errors}
                              </td>
                              <td className="py-2 text-end tabular-nums text-sky-300">{ep.avgLatencyMs}ms</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                <div className="min-w-0 rounded-xl border border-cyber-border bg-cyber-dark p-4 space-y-3">
                  <h3 className="text-sm font-semibold text-white">
                    {ar ? "أحدث الطلبات الفاشلة (4xx/5xx)" : "Recent HTTP Failures (4xx/5xx)"}
                  </h3>
                  {telemetry.recentFailures.length === 0 ? (
                    <p className="flex items-center gap-2 text-xs text-emerald-300">
                      <CheckCircle2 className="size-4" aria-hidden="true" />
                      {ar ? "لا توجد أخطاء مسجلة في هذا النطاق." : "No failed requests recorded in this window."}
                    </p>
                  ) : (
                    <div className="max-h-72 overflow-auto">
                      <table className="w-full text-start text-xs" dir="ltr">
                        <thead className="border-b border-cyber-border text-slate-400">
                          <tr>
                            <th className="py-2 pe-2 text-start">Status</th>
                            <th className="py-2 pe-2 text-start">Path</th>
                            <th className="py-2 pe-2 text-end">Latency</th>
                            <th className="py-2 text-end">Time</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-cyber-border/50 font-mono">
                          {telemetry.recentFailures.map((f) => (
                            <tr key={f.id}>
                              <td className="py-2 pe-2">
                                <span
                                  className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                    f.statusCode >= 500
                                      ? "bg-rose-500/20 text-rose-300"
                                      : "bg-amber-500/20 text-amber-300"
                                  }`}
                                >
                                  {f.statusCode} {f.method}
                                </span>
                              </td>
                              <td className="max-w-xs truncate py-2 pe-2 text-slate-300" title={f.path}>
                                {f.path}
                              </td>
                              <td className="py-2 pe-2 text-end tabular-nums text-slate-400">{f.durationMs}ms</td>
                              <td className="py-2 text-end tabular-nums text-slate-500">
                                {new Date(f.createdAt).toLocaleTimeString()}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>

              {/* Alerts & Active Incidents */}
              <div className="grid gap-4 lg:grid-cols-2">
                <div className="rounded-xl border border-cyber-border bg-cyber-dark p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
                      <Bell className="size-4 text-amber-400" aria-hidden="true" />
                      {ar ? "التنبيهات وإعدادات العتبة" : "Alert Channels & Thresholds"}
                    </h3>
                  </div>

                  <div className="flex flex-wrap gap-2 text-xs">
                    <span
                      className={`rounded-lg border px-2.5 py-1 ${
                        snap.operations.alerts.isTelegramEnabled && snap.operations.alerts.telegramBotTokenConfigured
                          ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-300"
                          : "border-cyber-border bg-[#141414] text-slate-400"
                      }`}
                    >
                      Telegram:{" "}
                      {snap.operations.alerts.isTelegramEnabled && snap.operations.alerts.telegramBotTokenConfigured
                        ? ar
                          ? "مفعّل"
                          : "Active"
                        : ar
                          ? "غير مفعّل"
                          : "Inactive"}
                    </span>
                    <span
                      className={`rounded-lg border px-2.5 py-1 ${
                        snap.operations.alerts.isDiscordEnabled && snap.operations.alerts.discordWebhookConfigured
                          ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-300"
                          : "border-cyber-border bg-[#141414] text-slate-400"
                      }`}
                    >
                      Discord:{" "}
                      {snap.operations.alerts.isDiscordEnabled && snap.operations.alerts.discordWebhookConfigured
                        ? ar
                          ? "مفعّل"
                          : "Active"
                        : ar
                          ? "غير مفعّل"
                          : "Inactive"}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-end gap-2 pt-1">
                    <label className="text-xs text-slate-300">
                      <span className="mb-1 block">{ar ? "عتبة تنبيه المعالج (%)" : "CPU Alert Threshold (%)"}</span>
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={cpuThresholdInput}
                        onChange={(e) => setCpuThresholdInput(Number(e.target.value))}
                        className="h-9 w-28 rounded-lg border border-cyber-border bg-[#141414] px-2.5 font-mono text-xs text-white"
                      />
                    </label>
                    <button
                      type="button"
                      disabled={alertBusy}
                      onClick={() => void saveCpuThreshold()}
                      className="studio-button h-9 min-h-9 px-3 text-xs"
                    >
                      {ar ? "حفظ العتبة" : "Save Threshold"}
                    </button>
                    <button
                      type="button"
                      disabled={alertBusy}
                      onClick={() => void sendTestAlert()}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                    >
                      {ar ? "إرسال تنبيه تجريبي" : "Send Test Alert"}
                    </button>
                  </div>
                  {alertNotice && <p className="text-xs text-emerald-300">{alertNotice}</p>}
                </div>

                <div className="rounded-xl border border-cyber-border bg-cyber-dark p-4 space-y-3">
                  <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
                    <ShieldAlert className="size-4 text-rose-400" aria-hidden="true" />
                    {ar ? "الحوادث والتنبيهات النشطة" : "Active Project Health Incidents"}
                  </h3>
                  {snap.operations.activeIncidents.length === 0 ? (
                    <p className="flex items-center gap-2 text-xs text-emerald-300">
                      <CheckCircle2 className="size-4" aria-hidden="true" />
                      {ar ? "جميع المشاريع والخدمات تعمل ضمن الحدود الطبيعية." : "All projects and host thresholds are currently healthy."}
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {snap.operations.activeIncidents.map((inc) => (
                        <li
                          key={inc.projectId}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs"
                        >
                          <span className="flex items-center gap-2 font-semibold text-rose-200">
                            <AlertTriangle className="size-4" aria-hidden="true" />
                            {inc.projectName}
                          </span>
                          <span className="font-mono text-rose-300">{inc.reasons.join(", ")}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              {/* Platform Audit Log */}
              <div className="rounded-xl border border-cyber-border bg-cyber-dark p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
                    <Terminal className="size-4 text-sky-400" aria-hidden="true" />
                    {ar ? "سجل التدقيق والعمليات المباشر" : "Platform Audit Log"}
                  </h3>
                  <label className="relative block w-full sm:w-64">
                    <span className="sr-only">{ar ? "تصفية السجل" : "Filter logs"}</span>
                    <Search className="pointer-events-none absolute start-2.5 top-2.5 size-4 text-slate-400" aria-hidden="true" />
                    <input
                      type="search"
                      value={logFilter}
                      onChange={(e) => setLogFilter(e.target.value)}
                      placeholder={ar ? "بحث في الإجراءات أو الأهداف…" : "Filter action, target, IP…"}
                      className="h-9 w-full rounded-lg border border-cyber-border bg-[#141414] pe-3 ps-8 text-xs text-white placeholder:text-slate-500"
                    />
                  </label>
                </div>

                <div className="max-h-96 overflow-auto">
                  <table className="w-full text-start text-xs" dir="ltr">
                    <thead className="border-b border-cyber-border text-slate-400">
                      <tr>
                        <th className="py-2 pe-3 text-start">Time</th>
                        <th className="py-2 pe-3 text-start">Action</th>
                        <th className="py-2 pe-3 text-start">Project</th>
                        <th className="py-2 pe-3 text-start">Target</th>
                        <th className="py-2 text-end">IP</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-cyber-border/50 font-mono">
                      {filteredLogs.map((log) => (
                        <tr key={log.id} className="hover:bg-white/[0.02]">
                          <td className="whitespace-nowrap py-2 pe-3 text-slate-400">
                            {new Date(log.createdAt).toLocaleString()}
                          </td>
                          <td className="py-2 pe-3">
                            <span className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[11px] font-semibold text-sky-300">
                              {log.action}
                            </span>
                          </td>
                          <td className="py-2 pe-3 font-sans text-slate-300">{log.projectName ?? "platform"}</td>
                          <td className="max-w-xs truncate py-2 pe-3 text-slate-200" title={log.target}>
                            {log.target}
                          </td>
                          <td className="py-2 text-end text-slate-400">{log.ipAddress ?? "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </>
      ) : null}
    </section>
  );
}

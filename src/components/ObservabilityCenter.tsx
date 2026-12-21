"use client";

import { Activity, Clock, Cpu, HardDrive, RefreshCw, Zap } from "lucide-react";
import { ShimmerBlock, ShimmerStatus } from "@/components/Shimmer";
import { Language, translations } from "@/lib/i18n";
import { useMonitoringPoll } from "@/lib/use-monitoring-poll";
import { SystemVitals, TelemetryStats } from "@/types";

interface VitalsResponse {
  success: boolean;
  vitals: SystemVitals;
  stats: TelemetryStats;
}

const copy = {
  ar: {
    description: "موارد المضيف والطلبات التي سجّلتها واجهات البيانات.",
    refresh: "تحديث",
    loading: "جارٍ تحميل بيانات المراقبة…",
    error: "تعذّر تحديث بيانات المراقبة.",
    stale: "تظهر آخر قراءة متاحة. أعد المحاولة لجلب أحدث القراءات.",
    updated: "آخر تحديث",
    cores: "النوى",
    memoryUnit: "م.ب",
    milliseconds: "مللي ثانية",
    noTraffic: "لم تُسجّل واجهات البيانات أي طلبات خلال آخر 5 دقائق.",
    traffic: "طلبات API المسجّلة خلال آخر 5 دقائق",
    perSecond: "طلبات في الثانية",
    responseCodes: "رموز استجابة HTTP",
    success: "استجابات ناجحة",
    clientErrors: "أخطاء العميل",
    serverErrors: "أخطاء الخادم",
  },
  en: {
    description: "Host resources and requests recorded by the data APIs.",
    refresh: "Refresh",
    loading: "Loading monitoring data…",
    error: "Could not refresh monitoring data.",
    stale: "Showing the last available sample. Retry for the latest readings.",
    updated: "Last updated",
    cores: "Cores",
    memoryUnit: "MB",
    milliseconds: "ms",
    noTraffic: "The data APIs recorded no requests in the last 5 minutes.",
    traffic: "Recorded API Traffic in the Last 5 Minutes",
    perSecond: "Requests per second",
    responseCodes: "HTTP Response Codes",
    success: "Successful responses",
    clientErrors: "Client errors",
    serverErrors: "Server errors",
  },
};

export function ObservabilityCenter({ lang, project }: { lang: Language; project?: { id: string; name: string } }) {
  const t = translations[lang];
  const labels = copy[lang];
  const url = project ? "/api/v1/monitoring/vitals?projectId=" + encodeURIComponent(project.id) : "/api/v1/monitoring/vitals";
  const { data, errorStatus, loading, refresh } = useMonitoringPoll<VitalsResponse>(url, 5_000);
  const number = new Intl.NumberFormat(lang, { maximumFractionDigits: 2 });
  const percentage = new Intl.NumberFormat(lang, { style: "percent", maximumFractionDigits: 1 });
  const time = new Intl.DateTimeFormat(lang, { timeStyle: "medium" });

  const vitals = data?.vitals;
  const stats = data?.stats;
  const uptime = vitals && {
    day: Math.floor(vitals.uptimeSeconds / 86_400),
    hour: Math.floor((vitals.uptimeSeconds % 86_400) / 3_600),
    minute: Math.floor((vitals.uptimeSeconds % 3_600) / 60),
  };

  const metrics = vitals && stats && uptime && [
    {
      name: t.cpuUsage,
      icon: Cpu,
      value: vitals.cpuUsage == null ? "—" : percentage.format(vitals.cpuUsage / 100),
      hint: labels.cores + " · " + number.format(vitals.cpuCores),
      fraction: vitals.cpuUsage,
      color: "bg-cyber-glow",
    },
    {
      name: t.ramUsage,
      icon: HardDrive,
      value: percentage.format(vitals.memoryUsagePercent / 100),
      hint: [number.format(vitals.usedMemoryMb), "/", number.format(vitals.totalMemoryMb), labels.memoryUnit].join(" "),
      fraction: vitals.memoryUsagePercent,
      color: "bg-emerald-400",
    },
    {
      name: t.avgLatency,
      icon: Zap,
      value: stats.totalRequests ? number.format(stats.avgLatencyMs) + " " + labels.milliseconds : "—",
    },
    {
      name: t.uptime,
      icon: Clock,
      value: (["day", "hour", "minute"] as const)
        .filter((unit) => unit !== "day" || uptime.day > 0)
        .map((unit) => new Intl.NumberFormat(lang, { style: "unit", unit }).format(uptime[unit]))
        .join(" "),
      hint: vitals.platform,
    },
  ];

  return (
    <section className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2.5 text-2xl font-bold text-white">
            <Activity className="h-6 w-6 shrink-0 text-cyber-glow" aria-hidden="true" />
            {t.observability}
          </h1>
          {project ? (
            <p className="mt-1 text-sm text-slate-300">
              <bdi>{project.name}</bdi> · {lang === "ar" ? "حركة API لهذا المشروع وموارد المضيف المشترك." : "API traffic for this project and shared host resources."}
            </p>
          ) : <p className="mt-1 text-sm text-slate-400">{labels.description}</p>}
        </div>
        <button
          type="button"
          onClick={refresh}
          disabled={loading}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-cyber-border bg-cyber-card px-3 text-sm font-medium text-slate-200 hover:border-cyber-glow hover:text-white disabled:opacity-60"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          {labels.refresh}
        </button>
      </header>

      {errorStatus !== null && (
        <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {errorStatus === 401 ? t.loginRequired : errorStatus === 403 ? t.permissionDenied : labels.error}
          {data && <p className="mt-1 text-slate-300">{labels.stale}</p>}
        </div>
      )}

      {!data && errorStatus === null && (
        <ShimmerStatus label={labels.loading} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 4 }, (_, idx) => (
              <div key={idx} className="space-y-3 rounded-xl border border-cyber-border bg-cyber-card/60 p-4">
                <ShimmerBlock className="h-4 w-24" />
                <ShimmerBlock className="h-7 w-20" />
                <ShimmerBlock className="h-3 w-32" />
              </div>
            ))}
          </div>
          <div className="space-y-3 rounded-xl border border-cyber-border bg-cyber-card/60 p-5">
            <ShimmerBlock className="h-5 w-48" />
            <div className="grid gap-2 sm:grid-cols-3">
              <ShimmerBlock className="h-16 w-full rounded-lg" />
              <ShimmerBlock className="h-16 w-full rounded-lg" />
              <ShimmerBlock className="h-16 w-full rounded-lg" />
            </div>
          </div>
        </ShimmerStatus>
      )}

      {vitals && stats && metrics && (
        <>
          <p className="text-sm text-slate-400">
            {labels.updated} <time className="ms-1 tabular-nums" dateTime={vitals.timestamp}>{time.format(new Date(vitals.timestamp))}</time>
          </p>
          <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {metrics.map(({ name, icon: Icon, value, hint, fraction, color }) => (
              <div key={name} className="min-w-0 rounded-xl border border-cyber-border bg-cyber-card/60 p-4">
                <dt className="flex items-center justify-between gap-2 text-sm font-medium text-slate-300">
                  {name}
                  <Icon className="h-4 w-4 shrink-0 text-cyber-glow" aria-hidden="true" />
                </dt>
                <dd className="mt-2 break-words text-xl font-semibold tabular-nums text-white">{value}</dd>
                {hint && <dd dir="auto" className="mt-1 break-words text-xs text-slate-400">{hint}</dd>}
                {fraction != null && (
                  <dd aria-hidden="true" className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-700">
                    <div className={"h-full rounded-full " + color} style={{ width: fraction + "%" }} />
                  </dd>
                )}
              </div>
            ))}
          </dl>

          <section className="space-y-3 rounded-xl border border-cyber-border bg-cyber-card/60 p-4 sm:p-5">
            <h2 className="text-base font-semibold text-white">{labels.traffic}</h2>
            {stats.totalRequests === 0 ? (
              <p className="text-sm text-slate-400">{labels.noTraffic}</p>
            ) : (
              <>
                <dl className="flex flex-wrap gap-x-8 gap-y-2 text-sm text-slate-300">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <dt>{t.totalRequests}</dt>
                    <dd className="font-semibold tabular-nums text-white">{number.format(stats.totalRequests)}</dd>
                  </div>
                  <div className="flex flex-wrap items-baseline gap-2">
                    <dt>{labels.perSecond}</dt>
                    <dd className="font-semibold tabular-nums text-white">{number.format(stats.requestsPerSecond)}</dd>
                  </div>
                </dl>
                <h3 className="pt-2 text-sm font-medium text-slate-300">{labels.responseCodes}</h3>
                <dl className="grid gap-2 sm:grid-cols-3">
                  {[
                    { code: "2xx", label: labels.success, count: stats.status2xx, color: "text-emerald-300" },
                    { code: "4xx", label: labels.clientErrors, count: stats.status4xx, color: "text-amber-200" },
                    { code: "5xx", label: labels.serverErrors, count: stats.status5xx, color: "text-rose-300" },
                  ].map(({ code, label, count, color }) => (
                    <div key={code} className="rounded-lg bg-cyber-dark p-3">
                      <dt className={"flex flex-wrap items-center gap-2 text-xs font-medium " + color}>
                        <code dir="ltr" translate="no">{code}</code>{label}
                      </dt>
                      <dd className="mt-1 text-lg font-semibold tabular-nums text-white">{number.format(count)}</dd>
                    </div>
                  ))}
                </dl>
              </>
            )}
          </section>
        </>
      )}
    </section>
  );
}

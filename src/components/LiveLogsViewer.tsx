"use client";

import { RefreshCw, Search, Terminal } from "lucide-react";
import { useState } from "react";
import { ShimmerBlock, ShimmerStatus } from "@/components/Shimmer";
import { Language, translations } from "@/lib/i18n";
import { useMonitoringPoll } from "@/lib/use-monitoring-poll";
import { AuditLogItem } from "@/types";

interface LogsResponse {
  success: boolean;
  logs: (Pick<AuditLogItem, "id" | "action" | "target" | "createdAt"> & {
    actorId?: string;
    project?: { name: string } | null;
  })[];
}

const copy = {
  ar: {
    description: "آخر ١٠٠ حدث سجّلها ProjectOS.",
    search: "ابحث حسب الإجراء أو المشروع أو الهدف",
    refresh: "تحديث السجل",
    loading: "جارٍ تحميل سجل النشاط…",
    error: "تعذّر تحديث السجل. اضغط على تحديث السجل لإعادة المحاولة.",
    stale: "تظهر آخر نسخة متاحة من السجل.",
    empty: "لا توجد أحداث مسجّلة بعد.",
    noMatch: "لا توجد أحداث تطابق البحث.",
    matches: "الأحداث المعروضة",
  },
  en: {
    description: "The latest 100 events recorded by ProjectOS.",
    search: "Search by action, project, or target",
    refresh: "Refresh log",
    loading: "Loading activity log…",
    error: "Could not refresh the activity log. Select Refresh log to retry.",
    stale: "Showing the last available log entries.",
    empty: "There are no recorded events yet.",
    noMatch: "No events match your search.",
    matches: "Events shown",
  },
};

export function LiveLogsViewer({ lang, projectId }: { lang: Language; projectId?: string }) {
  const t = translations[lang];
  const labels = copy[lang];
  const [filter, setFilter] = useState("");
  const { data, errorStatus, loading, refresh } = useMonitoringPoll<LogsResponse>(
    "/api/v1/monitoring/logs" + (projectId ? "?projectId=" + encodeURIComponent(projectId) : ""),
    5_000,
  );
  const query = filter.trim().toLowerCase();
  const logs = data?.logs ?? [];
  const visibleLogs = query
    ? logs.filter(({ action, target, project }) =>
        [action, target, project?.name].join(" ").toLowerCase().includes(query),
      )
    : logs;
  const time = new Intl.DateTimeFormat(lang, { dateStyle: "short", timeStyle: "medium" });
  const number = new Intl.NumberFormat(lang);

  return (
    <section className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2.5 text-2xl font-bold text-white">
            <Terminal className="h-6 w-6 shrink-0 text-cyber-glow" aria-hidden="true" />
            {t.liveLogs}
          </h1>
          <p className="mt-1 text-sm text-slate-400">{labels.description}</p>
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
        <div
          role="alert"
          className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200"
        >
          {errorStatus === 401 ? t.loginRequired : errorStatus === 403 ? t.permissionDenied : labels.error}
          {data && <p className="mt-1 text-slate-300">{labels.stale}</p>}
        </div>
      )}

      {!data && errorStatus === null && (
        <ShimmerStatus
          label={labels.loading}
          className="divide-y divide-cyber-border rounded-xl border border-cyber-border bg-cyber-card/60"
        >
          <div className="p-4">
            <ShimmerBlock className="h-11 w-full max-w-md rounded-lg" />
          </div>
          {Array.from({ length: 4 }, (_, idx) => (
            <div key={idx} className="space-y-2 px-4 py-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <ShimmerBlock className="h-3.5 w-20" />
                <ShimmerBlock className="h-5 w-28" />
                <ShimmerBlock className="h-4 w-36" />
              </div>
              <ShimmerBlock className="h-3 w-44" />
            </div>
          ))}
        </ShimmerStatus>
      )}

      {data && (
        <div className="rounded-xl border border-cyber-border bg-cyber-card/60">
          <div className="flex flex-wrap items-end justify-between gap-3 p-4">
            <label className="w-full max-w-md space-y-1.5 text-sm font-medium text-slate-200">
              <span>{labels.search}</span>
              <span className="relative block">
                <Search
                  className="pointer-events-none absolute start-3 top-3.5 h-4 w-4 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  name="activity-search"
                  autoComplete="off"
                  value={filter}
                  onChange={(event) => setFilter(event.target.value)}
                  className="min-h-11 w-full rounded-lg border border-cyber-border bg-cyber-dark pe-3 ps-9 text-base text-white hover:border-slate-500"
                />
              </span>
            </label>
            <p className="text-sm text-slate-400">
              {labels.matches}{" "}
              <span className="ms-1 tabular-nums text-slate-200">{number.format(visibleLogs.length)}</span>
            </p>
          </div>

          {visibleLogs.length === 0 ? (
            <p className="border-t border-cyber-border px-4 py-6 text-sm text-slate-400">
              {query ? labels.noMatch : labels.empty}
            </p>
          ) : (
            <ul className="divide-y divide-cyber-border border-t border-cyber-border">
              {visibleLogs.map((log) => (
                <li
                  key={log.id}
                  className="min-w-0 px-4 py-3 [contain-intrinsic-size:auto_4rem] [content-visibility:auto]"
                >
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                    <time className="text-xs tabular-nums text-slate-400" dateTime={String(log.createdAt)}>
                      {time.format(new Date(log.createdAt))}
                    </time>
                    <code
                      dir="ltr"
                      translate="no"
                      className="rounded bg-cyber-dark px-2 py-1 text-xs font-medium text-cyber-glow [overflow-wrap:anywhere]"
                    >
                      {log.action}
                    </code>
                    <bdi className="text-sm font-medium text-white [overflow-wrap:anywhere]">{log.target}</bdi>
                    {log.actorId && <code className="text-xs text-zinc-400">{log.actorId}</code>}
                  </div>
                  {log.project?.name && (
                    <p className="mt-1.5 text-sm text-slate-400 [overflow-wrap:anywhere]">
                      <bdi>{log.project.name}</bdi>
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

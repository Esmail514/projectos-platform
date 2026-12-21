"use client";

import { ShimmerBlock, ShimmerStatus, ShimmerTableRows } from "@/components/Shimmer";
import { useMonitoringPoll } from "@/lib/use-monitoring-poll";
import type { Language } from "@/lib/i18n";

interface Failure {
  id: string;
  path: string;
  method: string;
  statusCode: number;
  durationMs: number;
  createdAt: string;
}

const labels = {
  ar: {
    title: "حركة API خلال 24 ساعة", period: "أحدث 50 خطأ مسجّلًا.",
    total: "إجمالي الطلبات", failed: "الطلبات الفاشلة", rate: "نسبة الفشل", log: "سجل الطلبات الفاشلة",
    empty: "لا توجد طلبات فاشلة مسجّلة خلال هذه الفترة.", error: "تعذّر تحديث الطلبات الفاشلة.", loading: "جارٍ تحميل الطلبات…",
    refresh: "تحديث", columns: ["الحالة", "الطريقة", "المسار", "الزمن (ms)", "الوقت"],
  },
  en: {
    title: "API traffic over 24 hours", period: "Latest 50 recorded errors.",
    total: "Total requests", failed: "Failed requests", rate: "Failure rate", log: "Failed request log",
    empty: "No failed requests were recorded in this period.", error: "Could not refresh failed requests.", loading: "Loading requests…",
    refresh: "Refresh", columns: ["Status", "Method", "Path", "Time (ms)", "When"],
  },
};

export function ProjectRequestFailures({ lang, projectId }: { lang: Language; projectId: string }) {
  const copy = labels[lang];
  const { data, loading, errorStatus, refresh } = useMonitoringPoll<{ success: boolean; total: number; failureCount: number; failures: Failure[] }>(
    "/api/v1/monitoring/failures?projectId=" + encodeURIComponent(projectId), 10_000,
  );
  const dateTime = new Intl.DateTimeFormat(lang, { dateStyle: "short", timeStyle: "medium" });
  const number = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 });
  const percentage = new Intl.NumberFormat(lang, { style: "percent", maximumFractionDigits: 1 });

  return (
    <section className="min-w-0 space-y-4 rounded-xl border border-cyber-border bg-cyber-card/60 p-4 sm:p-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-white">{copy.title}</h2>
        </div>
        <button type="button" disabled={loading} onClick={refresh} className="min-h-11 rounded-lg border border-cyber-border px-3 text-sm hover:bg-cyber-dark disabled:opacity-60">{copy.refresh}</button>
      </header>
      {errorStatus !== null && <p role="alert" className="text-sm text-rose-200">{copy.error}</p>}
      {data && <dl className="grid gap-2 sm:grid-cols-3">
        {[
          { label: copy.total, value: number.format(data.total), color: "text-white" },
          { label: copy.failed, value: number.format(data.failureCount), color: data.failureCount ? "text-rose-200" : "text-emerald-200" },
          { label: copy.rate, value: data.total ? percentage.format(data.failureCount / data.total) : "—", color: "text-violet-200" },
        ].map(({ label, value, color }) => (
          <div key={label} className="rounded-lg border border-cyber-border bg-cyber-dark/60 px-4 py-3">
            <dt className="text-sm text-slate-300">{label}</dt><dd className={`mt-1 text-2xl font-semibold tabular-nums ${color}`}>{value}</dd>
          </div>
        ))}
      </dl>}
      {data && <div><h3 className="font-medium text-white">{copy.log}</h3><p className="mt-1 text-sm text-slate-300">{copy.period}</p></div>}
      {data?.failures.length ? (
        <div role="region" aria-label={copy.log} tabIndex={0} className="overflow-x-auto rounded-lg border border-cyber-border">
          <table className="w-full min-w-[42rem] text-sm">
            <thead className="bg-cyber-dark/90 text-slate-200">
              <tr>{copy.columns.map((column) => <th key={column} scope="col" className="px-3 py-2 text-start font-medium">{column}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-cyber-border">
              {data.failures.map((failure) => (
                <tr key={failure.id}>
                  <td className="px-3 py-2 font-mono text-rose-200">{failure.statusCode}</td>
                  <td className="px-3 py-2 font-mono text-slate-300">{failure.method}</td>
                  <td className="max-w-xs break-all px-3 py-2 font-mono text-sky-200"><bdi dir="ltr">{failure.path}</bdi></td>
                  <td className="px-3 py-2 tabular-nums">{number.format(failure.durationMs)}</td>
                  <td className="whitespace-nowrap px-3 py-2"><time dateTime={failure.createdAt}>{dateTime.format(new Date(failure.createdAt))}</time></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : errorStatus === null && (loading && !data ? (
        <ShimmerStatus label={copy.loading} className="space-y-3">
          <div className="grid gap-2 sm:grid-cols-3">
            <ShimmerBlock className="h-20 w-full rounded-lg" />
            <ShimmerBlock className="h-20 w-full rounded-lg" />
            <ShimmerBlock className="h-20 w-full rounded-lg" />
          </div>
          <ShimmerTableRows columns={5} rows={4} />
        </ShimmerStatus>
      ) : (
        <p role="status" className="rounded-lg bg-cyber-dark/70 p-3 text-sm text-slate-300">
          {copy.empty}
        </p>
      ))}
    </section>
  );
}

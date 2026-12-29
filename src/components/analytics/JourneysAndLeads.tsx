"use client";

import { memo, useCallback, useEffect, useState } from "react";
import {
  Activity,
  Briefcase,
  Clock,
  Download,
  Mail,
  Pause,
  Play,
  Radio,
  Search,
  ShieldAlert,
  Sparkles,
  UserCheck,
  X,
} from "lucide-react";
import { FunnelChart } from "@/components/analytics/Charts";
import { ShimmerBlock, ShimmerLines, ShimmerStatus } from "@/components/Shimmer";
import type {
  AnalyticsMode,
  AnalyticsRange,
  DashboardContacts,
  DashboardJourneys,
  LivePulsePayload,
  SessionTimelinePayload,
} from "@/lib/analytics-queries";

const fmtDuration = (sec: number) => {
  if (!sec) return "0s";
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
};

export const LivePulseBar = memo(function LivePulseBar({
  projectId,
  ar,
  isActive = true,
}: {
  projectId: string;
  ar: boolean;
  isActive?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const [liveOn, setLiveOn] = useState(true);
  const [pulse, setPulse] = useState<LivePulsePayload | null>(null);

  const fetchLive = useCallback(async () => {
    try {
      const res = await fetch(`/api/v1/projects/${encodeURIComponent(projectId)}/analytics?section=live`, {
        cache: "no-store",
      });
      const out = (await res.json().catch(() => null)) as { data?: LivePulsePayload } | null;
      if (res.ok && out?.data) setPulse(out.data);
    } catch {
      // Live feed is best-effort
    }
  }, [projectId]);

  useEffect(() => {
    if (!isActive) return;
    void fetchLive();
    if (!liveOn) return;
    const timer = setInterval(() => {
      if (!document.hidden) void fetchLive();
    }, 15_000);
    return () => clearInterval(timer);
  }, [fetchLive, liveOn, isActive]);

  return (
    <div className="rounded-xl border border-cyber-border bg-cyber-dark/90 px-4 py-2.5 print:hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-2 font-medium text-white">
            <span
              className={`size-2 rounded-full ${
                liveOn && isActive
                  ? "bg-emerald-400 shadow-[0_0_8px_rgba(62,207,142,0.8)]"
                  : "bg-slate-500"
              }`}
            />
            {pulse
              ? ar
                ? `${pulse.activeVisitors15m} زائر نشط (آخر 15 دقيقة)`
                : `${pulse.activeVisitors15m} active visitors (15m)`
              : ar
                ? "البث المباشر"
                : "Live Pulse"}
          </span>
          {pulse && (
            <>
              <span className="text-slate-600">·</span>
              <span className="tabular-nums text-emerald-300">
                {pulse.cleanRequests15m} {ar ? "طلب نظيف" : "clean hits"}
              </span>
              <span className="text-slate-600">·</span>
              <span className="tabular-nums text-rose-300">
                {pulse.blockedAttacks15m} {ar ? "هجوم/بوت معزول" : "noise isolated"}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setLiveOn((v) => !v)}
            className="inline-flex items-center gap-1 rounded-md border border-cyber-border bg-cyber-darker px-2 py-1 text-[11px] text-slate-300 hover:text-white"
          >
            {liveOn ? <Pause className="size-3" aria-hidden="true" /> : <Play className="size-3" aria-hidden="true" />}
            {liveOn ? (ar ? "إيقاف مؤقت" : "Pause") : ar ? "تشغيل" : "Resume"}
          </button>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1 rounded-md border border-cyber-border bg-cyber-darker px-2.5 py-1 text-[11px] font-medium text-sky-300 hover:border-sky-500/40"
          >
            <Radio className="size-3" aria-hidden="true" />
            {expanded ? (ar ? "إخفاء التدفق" : "Hide feed") : ar ? "عرض التدفق الحي" : "Live stream"}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="mt-3 max-h-56 divide-y divide-cyber-border/50 overflow-y-auto border-t border-cyber-border pt-2">
          {!pulse?.feed.length ? (
            <p className="py-3 text-center text-xs text-slate-400">
              {ar ? "لا توجد أحداث مسجلة بعد." : "No recent live activity yet."}
            </p>
          ) : (
            pulse.feed.map((item, idx) => (
              <div key={`${item.at}-${idx}`} className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-xs">
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                      item.kind === "attack"
                        ? "bg-rose-500/15 text-rose-300"
                        : item.kind === "event"
                          ? "bg-sky-500/15 text-sky-300"
                          : "bg-emerald-500/15 text-emerald-300"
                    }`}
                  >
                    {item.kind === "attack" ? (
                      <ShieldAlert className="inline size-3" aria-hidden="true" />
                    ) : item.kind === "event" ? (
                      <Sparkles className="inline size-3" aria-hidden="true" />
                    ) : (
                      <Activity className="inline size-3" aria-hidden="true" />
                    )}{" "}
                    {item.kind}
                  </span>
                  <span className="truncate font-mono text-slate-200" dir="ltr">
                    {item.title}
                  </span>
                  {item.detail && <span className="truncate text-slate-400">· {item.detail}</span>}
                </div>
                <span className="shrink-0 font-mono text-[10px] text-slate-400" dir="ltr">
                  {item.country} · {item.at.slice(11, 19)}
                </span>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
});

export function JourneysSection({
  projectId,
  mode,
  range,
  ar,
}: {
  projectId: string;
  mode: AnalyticsMode;
  range: AnalyticsRange;
  ar: boolean;
}) {
  const [data, setData] = useState<DashboardJourneys | null>(null);
  const [loading, setLoading] = useState(true);
  const [sessionFilter, setSessionFilter] = useState<"all" | "engaged" | "hiring">("all");
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [timeline, setTimeline] = useState<SessionTimelinePayload | null>(null);
  const [loadingTimeline, setLoadingTimeline] = useState(false);

  const openSession = useCallback(
    async (sessionId: string) => {
      setSelectedSessionId(sessionId);
      setLoadingTimeline(true);
      setTimeline(null);
      try {
        const res = await fetch(
          `/api/v1/projects/${encodeURIComponent(projectId)}/analytics?section=session&sessionId=${encodeURIComponent(sessionId)}`,
          { cache: "no-store" },
        );
        const out = (await res.json().catch(() => null)) as { data?: SessionTimelinePayload } | null;
        if (res.ok && out?.data) setTimeline(out.data);
      } finally {
        setLoadingTimeline(false);
      }
    },
    [projectId],
  );

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    fetch(
      `/api/v1/projects/${encodeURIComponent(projectId)}/analytics?section=journeys&mode=${mode}&range=${range}`,
      { signal: controller.signal, cache: "no-store" },
    )
      .then((res) => res.json())
      .then((out: { data?: DashboardJourneys }) => {
        if (!controller.signal.aborted && out.data) {
          setData(out.data);
          // Auto-select the richest engaged session so the timeline is immediately populated.
          const best =
            out.data.sessions.find((s) => s.isEngagedReader && s.durationSec > 0) ??
            out.data.sessions[0];
          if (best) void openSession(best.sessionId);
          else {
            setSelectedSessionId(null);
            setTimeline(null);
          }
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [projectId, mode, range, openSession]);

  const filteredSessions = (data?.sessions ?? []).filter((s) => {
    if (sessionFilter === "engaged") return s.isEngagedReader;
    if (sessionFilter === "hiring") return s.hasHiringIntent;
    return true;
  });

  if (loading && !data) {
    return (
      <ShimmerStatus label={ar ? "جارٍ تحميل الرحلات وقمع التحويل…" : "Loading journeys & funnel…"} className="space-y-4">
        <ShimmerBlock className="h-52 w-full rounded-xl" />
        <ShimmerLines count={5} />
      </ShimmerStatus>
    );
  }

  return (
    <div className="space-y-5">
      {data && <FunnelChart steps={data.funnel} ar={ar} />}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div className="overflow-hidden rounded-xl border border-cyber-border bg-cyber-dark">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-cyber-border px-4 py-3">
            <div>
              <h3 className="text-sm font-semibold text-white">
                {ar ? "مستكشف الجلسات الحقيقية" : "Session Journey Explorer"} ({filteredSessions.length})
              </h3>
              <p className="mt-0.5 text-xs text-slate-400">
                {ar ? "اضغط على أي جلسة لعرض خطها الزمني الكامل ثانية بثانية." : "Click any session to replay its chronological timeline."}
              </p>
            </div>
            <div className="flex rounded-lg border border-cyber-border bg-cyber-darker p-0.5 text-[11px]">
              {(
                [
                  ["all", ar ? "الكل" : "All"],
                  ["engaged", ar ? "متفاعلون" : "Engaged"],
                  ["hiring", ar ? "توظيف" : "Hiring"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSessionFilter(id)}
                  className={`rounded-md px-2 py-1 font-medium transition-colors ${
                    sessionFilter === id ? "bg-[#262626] text-white" : "text-slate-400 hover:text-white"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          {!filteredSessions.length ? (
            <p className="p-6 text-center text-xs text-slate-400">
              {ar ? "لا توجد جلسات مطابقة في هذا النطاق." : "No matching sessions in this range."}
            </p>
          ) : (
            <div className="max-h-[30rem] divide-y divide-cyber-border/50 overflow-y-auto">
              {filteredSessions.map((s) => {
                const active = selectedSessionId === s.sessionId;
                return (
                  <button
                    key={s.sessionId}
                    type="button"
                    onClick={() => void openSession(s.sessionId)}
                    className={`flex w-full flex-col gap-1.5 px-4 py-3 text-start text-xs transition-colors ${
                      active ? "bg-emerald-500/10" : "hover:bg-white/[0.03]"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-white">
                        {s.country}
                        {s.city !== "Unknown" ? ` · ${s.city}` : ""}
                      </span>
                      <span className="font-mono text-[10px] text-slate-400" dir="ltr">
                        {s.startedAt.slice(0, 16)}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-300">
                      <span>{s.deviceType} · {s.browserName}</span>
                      <span className="text-slate-600">·</span>
                      <span className="tabular-nums text-emerald-300">{fmtDuration(s.durationSec)}</span>
                      <span className="text-slate-600">·</span>
                      <span className="tabular-nums">{s.maxScrollPct}% {ar ? "تمرير" : "scroll"}</span>
                      <span className="text-slate-600">·</span>
                      <span className="tabular-nums">{s.totalClicks} {ar ? "نقرات" : "clicks"}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded bg-cyber-darker px-1.5 py-0.5 font-mono text-[10px] text-slate-400" dir="ltr">
                        {s.entryPath} → {s.exitPath}
                      </span>
                      {s.hasHiringIntent && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                          <Briefcase className="size-2.5" aria-hidden="true" />
                          {ar ? "نية توظيف" : "Hiring Intent"}
                        </span>
                      )}
                      {s.isEngagedReader && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                          <UserCheck className="size-2.5" aria-hidden="true" />
                          {ar ? "قارئ متفاعل" : "Engaged"}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-cyber-border bg-cyber-dark p-4">
          <div className="mb-3 flex items-center justify-between gap-2 border-b border-cyber-border pb-3">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Clock className="size-4 text-sky-400" aria-hidden="true" />
              {ar ? "الخط الزمني للجلسة" : "Session Event Timeline"}
            </h3>
            {selectedSessionId && (
              <button
                type="button"
                onClick={() => {
                  setSelectedSessionId(null);
                  setTimeline(null);
                }}
                aria-label={ar ? "إغلاق" : "Close"}
                className="rounded p-1 text-slate-400 hover:bg-cyber-card hover:text-white"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            )}
          </div>

          {!selectedSessionId ? (
            <p className="py-12 text-center text-xs text-slate-400">
              {ar ? "اختر جلسة من القائمة لعرض رحلة الزائر بالتفصيل." : "Select a session on the left to inspect its events."}
            </p>
          ) : loadingTimeline ? (
            <ShimmerLines count={6} label={ar ? "جارٍ تحميل الأحداث…" : "Loading timeline…"} />
          ) : !timeline?.events.length ? (
            <p className="py-8 text-center text-xs text-slate-400">
              {ar ? "لا توجد أحداث مسجلة لهذه الجلسة." : "No recorded events for this session."}
            </p>
          ) : (
            <div className="max-h-[26rem] overflow-y-auto overscroll-contain ps-2">
              <ol className="relative space-y-3 border-s border-cyber-border ps-4">
                {timeline.events.map((ev) => {
                  const showTarget = Boolean(ev.target && ev.target !== ev.section && ev.target !== ev.metricName);
                  return (
                    <li key={ev.eventId} className="relative text-xs">
                      <span className="absolute -start-[21px] top-1.5 size-2.5 rounded-full border-2 border-cyber-dark bg-emerald-400" />
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-sky-300" dir="ltr">
                          {ev.eventName}
                        </span>
                        <span className="font-mono text-[10px] text-slate-400" dir="ltr">
                          {ev.occurredAt.slice(11, 19)}
                        </span>
                      </div>
                      <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-slate-300" dir="ltr">
                        {ev.section && <span className="rounded bg-white/[0.06] px-1.5 py-0.5">{ev.section}</span>}
                        {showTarget && <span className="text-emerald-300">{ev.target}</span>}
                        {ev.metricName && (
                          <span className="font-mono text-amber-300">
                            {ev.metricName}: {ev.metricValue}
                          </span>
                        )}
                        {!ev.section && !showTarget && !ev.metricName && (
                          <span className="text-slate-400">{ev.path}</span>
                        )}
                      </p>
                    </li>
                  );
                })}
              </ol>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function ContactsSection({
  projectId,
  range,
  ar,
}: {
  projectId: string;
  range: AnalyticsRange;
  ar: boolean;
}) {
  const [data, setData] = useState<DashboardContacts | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    fetch(`/api/v1/projects/${encodeURIComponent(projectId)}/analytics?section=contacts&range=${range}`, {
      signal: controller.signal,
      cache: "no-store",
    })
      .then((res) => res.json())
      .then((out: { data?: DashboardContacts }) => {
        if (!controller.signal.aborted && out.data) setData(out.data);
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [projectId, range]);

  const term = search.trim().toLowerCase();
  const visible = (data?.leads ?? []).filter(
    (l) =>
      !term ||
      [l.name, l.emailMasked, l.country, l.city, l.messagePreview].some((v) => v.toLowerCase().includes(term)),
  );

  if (loading && !data) {
    return (
      <ShimmerStatus label={ar ? "جارٍ تحميل رسائل التواصل…" : "Loading contact leads…"}>
        <ShimmerLines count={5} />
      </ShimmerStatus>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h3 className="flex items-center gap-2 text-base font-semibold text-white">
            <Mail className="size-4 text-emerald-400" aria-hidden="true" />
            {ar ? "صندوق رسائل التواصل والعملاء" : "Leads & Contacts Inbox"}
          </h3>
          <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-300">
            {data?.total ?? 0} {ar ? "رسالة" : "leads"}
          </span>
          {(data?.hiringCount ?? 0) > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold text-amber-300">
              <Briefcase className="size-3" aria-hidden="true" />
              {data?.hiringCount} {ar ? "نية توظيف" : "hiring"}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="relative">
            <Search className="pointer-events-none absolute start-2.5 top-2.5 size-3.5 text-slate-400" aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={ar ? "بحث في الرسائل…" : "Search leads…"}
              className="min-h-9 rounded-lg border border-cyber-border bg-cyber-dark pe-3 ps-8 text-xs text-white"
            />
          </label>
          <a
            href={`/api/v1/projects/${encodeURIComponent(projectId)}/analytics?export=contacts&range=${range}&format=csv`}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-cyber-border bg-cyber-dark px-3 text-xs font-medium text-slate-200 hover:border-emerald-500/50"
          >
            <Download className="size-3.5 text-emerald-400" aria-hidden="true" />
            contacts.csv
          </a>
        </div>
      </div>

      {!visible.length ? (
        <div className="rounded-xl border border-dashed border-cyber-border bg-cyber-dark/60 p-8 text-center text-sm text-slate-400">
          {ar ? "لا توجد رسائل تواصل مطابقة في هذا النطاق." : "No contact submissions in this range."}
        </div>
      ) : (
        <div className="grid gap-3">
          {visible.map((lead) => (
            <article key={lead.contactId} className="space-y-2.5 rounded-xl border border-cyber-border bg-cyber-dark p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h4 className="font-semibold text-white" dir="auto">
                    {lead.name || (ar ? "مرسل بدون اسم" : "Anonymous")}
                  </h4>
                  <p className="font-mono text-xs text-sky-300" dir="ltr">
                    {lead.emailMasked}
                  </p>
                </div>
                <div className="text-end text-[11px] text-slate-400">
                  <p className="font-mono" dir="ltr">{lead.receivedAt.slice(0, 16)} UTC</p>
                  <p>{lead.country}{lead.city && lead.city !== "Unknown" ? ` · ${lead.city}` : ""}</p>
                </div>
              </div>

              {lead.messagePreview && (
                <p className="rounded-lg bg-cyber-darker/80 p-3 text-sm leading-relaxed text-slate-200" dir="auto">
                  {lead.messagePreview}
                </p>
              )}

              {lead.matchedSession && (
                <div className="flex flex-wrap items-center gap-2 border-t border-cyber-border/60 pt-2 text-[11px] text-slate-400">
                  <span className="font-medium text-slate-300">
                    {ar ? "رحلة المرسل قبل التواصل:" : "Matched visitor session:"}
                  </span>
                  <span>{lead.matchedSession.deviceType} · {lead.matchedSession.browserName}</span>
                  <span>·</span>
                  <span className="text-emerald-300">{fmtDuration(lead.matchedSession.durationSec)}</span>
                  <span>·</span>
                  <span>{lead.matchedSession.maxScrollPct}% {ar ? "تمرير" : "scroll"}</span>
                  {lead.matchedSession.referrerHost && (
                    <>
                      <span>·</span>
                      <span dir="ltr">{lead.matchedSession.referrerHost}</span>
                    </>
                  )}
                  {lead.matchedSession.hasHiringIntent && (
                    <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                      {ar ? "نية توظيف" : "Hiring"}
                    </span>
                  )}
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

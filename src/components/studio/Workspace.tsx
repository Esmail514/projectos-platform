"use client";
import { useState } from "react";
import { Team, Lifecycle, Backups, AppAccounts } from "./ProjectAdmin";
import { Files, Connections, CodeTools, Jobs } from "./Operations";
import { Assistant, Content } from "./Intelligence";
import { Schema } from "./Schema";
import { Block, endpoint, usePanel, type Props } from "./controls";
import type { TelemetryStats } from "@/types";

type ReportData = {
  stats: TelemetryStats;
  backups: number;
  errors: { path: string; _count: number }[];
  points: { requests: number; errors: number; at: number }[];
};
function Report({ project, ar }: Props) {
  const { data, status, load } = usePanel<ReportData>(endpoint(project, "report"), ar);
  const max = Math.max(1, ...(data?.points.map((p) => p.requests) ?? []));
  return (
    <Block
      title={ar ? "ملخّص الأيام السبعة الماضية" : "Last seven days"}
      description={ar ? "تعكس الأرقام الطلبات التي سجلتها المنصة لهذا المشروع." : "Based on recorded project requests."}
    >
      {status}
      <button className="studio-button" onClick={() => load()}>
        {ar ? "تحديث" : "Refresh"}
      </button>
      {data && (
        <>
          <div className="flex flex-wrap gap-6 py-3">
            {[
              [ar ? "الطلبات" : "Requests", data.stats.totalRequests],
              [ar ? "نسبة النجاح" : "Success", data.stats.totalRequests ? data.stats.successRate + "%" : "—"],
              [
                ar ? "متوسط الاستجابة" : "Average latency",
                data.stats.totalRequests ? data.stats.avgLatencyMs + " ms" : "—",
              ],
              ["5xx", data.stats.status5xx],
              [ar ? "النسخ" : "Backups", data.backups],
            ].map(([k, v]) => (
              <div key={k}>
                <p className="text-sm text-zinc-400">{k}</p>
                <strong className="text-xl tabular-nums">{v}</strong>
              </div>
            ))}
          </div>
          <div className="flex gap-1 items-end h-36 border-b border-zinc-700" dir="ltr">
            {data.points.map((p) => (
              <div
                key={p.at}
                title={new Date(p.at).toLocaleString() + " · " + p.requests + " / " + p.errors}
                className="flex-1 bg-emerald-500/60 flex items-end"
                style={{ height: (100 * p.requests) / max + "%" }}
              >
                <div className="bg-amber-400 w-full" style={{ height: (100 * p.errors) / (p.requests || 1) + "%" }} />
              </div>
            ))}
          </div>
          <p className="text-zinc-400 text-sm">{ar ? "الطلبات الفاشلة حسب المسار" : "Failures by endpoint"}</p>
          {data.errors.map((e) => (
            <div className="studio-row" key={e.path}>
              <code dir="ltr">{e.path}</code>
              <b>{e._count}</b>
            </div>
          ))}
          <a
            className="studio-button"
            download={project.slug + "-7d.json"}
            href={"data:application/json;charset=utf-8," + encodeURIComponent(JSON.stringify(data))}
          >
            {ar ? "تنزيل التقرير" : "Download report"}
          </a>
        </>
      )}
    </Block>
  );
}
export function Workspace(props: Props) {
  const { project, ar } = props;
  const owner = project.projectRole === "OWNER" && project.projectPermissions?.manage_schema;
  const admin = owner || (project.projectRole === "ADMIN" && project.projectPermissions?.manage_schema);
  const sections = [
    { id: "project", label: ar ? "حالة المشروع والبيئة" : "Status & Environment", allowed: owner, render: <Lifecycle {...props} /> },
    { id: "team", label: ar ? "الفريق" : "Team", allowed: admin, render: <Team {...props} /> },
    { id: "backup", label: ar ? "النسخ الاحتياطي" : "Backups", allowed: owner, render: <Backups {...props} /> },
    {
      id: "schema",
      label: ar ? "نشر الجداول كـ API" : "Publish Tables as API",
      allowed: admin,
      render: <Schema {...props} />,
    },
    { id: "file", label: ar ? "الملفات" : "Files", allowed: true, render: <Files {...props} /> },
    { id: "users", label: ar ? "مستخدمو التطبيق" : "App Users", allowed: admin, render: <AppAccounts {...props} /> },
    {
      id: "function",
      label: ar ? "الدوال البرمجية" : "Functions",
      allowed: admin,
      render: <CodeTools {...props} secret={false} />,
    },
    { id: "connections", label: ar ? "المصادر الخارجية" : "External Sources", allowed: owner, render: <Connections {...props} /> },
    { id: "secret", label: ar ? "المفاتيح السرية" : "Secrets", allowed: owner, render: <CodeTools {...props} secret /> },
    { id: "jobs", label: ar ? "المهام المجدولة" : "Scheduled Jobs", allowed: owner, render: <Jobs {...props} /> },
    {
      id: "report",
      label: ar ? "التقارير" : "Reports",
      allowed: project.projectPermissions?.view_monitoring,
      render: <Report {...props} />,
    },
    {
      id: "assistant",
      label: ar ? "مساعد الأعطال" : "Incident Assistant",
      allowed: project.projectPermissions?.write_records && project.projectPermissions?.view_monitoring,
      render: <Assistant {...props} />,
    },
    {
      id: "posts",
      label: ar ? "تحليل المنشورات" : "Content Insights",
      allowed: project.projectPermissions?.write_records,
      render: <Content {...props} />,
    },
  ].filter((s) => s.allowed && (project.status === "active" || s.id === "project"));
  const [tab, setTab] = useState(() => new URLSearchParams(location.search).get("tool"));
  const selected = sections.find((s) => s.id === tab) ?? sections[0];
  return (
    <section className="mx-auto max-w-6xl space-y-6">
      <header className="flex flex-wrap items-baseline gap-3">
        <h1 className="font-bold text-2xl">{ar ? "أدوات المشروع" : "Project Tools"}</h1>
        <span className="text-zinc-400">
          {project.name} · {project.environment}
        </span>
      </header>
      <nav
        aria-label={ar ? "أدوات المشروع" : "Project tools"}
        className="flex flex-wrap gap-1 border-b border-zinc-800 pb-3"
      >
        {sections.map((s) => (
          <button
            key={s.id}
            aria-current={s.id === selected?.id ? "page" : undefined}
            className="px-3 py-2.5 text-sm text-zinc-400 rounded-lg hover:text-white aria-[current=page]:bg-emerald-900/40 aria-[current=page]:text-emerald-200"
            onClick={() => {
              setTab(s.id);
              const url = new URL(location.href);
              url.searchParams.set("tool", s.id);
              history.replaceState(history.state, "", url);
            }}
          >
            {s.label}
          </button>
        ))}
      </nav>
      <div key={selected?.id}>{selected?.render ?? (ar ? "المشروع متوقف" : "Project inactive")}</div>
    </section>
  );
}

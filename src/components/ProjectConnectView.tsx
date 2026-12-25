"use client";

import { useState, type FormEvent } from "react";
import { BookOpen, Check, Copy, Database, Link2, Settings2 } from "lucide-react";
import { ProjectApiKeysPanel } from "@/components/ProjectApiKeysPanel";
import type { Language } from "@/lib/i18n";
import type { Project, User } from "@/types";

export function ProjectConnectView({
  lang,
  project,
  currentUser,
  onOpenDocs,
  onRefresh,
}: {
  lang: Language;
  project: Project;
  currentUser: User;
  onOpenDocs: () => void;
  onRefresh: () => void;
}) {
  const ar = lang === "ar";
  const [copied, setCopied] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [saveErr, setSaveErr] = useState<string | null>(null);

  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const isOwner = project.projectRole === "OWNER" && currentUser.permissions?.manage_schema === true;
  const tables = project.tables ?? [];

  const endpoints = [
    {
      id: "dashboards",
      method: "GET",
      url: `${origin}/api/v1/projects/${project.id}/analytics?mode=clean&range=all`,
      desc: ar ? "بيانات ClickHouse المنظّفة للوحة البيانات" : "Cleaned ClickHouse dashboard analytics",
    },
    {
      id: "sync",
      method: "POST",
      url: `${origin}/api/v1/projects/${project.id}/analytics`,
      desc: ar ? "تشغيل تنظيف البيانات والمزامنة مع ClickHouse" : "Trigger data cleaning & ClickHouse sync",
    },
    {
      id: "export",
      method: "GET",
      url: `${origin}/api/v1/projects/${project.id}/analytics?export=requests&mode=clean&format=csv`,
      desc: ar ? "تصدير البيانات المنظّفة CSV / JSON" : "Export cleaned dataset as CSV / JSON",
    },
    {
      id: "sql",
      method: "POST",
      url: `${origin}/api/v1/projects/${project.id}/native-sql`,
      desc: ar ? "تنفيذ استعلامات PostgreSQL مباشرة" : "Execute isolated PostgreSQL SQL",
    },
    ...tables.map((t) => ({
      id: `tbl-${t.name}`,
      method: "CRUD",
      url: `${origin}/api/v1/projects/${project.id}/${t.name}`,
      desc: ar ? `نقطة نهاية الجدول ${t.name}` : `Auto REST endpoint for ${t.name}`,
    })),
  ];

  async function copyText(id: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(id);
      setTimeout(() => setCopied((prev) => (prev === id ? null : prev)), 1500);
    } catch {
      // Clipboard unavailable
    }
  }

  async function saveProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setSaveMsg(null);
    setSaveErr(null);
    const form = new FormData(event.currentTarget);
    try {
      const res = await fetch(`/api/v1/workspaces/${encodeURIComponent(project.id)}/project`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: String(form.get("name") ?? "").trim(),
          description: String(form.get("description") ?? "").trim() || null,
          environment: String(form.get("environment") ?? project.environment ?? "development"),
          status: String(form.get("status") ?? project.status),
        }),
      });
      const out = await res.json().catch(() => null);
      if (!res.ok) throw new Error(out?.error ?? String(res.status));
      setSaveMsg(ar ? "تم حفظ إعدادات المشروع." : "Project settings saved.");
      onRefresh();
    } catch (e) {
      setSaveErr(e instanceof Error ? e.message : "Failed");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="mx-auto max-w-6xl space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-white">
            <Link2 className="size-6 text-emerald-400" aria-hidden="true" />
            {ar ? "الربط والـ API ومفاتيح الاتصال" : "Connect, API Keys & Endpoints"}
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            {ar
              ? "كل ما تحتاجه لربط مشروعك بالجداول وواجهات REST وClickHouse."
              : "Everything you need to connect your app to tables, REST endpoints, and ClickHouse."}
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenDocs}
          className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-cyber-border bg-cyber-dark px-3.5 text-sm font-medium text-slate-200 hover:bg-cyber-card hover:text-white"
        >
          <BookOpen className="size-4 text-emerald-400" aria-hidden="true" />
          {ar ? "توثيق OpenAPI" : "OpenAPI Docs"}
        </button>
      </header>

      {/* Endpoints list */}
      <div className="space-y-3 rounded-xl border border-cyber-border bg-cyber-dark p-5">
        <div className="flex items-center gap-2">
          <Database className="size-4 text-emerald-400" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-white">
            {ar ? "نقاط النهاية الجاهزة للربط" : "Project Endpoints"}
          </h2>
        </div>
        <div className="divide-y divide-cyber-border/60">
          {endpoints.map((ep) => (
            <div key={ep.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
                    {ep.method}
                  </span>
                  <span className="text-slate-300">{ep.desc}</span>
                </div>
                <p className="truncate font-mono text-slate-400" dir="ltr">
                  {ep.url}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void copyText(ep.id, ep.url)}
                className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-cyber-border bg-cyber-card px-2.5 text-[11px] font-medium text-slate-200 hover:text-white"
              >
                {copied === ep.id ? (
                  <Check className="size-3.5 text-emerald-400" aria-hidden="true" />
                ) : (
                  <Copy className="size-3.5" aria-hidden="true" />
                )}
                {copied === ep.id ? (ar ? "نُسخ" : "Copied") : ar ? "نسخ" : "Copy"}
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* API Keys */}
      <ProjectApiKeysPanel
        lang={lang}
        project={project}
        canManage={currentUser.permissions?.manage_schema === true}
      />

      {/* Basic Project Settings (Owner only) */}
      {isOwner && (
        <form onSubmit={saveProject} className="space-y-4 rounded-xl border border-cyber-border bg-cyber-dark p-5">
          <div className="flex items-center gap-2">
            <Settings2 className="size-4 text-slate-300" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-white">
              {ar ? "إعدادات المشروع الأساسية" : "Basic Project Settings"}
            </h2>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-xs text-slate-300">
              {ar ? "اسم المشروع" : "Project Name"}
              <input name="name" defaultValue={project.name} required className="studio-input mt-1 w-full" />
            </label>
            <label className="block text-xs text-slate-300">
              {ar ? "البيئة" : "Environment"}
              <select name="environment" defaultValue={project.environment ?? "development"} className="studio-input mt-1 w-full">
                <option value="development">development</option>
                <option value="staging">staging</option>
                <option value="production">production</option>
              </select>
            </label>
            <label className="block text-xs text-slate-300 sm:col-span-2">
              {ar ? "الوصف" : "Description"}
              <input name="description" defaultValue={project.description ?? ""} className="studio-input mt-1 w-full" />
            </label>
            <label className="block text-xs text-slate-300">
              {ar ? "الحالة" : "Status"}
              <select name="status" defaultValue={project.status} className="studio-input mt-1 w-full">
                <option value="active">active</option>
                <option value="paused">paused</option>
                <option value="archived">archived</option>
              </select>
            </label>
          </div>
          {saveMsg && <p className="text-xs text-emerald-300">{saveMsg}</p>}
          {saveErr && <p className="text-xs text-rose-300">{saveErr}</p>}
          <button
            type="submit"
            disabled={saving}
            className="inline-flex min-h-10 items-center rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
          >
            {saving ? (ar ? "جارٍ الحفظ…" : "Saving…") : ar ? "حفظ الإعدادات" : "Save Settings"}
          </button>
        </form>
      )}
    </section>
  );
}

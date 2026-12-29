"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  Archive,
  BookOpen,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Database,
  HardDriveDownload,
  Link2,
  RefreshCw,
  RotateCcw,
  Settings2,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";
import { ApiPlayground } from "@/components/ApiPlayground";
import { Modal } from "@/components/Modal";
import { ProjectApiKeysPanel } from "@/components/ProjectApiKeysPanel";
import { useToast } from "@/components/ToastProvider";
import type { Language } from "@/lib/i18n";
import type { Project, User } from "@/types";

type SdkLang = "nextjs" | "script" | "node" | "python" | "curl";

interface BackupRecord {
  id: string;
  digest: string;
  bytes: number;
  createdAt: string;
}

interface ConnectionVerifyResult {
  ok: boolean;
  latencyMs: number;
  catalogTables: number;
  catalogRecords: number;
  nativeTables: number;
  latestRecordAt: string | null;
  clickhouseConnected: boolean;
}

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
  const { notify } = useToast();
  const [copied, setCopied] = useState<string | null>(null);
  const [sdkLang, setSdkLang] = useState<SdkLang>("nextjs");
  const [provisioning, setProvisioning] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [verifyState, setVerifyState] = useState<ConnectionVerifyResult | null>(null);

  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [saveErr, setSaveErr] = useState<string | null>(null);

  // Backups state (Owner only)
  const [backups, setBackups] = useState<BackupRecord[] | null>(null);
  const [backupBusy, setBackupBusy] = useState(false);
  const [restoreTarget, setRestoreTarget] = useState<BackupRecord | null>(null);

  const origin = typeof window !== "undefined" ? window.location.origin : "https://projectos.esmailx.com";
  const isOwner = project.projectRole === "OWNER" && currentUser.permissions?.manage_schema === true;
  const canManageSchema = currentUser.permissions?.manage_schema === true;
  const tables = project.tables ?? [];

  const endpoints = [
    {
      id: "dashboards",
      method: "GET",
      url: `${origin}/api/v1/projects/${project.id}/analytics?section=overview&meta=1&mode=clean&range=all`,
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

  const sdkSnippets: Record<SdkLang, string> = {
    nextjs: `// lib/projectos.ts — Server-side tracker / client helper
const PROJECTOS_URL = "${origin}/api/v1/projects/${project.id}";
const PROJECTOS_SECRET = process.env.PROJECTOS_SECRET_KEY!;

export async function trackTable(table: string, payload: Record<string, unknown>) {
  return fetch(\`\${PROJECTOS_URL}/\${table}\`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": PROJECTOS_SECRET,
    },
    body: JSON.stringify(payload),
    cache: "no-store",
  });
}`,
    script: `<!-- Lightweight browser tracker (send via your own API route to keep secret server-side) -->
<script>
(function(){
  const payload = {
    event_name: "page_view",
    path: location.pathname,
    occurred_at: new Date().toISOString()
  };
  navigator.sendBeacon("/api/track", JSON.stringify(payload));
})();
</script>`,
    node: `// Node.js / Express — Insert record & query PostgreSQL
const BASE = "${origin}/api/v1/projects/${project.id}";
const headers = { "Content-Type": "application/json", "x-api-key": process.env.PROJECTOS_SECRET_KEY };

await fetch(BASE + "/visitor_events", {
  method: "POST",
  headers,
  body: JSON.stringify({ event_name: "signup", path: "/pricing" }),
});`,
    python: `import os, requests

BASE = "${origin}/api/v1/projects/${project.id}"
HEADERS = {"x-api-key": os.environ["PROJECTOS_SECRET_KEY"]}

res = requests.post(f"{BASE}/visitor_events", headers=HEADERS, json={
    "event_name": "signup",
    "path": "/pricing",
})
print(res.json())`,
    curl: `curl -X POST "${origin}/api/v1/projects/${project.id}/${tables[0]?.name || "visitor_events"}" \\
  -H "Content-Type: application/json" \\
  -H "x-api-key: pos_sk_YOUR_SECRET_KEY" \\
  -d '{"event_name":"ping","path":"/"}'`,
  };

  async function copyText(id: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(id);
      notify(ar ? "تم النسخ إلى الحافظة." : "Copied to clipboard.");
      setTimeout(() => setCopied((prev) => (prev === id ? null : prev)), 1500);
    } catch {
      notify(ar ? "تعذّر النسخ." : "Could not copy.", "error");
    }
  }

  async function provisionWebTables() {
    if (provisioning) return;
    setProvisioning(true);
    try {
      const res = await fetch(`/api/v1/projects/${encodeURIComponent(project.id)}/analytics`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "provision-web-tables" }),
      });
      const out = (await res.json().catch(() => null)) as { created?: string[]; alreadyPresent?: string[]; error?: string } | null;
      if (!res.ok) throw new Error(out?.error ?? "Failed");
      const createdCount = out?.created?.length ?? 0;
      notify(
        createdCount > 0
          ? ar
            ? `تم إنشاء ${createdCount} جداول تحليلات ويب تلقائياً.`
            : `Provisioned ${createdCount} standard web analytics tables.`
          : ar
            ? "جميع جداول تحليلات الويب موجودة مسبقاً."
            : "All standard web analytics tables are already present.",
      );
      onRefresh();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Failed", "error");
    } finally {
      setProvisioning(false);
    }
  }

  async function verifyConnection() {
    if (verifying) return;
    setVerifying(true);
    try {
      const res = await fetch(`/api/v1/projects/${encodeURIComponent(project.id)}/analytics`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "verify-connection" }),
      });
      const out = (await res.json().catch(() => null)) as { status?: ConnectionVerifyResult; error?: string } | null;
      if (!res.ok || !out?.status) throw new Error(out?.error ?? "Verification failed");
      setVerifyState(out.status);
      notify(ar ? `الاتصال سليم (${out.status.latencyMs}ms).` : `Connection verified (${out.status.latencyMs}ms).`);
    } catch (e) {
      notify(e instanceof Error ? e.message : "Failed", "error");
    } finally {
      setVerifying(false);
    }
  }

  const loadBackups = useCallback(async () => {
    if (!isOwner) return;
    try {
      const res = await fetch(`/api/v1/workspaces/${encodeURIComponent(project.id)}/backups`, { cache: "no-store" });
      if (!res.ok) return;
      const list = (await res.json()) as BackupRecord[];
      if (Array.isArray(list)) setBackups(list);
    } catch {
      // Optional
    }
  }, [project.id, isOwner]);

  useEffect(() => {
    void loadBackups();
  }, [loadBackups]);

  async function createEncryptedBackup() {
    if (backupBusy) return;
    setBackupBusy(true);
    try {
      const res = await fetch(`/api/v1/workspaces/${encodeURIComponent(project.id)}/backups`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "create" }),
      });
      const out = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) throw new Error(out?.error ?? "Backup failed");
      notify(ar ? "تم إنشاء نسخة احتياطية مشفّرة بنجاح." : "Encrypted backup created.");
      await loadBackups();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Backup failed", "error");
    } finally {
      setBackupBusy(false);
    }
  }

  async function verifyBackup(id: string) {
    setBackupBusy(true);
    try {
      const res = await fetch(`/api/v1/workspaces/${encodeURIComponent(project.id)}/backups`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "verify", id }),
      });
      const out = (await res.json().catch(() => null)) as { tables?: number; records?: number; error?: string } | null;
      if (!res.ok) throw new Error(out?.error ?? "Verification failed");
      notify(
        ar
          ? `النسخة سليمة ومشفّرة (${out?.tables ?? 0} جداول · ${out?.records ?? 0} سجل).`
          : `Backup verified (${out?.tables ?? 0} tables · ${out?.records ?? 0} records).`,
      );
    } catch (e) {
      notify(e instanceof Error ? e.message : "Verification failed", "error");
    } finally {
      setBackupBusy(false);
    }
  }

  async function deleteBackup(id: string) {
    if (!window.confirm(ar ? "حذف هذه النسخة الاحتياطية نهائياً؟" : "Delete this encrypted backup permanently?")) return;
    setBackupBusy(true);
    try {
      const res = await fetch(
        `/api/v1/workspaces/${encodeURIComponent(project.id)}/backups?id=${encodeURIComponent(id)}`,
        { method: "DELETE" },
      );
      if (!res.ok) throw new Error("Delete failed");
      notify(ar ? "تم حذف النسخة الاحتياطية." : "Backup deleted.");
      await loadBackups();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Delete failed", "error");
    } finally {
      setBackupBusy(false);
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
      notify(ar ? "تم حفظ إعدادات المشروع." : "Project settings saved.");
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
              ? "أكواد الربط الجاهزة، مختبر API، مفاتيح الوصول، والنسخ الاحتياطي المشفّر."
              : "Drop-in SDK snippets, interactive API playground, API keys, and encrypted backups."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void verifyConnection()}
            disabled={verifying}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/20 disabled:opacity-60"
          >
            <RefreshCw className={`size-3.5 ${verifying ? "animate-spin" : ""}`} aria-hidden="true" />
            {verifying ? (ar ? "جارٍ الفحص…" : "Checking…") : ar ? "فحص الاتصال" : "Verify Connection"}
          </button>
          <button
            type="button"
            onClick={onOpenDocs}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-cyber-border bg-cyber-dark px-3.5 text-xs font-medium text-slate-200 hover:bg-cyber-card hover:text-white"
          >
            <BookOpen className="size-4 text-emerald-400" aria-hidden="true" />
            {ar ? "توثيق OpenAPI" : "OpenAPI Docs"}
          </button>
        </div>
      </header>

      {/* Live Connection Verification Banner */}
      {verifyState && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-100">
          <div className="flex flex-wrap items-center gap-2.5">
            <CheckCircle2 className="size-4 shrink-0 text-emerald-400" aria-hidden="true" />
            <strong>{ar ? "المشروع متصل وجاهز" : "Project Connected & Healthy"}</strong>
            <span className="font-mono text-emerald-300" dir="ltr">
              {verifyState.latencyMs}ms
            </span>
            <span>·</span>
            <span>
              {verifyState.catalogTables} {ar ? "جداول" : "tables"} ({verifyState.catalogRecords.toLocaleString("en-US")}{" "}
              {ar ? "سجل" : "rows"})
            </span>
            <span>·</span>
            <span>
              PostgreSQL: {verifyState.nativeTables} {ar ? "جداول" : "tables"}
            </span>
            <span>·</span>
            <span>ClickHouse: {verifyState.clickhouseConnected ? "OK" : "Off"}</span>
          </div>
          {verifyState.latestRecordAt && (
            <span className="font-mono text-[11px] text-emerald-200/80" dir="ltr">
              Last row: {verifyState.latestRecordAt.slice(0, 19).replace("T", " ")} UTC
            </span>
          )}
        </div>
      )}

      {/* 1-Click SDK & Drop-In Tracker Generator */}
      <div className="space-y-4 rounded-xl border border-cyber-border bg-cyber-dark p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Code2 className="size-4 text-emerald-400" aria-hidden="true" />
              {ar ? "معالج الربط السريع (SDK & Tracker)" : "Quick-Start SDK & Tracker Generator"}
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              {ar
                ? "انسخ الكود مباشرة لمشروعك أو أنشئ جداول تحليلات الويب القياسية بضغطة زر."
                : "Copy ready-to-use snippets or auto-provision standard web analytics tables in 1 click."}
            </p>
          </div>
          {canManageSchema && (
            <button
              type="button"
              onClick={() => void provisionWebTables()}
              disabled={provisioning}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
            >
              <Sparkles className="size-3.5" aria-hidden="true" />
              {provisioning
                ? ar
                  ? "جارٍ التهيئة…"
                  : "Provisioning…"
                : ar
                  ? "إنشاء جداول تتبع الويب تلقائياً"
                  : "Provision Web Analytics Tables"}
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1 rounded-lg border border-cyber-border bg-cyber-darker p-0.5 text-xs" dir="ltr">
            {(
              [
                ["nextjs", "Next.js"],
                ["script", "HTML <script>"],
                ["node", "Node.js"],
                ["python", "Python"],
                ["curl", "cURL"],
              ] as [SdkLang, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSdkLang(id)}
                className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                  sdkLang === id ? "bg-[#262626] text-white" : "text-slate-400 hover:text-white"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => void copyText("sdk", sdkSnippets[sdkLang])}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-cyber-border bg-cyber-card px-2.5 text-xs text-slate-200 hover:text-white"
          >
            {copied === "sdk" ? <Check className="size-3.5 text-emerald-400" aria-hidden="true" /> : <Copy className="size-3.5" aria-hidden="true" />}
            {copied === "sdk" ? (ar ? "نُسخ" : "Copied") : ar ? "نسخ الكود" : "Copy Snippet"}
          </button>
        </div>

        <pre
          dir="ltr"
          className="overflow-x-auto rounded-lg border border-cyber-border bg-cyber-darker p-4 font-mono text-xs leading-relaxed text-sky-100"
        >
          {sdkSnippets[sdkLang]}
        </pre>
      </div>

      {/* Interactive API Playground */}
      <ApiPlayground project={project} ar={ar} />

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
        canManage={canManageSchema}
      />

      {/* Encrypted Backups & 1-Click Restore (Owner Only) */}
      {isOwner && (
        <div className="space-y-4 rounded-xl border border-cyber-border bg-cyber-dark p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                <Archive className="size-4 text-emerald-400" aria-hidden="true" />
                {ar ? "النسخ الاحتياطي المشفّر والاستعادة الفورية" : "Encrypted Backups & 1-Click Restore"}
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                {ar
                  ? "نسخة مشفّرة كاملة (الجداول، السجلات، PostgreSQL، وصفحات SQL) مع إمكانية استنساخها لمشروع جديد."
                  : "Full encrypted snapshot (tables, rows, PostgreSQL schema, SQL pages) restorable into a new environment."}
              </p>
            </div>
            <button
              type="button"
              disabled={backupBusy}
              onClick={() => void createEncryptedBackup()}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
            >
              <HardDriveDownload className="size-3.5" aria-hidden="true" />
              {backupBusy ? (ar ? "جارٍ التنفيذ…" : "Working…") : ar ? "إنشاء نسخة مشفّرة الآن" : "Create Encrypted Backup"}
            </button>
          </div>

          {!backups?.length ? (
            <p className="rounded-lg border border-dashed border-cyber-border p-4 text-center text-xs text-slate-400">
              {ar ? "لا توجد نسخ احتياطية محفوظة لهذا المشروع بعد." : "No encrypted backups created yet."}
            </p>
          ) : (
            <div className="divide-y divide-cyber-border/60">
              {backups.slice(0, 10).map((b) => (
                <div key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
                  <div className="min-w-0 space-y-0.5">
                    <p className="font-mono text-slate-200" dir="ltr">
                      {b.id.slice(0, 18)}… · {(b.bytes / 1024).toFixed(1)} KB
                    </p>
                    <p className="font-mono text-[11px] text-slate-400" dir="ltr">
                      {b.createdAt.slice(0, 19).replace("T", " ")} UTC · sha256:{b.digest.slice(0, 10)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={backupBusy}
                      onClick={() => void verifyBackup(b.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-cyber-border bg-cyber-card px-2.5 py-1.5 text-[11px] text-slate-200 hover:border-emerald-500/40"
                    >
                      <ShieldCheck className="size-3 text-emerald-400" aria-hidden="true" />
                      {ar ? "تحقق" : "Verify"}
                    </button>
                    <button
                      type="button"
                      disabled={backupBusy}
                      onClick={() => setRestoreTarget(b)}
                      className="inline-flex items-center gap-1 rounded-lg border border-sky-500/35 bg-sky-500/10 px-2.5 py-1.5 text-[11px] text-sky-200 hover:bg-sky-500/20"
                    >
                      <RotateCcw className="size-3" aria-hidden="true" />
                      {ar ? "استعادة لمشروع جديد" : "Restore"}
                    </button>
                    <button
                      type="button"
                      disabled={backupBusy}
                      onClick={() => void deleteBackup(b.id)}
                      aria-label={ar ? "حذف النسخة" : "Delete backup"}
                      className="inline-flex items-center rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/10 hover:text-rose-300"
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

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
              <select
                name="environment"
                defaultValue={project.environment ?? "development"}
                className="studio-input mt-1 w-full"
              >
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

      {/* Restore Backup Modal */}
      {restoreTarget && (
        <Modal
          title={ar ? "استعادة النسخة في مشروع جديد" : "Restore Backup into New Project"}
          description={
            ar
              ? "يتم إنشاء مشروع جديد مستقل دون المساس ببيانات المشروع الحالي."
              : "Creates a new isolated copy without touching the live project."
          }
          closeLabel={ar ? "إغلاق" : "Close"}
          onClose={() => !backupBusy && setRestoreTarget(null)}
          className="max-w-md"
        >
          <form
            className="space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              setBackupBusy(true);
              const fd = new FormData(e.currentTarget);
              try {
                const res = await fetch(`/api/v1/workspaces/${encodeURIComponent(project.id)}/backups`, {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    action: "restore",
                    id: restoreTarget.id,
                    slug: String(fd.get("slug") ?? "").trim().toLowerCase(),
                    environment: String(fd.get("environment") ?? "staging"),
                  }),
                });
                const out = (await res.json().catch(() => null)) as { error?: string } | null;
                if (!res.ok) throw new Error(out?.error ?? "Restore failed");
                setRestoreTarget(null);
                notify(ar ? "تمت استعادة المشروع في بيئة جديدة بنجاح." : "Restored into new project successfully.");
                onRefresh();
              } catch (err) {
                notify(err instanceof Error ? err.message : "Restore failed", "error");
              } finally {
                setBackupBusy(false);
              }
            }}
          >
            <label className="block text-xs text-slate-300">
              {ar ? "المعرّف الجديد (Slug)" : "New Project Slug"}
              <input
                name="slug"
                required
                dir="ltr"
                pattern="[a-z0-9][a-z0-9-]*"
                defaultValue={`${project.slug}-restore-${Math.random().toString(36).slice(2, 5)}`}
                className="studio-input mt-1 w-full font-mono"
              />
            </label>
            <label className="block text-xs text-slate-300">
              {ar ? "البيئة المستهدفة" : "Target Environment"}
              <select name="environment" defaultValue="staging" className="studio-input mt-1 w-full">
                <option value="staging">staging</option>
                <option value="development">development</option>
                <option value="production">production</option>
              </select>
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRestoreTarget(null)} className="studio-button">
                {ar ? "إلغاء" : "Cancel"}
              </button>
              <button
                type="submit"
                disabled={backupBusy}
                className="min-h-10 rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
              >
                {backupBusy ? (ar ? "جارٍ الاستعادة…" : "Restoring…") : ar ? "استعادة الآن" : "Restore Now"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  );
}

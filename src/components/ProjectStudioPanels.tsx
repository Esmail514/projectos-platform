"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Bell,
  Blocks,
  CheckCircle2,
  Cpu,
  Database,
  HardDrive,
  Hexagon,
  KeyRound,
  Lightbulb,
  Mail,
  Radio,
  ShieldCheck,
  SquareTerminal,
  Table2,
  Webhook,
} from "lucide-react";
import { DocumentationContent } from "@/components/APIDocumentationModal";
import { ProjectApiKeysPanel } from "@/components/ProjectApiKeysPanel";
import { ProjectEmail } from "@/components/ProjectEmail";
import { ShimmerBlock, ShimmerStatus } from "@/components/Shimmer";
import { AppAccounts } from "@/components/studio/ProjectAdmin";

import { type Language } from "@/lib/i18n";
import { useMonitoringPoll } from "@/lib/use-monitoring-poll";
import type { NativeTableInfo, Project, ProjectApiKeyItem, SystemVitals, TelemetryStats, User } from "@/types";

export function ProjectDatabaseView({
  lang,
  project,
  canRunNative,
  onCreateTable,
}: {
  lang: Language;
  project: Project;
  canRunNative: boolean;
  onCreateTable?: () => void;
}) {
  const ar = lang === "ar";
  const [nativeTables, setNativeTables] = useState<NativeTableInfo[] | null>(null);
  const [nativeError, setNativeError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/v1/projects/${encodeURIComponent(project.id)}/native-tables`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) throw new Error("Failed");
        const data = (await res.json()) as { tables?: NativeTableInfo[] };
        if (!controller.signal.aborted) {
          setNativeTables(Array.isArray(data.tables) ? data.tables : []);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setNativeError(true);
      });
    return () => controller.abort();
  }, [project.id, canRunNative]);

  const tables = project.tables ?? [];

  return (
    <section className="mx-auto max-w-6xl space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-white">
            <Database className="size-6 text-emerald-400" aria-hidden="true" />
            {ar ? "قاعدة البيانات والمخططات" : "Database & Schemas"}
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            {ar
              ? "استعرض الجداول الافتراضية وجداول مخطط PostgreSQL المعزول لهذا المشروع."
              : "Inspect virtual catalog tables and this project's isolated PostgreSQL schema."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {onCreateTable && (
            <button
              type="button"
              onClick={onCreateTable}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-emerald-600 px-3.5 text-sm font-semibold text-white hover:bg-emerald-500"
            >
              <Table2 className="size-4" aria-hidden="true" />
              {ar ? "جدول جديد" : "New Table"}
            </button>
          )}
          <a
            href="#sql"
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-cyber-border bg-cyber-dark px-3.5 text-sm font-medium text-slate-200 hover:bg-cyber-card"
          >
            <SquareTerminal className="size-4 text-emerald-400" aria-hidden="true" />
            {ar ? "فتح محرّر SQL" : "Open SQL Editor"}
          </a>
        </div>
      </header>

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-3 rounded-xl border border-cyber-border bg-cyber-dark p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-white">
              {ar ? "الجداول الافتراضية (Auto-API)" : "Virtual Catalog Tables"}
            </h2>
            <span className="rounded-md bg-cyber-card px-2 py-0.5 text-xs text-slate-300">{tables.length}</span>
          </div>
          {tables.length === 0 ? (
            <p className="rounded-lg border border-dashed border-cyber-border p-4 text-sm text-slate-400">
              {ar ? "لا توجد جداول افتراضية بعد." : "No catalog tables created yet."}
            </p>
          ) : (
            <ul className="space-y-2.5">
              {tables.map((table) => (
                <li key={table.id} className="rounded-lg border border-cyber-border bg-cyber-card p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <a href="#tables" className="font-mono text-sm font-semibold text-sky-400 hover:underline">
                      {table.name}
                    </a>
                    <span className="text-xs text-slate-400">
                      {table.columns.length} {ar ? "حقول" : "cols"}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {table.columns.map((col) => (
                      <span
                        key={col.name}
                        className="rounded bg-cyber-dark px-2 py-0.5 font-mono text-[11px] text-slate-300"
                        dir="ltr"
                      >
                        {col.name}: <span className="text-emerald-300">{col.type}</span>
                      </span>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="space-y-3 rounded-xl border border-cyber-border bg-cyber-dark p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-white">
              {ar ? "مخطط PostgreSQL المعزول" : "Isolated Project PostgreSQL"}
            </h2>
            <span className="rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
              POSTGRESQL
            </span>
          </div>
          {nativeError ? (
            <p className="text-sm text-rose-300">
              {ar ? "تعذّر قراءة جداول PostgreSQL." : "Could not inspect PostgreSQL tables."}
            </p>
          ) : !nativeTables ? (
            <ShimmerStatus label={ar ? "جارٍ فحص مخطط PostgreSQL…" : "Inspecting PostgreSQL schema…"} className="space-y-2">
              <ShimmerBlock className="h-11 w-full rounded-lg" />
              <ShimmerBlock className="h-11 w-full rounded-lg" />
              <ShimmerBlock className="h-11 w-full rounded-lg" />
            </ShimmerStatus>
          ) : nativeTables.length === 0 ? (
            <p className="rounded-lg border border-dashed border-cyber-border p-4 text-sm text-slate-400">
              {ar
                ? "مخطط PostgreSQL المعزول جاهز وفارغ. أنشئ جداول عبر محرّر SQL."
                : "Isolated PostgreSQL schema is ready and empty. Create tables from the SQL Editor."}
            </p>
          ) : (
            <ul className="space-y-2">
              {nativeTables.map((item) => (
                <li
                  key={item.name}
                  className="flex items-center justify-between gap-2 rounded-lg border border-cyber-border bg-cyber-card px-3.5 py-2.5 text-sm"
                >
                  <a href="#tables" dir="ltr" className="font-mono font-semibold text-emerald-300 hover:underline">
                    {item.name}
                  </a>
                  <span className="rounded bg-cyber-dark px-2 py-0.5 font-mono text-xs text-slate-300">
                    {item.columns.length} {ar ? "حقول" : "cols"} · {item.rowCount} {ar ? "صف" : "rows"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}

export function ProjectAuthenticationView({
  lang,
  project,
  currentUser,
  refresh,
}: {
  lang: Language;
  project: Project;
  currentUser: User;
  refresh: () => void;
}) {
  const ar = lang === "ar";
  const canManageAccounts =
    currentUser.permissions?.manage_schema === true && ["OWNER", "ADMIN"].includes(project.projectRole ?? "");

  return (
    <section className="mx-auto max-w-6xl space-y-6">
      <header>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-white">
          <KeyRound className="size-6 text-emerald-400" aria-hidden="true" />
          {ar ? "مستخدمو التطبيق" : "App Users"}
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          {ar
            ? "إدارة تسجيل المستخدمين وحسابات تطبيقك. مفاتيح API متاحة في إعدادات المشروع."
            : "Manage registration and your application's users. API keys are available in project settings."}
        </p>
      </header>

      {canManageAccounts ? (
        <AppAccounts project={project} ar={ar} refresh={refresh} />
      ) : (
        <p className="rounded-xl border border-cyber-border bg-cyber-dark p-4 text-sm text-slate-300">
          {ar
            ? "إدارة حسابات التطبيق متاحة لمالك المشروع والمشرفين."
            : "App account management is available to project owners and administrators."}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <a className="studio-button" href="#settings">
          {ar ? "إدارة مفاتيح API" : "Manage API keys"}
        </a>
        {canManageAccounts && (
          <a className="studio-button" href={"?project=" + encodeURIComponent(project.id) + "&tool=team#operations"}>
            {ar ? "إدارة فريق المشروع" : "Project team"}
          </a>
        )}
      </div>
    </section>
  );
}

export function ProjectFunctionsView({ lang, project }: { lang: Language; project: Project }) {
  const ar = lang === "ar";
  return (
    <section className="mx-auto max-w-6xl space-y-5">
      <header>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-white">
          <Webhook className="size-6 text-emerald-400" aria-hidden="true" />
          {ar ? "توثيق واجهات API" : "REST API Docs"}
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          {ar
            ? "الواجهات المولدة تلقائياً لجداول المشروع مع مواصفات OpenAPI."
            : "Auto-generated REST endpoints for this project's tables and OpenAPI specification."}
        </p>
      </header>
      <div className="rounded-2xl border border-cyber-border bg-cyber-dark p-5">
        <DocumentationContent lang={lang} projectId={project.id} />
      </div>
    </section>
  );
}

export function ProjectComputeView({ lang, project }: { lang: Language; project: Project }) {
  const ar = lang === "ar";
  const { data } = useMonitoringPoll<{
    success: boolean;
    vitals: SystemVitals;
    stats: TelemetryStats;
  }>(`/api/v1/monitoring/vitals?projectId=${encodeURIComponent(project.id)}`, 5_000);
  const vitals = data?.vitals;

  return (
    <section className="mx-auto max-w-5xl space-y-6">
      <header>
        <div className="flex items-center gap-2.5">
          <Hexagon className="size-6 text-emerald-400" aria-hidden="true" />
          <h1 className="text-2xl font-bold text-white">
            {ar ? "أداء الخادم وحدود SQL" : "Server Resources & Limits"}
          </h1>
        </div>
        <p className="mt-1 text-sm text-slate-400">
          {ar
            ? "موارد الخادم الحية وحدود محرّك PostgreSQL للمشروع."
            : "Live host compute resources and per-project PostgreSQL engine limits."}
        </p>
      </header>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[
          {
            icon: Cpu,
            label: ar ? "المعالج" : "Host CPU",
            value: vitals?.cpuUsage != null ? `${vitals.cpuUsage}%` : "—",
            sub: vitals ? `${vitals.cpuCores} cores · ${vitals.cpuModel}` : "Loading…",
          },
          {
            icon: HardDrive,
            label: ar ? "الذاكرة (RAM)" : "Memory Usage",
            value: vitals ? `${vitals.memoryUsagePercent}%` : "—",
            sub: vitals ? `${vitals.usedMemoryMb} MB / ${vitals.totalMemoryMb} MB` : "Loading…",
          },
          {
            icon: ShieldCheck,
            label: ar ? "محرّك البيانات المعزول" : "PostgreSQL Engine",
            value: "PostgreSQL",
            sub: ar ? "مهلة 6 ثوانٍ · 100 صف كحد أقصى · 20 أمراً" : "6s timeout · 100 rows max · 20 stmts/batch",
          },
        ].map(({ icon: Icon, label, value, sub }) => (
          <div key={label} className="rounded-xl border border-cyber-border bg-cyber-dark p-5">
            <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-400">
              <span>{label}</span>
              <Icon className="size-4 text-emerald-400" aria-hidden="true" />
            </div>
            {!vitals && label !== (ar ? "محرّك البيانات المعزول" : "PostgreSQL Engine") ? (
              <div className="mt-3 space-y-2">
                <ShimmerBlock className="h-7 w-20" />
                <ShimmerBlock className="h-3.5 w-36" />
              </div>
            ) : (
              <>
                <p className="mt-3 text-2xl font-bold text-white">{value}</p>
                <p className="mt-1 truncate text-xs text-slate-400">{sub}</p>
              </>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

export function ProjectRealtimeView({
  lang,
  project,
  canManageAlerts,
}: {
  lang: Language;
  project: Project;
  canManageAlerts: boolean;
}) {
  const ar = lang === "ar";
  const { data } = useMonitoringPoll<{
    success: boolean;
    stats: TelemetryStats;
  }>(`/api/v1/monitoring/vitals?projectId=${encodeURIComponent(project.id)}`, 5_000);

  return (
    <section className="mx-auto max-w-5xl space-y-6">
      <header>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-white">
          <Radio className="size-6 text-emerald-400" aria-hidden="true" />
          {ar ? "البريد وحركة الطلبات" : "Email & Live Traffic"}
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          {ar
            ? "مراقبة تدفق الطلبات كل 5 ثوانٍ وإرسال رسائل البريد الإلكتروني للمشروع."
            : "Live 5-second request stream metrics and project SMTP email delivery."}
        </p>
      </header>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-cyber-border bg-cyber-dark p-4">
          <p className="text-xs text-slate-400">{ar ? "طلبات آخر 5 دقائق" : "Requests (5m)"}</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-white">{data?.stats.totalRequests ?? 0}</p>
        </div>
        <div className="rounded-xl border border-cyber-border bg-cyber-dark p-4">
          <p className="text-xs text-slate-400">{ar ? "طلبات في الثانية" : "Requests / sec"}</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-emerald-300">{data?.stats.requestsPerSecond ?? 0}</p>
        </div>
        <div className="rounded-xl border border-cyber-border bg-cyber-dark p-4">
          <p className="text-xs text-slate-400">{ar ? "متوسط زمن الاستجابة" : "Avg Latency"}</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-sky-300">{data?.stats.avgLatencyMs ?? 0} ms</p>
        </div>
      </div>

      {canManageAlerts ? (
        <div className="rounded-2xl border border-cyber-border bg-cyber-dark p-5">
          <ProjectEmail project={project} lang={lang} />
        </div>
      ) : (
        <p className="rounded-xl border border-cyber-border bg-cyber-dark p-4 text-sm text-slate-400">
          {ar
            ? "إرسال البريد الإلكتروني متاح للمستخدمين ذوي صلاحية إدارة التنبيهات."
            : "Project email delivery requires the manage_alerts permission."}
        </p>
      )}
    </section>
  );
}

export function ProjectAdvisorsView({ lang, project }: { lang: Language; project: Project }) {
  const ar = lang === "ar";
  const [keys, setKeys] = useState<ProjectApiKeyItem[] | null>(null);
  const [failureCount, setFailureCount] = useState<number | null>(null);
  const [smtpConfigured, setSmtpConfigured] = useState<boolean | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    Promise.allSettled([
      fetch(`/api/v1/projects/${encodeURIComponent(project.id)}/api-keys`, {
        signal: controller.signal,
      }).then((r) => (r.ok ? r.json() : null)),
      fetch(`/api/v1/monitoring/failures?projectId=${encodeURIComponent(project.id)}`, {
        signal: controller.signal,
      }).then((r) => (r.ok ? r.json() : null)),
      fetch(`/api/v1/projects/${encodeURIComponent(project.id)}/email-send`, {
        signal: controller.signal,
      }).then((r) => (r.ok ? r.json() : null)),
    ]).then(([keysRes, failRes, mailRes]) => {
      if (controller.signal.aborted) return;
      if (keysRes.status === "fulfilled" && keysRes.value?.keys) setKeys(keysRes.value.keys);
      if (failRes.status === "fulfilled" && typeof failRes.value?.failureCount === "number")
        setFailureCount(failRes.value.failureCount);
      if (mailRes.status === "fulfilled" && typeof mailRes.value?.configured === "boolean")
        setSmtpConfigured(mailRes.value.configured);
    });
    return () => controller.abort();
  }, [project.id]);

  const tablesCount = project.tables?.length ?? 0;
  const hasPublishable = Boolean(keys?.some((k) => k.keyType === "publishable"));
  const hasSecret = Boolean(keys?.some((k) => k.keyType === "secret"));

  const advisors = [
    {
      ok: hasPublishable && hasSecret,
      severity: "Security",
      title: ar ? "مفاتيح المشروع (API Key & Secret API Key)" : "Project API & Secret Keys",
      detail:
        keys === null
          ? ar
            ? "لا تتوفر نتيجة"
            : "No result available"
          : hasPublishable && hasSecret
            ? ar
              ? "تم تفعيل المفتاح العام والمفتاح السري للمشروع بنجاح."
              : "Both Publishable and Secret API keys are configured."
            : ar
              ? "لم يتم توليد زوج المفاتيح بعد. أنشئهما من إعدادات المشروع لتأمين التكامل."
              : "Generate Publishable and Secret API keys in Project Settings for scoped API access.",
      href: "#settings",
    },
    {
      ok: failureCount === 0,
      severity: "Performance",
      title: ar ? "أخطاء طلبات API خلال 24 ساعة" : "24h API Request Failures",
      detail:
        failureCount === null
          ? ar
            ? "لا تتوفر نتيجة"
            : "No result available"
          : failureCount === 0
            ? ar
              ? "لا توجد طلبات فاشلة مسجلة خلال آخر 24 ساعة."
              : "No failed API requests recorded in the last 24 hours."
            : ar
              ? `تم تسجيل ${failureCount} طلباً فاشلاً. راجع قسم المراقبة.`
              : `${failureCount} failed requests detected in the last 24 hours. Review Observability.`,
      href: "#observability",
    },
    {
      ok: tablesCount > 0,
      severity: "Schema",
      title: ar ? "الجداول وواجهات REST التلقائية" : "Table Schema & Auto-APIs",
      detail:
        tablesCount > 0
          ? ar
            ? `المشروع يحتوي على ${tablesCount} جداول مع واجهات REST جاهزة.`
            : `Project has ${tablesCount} tables exposed via auto-generated REST APIs.`
          : ar
            ? "لا توجد جداول بعد. أنشئ جدولك الأول من محرّر الجداول أو SQL."
            : "No tables yet. Create your first table in Table Editor or SQL Editor.",
      href: "#tables",
    },
    {
      ok: smtpConfigured === true,
      severity: "Integration",
      title: ar ? "تهيئة خادم البريد (SMTP)" : "SMTP Email Delivery",
      detail:
        smtpConfigured === null
          ? ar
            ? "لا تتوفر نتيجة"
            : "No result available"
          : smtpConfigured
            ? ar
              ? "خادم SMTP مضبوط وجاهز للإرسال."
              : "SMTP settings are configured and ready."
            : ar
              ? "متغيرات PROJECTOS_SMTP_URL و PROJECTOS_SMTP_FROM غير مضبوطة على الخادم."
              : "Set PROJECTOS_SMTP_URL and PROJECTOS_SMTP_FROM on the server to enable project email.",
      href: "#integrations",
    },
  ];

  return (
    <section className="mx-auto max-w-5xl space-y-5">
      <header>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-white">
          <Lightbulb className="size-6 text-amber-400" aria-hidden="true" />
          {ar ? "فحص جاهزية المشروع" : "Project Readiness Check"}
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          {ar
            ? "فحص مباشر لإعدادات الأمان والأداء والتكاملات الخاصة بهذا المشروع."
            : "Live checks across project API keys, schemas, request failures, and integrations."}
        </p>
      </header>

      <ul className="space-y-3">
        {advisors.map((item) => (
          <li
            key={item.title}
            className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-cyber-border bg-cyber-dark p-4"
          >
            <div className="flex min-w-0 items-start gap-3">
              {item.ok ? (
                <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-400" aria-hidden="true" />
              ) : (
                <AlertTriangle className="mt-0.5 size-5 shrink-0 text-amber-400" aria-hidden="true" />
              )}
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-semibold text-white">{item.title}</h2>
                  <span className="rounded bg-cyber-card px-2 py-0.5 font-mono text-[10px] uppercase text-slate-300">
                    {item.severity}
                  </span>
                </div>
                <p className="mt-1 text-sm text-slate-400">{item.detail}</p>
              </div>
            </div>
            <a
              href={item.href}
              className="inline-flex min-h-9 shrink-0 items-center rounded-lg border border-cyber-border bg-cyber-card px-3 text-xs font-semibold text-white hover:border-emerald-400/50"
            >
              {ar ? "فتح ←" : "Open →"}
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function ProjectIntegrationsView({
  lang,
  project,
  canManageAlerts,
  onOpenAlerts,
}: {
  lang: Language;
  project: Project;
  canManageAlerts: boolean;
  onOpenAlerts: () => void;
}) {
  const ar = lang === "ar";
  return (
    <section className="mx-auto max-w-5xl space-y-6">
      <header>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-white">
          <Blocks className="size-6 text-emerald-400" aria-hidden="true" />
          {ar ? "التنبيهات والتكاملات" : "Alerts & Email Setup"}
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          {ar
            ? "قنوات التنبيهات (Telegram / Discord) وإرسال البريد وروابط API."
            : "Connect Telegram/Discord alert channels, SMTP email delivery, and REST clients."}
        </p>
      </header>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col justify-between rounded-xl border border-cyber-border bg-cyber-dark p-5">
          <div>
            <Bell className="size-6 text-amber-400" aria-hidden="true" />
            <h2 className="mt-3 font-semibold text-white">
              {ar ? "تنبيهات Telegram و Discord" : "Telegram & Discord Alerts"}
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              {ar
                ? "ربط رموز البوت وروابط Webhook وإرسال تنبيه تجريبي."
                : "Configure alert webhooks and test channel delivery."}
            </p>
          </div>
          {canManageAlerts && (
            <button
              type="button"
              onClick={onOpenAlerts}
              className="mt-4 inline-flex min-h-10 w-fit items-center gap-2 rounded-lg border border-cyber-border bg-cyber-card px-3.5 text-sm font-semibold text-white hover:border-amber-400/50"
            >
              {ar ? "إعداد القنوات" : "Configure Channels"}
            </button>
          )}
        </div>

        <div className="flex flex-col justify-between rounded-xl border border-cyber-border bg-cyber-dark p-5">
          <div>
            <Mail className="size-6 text-emerald-400" aria-hidden="true" />
            <h2 className="mt-3 font-semibold text-white">{ar ? "البريد الإلكتروني (SMTP)" : "SMTP Email Service"}</h2>
            <p className="mt-1 text-sm text-slate-400">
              {ar
                ? "إرسال رسائل البريد الإلكتروني مباشرة من واجهة المشروع."
                : "Send transactional messages directly from this project."}
            </p>
          </div>
          <a
            href="#realtime"
            className="mt-4 inline-flex min-h-10 w-fit items-center gap-2 rounded-lg border border-cyber-border bg-cyber-card px-3.5 text-sm font-semibold text-white hover:border-emerald-400/50"
          >
            {ar ? "فتح أداة البريد" : "Open Email Tool"}
          </a>
        </div>
      </div>

      {canManageAlerts && (
        <div className="rounded-2xl border border-cyber-border bg-cyber-dark p-5">
          <ProjectEmail project={project} lang={lang} />
        </div>
      )}
    </section>
  );
}

export function ProjectSettingsView({
  lang,
  project,
  currentUser,
  onOpenAlerts,
}: {
  lang: Language;
  project: Project;
  currentUser: User;
  onOpenAlerts?: () => void;
}) {
  const ar = lang === "ar";
  const canManage =
    currentUser.permissions?.manage_schema === true && ["OWNER", "ADMIN"].includes(project.projectRole ?? "");

  return (
    <section className="mx-auto max-w-6xl min-w-0 space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">{ar ? "الإعدادات ومفاتيح API" : "Settings & API Keys"}</h1>
          <p className="mt-1 text-sm text-slate-400">
            <bdi>{project.name}</bdi> · <code className="font-mono text-sky-300">{project.slug}</code>
          </p>
        </div>
        {onOpenAlerts && currentUser.permissions?.manage_alerts && (
          <button
            type="button"
            onClick={onOpenAlerts}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-cyber-border bg-cyber-dark px-3.5 text-sm font-medium text-slate-200 hover:bg-cyber-card"
          >
            <Bell className="size-4 text-amber-400" aria-hidden="true" />
            {ar ? "إعدادات التنبيهات" : "Alert Settings"}
          </button>
        )}
      </header>

      <div className="grid gap-3 rounded-xl border border-cyber-border bg-cyber-dark p-4 sm:grid-cols-3">
        <div>
          <p className="text-xs text-slate-400">{ar ? "معرّف المشروع (Project ID)" : "Project ID"}</p>
          <code dir="ltr" className="mt-1 block truncate font-mono text-xs text-white">
            {project.id}
          </code>
        </div>
        <div>
          <p className="text-xs text-slate-400">{ar ? "المحرك" : "Engine"}</p>
          <p className="mt-1 font-mono text-xs uppercase text-emerald-300">{project.dbType} · isolated-schema</p>
        </div>
        <div>
          <p className="text-xs text-slate-400">{ar ? "الحالة" : "Status"}</p>
          <p className="mt-1 text-xs font-semibold uppercase text-emerald-300">{project.status}</p>
        </div>
      </div>

      <div className="min-w-0 rounded-2xl border border-cyber-border bg-cyber-card/40 p-4 sm:p-5">
        <ProjectApiKeysPanel lang={lang} project={project} canManage={canManage} />
      </div>
    </section>
  );
}

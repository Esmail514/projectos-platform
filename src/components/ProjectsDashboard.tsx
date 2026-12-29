"use client";

import { useEffect, useId, useMemo, useState, type FormEvent } from "react";
import { Activity, ChevronLeft, ChevronRight, Compass, Database, FolderGit2, Layers, Plus, Search, Shield, ShieldAlert, Star, Table2 } from "lucide-react";
import { Modal } from "@/components/Modal";
import { ShimmerProjectRows } from "@/components/Shimmer";
import { Sparkline } from "@/components/analytics/Charts";
import type { ProjectSummaryMetric } from "@/app/api/v1/projects/summary/route";
import { type Language, translations } from "@/lib/i18n";
import type { Project, User } from "@/types";

interface Props {
  lang: Language;
  projects: Project[];
  currentUser?: User | null;
  onSelectProject: (project: Project, issuedKeys?: { publishable?: string; secret?: string }) => void;
  onRefresh: () => void;
  projectsLoading: boolean;
  projectsError?: string | null;
  canCreateProject: boolean;
  onOpenPlatformTab?: (tab: "usersControl" | "system" | "logs" | "settings") => void;
}

const copy = {
  ar: {
    hello: "مرحباً،",
    welcomeBack: "مرحباً بعودتك إلى ProjectOS!",
    getStarted: "ابدأ الآن",
    createCardTitle: "إنشاء مشروع وقاعدة بيانات جديدة",
    createCardSubtitle: "أنشئ قاعدة PostgreSQL وجداول وواجهات REST ومفاتيح ربط وتحليلات ClickHouse تلقائياً.",
    noCreateHint: "صلاحية عرض المشاريع فقط. اختر مشروعاً من القائمة لفتحه.",
    quickStart: "إدارة الحساب والمستخدمين",
    templateEcommerceTitle: "مشروع سريع جاهز",
    templateEcommerceDesc: "ابدأ بقاعدة PostgreSQL ومفاتيح API وربط ClickHouse فوراً.",
    platformAdminTitle: "إدارة المستخدمين والصلاحيات",
    platformAdminDesc: "تحكم في الحسابات والأدوار ومفاتيح الوصول.",
    systemMonitorTitle: "مراقبة النظام والسيرفر بالكامل",
    systemMonitorDesc: "المعالج، الذاكرة، الأقراص، الشبكة، العمليات، الخدمات، PostgreSQL وRedis وClickHouse والسجلات الحية.",
    search: "البحث في جميع المشاريع…",
    filterAll: "المشاريع",
    filterActive: "النشطة",
    filterPaused: "المتوقفة",
    noMatches: "لا توجد مشاريع تطابق البحث.",
    noProjects: "لا توجد مشاريع حتى الآن.",
    loading: "جارٍ تحميل المشاريع…",
    retry: "إعادة المحاولة",
    saving: "جارٍ إنشاء المشروع…",
    createError: "تعذّر إنشاء المشروع.",
    duplicateSlug: "هذا المعرّف مستخدم في مشروع آخر.",
    engine: "محرك قاعدة البيانات",
    engineHelp: "كل مشروع يحصل على مخطط PostgreSQL معزول ومفاتيح API تلقائياً.",
    slugHelp: "استخدم أحرفاً إنجليزية صغيرة أو أرقاماً تفصل بينها شرطات عند الحاجة.",
    close: "إغلاق",
    starAdd: "تثبيت المشروع في المفضلة",
    starRemove: "إزالة من المفضلة",
    previousPage: "الصفحة السابقة",
    nextPage: "الصفحة التالية",
    of: "من",
  },
  en: {
    hello: "Hello,",
    welcomeBack: "Welcome back to ProjectOS!",
    getStarted: "Get started",
    createCardTitle: "Create a new database project",
    createCardSubtitle: "Provision PostgreSQL, tables, REST endpoints, API keys, and ClickHouse analytics instantly.",
    noCreateHint: "Read-only catalog access. Select any project from the list to inspect it.",
    quickStart: "Workspace admin",
    templateEcommerceTitle: "Quick start project",
    templateEcommerceDesc: "Start with PostgreSQL, API keys, and ClickHouse dashboards ready immediately.",
    platformAdminTitle: "Manage users & permissions",
    platformAdminDesc: "Control accounts, roles, and access permissions.",
    systemMonitorTitle: "Full System & Server Monitor",
    systemMonitorDesc: "Live CPU, memory, disks, network, processes, services, PostgreSQL, Redis, ClickHouse & logs.",
    search: "Search all projects…",
    filterAll: "Projects",
    filterActive: "Active",
    filterPaused: "Paused",
    noMatches: "No projects match your search.",
    noProjects: "No projects yet.",
    loading: "Loading projects…",
    retry: "Retry",
    saving: "Creating project…",
    createError: "Could not create the project.",
    duplicateSlug: "This identifier is already in use.",
    engine: "Database engine",
    engineHelp: "Every project receives an isolated PostgreSQL schema and API keys automatically.",
    slugHelp: "Use lowercase English letters or digits, with hyphens between words.",
    close: "Close",
    starAdd: "Star project",
    starRemove: "Unstar project",
    previousPage: "Previous page",
    nextPage: "Next page",
    of: "of",
  },
};

const engines = [{ value: "postgresql", label: "PostgreSQL" }];

const PAGE_SIZE = 5;
const FAVORITES_STORAGE_KEY = "projectos-favorite-projects";
const controlClass =
  "mt-1 w-full rounded-xl border border-white/[0.1] bg-[#1A1A1A] px-3.5 py-2.5 text-base text-white sm:text-sm";

function toSlug(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function ProjectsDashboard({
  lang,
  projects,
  currentUser,
  onSelectProject,
  onRefresh,
  projectsLoading,
  projectsError,
  canCreateProject,
  onOpenPlatformTab,
}: Props) {
  const t = translations[lang];
  const labels = copy[lang];
  const formId = useId();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "paused" | "archived">("all");
  const [page, setPage] = useState(0);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [name, setName] = useState("");
  const [slugOverride, setSlugOverride] = useState<string | null>(null);
  const [description, setDescription] = useState("");
  const [dbType, setDbType] = useState("postgresql");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<{
    totals: { projects: number; tables: number; records: number; cleanVisits7d: number; noiseVisits7d: number; contacts: number };
    byProject: Record<string, ProjectSummaryMetric>;
  } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/v1/projects/summary", { signal: controller.signal, cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((out) => {
        if (!controller.signal.aborted && out?.totals) {
          setSummary({ totals: out.totals, byProject: out.byProject ?? {} });
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [projects.length]);

  useEffect(() => {
    try {
      const stored = localStorage.getItem(FAVORITES_STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) setFavorites(parsed.filter((item) => typeof item === "string"));
      }
    } catch {
      // Storage is optional.
    }
  }, []);

  const toggleFavorite = (projectId: string) => {
    setFavorites((previous) => {
      const next = previous.includes(projectId) ? previous.filter((id) => id !== projectId) : [projectId, ...previous];
      try {
        localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Storage is optional.
      }
      return next;
    });
  };

  const firstName = useMemo(() => {
    const raw = currentUser?.name?.trim() || currentUser?.email?.split("@")[0] || "Developer";
    return raw.split(/\s+/)[0];
  }, [currentUser]);

  const slug = slugOverride ?? toSlug(name);
  const query = search.trim().toLocaleLowerCase(lang);

  const visibleProjects = useMemo(() => {
    const filtered = projects.filter((project) => {
      if (statusFilter !== "all" && project.status !== statusFilter) return false;
      if (!query) return true;
      return [project.name, project.slug, project.description].some((value) =>
        value?.toLocaleLowerCase(lang).includes(query),
      );
    });
    return [...filtered].sort((a, b) => {
      const aFav = favorites.includes(a.id) ? 1 : 0;
      const bFav = favorites.includes(b.id) ? 1 : 0;
      return bFav - aFav;
    });
  }, [projects, statusFilter, query, lang, favorites]);

  const totalPages = Math.max(1, Math.ceil(visibleProjects.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const pageStart = safePage * PAGE_SIZE;
  const pageItems = visibleProjects.slice(pageStart, pageStart + PAGE_SIZE);

  const [samples, setSamples] = useState(false);
  const [store, setStore] = useState(false);
  const openCreateModal = (preset?: { name: string; slug: string; description: string; dbType: string }) => {
    setError(null);
    setStore(Boolean(preset));
    setSamples(false);
    if (preset) {
      setName(preset.name);
      setSlugOverride(preset.slug);
      setDescription(preset.description);
      setDbType(preset.dbType);
    } else {
      setName("");
      setSlugOverride(null);
      setDescription("");
      setDbType("postgresql");
    }
    setShowCreateModal(true);
  };

  const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canCreateProject || saving || !name.trim() || !slug) return;

    setSaving(true);
    setError(null);
    try {
      const response = await fetch("/api/v1/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          slug,
          description: description.trim(),
          dbType,
          samples: store && samples,
          template: store ? "store" : undefined,
        }),
      });
      if (!response.ok) {
        if (response.status === 401) setError(t.loginRequired);
        else if (response.status === 403) setError(t.permissionDenied);
        else if (response.status === 409) setError(labels.duplicateSlug);
        else setError(labels.createError);
        return;
      }

      const created = await response.json();
      setName("");
      setSlugOverride(null);
      setDescription("");
      setSearch("");
      setShowCreateModal(false);
      onRefresh();
      if (created?.project) {
        onSelectProject(created.project, created.issuedKeys);
      }
    } catch {
      setError(labels.createError);
    } finally {
      setSaving(false);
    }
  };

  const PrevIcon = lang === "ar" ? ChevronRight : ChevronLeft;
  const NextIcon = lang === "ar" ? ChevronLeft : ChevronRight;
  const canOpenAdmin = currentUser?.permissions?.manage_users === true;
  const adminTab = "usersControl" as const;

  return (
    <div className="mx-auto w-full max-w-5xl space-y-8 pb-12 pt-5 sm:pt-10">
      <header className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1.5">
            <h1 className="text-balance text-3xl font-semibold tracking-tight text-white sm:text-4xl">
              <span>{labels.hello} </span>
              <span className="bg-gradient-to-r from-emerald-300 via-emerald-400 to-teal-300 bg-clip-text text-transparent">
                <bdi>{firstName}</bdi>
              </span>
            </h1>
            <p className="text-base font-normal text-zinc-400 sm:text-lg">{labels.welcomeBack}</p>
          </div>
          {canCreateProject && (
            <button
              type="button"
              onClick={() => openCreateModal()}
              className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-emerald-600 px-4 text-xs font-semibold text-white transition-colors hover:bg-emerald-500"
            >
              <Plus className="size-4" aria-hidden="true" />
              {t.createProject}
            </button>
          )}
        </div>

        {/* Executive Overview KPI Strip across all projects */}
        {summary && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-white/[0.08] bg-[#17181B] p-4">
              <p className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-400">
                <FolderGit2 className="size-3.5 text-emerald-400" aria-hidden="true" />
                {lang === "ar" ? "المشاريع والجداول" : "Projects & Tables"}
              </p>
              <p className="mt-1.5 flex items-baseline gap-2 text-2xl font-bold tabular-nums text-white">
                <span>{summary.totals.projects}</span>
                <span className="text-xs font-normal text-zinc-400">
                  · {summary.totals.tables} {lang === "ar" ? "جدول" : "tables"}
                </span>
              </p>
            </div>
            <div className="rounded-xl border border-white/[0.08] bg-[#17181B] p-4">
              <p className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-400">
                <Database className="size-3.5 text-sky-400" aria-hidden="true" />
                {lang === "ar" ? "إجمالي السجلات" : "Total Records"}
              </p>
              <p dir="ltr" className="mt-1.5 w-fit text-2xl font-bold tabular-nums text-sky-300">
                {summary.totals.records.toLocaleString("en-US")}
              </p>
            </div>
            <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/[0.04] p-4">
              <p className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-300">
                <Activity className="size-3.5 text-emerald-400" aria-hidden="true" />
                {lang === "ar" ? "زيارات نظيفة (7 أيام)" : "Clean Visits (7d)"}
              </p>
              <p dir="ltr" className="mt-1.5 w-fit text-2xl font-bold tabular-nums text-emerald-300">
                {summary.totals.cleanVisits7d.toLocaleString("en-US")}
              </p>
            </div>
            <div className="rounded-xl border border-rose-500/20 bg-rose-500/[0.04] p-4">
              <p className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-300">
                <ShieldAlert className="size-3.5 text-rose-400" aria-hidden="true" />
                {lang === "ar" ? "ضوضاء وهجمات معزولة (7 أيام)" : "Blocked Noise (7d)"}
              </p>
              <p className="mt-1.5 flex items-baseline gap-2 text-2xl font-bold tabular-nums text-rose-300">
                <span dir="ltr">{summary.totals.noiseVisits7d.toLocaleString("en-US")}</span>
                <span className="text-xs font-normal text-zinc-400">
                  · {summary.totals.contacts} {lang === "ar" ? "رسالة" : "leads"}
                </span>
              </p>
            </div>
          </div>
        )}
      </header>

      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)] lg:gap-10">
        {/* Start column: Get started & templates */}
        <section className="space-y-6">
          <div className="space-y-3">
            <h2 className="text-sm font-medium text-zinc-300">{labels.getStarted}</h2>
            {canCreateProject ? (
              <button
                type="button"
                onClick={() => openCreateModal()}
                className="flex w-full items-center gap-4 rounded-xl border border-emerald-500/25 bg-[#17191A] px-5 py-5 text-start transition-colors duration-150 hover:border-emerald-400/50 hover:bg-[#1C2120]"
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-emerald-400/30 bg-emerald-500/15 text-emerald-400">
                  <Layers className="size-5" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-medium text-white">{labels.createCardTitle}</span>
                  <span className="mt-1 block text-xs leading-relaxed text-zinc-400">{labels.createCardSubtitle}</span>
                </span>
              </button>
            ) : (
              <div className="flex items-center gap-4 rounded-xl border border-white/[0.08] bg-[#1B1B1B] p-5 text-start">
                <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-white/[0.04] text-zinc-400">
                  <FolderGit2 className="size-5" aria-hidden="true" />
                </span>
                <p className="text-sm text-zinc-300">{labels.noCreateHint}</p>
              </div>
            )}
          </div>

          <div className="space-y-3">
            <h2 className="text-sm font-medium text-zinc-300">{labels.quickStart}</h2>
            <div className="space-y-3">
              {canCreateProject && (
                <button
                  type="button"
                  onClick={() =>
                    openCreateModal({
                      name: lang === "ar" ? "متجر إلكتروني" : "Storefront API",
                      slug: `storefront-${Math.random().toString(36).slice(2, 6)}`,
                      description:
                        lang === "ar"
                          ? "كتالوج المنتجات والطلبات مع واجهات REST ومخطط PostgreSQL معزول"
                          : "Products & orders workspace with auto-generated REST APIs and an isolated PostgreSQL schema",
                      dbType: "postgresql",
                    })
                  }
                  className="flex w-full items-center gap-4 rounded-xl border border-white/[0.08] bg-[#16171A] px-5 py-4 text-start transition-colors duration-150 hover:border-sky-400/35 hover:bg-[#1B1D22]"
                >
                  <span className="grid size-9 shrink-0 place-items-center rounded-full border border-sky-400/30 bg-sky-500/10 text-sky-400">
                    <Compass className="size-5" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-white">{labels.templateEcommerceTitle}</span>
                    <span className="mt-1 block text-xs leading-relaxed text-zinc-400">
                      {labels.templateEcommerceDesc}
                    </span>
                  </span>
                </button>
              )}

              {currentUser?.role === "SUPER_ADMIN" && onOpenPlatformTab && (
                <button
                  type="button"
                  onClick={() => onOpenPlatformTab("system")}
                  className="flex w-full items-center gap-4 rounded-xl border border-emerald-500/25 bg-[#151515] px-5 py-4 text-start transition-colors duration-150 hover:border-emerald-400/50 hover:bg-[#1D1D1D]"
                >
                  <span className="grid size-9 shrink-0 place-items-center rounded-full border border-emerald-500/35 bg-emerald-500/10 text-emerald-400">
                    <Activity className="size-5" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-white">{labels.systemMonitorTitle}</span>
                    <span className="mt-1 block text-xs leading-relaxed text-zinc-400">{labels.systemMonitorDesc}</span>
                  </span>
                </button>
              )}

              {canOpenAdmin && onOpenPlatformTab && (
                <button
                  type="button"
                  onClick={() => onOpenPlatformTab(adminTab)}
                  className="flex w-full items-center gap-4 rounded-xl border border-white/[0.08] bg-[#16171A] px-5 py-4 text-start transition-colors duration-150 hover:border-emerald-400/35 hover:bg-[#1B1F1E]"
                >
                  <span className="grid size-9 shrink-0 place-items-center rounded-full border border-emerald-400/30 bg-emerald-500/10 text-emerald-400">
                    <Shield className="size-5" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-white">{labels.platformAdminTitle}</span>
                    <span className="mt-1 block text-xs leading-relaxed text-zinc-400">{labels.platformAdminDesc}</span>
                  </span>
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Right column: Search & Project list card (Firebase Console style) */}
        <section className="min-w-0 space-y-2.5">
          <label className="relative block">
            <span className="sr-only">{labels.search}</span>
            <Search className="pointer-events-none absolute start-2.5 top-3 size-4 text-zinc-400" aria-hidden="true" />
            <input
              type="search"
              name="project-search"
              autoComplete="off"
              placeholder={labels.search}
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(0);
              }}
              className="min-h-10 w-full rounded-lg border border-transparent bg-transparent py-2 pe-3 ps-9 text-sm text-white placeholder:text-zinc-400 transition-colors focus:border-white/[0.12] focus:bg-[#181818] focus:outline-none"
            />
          </label>

          <div className="rounded-2xl border border-white/[0.08] bg-[#1B1B1B] p-4 shadow-2xl">
            <div className="mb-3.5 flex items-center justify-between gap-2">
              <select
                aria-label={labels.filterAll}
                value={statusFilter}
                onChange={(event) => {
                  setStatusFilter(event.target.value as "all" | "active" | "paused" | "archived");
                  setPage(0);
                }}
                className="min-h-8 rounded-full border border-white/[0.1] bg-[#262626] px-3.5 text-xs font-medium text-zinc-200 transition-colors hover:border-white/20"
              >
                <option value="all">{labels.filterAll}</option>
                <option value="active">{labels.filterActive}</option>
                <option value="paused">{labels.filterPaused}</option>
                <option value="archived">{lang === "ar" ? "المؤرشفة" : "Archived"}</option>
              </select>
              <span className="text-xs tabular-nums text-zinc-400">
                {visibleProjects.length} {lang === "ar" ? "مشروع" : "projects"}
              </span>
            </div>

            {projectsError && (
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-200">
                <p role="alert">{projectsError}</p>
                <button
                  type="button"
                  onClick={onRefresh}
                  className="min-h-9 rounded-lg px-3 font-semibold hover:bg-rose-500/10"
                >
                  {labels.retry}
                </button>
              </div>
            )}

            {projectsLoading && projects.length === 0 ? (
              <ShimmerProjectRows count={4} label={labels.loading} />
            ) : pageItems.length > 0 ? (
              <ul className="space-y-2">
                {pageItems.map((project) => {
                  const starred = favorites.includes(project.id);
                  const metric = summary?.byProject[project.id];
                  const hasSpark = Boolean(metric?.sparkline7d.some((v) => v > 0));
                  return (
                    <li key={project.id}>
                      <div className="group flex items-center gap-3 rounded-xl border border-white/[0.06] bg-[#141414] px-4 py-3 transition-colors duration-150 hover:border-emerald-500/35 hover:bg-[#1E1E1E]">
                        <button
                          type="button"
                          onClick={() => onSelectProject(project)}
                          className="flex min-w-0 flex-1 items-center gap-3.5 text-start"
                        >
                          <span
                            className={`grid size-9 shrink-0 place-items-center rounded-lg border text-xs font-bold uppercase transition-colors ${
                              project.environment === "production"
                                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300 group-hover:bg-emerald-500/20"
                                : "border-white/[0.08] bg-white/[0.04] text-zinc-300 group-hover:border-emerald-500/30 group-hover:text-emerald-300"
                            }`}
                          >
                            {project.name.trim().slice(0, 2)}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-2">
                              <span
                                className="block truncate text-sm font-semibold text-white group-hover:text-emerald-300"
                                dir="auto"
                              >
                                {project.name}
                              </span>
                              <span
                                className={`hidden rounded-full px-2 py-0.5 font-mono text-[9px] font-semibold uppercase sm:inline ${
                                  project.environment === "production"
                                    ? "border border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                                    : "bg-white/[0.06] text-zinc-400"
                                }`}
                              >
                                {project.environment ?? "dev"}
                              </span>
                            </span>
                            <span className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
                              <span className="truncate font-mono" dir="ltr">
                                {project.slug}
                              </span>
                              {metric && (
                                <>
                                  <span className="inline-flex items-center gap-1 tabular-nums">
                                    <Table2 className="size-3 text-sky-400/80" aria-hidden="true" />
                                    {metric.tablesCount}
                                  </span>
                                  <span className="tabular-nums text-zinc-300">
                                    {metric.recordsCount.toLocaleString("en-US")} {lang === "ar" ? "سجل" : "rows"}
                                  </span>
                                  {metric.cleanVisits7d > 0 && (
                                    <span className="tabular-nums text-emerald-300">
                                      {metric.cleanVisits7d.toLocaleString("en-US")} {lang === "ar" ? "زيارة" : "hits"}
                                    </span>
                                  )}
                                </>
                              )}
                            </span>
                          </span>
                          {hasSpark && metric && (
                            <span className="hidden w-20 shrink-0 sm:block">
                              <Sparkline values={metric.sparkline7d} height={24} color="#3ECF8E" />
                            </span>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleFavorite(project.id)}
                          aria-label={`${starred ? labels.starRemove : labels.starAdd} ${project.name}`}
                          aria-pressed={starred}
                          className="grid size-9 shrink-0 place-items-center rounded-lg text-zinc-400 transition-colors hover:bg-white/[0.06] hover:text-amber-400"
                        >
                          <Star
                            className={`size-4 ${starred ? "fill-amber-400 text-amber-400" : ""}`}
                            aria-hidden="true"
                          />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              !projectsError && (
                <p
                  role="status"
                  className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-white/[0.1] bg-[#141414] p-8 text-center text-sm text-zinc-400"
                >
                  <FolderGit2 className="h-7 w-7 text-zinc-500" aria-hidden="true" />
                  {query ? labels.noMatches : labels.noProjects}
                </p>
              )
            )}

            {visibleProjects.length > 0 && (
              <div className="mt-4 flex items-center justify-end gap-4 pt-1 text-xs tabular-nums text-zinc-400">
                <span>
                  {pageStart + 1} – {Math.min(pageStart + PAGE_SIZE, visibleProjects.length)} {labels.of}{" "}
                  {visibleProjects.length}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label={labels.previousPage}
                    disabled={safePage === 0}
                    onClick={() => setPage((p) => Math.max(0, p - 1))}
                    className="grid size-8 place-items-center rounded-lg text-zinc-300 transition-colors hover:bg-white/[0.06] disabled:opacity-35"
                  >
                    <PrevIcon className="size-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label={labels.nextPage}
                    disabled={safePage >= totalPages - 1}
                    onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                    className="grid size-8 place-items-center rounded-lg text-zinc-300 transition-colors hover:bg-white/[0.06] disabled:opacity-35"
                  >
                    <NextIcon className="size-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>

      {showCreateModal && canCreateProject && (
        <Modal
          title={t.createProject}
          closeLabel={labels.close}
          onClose={() => {
            if (!saving) setShowCreateModal(false);
          }}
        >
          <form onSubmit={handleCreate}>
            <fieldset disabled={saving} className="min-w-0 space-y-4">
              <div>
                <label htmlFor={`${formId}-name`} className="text-sm font-medium text-slate-200">
                  {t.projectName}
                </label>
                <input
                  id={`${formId}-name`}
                  type="text"
                  required
                  dir="auto"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  className={controlClass}
                />
              </div>

              <div>
                <label htmlFor={`${formId}-slug`} className="text-sm font-medium text-slate-200">
                  {t.projectSlug}
                </label>
                <input
                  id={`${formId}-slug`}
                  type="text"
                  dir="ltr"
                  autoCapitalize="none"
                  spellCheck={false}
                  required
                  pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
                  aria-describedby={`${formId}-slug-help`}
                  value={slug}
                  onChange={(event) => setSlugOverride(event.target.value)}
                  className={`${controlClass} font-mono`}
                />
                <p id={`${formId}-slug-help`} className="mt-1 text-xs text-zinc-400">
                  {labels.slugHelp}
                </p>
              </div>

              <div>
                <label htmlFor={`${formId}-engine`} className="text-sm font-medium text-slate-200">
                  {labels.engine}
                </label>
                <select
                  id={`${formId}-engine`}
                  value={dbType}
                  onChange={(event) => setDbType(event.target.value)}
                  aria-describedby={`${formId}-engine-help`}
                  className={controlClass}
                >
                  {engines.map(({ value, label }) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
                <p id={`${formId}-engine-help`} className="mt-1 text-xs text-zinc-400">
                  {labels.engineHelp}
                </p>
              </div>

              <div>
                {store && (
                  <section className="mb-4 space-y-2 rounded-lg border border-emerald-500/30 p-3 text-sm text-slate-200">
                    <strong>{lang === "ar" ? "معاينة جداول المتجر" : "Store table preview"}</strong>
                    <p dir="ltr">products · title, price, stock</p>
                    <p dir="ltr">orders · product_id → products.id, quantity, status</p>
                    <p>{lang === "ar" ? "القراءة العامة مغلقة افتراضيًا." : "Public reads are disabled by default."}</p>
                    <label className="flex items-center gap-2">
                      <input type="checkbox" checked={samples} onChange={(e) => setSamples(e.target.checked)} />
                      {lang === "ar" ? "إضافة منتج وطلب تجريبيين" : "Include a sample product and order"}
                    </label>
                  </section>
                )}
                <label htmlFor={`${formId}-description`} className="text-sm font-medium text-slate-200">
                  {t.projectDescription}
                </label>
                <textarea
                  id={`${formId}-description`}
                  rows={2}
                  dir="auto"
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  className={controlClass}
                />
              </div>

              {error && (
                <p
                  role="alert"
                  className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-200 [overflow-wrap:anywhere]"
                >
                  {error}
                </p>
              )}
              <div className="flex flex-wrap justify-end gap-2 border-t border-white/[0.08] pt-4">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="min-h-11 rounded-lg px-4 text-sm font-semibold text-zinc-300 hover:bg-white/[0.06]"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  className="min-h-11 rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
                >
                  {saving ? labels.saving : t.create}
                </button>
              </div>
            </fieldset>
          </form>
        </Modal>
      )}
    </div>
  );
}

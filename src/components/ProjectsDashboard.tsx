"use client";

import { useId, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, Database, FolderGit2, Plus, Search } from "lucide-react";
import { Modal } from "@/components/Modal";
import { type Language, translations } from "@/lib/i18n";
import type { Project } from "@/types";

interface Props {
  lang: Language;
  projects: Project[];
  onSelectProject: (project: Project) => void;
  onRefresh: () => void;
  projectsLoading: boolean;
  projectsError?: string | null;
  canCreateProject: boolean;
}

const copy = {
  ar: {
    overview: "تصفّح مشاريعك وافتح جداول كل مشروع وبياناته.",
    search: "البحث في المشاريع",
    noMatches: "لا توجد مشاريع تطابق البحث.",
    noProjects: "لا توجد مشاريع حتى الآن.",
    loading: "جارٍ تحميل المشاريع…",
    retry: "إعادة المحاولة",
    saving: "جارٍ إنشاء المشروع…",
    createError: "تعذّر إنشاء المشروع.",
    duplicateSlug: "هذا المعرّف مستخدم في مشروع آخر.",
    engine: "محرك قاعدة البيانات المطلوب",
    engineHelp: "يُسجَّل الاختيار في بيانات المشروع. تبقى الجداول الحالية مخزّنة في قاعدة ProjectOS.",
    slugHelp: "استخدم أحرفًا إنجليزية صغيرة أو أرقامًا تفصل بينها شرطات عند الحاجة.",
    close: "إغلاق",
    archived: "مؤرشف",
    statusUnknown: "غير محدد",
  },
  en: {
    overview: "Browse your projects and open their tables and records.",
    search: "Search projects",
    noMatches: "No projects match your search.",
    noProjects: "No projects yet.",
    loading: "Loading projects…",
    retry: "Retry",
    saving: "Creating project…",
    createError: "Could not create the project.",
    duplicateSlug: "This identifier is already in use.",
    engine: "Requested database engine",
    engineHelp: "This choice is saved in the project catalog. Current tables are stored in the ProjectOS database.",
    slugHelp: "Use lowercase English letters or digits, with hyphens between words.",
    close: "Close",
    archived: "Archived",
    statusUnknown: "Unknown",
  },
};

const engines = [
  { value: "postgresql", label: "PostgreSQL" },
  { value: "mysql", label: "MySQL" },
  { value: "sqlite", label: "SQLite" },
];

const controlClass = "mt-1 w-full rounded-xl border border-cyber-border bg-cyber-card px-3.5 py-2.5 text-base text-white sm:text-sm";

function toSlug(value: string) {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export function ProjectsDashboard({
  lang,
  projects,
  onSelectProject,
  onRefresh,
  projectsLoading,
  projectsError,
  canCreateProject,
}: Props) {
  const t = translations[lang];
  const labels = copy[lang];
  const formId = useId();
  const [search, setSearch] = useState("");
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [name, setName] = useState("");
  const [slugOverride, setSlugOverride] = useState<string | null>(null);
  const [description, setDescription] = useState("");
  const [dbType, setDbType] = useState("sqlite");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ArrowIcon = lang === "ar" ? ArrowLeft : ArrowRight;
  const slug = slugOverride ?? toSlug(name);
  const query = search.trim().toLocaleLowerCase(lang);
  const visibleProjects = query
    ? projects.filter(({ name, slug, description }) =>
        [name, slug, description].some((value) => value?.toLocaleLowerCase(lang).includes(query))
      )
    : projects;

  const statuses: Record<string, { label: string; className: string }> = {
    active: { label: t.active, className: "text-emerald-300" },
    paused: { label: t.paused, className: "text-amber-300" },
    inactive: { label: t.inactive, className: "text-slate-400" },
    archived: { label: labels.archived, className: "text-slate-400" },
  };

  const openCreateModal = () => {
    setError(null);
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
        body: JSON.stringify({ name: name.trim(), slug, description: description.trim(), dbType }),
      });
      if (!response.ok) {
        if (response.status === 401) setError(t.loginRequired);
        else if (response.status === 403) setError(t.permissionDenied);
        else if (response.status === 409) setError(labels.duplicateSlug);
        else setError(labels.createError);
        return;
      }

      setName("");
      setSlugOverride(null);
      setDescription("");
      setSearch("");
      setShowCreateModal(false);
      onRefresh();
    } catch {
      setError(labels.createError);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-w-0 space-y-5 sm:space-y-6">
      <header className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">{t.projects}</h1>
          <p className="mt-1 text-sm text-slate-400">{labels.overview}</p>
        </div>
        {canCreateProject && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-sky-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-sky-600"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t.createProject}
          </button>
        )}
      </header>

      {projects.length > 0 && (
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {[
            { label: t.projects, value: projects.length },
            { label: lang === "ar" ? "المشاريع النشطة" : "Active projects", value: projects.filter((project) => project.status === "active").length },
            { label: lang === "ar" ? "إجمالي الجداول" : "Total tables", value: projects.reduce((total, project) => total + (project.tables?.length ?? 0), 0) },
          ].map(({ label, value }) => (
            <div key={label} className="flex items-center justify-between gap-3 rounded-xl border border-cyber-border bg-cyber-card/60 px-4 py-3 sm:block">
              <dt className="text-sm text-slate-300">{label}</dt>
              <dd className="text-2xl font-semibold tabular-nums text-white sm:mt-1">{value}</dd>
            </div>
          ))}
        </dl>
      )}

      {projects.length > 0 && (
        <label className="relative block w-full max-w-sm">
          <span className="sr-only">{labels.search}</span>
          <Search className="pointer-events-none absolute start-3 top-3.5 h-4 w-4 text-slate-400" aria-hidden="true" />
          <input
            type="search"
            placeholder={labels.search}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="min-h-11 w-full rounded-xl border border-cyber-border bg-cyber-dark py-2 pe-3 ps-9 text-base text-white placeholder:text-slate-400 sm:text-sm"
          />
        </label>
      )}

      {projectsError && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2 text-sm text-rose-200">
          <p role="alert">{projectsError}</p>
          <button type="button" onClick={onRefresh} className="min-h-11 rounded-lg px-3 font-semibold hover:bg-rose-500/10">
            {labels.retry}
          </button>
        </div>
      )}

      {projectsLoading && projects.length === 0 ? (
        <p role="status" className="rounded-xl border border-cyber-border bg-cyber-dark p-5 text-sm text-slate-300">{labels.loading}</p>
      ) : visibleProjects.length > 0 ? (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {visibleProjects.map((project) => {
            const status = statuses[project.status];
            return (
              <li key={project.id} className="flex min-w-0 flex-col rounded-xl border border-cyber-border bg-cyber-card/50 p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex min-w-0 items-center gap-1.5 rounded-md bg-cyber-dark px-2 py-1 text-xs text-slate-300" dir="ltr">
                    <Database className="h-3.5 w-3.5 shrink-0 text-cyber-glow" aria-hidden="true" />
                    <span className="[overflow-wrap:anywhere]">{engines.find(({ value }) => value === project.dbType)?.label || project.dbType}</span>
                  </span>
                  <span className={`inline-flex items-center gap-1.5 text-xs ${status?.className || "text-slate-400"}`}>
                    <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
                    {status?.label || labels.statusUnknown}
                  </span>
                </div>

                <h2 className="mt-4 text-lg font-semibold text-white [overflow-wrap:anywhere]" dir="auto">{project.name}</h2>
                <p className="mt-1 text-start font-mono text-xs text-sky-300 [overflow-wrap:anywhere]"><bdi>{project.slug}</bdi></p>
                {project.description && (
                  <p className="mt-2 line-clamp-3 text-sm text-slate-400 [overflow-wrap:anywhere]" dir="auto">{project.description}</p>
                )}

                <div className="mt-auto pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-cyber-border/70 pt-3">
                    <span className="text-xs text-slate-400">
                      {t.tablesCount} <strong className="ps-1 text-slate-100">{project.tables?.length ?? 0}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => onSelectProject(project)}
                      aria-label={`${t.openProject} ${project.name}`}
                      className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-cyber-dark px-3 text-xs font-semibold text-slate-200 transition-colors hover:bg-sky-700 hover:text-white"
                    >
                      {t.openProject}
                      <ArrowIcon className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      ) : !projectsError && (
        <p role="status" className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-cyber-border bg-cyber-dark/40 p-8 text-center text-sm text-slate-300">
          <FolderGit2 className="h-8 w-8 text-slate-400" aria-hidden="true" />
          {query ? labels.noMatches : labels.noProjects}
        </p>
      )}

      {showCreateModal && canCreateProject && (
        <Modal title={t.createProject} closeLabel={labels.close} onClose={() => { if (!saving) setShowCreateModal(false); }}>
          <form onSubmit={handleCreate}>
            <fieldset disabled={saving} className="min-w-0 space-y-4">
              <div>
                <label htmlFor={`${formId}-name`} className="text-sm font-medium text-slate-200">{t.projectName}</label>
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
                <label htmlFor={`${formId}-slug`} className="text-sm font-medium text-slate-200">{t.projectSlug}</label>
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
                <p id={`${formId}-slug-help`} className="mt-1 text-xs text-slate-400">{labels.slugHelp}</p>
              </div>

              <div>
                <label htmlFor={`${formId}-engine`} className="text-sm font-medium text-slate-200">{labels.engine}</label>
                <select
                  id={`${formId}-engine`}
                  value={dbType}
                  onChange={(event) => setDbType(event.target.value)}
                  aria-describedby={`${formId}-engine-help`}
                  className={controlClass}
                >
                  {engines.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
                </select>
                <p id={`${formId}-engine-help`} className="mt-1 text-xs text-slate-400">{labels.engineHelp}</p>
              </div>

              <div>
                <label htmlFor={`${formId}-description`} className="text-sm font-medium text-slate-200">{t.projectDescription}</label>
                <textarea
                  id={`${formId}-description`}
                  rows={2}
                  dir="auto"
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  className={controlClass}
                />
              </div>

              {error && <p role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-200 [overflow-wrap:anywhere]">{error}</p>}
              <div className="flex flex-wrap justify-end gap-2 border-t border-cyber-border pt-4">
                <button type="button" onClick={() => setShowCreateModal(false)} className="min-h-11 rounded-lg px-4 text-sm font-semibold text-slate-300 hover:bg-cyber-card">{t.cancel}</button>
                <button type="submit" className="min-h-11 rounded-lg bg-sky-700 px-4 text-sm font-semibold text-white hover:bg-sky-600 disabled:opacity-60">{saving ? labels.saving : t.create}</button>
              </div>
            </fieldset>
          </form>
        </Modal>
      )}
    </div>
  );
}

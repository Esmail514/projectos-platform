"use client";

import React, { useState, useMemo, useEffect } from "react";
import { Language, translations } from "@/lib/i18n";
import { Project, User } from "@/types";
import { authHeaders } from "@/lib/client-auth";
import {
  Plus,
  Database,
  Layers,
  Activity,
  ArrowRight,
  ArrowLeft,
  Lock,
  Search,
  Check,
  Copy,
  Trash2,
  Play,
  Pause,
  Table2,
  Globe,
  X,
  MoreVertical,
  FolderGit2,
  ShieldAlert,
} from "lucide-react";

interface Props {
  lang: Language;
  projects: Project[];
  onSelectProject: (p: Project) => void;
  onRefresh: () => void;
  currentUser?: User | null;
}

export function ProjectsDashboard({
  lang,
  projects,
  onSelectProject,
  onRefresh,
  currentUser,
}: Props) {
  const t = translations[lang];
  const isRtl = lang === "ar";
  const ArrowIcon = isRtl ? ArrowLeft : ArrowRight;

  // Search & Filter States
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedEngineFilter, setSelectedEngineFilter] = useState<string>("all");
  const [selectedStatusFilter, setSelectedStatusFilter] = useState<string>("all");

  // Modal State
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [description, setDescription] = useState("");
  const [dbType, setDbType] = useState<"postgresql" | "sqlite" | "mysql">("postgresql");
  const [initialStatus, setInitialStatus] = useState<"active" | "paused">("active");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Card Action State
  const [activeMenuProjectId, setActiveMenuProjectId] = useState<string | null>(null);
  const [copiedProjectId, setCopiedProjectId] = useState<string | null>(null);
  const [statusUpdatingId, setStatusUpdatingId] = useState<string | null>(null);
  const [projectToDelete, setProjectToDelete] = useState<Project | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Permission Checks
  const canCreate = !currentUser || currentUser.permissions?.create_project !== false;
  const canDelete = !currentUser || currentUser.permissions?.delete_project !== false;

  // Close open card menu when clicking outside
  useEffect(() => {
    if (!activeMenuProjectId) return;
    const handleOutsideClick = () => setActiveMenuProjectId(null);
    window.addEventListener("click", handleOutsideClick);
    return () => window.removeEventListener("click", handleOutsideClick);
  }, [activeMenuProjectId]);

  // Global Escape key dismissal for open menu and modals
  useEffect(() => {
    if (!activeMenuProjectId && !showCreateModal && !projectToDelete) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (projectToDelete && !isDeleting) setProjectToDelete(null);
      else if (showCreateModal && !isSubmitting) setShowCreateModal(false);
      else if (activeMenuProjectId) setActiveMenuProjectId(null);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activeMenuProjectId, showCreateModal, projectToDelete, isSubmitting, isDeleting]);

  // Filtered Projects
  const filteredProjects = useMemo(() => {
    return projects.filter((p) => {
      const matchesSearch =
        searchQuery.trim() === "" ||
        p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        p.slug.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (p.description && p.description.toLowerCase().includes(searchQuery.toLowerCase()));

      const matchesEngine =
        selectedEngineFilter === "all" ||
        p.dbType.toLowerCase() === selectedEngineFilter.toLowerCase();

      const matchesStatus =
        selectedStatusFilter === "all" ||
        (p.status || "active").toLowerCase() === selectedStatusFilter.toLowerCase();

      return matchesSearch && matchesEngine && matchesStatus;
    });
  }, [projects, searchQuery, selectedEngineFilter, selectedStatusFilter]);

  // Overall Stats
  const totalTables = useMemo(
    () => projects.reduce((acc, p) => acc + (p.tables?.length || 0), 0),
    [projects]
  );
  const totalEndpoints = useMemo(
    () =>
      projects.reduce(
        (acc, p) => acc + (p.tables?.length ? p.tables.length * 4 + 1 : 0),
        0
      ),
    [projects]
  );

  // Handle Create Project
  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canCreate) return;
    setIsSubmitting(true);
    setCreateError(null);

    const generatedSlug = slug.trim() || name.toLowerCase().replace(/[^a-z0-9-]/g, "-");

    try {
      const res = await fetch("/api/v1/projects", {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          name: name.trim(),
          slug: generatedSlug,
          description: description.trim(),
          dbType,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to create project");
      }

      // If status should be paused initially
      if (initialStatus === "paused" && data.project?.id) {
        await fetch(`/api/v1/projects/${data.project.id}`, {
          method: "PATCH",
          headers: authHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify({ status: "paused" }),
        });
      }

      // Reset Form
      setName("");
      setSlug("");
      setDescription("");
      setDbType("postgresql");
      setInitialStatus("active");
      setShowCreateModal(false);
      onRefresh();
    } catch (err: any) {
      setCreateError(err.message || "An unexpected error occurred.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle Toggle Status (Active <-> Paused)
  const handleToggleStatus = async (p: Project, e: React.MouseEvent) => {
    e.stopPropagation();
    const newStatus = (p.status || "active") === "active" ? "paused" : "active";
    setStatusUpdatingId(p.id);
    setActiveMenuProjectId(null);
    try {
      const res = await fetch(`/api/v1/projects/${p.id}`, {
        method: "PATCH",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ status: newStatus }),
      });
      if (res.ok) {
        onRefresh();
      }
    } finally {
      setStatusUpdatingId(null);
    }
  };

  // Handle Delete Project
  const handleDeleteConfirm = async () => {
    if (!projectToDelete || !canDelete) return;
    setIsDeleting(true);
    try {
      const res = await fetch(`/api/v1/projects/${projectToDelete.id}`, {
        method: "DELETE",
        headers: authHeaders(),
      });
      if (res.ok) {
        setProjectToDelete(null);
        onRefresh();
      }
    } finally {
      setIsDeleting(false);
    }
  };

  // Copy Project Identifier
  const handleCopyId = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    navigator.clipboard.writeText(id);
    setCopiedProjectId(id);
    setTimeout(() => setCopiedProjectId(null), 2000);
  };

  // Database Engine Badge Renderer
  const renderEngineBadge = (type: string) => {
    const normalized = (type || "postgresql").toLowerCase();
    switch (normalized) {
      case "postgresql":
      case "postgres":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-cyan-500/10 text-cyan-300 border border-cyan-500/25 shadow-[inset_0_1px_0_0_rgba(34,211,238,0.12)]">
            <Database className="h-3 w-3 text-cyan-400" />
            <span>PostgreSQL</span>
          </span>
        );
      case "sqlite":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-500/10 text-amber-300 border border-amber-500/25 shadow-[inset_0_1px_0_0_rgba(245,158,11,0.12)]">
            <Layers className="h-3 w-3 text-amber-400" />
            <span>SQLite</span>
          </span>
        );
      case "mysql":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-orange-500/10 text-orange-300 border border-orange-500/25 shadow-[inset_0_1px_0_0_rgba(249,115,22,0.12)]">
            <Activity className="h-3 w-3 text-orange-400" />
            <span>MySQL</span>
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-violet-500/10 text-violet-300 border border-violet-500/25 shadow-sm">
            <Database className="h-3 w-3 text-violet-400" />
            <span>{type.toUpperCase()}</span>
          </span>
        );
    }
  };

  // Status Indicator Badge Renderer
  const renderStatusBadge = (status: string, isUpdating?: boolean) => {
    const isPaused = status === "paused";
    if (isUpdating) {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium glass-pill text-slate-300 animate-pulse">
          <span className="h-1.5 w-1.5 rounded-full bg-slate-400"></span>
          <span>...</span>
        </span>
      );
    }
    if (isPaused) {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-amber-500/10 text-amber-400 border border-amber-500/25">
          <span className="h-1.5 w-1.5 rounded-full bg-amber-400"></span>
          <span>{t.paused}</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/25">
        <span className="relative flex h-2 w-2">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
          <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
        </span>
        <span>{t.active}</span>
      </span>
    );
  };

  return (
    <div dir={isRtl ? "rtl" : "ltr"} className="space-y-6">
      {/* Glassmorphic Workspace Header Banner */}
      <div className="rounded-3xl glass-card border-gradient p-6 relative overflow-hidden">
        {/* Top prism hairline & refraction orbs */}
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-[2px] opacity-95"
          style={{
            background:
              "linear-gradient(90deg, rgba(99,102,241,0.2) 0%, rgba(99,102,241,0.9) 30%, rgba(34,211,238,0.9) 55%, rgba(139,92,246,0.9) 80%, rgba(99,102,241,0.2) 100%)",
          }}
        />
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(rgba(255,255,255,0.06)_1px,transparent_1px)] [background-size:20px_20px] [mask-image:linear-gradient(to_bottom,#000_20%,transparent_100%)] opacity-45" />
        <div className="absolute -top-24 -end-20 w-96 h-96 bg-indigo-500/[0.16] rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 start-1/3 w-72 h-72 bg-cyan-400/[0.12] rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500/30 via-violet-500/20 to-cyan-500/25 border border-white/[0.22] text-cyan-200 shadow-[0_0_24px_-4px_rgba(99,102,241,0.5),inset_0_1px_0_0_rgba(255,255,255,0.2)]">
                <Database className="h-5 w-5" />
              </div>
              <h1 className="text-2xl font-extrabold text-white tracking-tight">{t.projects}</h1>
              <span className="rounded-full glass-well border border-cyan-300/30 px-3 py-0.5 text-xs font-mono font-bold text-cyan-200 tabular-nums">
                {projects.length} {isRtl ? "مشاريع" : "workspaces"}
              </span>
            </div>
            <p className="text-sm text-slate-300 max-w-2xl leading-relaxed">
              {t.projectWorkspaceDesc || t.appSubtitle}
            </p>
          </div>

          {/* Create Button or Permission Notification */}
          <div className="flex items-center gap-3">
            {canCreate ? (
              <button
                type="button"
                onClick={() => setShowCreateModal(true)}
                className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 hover:from-indigo-400 hover:to-violet-500 px-5 py-2.5 text-sm font-semibold text-white border border-white/25 shadow-[0_8px_26px_-4px_rgba(99,102,241,0.6),inset_0_1px_0_0_rgba(255,255,255,0.24)] transition-all duration-150 transform hover:-translate-y-0.5"
              >
                <Plus className="h-4 w-4" />
                <span>{t.createProject}</span>
              </button>
            ) : (
              <div className="flex items-center gap-2 rounded-xl border border-amber-400/35 bg-amber-500/15 backdrop-blur-md px-4 py-2.5 text-xs text-amber-200">
                <Lock className="h-4 w-4 text-amber-300" />
                <span>{t.permissionDenied || "Permission Required (create_project)"}</span>
              </div>
            )}
          </div>
        </div>

        {/* Workspace Quick Metrics Pills */}
        <div className="relative mt-6 pt-5 border-t border-white/[0.12] grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl glass-well">
            <FolderGit2 className="h-4 w-4 text-indigo-300 shrink-0" />
            <div>
              <div className="text-xs text-slate-300">{t.projects}</div>
              <div className="text-base font-bold font-mono tabular-nums text-white">{projects.length}</div>
            </div>
          </div>
          <div className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl glass-well">
            <Table2 className="h-4 w-4 text-cyan-300 shrink-0" />
            <div>
              <div className="text-xs text-slate-300">{t.tablesCount}</div>
              <div className="text-base font-bold font-mono tabular-nums text-white">{totalTables}</div>
            </div>
          </div>
          <div className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl glass-well">
            <Globe className="h-4 w-4 text-violet-300 shrink-0" />
            <div>
              <div className="text-xs text-slate-300">{t.endpointsCount}</div>
              <div className="text-base font-bold font-mono tabular-nums text-white">{totalEndpoints}</div>
            </div>
          </div>
          <div className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl glass-well">
            <span className="relative flex h-2.5 w-2.5 shrink-0">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-400"></span>
            </span>
            <div>
              <div className="text-xs text-slate-300">{t.status}</div>
              <div className="text-base font-bold font-mono tabular-nums text-emerald-300">
                {projects.filter((p) => (p.status || "active") === "active").length} {t.active}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Control Bar: Frosted Search & Filters */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        {/* Search Input */}
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute top-1/2 -translate-y-1/2 start-3.5 h-4 w-4 text-slate-300" />
          <input
            type="text"
            aria-label={t.searchProjects || "Search projects"}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t.searchProjects || "Search projects by name or slug..."}
            className="w-full rounded-xl glass-well py-2.5 ps-10 pe-10 text-sm text-white placeholder-slate-400 focus:border-cyan-400/70 focus:ring-2 focus:ring-cyan-400/20 focus:outline-none transition-all"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label="Clear search"
              className="absolute top-1/2 -translate-y-1/2 end-3 text-slate-300 hover:text-white transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Filter Pills */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Database Engine Filter */}
          <div className="inline-flex rounded-xl glass-well p-1">
            <button
              type="button"
              onClick={() => setSelectedEngineFilter("all")}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                selectedEngineFilter === "all"
                  ? "bg-indigo-500 text-white shadow-[0_0_16px_-2px_rgba(99,102,241,0.6)]"
                  : "text-slate-300 hover:text-white hover:bg-white/[0.08]"
              }`}
            >
              {t.allEngines || "All"}
            </button>
            <button
              type="button"
              onClick={() => setSelectedEngineFilter("postgresql")}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-all border ${
                selectedEngineFilter === "postgresql"
                  ? "bg-cyan-500/20 text-cyan-200 border-cyan-400/40"
                  : "border-transparent text-slate-300 hover:text-white hover:bg-white/[0.08]"
              }`}
            >
              PostgreSQL
            </button>
            <button
              type="button"
              onClick={() => setSelectedEngineFilter("sqlite")}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-all border ${
                selectedEngineFilter === "sqlite"
                  ? "bg-amber-500/20 text-amber-200 border-amber-400/40"
                  : "border-transparent text-slate-300 hover:text-white hover:bg-white/[0.08]"
              }`}
            >
              SQLite
            </button>
            <button
              type="button"
              onClick={() => setSelectedEngineFilter("mysql")}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-all border ${
                selectedEngineFilter === "mysql"
                  ? "bg-orange-500/20 text-orange-200 border-orange-400/40"
                  : "border-transparent text-slate-300 hover:text-white hover:bg-white/[0.08]"
              }`}
            >
              MySQL
            </button>
          </div>

          {/* Status Filter */}
          <div className="inline-flex rounded-xl glass-well p-1">
            <button
              type="button"
              onClick={() => setSelectedStatusFilter("all")}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-all border ${
                selectedStatusFilter === "all"
                  ? "bg-white/[0.14] text-white border-white/25"
                  : "border-transparent text-slate-300 hover:text-white hover:bg-white/[0.08]"
              }`}
            >
              {t.allStatuses || "All"}
            </button>
            <button
              type="button"
              onClick={() => setSelectedStatusFilter("active")}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-all border ${
                selectedStatusFilter === "active"
                  ? "bg-emerald-500/20 text-emerald-200 border-emerald-400/40"
                  : "border-transparent text-slate-300 hover:text-white hover:bg-white/[0.08]"
              }`}
            >
              {t.active}
            </button>
            <button
              type="button"
              onClick={() => setSelectedStatusFilter("paused")}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-all border ${
                selectedStatusFilter === "paused"
                  ? "bg-amber-500/20 text-amber-200 border-amber-400/40"
                  : "border-transparent text-slate-300 hover:text-white hover:bg-white/[0.08]"
              }`}
            >
              {t.paused}
            </button>
          </div>
        </div>
      </div>

      {/* Grid of Glass Project Cards */}
      {filteredProjects.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-white/[0.18] glass-card p-16 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl glass-well text-cyan-300">
            <FolderGit2 className="h-7 w-7" />
          </div>
          <h3 className="mt-4 text-base font-bold text-white tracking-tight">
            {projects.length === 0 ? t.noProjectsFound : t.noProjectsMatch || "No matching projects"}
          </h3>
          <p className="mt-1 text-xs text-slate-300 max-w-sm leading-relaxed">
            {projects.length === 0
              ? isRtl
                ? "أنشئ مشروع قاعدة بياناتك الأول للبدء في نمذجة الجداول وتوليد نقاط الـ API."
                : "Create your first database project to start modeling schemas and generating APIs."
              : isRtl
                ? "جرّب مسح عبارة البحث أو إعادة ضبط فلاتر المحرك والحالة."
                : "Try clearing your search query or engine filters."}
          </p>
          {projects.length === 0 ? (
            canCreate && (
              <button
                type="button"
                onClick={() => setShowCreateModal(true)}
                className="mt-5 flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 hover:from-indigo-400 hover:to-violet-500 text-white px-4 py-2.5 text-xs font-semibold border border-white/25 shadow-[0_0_24px_-4px_rgba(99,102,241,0.55)] transition-all"
              >
                <Plus className="h-4 w-4" />
                <span>{t.createProject}</span>
              </button>
            )
          ) : (
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setSelectedEngineFilter("all");
                setSelectedStatusFilter("all");
              }}
              className="mt-4 text-xs font-medium text-cyan-300 hover:text-cyan-200 hover:underline transition-colors"
            >
              {t.clearFilters || "Clear filters"}
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredProjects.map((proj) => {
            const tablesCount = proj.tables?.length || 0;
            const endpointsCount = tablesCount > 0 ? tablesCount * 4 + 1 : 0;
            const isPaused = (proj.status || "active") === "paused";
            const isMenuOpen = activeMenuProjectId === proj.id;
            const isUpdatingThis = statusUpdatingId === proj.id;

            return (
              <div
                key={proj.id}
                role="button"
                tabIndex={0}
                onClick={() => onSelectProject(proj)}
                onKeyDown={(e) => {
                  if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                    e.preventDefault();
                    onSelectProject(proj);
                  }
                }}
                className="group relative flex flex-col justify-between rounded-2xl glass-card-interactive border-gradient p-6 cursor-pointer overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70"
              >
                {/* Specular cyan highlight on hover */}
                <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-cyan-300 to-indigo-400/80 opacity-0 group-hover:opacity-100 transition-opacity duration-300" />

                {/* Card Top Section: Engine Badge & Status Indicator */}
                <div>
                  <div className="flex items-center justify-between gap-2">
                    {/* Database Engine Badge */}
                    {renderEngineBadge(proj.dbType)}

                    {/* Status & Menu Controls */}
                    <div className="flex items-center gap-2">
                      {renderStatusBadge(proj.status || "active", isUpdatingThis)}

                      {/* Dropdown Menu Trigger */}
                      <div className="relative">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveMenuProjectId(isMenuOpen ? null : proj.id);
                          }}
                          aria-label={t.actions || "Actions"}
                          aria-haspopup="menu"
                          aria-expanded={isMenuOpen}
                          className="rounded-lg p-1.5 text-slate-300 hover:text-white hover:bg-white/[0.1] border border-transparent hover:border-white/[0.14] transition-colors"
                          title={t.actions || "Actions"}
                        >
                          <MoreVertical className="h-4 w-4" />
                        </button>

                        {/* Frosted Glass Dropdown Menu */}
                        {isMenuOpen && (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="absolute top-full mt-1.5 end-0 z-20 w-44 rounded-xl glass-modal py-1.5 text-xs"
                          >
                            <button
                              type="button"
                              onClick={(e) => handleToggleStatus(proj, e)}
                              className="w-full flex items-center gap-2 px-3 py-2 text-slate-200 hover:bg-white/[0.1] hover:text-white transition-colors"
                            >
                              {isPaused ? (
                                <>
                                  <Play className="h-3.5 w-3.5 text-emerald-300" />
                                  <span>{t.resumeProject || "Resume Project"}</span>
                                </>
                              ) : (
                                <>
                                  <Pause className="h-3.5 w-3.5 text-amber-300" />
                                  <span>{t.pauseProject || "Pause Project"}</span>
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={(e) => handleCopyId(proj.id, e)}
                              className="w-full flex items-center gap-2 px-3 py-2 text-slate-200 hover:bg-white/[0.1] hover:text-white transition-colors"
                            >
                              {copiedProjectId === proj.id ? (
                                <>
                                  <Check className="h-3.5 w-3.5 text-emerald-300" />
                                  <span>{t.copied || "Copied!"}</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3.5 w-3.5 text-slate-300" />
                                  <span>{t.copy || "Copy Project ID"}</span>
                                </>
                              )}
                            </button>

                            {canDelete && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setActiveMenuProjectId(null);
                                  setProjectToDelete(proj);
                                }}
                                className="w-full flex items-center gap-2 px-3 py-2 text-rose-300 hover:bg-rose-500/15 transition-colors border-t border-white/[0.1] mt-1"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                <span>{t.delete || "Delete Project"}</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Project Name and Monospace Slug */}
                  <div className="mt-4">
                    <h3 className="text-lg font-bold text-white group-hover:text-cyan-200 transition-colors tracking-tight line-clamp-1">
                      {proj.name}
                    </h3>
                    <div className="mt-1.5 flex items-center gap-2">
                      <span
                        dir="ltr"
                        className="font-mono text-[11px] text-cyan-200 glass-well px-2 py-0.5 rounded-md"
                      >
                        {proj.slug}
                      </span>
                    </div>
                  </div>

                  {/* Project Description */}
                  <p className="mt-2.5 text-xs text-slate-300 line-clamp-2 min-h-[32px] leading-relaxed">
                    {proj.description || t.projectWorkspaceDesc || "Database workspace with automated REST APIs & telemetry."}
                  </p>
                </div>

                {/* Card Middle: Glass Metrics Well */}
                <div className="mt-5">
                  <div className="grid grid-cols-2 gap-2.5 p-3 rounded-xl glass-well">
                    {/* Tables Metric */}
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-500/20 text-indigo-300 border border-indigo-300/30 shrink-0">
                        <Table2 className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="text-sm font-bold font-mono tabular-nums text-white leading-tight">
                          {tablesCount}
                        </div>
                        <div className="text-[11px] text-slate-300 font-medium">
                          {t.tablesCount || "Tables"}
                        </div>
                      </div>
                    </div>

                    {/* Endpoints Metric */}
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-500/20 text-cyan-300 border border-cyan-300/30 shrink-0">
                        <Globe className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="text-sm font-bold font-mono tabular-nums text-white leading-tight">
                          {endpointsCount}
                        </div>
                        <div className="text-[11px] text-slate-300 font-medium">
                          {t.endpointsCount || "Endpoints"}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Card Footer: Action Button & Arrow */}
                <div className="mt-5 pt-4 border-t border-white/[0.1] flex items-center justify-between">
                  <span className="text-[11px] text-slate-300 font-mono tabular-nums">
                    {new Date(proj.createdAt).toLocaleDateString(lang === "ar" ? "ar-EG" : "en-US", {
                      month: "short",
                      day: "numeric",
                    })}
                  </span>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectProject(proj);
                    }}
                    className="flex items-center gap-2 rounded-lg glass-pill group-hover:bg-indigo-500 hover:!bg-indigo-400 px-3.5 py-1.5 text-xs font-semibold text-white group-hover:border-white/30 transition-all duration-150"
                  >
                    <span>{t.openProject}</span>
                    <ArrowIcon
                      className={`h-3.5 w-3.5 transition-transform duration-200 ${
                        isRtl ? "group-hover:-translate-x-1" : "group-hover:translate-x-1"
                      }`}
                    />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Full Glass Create Project Modal */}
      {showCreateModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-project-title"
          onClick={() => !isSubmitting && setShowCreateModal(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-lg p-4 overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl rounded-3xl glass-modal border-gradient p-6 sm:p-7 relative my-8 overflow-hidden"
          >
            <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-cyan-300/70 to-transparent" />

            {/* Modal Header */}
            <div className="flex items-center justify-between pb-4 border-b border-white/[0.12]">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-500/20 border border-white/[0.2] text-cyan-200">
                  <Database className="h-5 w-5" />
                </div>
                <div>
                  <h2 id="create-project-title" className="text-lg font-bold text-white tracking-tight">{t.createProject}</h2>
                  <p className="text-xs text-slate-300">
                    {isRtl
                      ? "أطلق مساحة عمل مخصصة لقاعدة البيانات مع توليد فوري لنقاط REST API."
                      : "Launch a dedicated database workspace with instant auto-generated REST APIs."}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                aria-label={t.cancel || "Close"}
                className="rounded-lg p-1.5 text-slate-300 hover:text-white hover:bg-white/[0.1] transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Error Message */}
            {createError && (
              <div role="alert" className="mt-4 flex items-center gap-2.5 rounded-xl border border-rose-400/40 bg-rose-500/15 p-3 text-xs text-rose-200">
                <ShieldAlert className="h-4 w-4 text-rose-300 shrink-0" />
                <span>{createError}</span>
              </div>
            )}

            {/* Form */}
            <form onSubmit={handleCreate} className="mt-5 space-y-4">
              {/* Project Name */}
              <div>
                <label htmlFor="create-proj-name" className="block text-xs font-semibold text-slate-200 mb-1.5">
                  {t.projectName} <span className="text-cyan-300">*</span>
                </label>
                <input
                  id="create-proj-name"
                  type="text"
                  required
                  placeholder={isRtl ? "مثال: محرك التحليلات" : "e.g. Analytics Engine"}
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (!slug || slug === name.toLowerCase().replace(/[^a-z0-9-]/g, "-")) {
                      setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-"));
                    }
                  }}
                  className="w-full rounded-xl glass-well px-4 py-2.5 text-sm text-white placeholder-slate-400 focus:border-cyan-400/70 focus:ring-2 focus:ring-cyan-400/25 focus:outline-none transition-all"
                />
              </div>

              {/* Project Slug */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="create-proj-slug" className="text-xs font-semibold text-slate-200">
                    {t.projectSlug} <span className="text-cyan-300">*</span>
                  </label>
                  <span dir="ltr" className="text-[10px] text-slate-300 font-mono">
                    /api/v1/projects/{slug || "slug"}
                  </span>
                </div>
                <input
                  id="create-proj-slug"
                  type="text"
                  required
                  dir="ltr"
                  placeholder="analytics-engine"
                  value={slug}
                  onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-"))}
                  className="w-full rounded-xl glass-well px-4 py-2 text-xs font-mono text-cyan-200 placeholder-slate-400 focus:border-cyan-400/70 focus:ring-2 focus:ring-cyan-400/25 focus:outline-none transition-all"
                />
              </div>

              {/* Database Engine Selection */}
              <div>
                <label className="block text-xs font-semibold text-slate-200 mb-2">
                  {t.dbEngine}
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <button
                    type="button"
                    aria-pressed={dbType === "postgresql"}
                    onClick={() => setDbType("postgresql")}
                    className={`p-3.5 rounded-xl border text-start cursor-pointer transition-all ${
                      dbType === "postgresql"
                        ? "border-cyan-300/60 bg-indigo-500/20 shadow-[0_0_22px_-6px_rgba(34,211,238,0.45)]"
                        : "glass-well hover:border-white/25 hover:bg-white/[0.08]"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-cyan-500/15 text-cyan-200 border border-cyan-400/35">
                        <Database className="h-3 w-3 text-cyan-300" />
                        <span>PostgreSQL</span>
                      </span>
                      {dbType === "postgresql" && (
                        <span className="h-2 w-2 rounded-full bg-cyan-300 shadow-[0_0_8px_rgba(34,211,238,0.8)]"></span>
                      )}
                    </div>
                    <div className="mt-2 text-[11px] font-medium text-white">Cloud Native</div>
                    <div className="mt-0.5 text-[10px] text-slate-300">ACID Relational & SQL</div>
                  </button>

                  <button
                    type="button"
                    aria-pressed={dbType === "sqlite"}
                    onClick={() => setDbType("sqlite")}
                    className={`p-3.5 rounded-xl border text-start cursor-pointer transition-all ${
                      dbType === "sqlite"
                        ? "border-cyan-300/60 bg-indigo-500/20 shadow-[0_0_22px_-6px_rgba(34,211,238,0.45)]"
                        : "glass-well hover:border-white/25 hover:bg-white/[0.08]"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/15 text-amber-200 border border-amber-400/35">
                        <Layers className="h-3 w-3 text-amber-300" />
                        <span>SQLite</span>
                      </span>
                      {dbType === "sqlite" && (
                        <span className="h-2 w-2 rounded-full bg-cyan-300 shadow-[0_0_8px_rgba(34,211,238,0.8)]"></span>
                      )}
                    </div>
                    <div className="mt-2 text-[11px] font-medium text-white">Zero-Config</div>
                    <div className="mt-0.5 text-[10px] text-slate-300">Microsecond Speed</div>
                  </button>

                  <button
                    type="button"
                    aria-pressed={dbType === "mysql"}
                    onClick={() => setDbType("mysql")}
                    className={`p-3.5 rounded-xl border text-start cursor-pointer transition-all ${
                      dbType === "mysql"
                        ? "border-cyan-300/60 bg-indigo-500/20 shadow-[0_0_22px_-6px_rgba(34,211,238,0.45)]"
                        : "glass-well hover:border-white/25 hover:bg-white/[0.08]"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-orange-500/15 text-orange-200 border border-orange-400/35">
                        <Activity className="h-3 w-3 text-orange-300" />
                        <span>MySQL</span>
                      </span>
                      {dbType === "mysql" && (
                        <span className="h-2 w-2 rounded-full bg-cyan-300 shadow-[0_0_8px_rgba(34,211,238,0.8)]"></span>
                      )}
                    </div>
                    <div className="mt-2 text-[11px] font-medium text-white">Directus Compatible</div>
                    <div className="mt-0.5 text-[10px] text-slate-300">Standard Relational</div>
                  </button>
                </div>
              </div>

              {/* Initial Status Toggle */}
              <div>
                <label className="block text-xs font-semibold text-slate-200 mb-1.5">
                  {t.status}
                </label>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setInitialStatus("active")}
                    className={`flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-xl border text-xs font-semibold transition-all ${
                      initialStatus === "active"
                        ? "border-emerald-400/55 bg-emerald-500/20 text-emerald-200"
                        : "glass-well text-slate-300 hover:text-white"
                    }`}
                  >
                    <span className="h-2 w-2 rounded-full bg-emerald-400"></span>
                    <span>{t.active}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setInitialStatus("paused")}
                    className={`flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-xl border text-xs font-semibold transition-all ${
                      initialStatus === "paused"
                        ? "border-amber-400/55 bg-amber-500/20 text-amber-200"
                        : "glass-well text-slate-300 hover:text-white"
                    }`}
                  >
                    <span className="h-2 w-2 rounded-full bg-amber-400"></span>
                    <span>{t.paused}</span>
                  </button>
                </div>
              </div>

              {/* Description */}
              <div>
                <label htmlFor="create-proj-desc" className="block text-xs font-semibold text-slate-200 mb-1.5">
                  {t.projectDescription}
                </label>
                <textarea
                  id="create-proj-desc"
                  rows={2}
                  placeholder={
                    isRtl
                      ? "صف مشروع مساحة العمل والجداول..."
                      : "Describe your workspace project and tables..."
                  }
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-xl glass-well px-4 py-2.5 text-sm text-white placeholder-slate-400 focus:border-cyan-400/70 focus:ring-2 focus:ring-cyan-400/25 focus:outline-none transition-all"
                />
              </div>

              {/* Actions */}
              <div className="flex items-center justify-end gap-3 pt-3 border-t border-white/[0.12]">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="rounded-xl glass-pill px-4 py-2.5 text-xs font-semibold text-slate-300 hover:text-white transition-all"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 hover:from-indigo-400 hover:to-violet-500 px-5 py-2.5 text-xs font-bold text-white border border-white/25 shadow-[0_6px_22px_-4px_rgba(99,102,241,0.55)] transition-all disabled:opacity-50"
                >
                  {isSubmitting ? (
                    <span className="inline-block animate-spin h-3.5 w-3.5 border-2 border-white border-t-transparent rounded-full"></span>
                  ) : (
                    <Plus className="h-4 w-4" />
                  )}
                  <span>{isSubmitting ? "..." : t.create}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Glass Modal */}
      {projectToDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-project-title"
          onClick={() => !isDeleting && setProjectToDelete(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-lg p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl glass-modal border border-rose-400/40 p-6 relative overflow-hidden"
          >
            <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-rose-400/70 to-transparent" />

            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-500/20 text-rose-300 border border-rose-400/35 shrink-0">
                <Trash2 className="h-5 w-5" />
              </div>
              <div>
                <h3 id="delete-project-title" className="text-base font-bold text-white tracking-tight">{t.delete || "Delete Project"}</h3>
                <p className="text-xs text-slate-300 font-mono">{projectToDelete.name}</p>
              </div>
            </div>

            <p className="mt-4 text-xs text-slate-200 leading-relaxed">
              {t.confirmDeleteProject ||
                "Are you sure you want to permanently delete this project? All associated tables, records, and endpoints will be wiped."}
            </p>

            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setProjectToDelete(null)}
                className="rounded-xl glass-pill px-4 py-2 text-xs font-semibold text-slate-200 hover:text-white transition-colors"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleDeleteConfirm}
                className="rounded-xl bg-rose-500 hover:bg-rose-400 px-4 py-2 text-xs font-bold text-white border border-white/20 shadow-[0_0_20px_-4px_rgba(244,63,94,0.55)] transition-all disabled:opacity-50"
              >
                {isDeleting ? "..." : t.delete}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

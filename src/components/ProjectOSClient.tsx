"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Language, translations } from "@/lib/i18n";
import { authHeaders, clearAuthToken, getAuthToken } from "@/lib/client-auth";
import { Project, TableSchema, User } from "@/types";
import { Navbar } from "@/components/Navbar";
import { Sidebar } from "@/components/Sidebar";
import { LoginPage } from "@/components/LoginPage";
import { ProjectsDashboard } from "@/components/ProjectsDashboard";
import { SchemaDesigner } from "@/components/SchemaDesigner";
import { DataGrid } from "@/components/DataGrid";
import { ObservabilityCenter } from "@/components/ObservabilityCenter";
import { LiveLogsViewer } from "@/components/LiveLogsViewer";
import { AlertSettingsModal } from "@/components/AlertSettingsModal";
import { APIDocumentationModal } from "@/components/APIDocumentationModal";
import { AuthModal } from "@/components/AuthModal";
import { UserManagementView } from "@/components/UserManagementView";
import { SqlStudio } from "@/components/SqlStudio";
import {
  Plus,
  Database,
  Terminal,
  Play,
  FolderGit2,
  Lock,
  ShieldAlert,
  Shield,
  Code2,
} from "lucide-react";

interface ProjectOSClientProps {
  initialUser?: User | null;
}

export default function ProjectOSClient({ initialUser }: ProjectOSClientProps) {
  const router = useRouter();
  const [lang, setLang] = useState<Language>("ar");
  const [activeTab, setActiveTab] = useState("observability");
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedProject, setSelectedProject] = useState<Project | null>(null);
  const [selectedTable, setSelectedTable] = useState<TableSchema | null>(null);
  const [editingTable, setEditingTable] = useState<TableSchema | null>(null);
  const [showSchemaDesigner, setShowSchemaDesigner] = useState(false);
  const [showAlertModal, setShowAlertModal] = useState(false);
  const [showDocsModal, setShowDocsModal] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Authentication State (resolved on server when initialUser is passed)
  const [authLoading, setAuthLoading] = useState(initialUser === undefined);
  const [currentUser, setCurrentUser] = useState<User | null>(initialUser ?? null);

  // SQL Query Execution State
  const [sqlQuery, setSqlQuery] = useState("SELECT * FROM TableSchema LIMIT 10;");
  const [sqlResult, setSqlResult] = useState<any>(null);
  const [sqlLoading, setSqlLoading] = useState(false);

  const t = translations[lang];
  const isRtl = lang === "ar";

  // Fetch Current User
  const fetchCurrentUser = async () => {
    try {
      const res = await fetch("/api/v1/auth/me", {
        headers: authHeaders(),
      });
      if (res.status === 401) {
        clearAuthToken();
        setCurrentUser(null);
        return;
      }
      const data = await res.json();
      if (data.authenticated && data.user) {
        setCurrentUser({ ...data.user, permissions: data.permissions });
        fetchProjects();
      } else {
        setCurrentUser(null);
      }
    } catch {
      setCurrentUser(null);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    try {
      await fetch("/api/v1/auth/logout", {
        method: "POST",
        headers: authHeaders(),
      });
    } finally {
      clearAuthToken();
      setCurrentUser(null);
      setProjects([]);
      setSelectedProject(null);
      setSelectedTable(null);
      setEditingTable(null);
      setSqlResult(null);
      setShowSchemaDesigner(false);
      setShowAlertModal(false);
      setShowDocsModal(false);
      setShowAuthModal(false);
      setActiveTab("observability");
      router.refresh();
    }
  };

  const fetchProjects = async () => {
    try {
      const res = await fetch("/api/v1/projects", {
        headers: authHeaders(),
      });
      const json = await res.json();
      if (json.success && json.projects) {
        setProjects(json.projects);
        if (!selectedProject && json.projects.length > 0) {
          setSelectedProject(json.projects[0]);
          if (json.projects[0].tables && json.projects[0].tables.length > 0) {
            setSelectedTable(json.projects[0].tables[0]);
          }
        }
      }
    } catch {}
  };

  useEffect(() => {
    if (initialUser === undefined) {
      fetchCurrentUser();
    } else if (initialUser) {
      fetchProjects();
    } else if (getAuthToken()) {
      setAuthLoading(true);
      fetchCurrentUser();
    }
  }, []);

  // Sync html dir on language change
  const handleLanguageChange = (newLang: Language) => {
    setLang(newLang);
    if (typeof document !== "undefined") {
      document.documentElement.dir = newLang === "ar" ? "rtl" : "ltr";
      document.documentElement.lang = newLang;
    }
  };

  const canExecuteSql =
    !currentUser ||
    currentUser.role === "SUPER_ADMIN" ||
    currentUser.permissions?.execute_sql !== false;
  const canManageSchema =
    !currentUser ||
    currentUser.role === "SUPER_ADMIN" ||
    currentUser.permissions?.manage_schema !== false;

  const handleRunSQL = async () => {
    if (!selectedProject || !canExecuteSql) return;
    setSqlLoading(true);
    try {
      const res = await fetch(`/api/v1/projects/${selectedProject.id}/sql`, {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ query: sqlQuery }),
      });
      const data = await res.json();
      setSqlResult(data);
    } catch (err: any) {
      setSqlResult({ success: false, error: err.message });
    } finally {
      setSqlLoading(false);
    }
  };

  // 1. Initial Authentication Loading State
  if (authLoading) {
    return (
      <div
        dir={isRtl ? "rtl" : "ltr"}
        className="min-h-screen flex flex-col items-center justify-center bg-transparent text-slate-100 font-sans relative overflow-hidden"
      >
        <div className="pointer-events-none fixed inset-0 overflow-hidden">
          <div className="absolute top-1/4 start-1/3 h-80 w-80 rounded-full bg-indigo-500/20 blur-[100px]" />
          <div className="absolute bottom-1/4 end-1/3 h-80 w-80 rounded-full bg-cyan-400/15 blur-[100px]" />
        </div>
        <div className="relative flex flex-col items-center gap-4 z-10 glass-modal border-gradient rounded-3xl px-8 py-7">
          <div className="h-16 w-16 rounded-2xl bg-gradient-to-br from-indigo-500/30 via-violet-500/20 to-cyan-500/25 border border-white/25 flex items-center justify-center text-white animate-pulse shadow-[0_12px_36px_-8px_rgba(99,102,241,0.5),inset_0_1px_0_0_rgba(255,255,255,0.2)]">
            <Shield className="h-8 w-8 text-cyan-200" />
          </div>
          <div className="flex items-center gap-2.5 text-sm font-semibold text-slate-200">
            <span className="h-2 w-2 rounded-full bg-cyan-300 animate-ping" />
            <span>{t.verifyingAuth}</span>
          </div>
        </div>
      </div>
    );
  }

  // 2. Unauthenticated State: Mandatory Initial Login Page
  if (!currentUser) {
    return (
      <LoginPage
        lang={lang}
        onLanguageChange={handleLanguageChange}
        onLoginSuccess={(user) => {
          setCurrentUser(user);
          fetchProjects();
          router.refresh();
        }}
      />
    );
  }

  // 3. Authenticated State: Full Glassmorphism Platform & Linux Server Monitor
  return (
    <div
      dir={isRtl ? "rtl" : "ltr"}
      className="min-h-screen flex flex-col bg-transparent text-slate-100 font-sans relative"
    >
      {/* Fixed Multi-Orb Chromatic Backdrop Layer (Refracted through all glass components) */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden z-0">
        <div className="absolute -top-28 start-[18%] h-[32rem] w-[32rem] rounded-full bg-indigo-600/20 blur-[130px]" />
        <div className="absolute top-[22%] end-[8%] h-[26rem] w-[26rem] rounded-full bg-cyan-400/15 blur-[120px]" />
        <div className="absolute bottom-[-8%] start-[38%] h-[30rem] w-[30rem] rounded-full bg-violet-600/18 blur-[130px]" />
      </div>

      {/* Navbar */}
      <Navbar
        lang={lang}
        onLanguageChange={handleLanguageChange}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        onOpenAlerts={() => setShowAlertModal(true)}
        onOpenDocs={() => setShowDocsModal(true)}
        currentUser={currentUser}
        onOpenAuth={() => setShowAuthModal(true)}
        onLogout={handleLogout}
        selectedProject={selectedProject}
        isMobileMenuOpen={mobileMenuOpen}
        onToggleMobileMenu={() => setMobileMenuOpen((v) => !v)}
      />

      <div className="flex-1 flex overflow-hidden relative z-10">
        {/* Sidebar (Desktop Fixed + Mobile Glass Drawer) */}
        <Sidebar
          lang={lang}
          activeTab={activeTab}
          onTabChange={setActiveTab}
          projectsCount={projects.length}
          currentUser={currentUser}
          isMobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
        />

        {/* Main Frosted Glass Workspace */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 space-y-6 bg-transparent">
          {activeTab === "observability" && <ObservabilityCenter lang={lang} />}

          {activeTab === "projects" && (
            <ProjectsDashboard
              lang={lang}
              projects={projects}
              currentUser={currentUser}
              onSelectProject={(p) => {
                setSelectedProject(p);
                if (p.tables && p.tables.length > 0) {
                  setSelectedTable(p.tables[0]);
                } else {
                  setSelectedTable(null);
                }
                setActiveTab("tables");
              }}
              onRefresh={fetchProjects}
            />
          )}

          {activeTab === "tables" && (
            <div className="space-y-6">
              {/* Project Context Selector Frosted Header */}
              <div className="relative overflow-hidden flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl glass-card border-gradient p-5">
                <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-indigo-400/80 via-cyan-300/85 to-violet-400/80" />
                <div className="flex items-center gap-3.5 relative z-10">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500/25 to-cyan-500/20 border border-white/[0.22] text-cyan-200 shadow-[0_0_20px_-4px_rgba(99,102,241,0.45)]">
                    <FolderGit2 className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-mono uppercase tracking-wider text-cyan-300">{t.projectName}</span>
                      <span className="rounded-md glass-well px-1.5 py-0.5 text-[10px] font-mono text-slate-300">
                        {selectedProject?.tables?.length || 0} {isRtl ? "جداول" : "tables"}
                      </span>
                    </div>
                    <select
                      aria-label={t.projectName}
                      value={selectedProject?.id || ""}
                      onChange={(e) => {
                        const found = projects.find((p) => p.id === e.target.value);
                        if (found) {
                          setSelectedProject(found);
                          setSelectedTable(found.tables?.[0] || null);
                        }
                      }}
                      className="block rounded-lg px-1 py-0.5 text-base font-bold text-white bg-transparent border-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 cursor-pointer mt-0.5"
                    >
                      {projects.map((p) => (
                        <option key={p.id} value={p.id} className="bg-slate-950 text-white">
                          {p.name} ({p.dbType.toUpperCase()})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 flex-wrap relative z-10">
                  <button
                    type="button"
                    onClick={() => setActiveTab("sqlStudio")}
                    className="flex items-center gap-2 rounded-xl glass-pill hover:bg-white/[0.12] hover:border-cyan-300/50 px-3.5 py-2.5 text-xs font-semibold text-cyan-200 transition-all"
                  >
                    <Code2 className="h-4 w-4" />
                    <span>{t.sqlStudio}</span>
                  </button>

                  {selectedProject &&
                    (canManageSchema ? (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingTable(null);
                          setShowSchemaDesigner(true);
                        }}
                        className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 hover:from-indigo-400 hover:to-violet-500 border border-white/25 px-4 py-2.5 text-xs font-semibold text-white shadow-[0_8px_22px_-4px_rgba(99,102,241,0.55),inset_0_1px_0_0_rgba(255,255,255,0.22)] transition-all"
                      >
                        <Plus className="h-4 w-4" />
                        <span>{t.addTable}</span>
                      </button>
                    ) : (
                      <div className="flex items-center gap-1.5 rounded-xl glass-well px-3 py-1.5 text-xs text-slate-300">
                        <Lock className="h-3.5 w-3.5 text-amber-300" />
                        <span>
                          {isRtl
                            ? "يتطلب صلاحية تعديل المخطط (manage_schema)"
                            : "Permission Required (manage_schema)"}
                        </span>
                      </div>
                    ))}
                </div>
              </div>

              {/* Table Selector Tabs */}
              {selectedProject &&
              selectedProject.tables &&
              selectedProject.tables.length > 0 ? (
                <div className="space-y-5">
                  <div className="flex items-center gap-2 border-b border-white/[0.12] pb-3 overflow-x-auto">
                    {selectedProject.tables.map((tbl) => (
                      <button
                        type="button"
                        key={tbl.id}
                        onClick={() => setSelectedTable(tbl)}
                        className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-all whitespace-nowrap ${
                          selectedTable?.id === tbl.id
                            ? "bg-white/[0.12] text-white border border-indigo-300/45 backdrop-blur-md shadow-[0_6px_18px_-4px_rgba(99,102,241,0.38),inset_0_1px_0_0_rgba(255,255,255,0.18)]"
                            : "glass-pill text-slate-300 hover:text-white hover:bg-white/[0.08]"
                        }`}
                      >
                        <Database
                          className={`h-3.5 w-3.5 ${
                            selectedTable?.id === tbl.id ? "text-cyan-300" : "text-slate-400"
                          }`}
                        />
                        <span>{tbl.displayName || tbl.name}</span>
                      </button>
                    ))}
                  </div>

                  {/* Active Table Data Grid */}
                  {selectedTable && (
                    <DataGrid
                      lang={lang}
                      project={selectedProject}
                      table={selectedTable}
                      currentUser={currentUser}
                      onRefresh={fetchProjects}
                    />
                  )}

                  {/* Direct SQL Engine Frosted Card */}
                  <div className="rounded-2xl glass-card border-gradient p-5 space-y-4">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2">
                        <Terminal className="h-4 w-4 text-cyan-300" />
                        <h3 className="text-sm font-bold tracking-tight text-white">
                          {t.directSQL}
                        </h3>
                      </div>
                      <div className="flex items-center gap-2">
                        {!canExecuteSql && (
                          <span className="flex items-center gap-1 text-[11px] text-rose-300 bg-rose-500/15 border border-rose-400/35 px-2.5 py-0.5 rounded-md">
                            <ShieldAlert className="h-3 w-3" />
                            <span>
                              {isRtl
                                ? "صلاحية الاستعلام محظورة (execute_sql)"
                                : "Permission Blocked (execute_sql)"}
                            </span>
                          </span>
                        )}
                        <span className="text-[11px] font-mono tabular-nums text-cyan-200 bg-cyan-500/15 border border-cyan-300/30 px-2.5 py-0.5 rounded-md">
                          ~3ms Native Engine
                        </span>
                      </div>
                    </div>

                    <div className="relative" dir="ltr">
                      <textarea
                        value={sqlQuery}
                        onChange={(e) => setSqlQuery(e.target.value)}
                        disabled={!canExecuteSql}
                        rows={3}
                        className={`w-full rounded-xl glass-well p-3.5 font-mono text-xs text-slate-100 placeholder-slate-400 focus:border-cyan-400/60 focus:ring-2 focus:ring-cyan-400/20 focus:outline-none transition-all ${
                          !canExecuteSql ? "opacity-50 cursor-not-allowed" : ""
                        }`}
                        placeholder="SELECT * FROM TableSchema LIMIT 10;"
                      />
                    </div>

                    <div className="flex items-center justify-between gap-4 flex-wrap">
                      <span className="text-[11px] text-slate-300">
                        {canExecuteSql
                          ? isRtl
                            ? "يعمل في محرك استعلام مباشر بزمن استجابة أقل من 5ms."
                            : "Runs in direct sub-5ms native SQL engine loop."
                          : isRtl
                          ? "ليس لديك صلاحية لتنفيذ استعلامات SQL المباشرة."
                          : "You do not have permission to run raw SQL queries."}
                      </span>
                      <button
                        type="button"
                        onClick={handleRunSQL}
                        disabled={sqlLoading || !canExecuteSql}
                        className={`flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition-all ${
                          canExecuteSql
                            ? "bg-gradient-to-r from-indigo-500 to-violet-600 hover:from-indigo-400 hover:to-violet-500 border border-white/25 text-white shadow-[0_6px_20px_-4px_rgba(99,102,241,0.55),inset_0_1px_0_0_rgba(255,255,255,0.2)]"
                            : "glass-well text-slate-400 cursor-not-allowed"
                        }`}
                      >
                        <Play className="h-3.5 w-3.5" />
                        <span>{sqlLoading ? "..." : t.runQuery}</span>
                      </button>
                    </div>

                    {/* SQL Result Output */}
                    {sqlResult && (
                      <div
                        dir="ltr"
                        className="mt-3 rounded-xl glass-well p-4 text-xs font-mono"
                      >
                        <div className="flex items-center justify-between pb-2 border-b border-white/[0.1] mb-2">
                          <span className="text-slate-300">{t.queryResults}:</span>
                          <span className="text-cyan-300 tabular-nums">
                            {sqlResult.durationMs}ms
                          </span>
                        </div>
                        {sqlResult.success ? (
                          <div className="space-y-2">
                            {sqlResult.message && (
                              <div className="text-[11px] text-cyan-200">{sqlResult.message}</div>
                            )}
                            {sqlResult.rows && sqlResult.rows.length > 0 ? (
                              <pre className="max-h-60 overflow-auto text-emerald-300">
                                {JSON.stringify(sqlResult.rows, null, 2)}
                              </pre>
                            ) : (
                              <div className="text-emerald-300">
                                {isRtl
                                  ? `تم التنفيذ بنجاح (الصفوف المتأثرة: ${sqlResult.affectedRows ?? 0})`
                                  : `Executed successfully (${sqlResult.affectedRows ?? 0} affected)`}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-rose-300">{sqlResult.error}</span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-dashed border-white/[0.18] glass-card p-12 text-center">
                  <Database className="mx-auto h-12 w-12 text-slate-400" />
                  <h3 className="mt-4 text-base font-bold tracking-tight text-white">
                    {t.noTablesFound}
                  </h3>
                  <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
                    {canManageSchema ? (
                      <button
                        type="button"
                        onClick={() => setShowSchemaDesigner(true)}
                        className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 hover:from-indigo-400 hover:to-violet-500 border border-white/25 px-4 py-2 text-xs font-semibold text-white shadow-[0_6px_20px_-4px_rgba(99,102,241,0.55),inset_0_1px_0_0_rgba(255,255,255,0.2)] transition-all"
                      >
                        <Plus className="h-4 w-4" />
                        <span>{t.addTable}</span>
                      </button>
                    ) : (
                      <p className="text-xs text-slate-400">
                        {isRtl
                          ? "تواصل مع مدير النظام لإنشاء الجداول."
                          : "Contact admin to create tables."}
                      </p>
                    )}

                    <button
                      type="button"
                      onClick={() => setActiveTab("sqlStudio")}
                      className="inline-flex items-center gap-2 rounded-xl glass-pill hover:bg-white/[0.12] hover:border-cyan-300/50 px-4 py-2 text-xs font-semibold text-cyan-200 transition-all"
                    >
                      <Code2 className="h-4 w-4" />
                      <span>{t.sqlStudio}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === "sqlStudio" && (
            <SqlStudio
              lang={lang}
              currentUser={currentUser}
              projects={projects}
              onRefreshProjects={fetchProjects}
            />
          )}

          {activeTab === "logs" && <LiveLogsViewer lang={lang} />}

          {activeTab === "usersControl" && (
            <UserManagementView lang={lang} currentUser={currentUser} />
          )}
        </main>
      </div>

      {/* Schema Designer Modal */}
      {showSchemaDesigner && selectedProject && (
        <SchemaDesigner
          lang={lang}
          project={selectedProject}
          currentUser={currentUser}
          onTableCreated={() => {
            fetchProjects();
          }}
          onClose={() => setShowSchemaDesigner(false)}
        />
      )}

      {/* Alert Settings Modal */}
      <AlertSettingsModal
        lang={lang}
        isOpen={showAlertModal}
        onClose={() => setShowAlertModal(false)}
      />

      {/* API Documentation Modal */}
      <APIDocumentationModal
        lang={lang}
        isOpen={showDocsModal}
        onClose={() => setShowDocsModal(false)}
      />

      {/* Auth Modal (Login / Register) */}
      <AuthModal
        lang={lang}
        isOpen={showAuthModal}
        onClose={() => setShowAuthModal(false)}
        onSuccess={() => {
          fetchCurrentUser();
        }}
      />
    </div>
  );
}

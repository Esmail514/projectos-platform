"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Activity, BookOpen, Database, Shield, Terminal } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { Sidebar, type WorkspaceTab } from "@/components/Sidebar";
import { translations, type Language } from "@/lib/i18n";
import type { Project, TableSchema, User } from "@/types";

const ProjectsDashboard = dynamic(() => import("@/components/ProjectsDashboard").then((module) => module.ProjectsDashboard));
const ProjectTables = dynamic(() => import("@/components/ProjectTables").then((module) => module.ProjectTables));
const ProjectRequestFailures = dynamic(() => import("@/components/ProjectRequestFailures").then((module) => module.ProjectRequestFailures));
const SchemaDesigner = dynamic(() => import("@/components/SchemaDesigner").then((module) => module.SchemaDesigner));
const ObservabilityCenter = dynamic(() => import("@/components/ObservabilityCenter").then((module) => module.ObservabilityCenter));
const LiveLogsViewer = dynamic(() => import("@/components/LiveLogsViewer").then((module) => module.LiveLogsViewer));
const UserManagementView = dynamic(() => import("@/components/UserManagementView").then((module) => module.UserManagementView));
const AlertSettingsModal = dynamic(() => import("@/components/AlertSettingsModal").then((module) => module.AlertSettingsModal));
const APIDocumentationModal = dynamic(() => import("@/components/APIDocumentationModal").then((module) => module.APIDocumentationModal));
const DocumentationContent = dynamic(() => import("@/components/APIDocumentationModal").then((module) => module.DocumentationContent));
const AuthForm = dynamic(() => import("@/components/AuthForm").then((module) => module.AuthForm));
const ProjectSqlEditor = dynamic(() => import("@/components/ProjectSqlEditor").then((module) => module.ProjectSqlEditor));

const workspaceTabs: WorkspaceTab[] = ["projects", "overview", "tables", "sql", "api", "observability", "settings", "logs", "usersControl"];
const primaryButton = "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-600";

const labels = {
  ar: {
    skip: "انتقل إلى المحتوى",
    sessionLoading: "جاري التحقق من الجلسة…", sessionError: "تعذّر التحقق من الجلسة.", logoutError: "تعذّر تسجيل الخروج. حاول مرة أخرى.",
    projectLoading: "جاري تحميل المشاريع…", projectError: "تعذّر تحميل المشاريع.", retry: "إعادة المحاولة", openProjects: "عرض المشاريع",
    settings: "الإعدادات", sql: "محرّر SQL", selectProject: "اختر مشروعًا من القائمة لعرض أدواته.",
    tools: "أدوات المشروع", tableTool: "صمّم الجداول واستعرض السجلات وعدّل البيانات حسب صلاحياتك.",
    sqlTool: "أنشئ جدولًا بأمر CREATE TABLE.", docsTool: "راجع مسارات REST وملف OpenAPI لهذا المشروع.",
    monitorTool: "تابع الطلبات والأخطاء وزمن الاستجابة لواجهات المشروع.",
  },
  en: {
    skip: "Skip to content",
    sessionLoading: "Checking your session…", sessionError: "Could not check your session.", logoutError: "Could not sign out. Try again.",
    projectLoading: "Loading projects…", projectError: "Could not load projects.", retry: "Try again", openProjects: "View projects",
    settings: "Settings", sql: "SQL editor", selectProject: "Choose a project from the catalog to open its tools.",
    tools: "Project tools", tableTool: "Design tables, browse records, and manage data according to your permissions.",
    sqlTool: "Create a table with a CREATE TABLE statement.", docsTool: "Browse this project's REST endpoints and OpenAPI definition.",
    monitorTool: "Track requests, errors, and response times for the project's APIs.",
  },
};

export default function ProjectOSClient() {
  const [lang, setLang] = useState<Language>("ar");
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("projects");
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectId, setProjectId] = useState<string>();
  const [tableId, setTableId] = useState<string>();
  const [projectsLoading, setProjectsLoading] = useState(true);
  const [projectsError, setProjectsError] = useState(false);
  const [modal, setModal] = useState<"schema" | "alerts" | "docs" | null>(null);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [sessionLoading, setSessionLoading] = useState(true);
  const [sessionError, setSessionError] = useState(false);
  const [registrationEnabled, setRegistrationEnabled] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState(false);
  const projectRequest = useRef<AbortController | null>(null);

  const t = translations[lang];
  const copy = labels[lang];
  const selectedProject = projects.find((project) => project.id === projectId);
  const selectedTable = selectedProject?.tables?.find((table) => table.id === tableId) ?? selectedProject?.tables?.[0];
  const permissions = currentUser?.permissions;
  const canManageSchema = permissions?.manage_schema === true;
  const canUseSql = canManageSchema && permissions?.execute_sql === true;
  const canRunNative = canUseSql && permissions?.write_records === true && permissions?.delete_records === true;
  const inSettings = activeTab === "settings" || activeTab === "logs" || activeTab === "usersControl";
  const settingsLinks = [
    { id: "logs", label: t.liveLogs, visible: permissions?.view_monitoring },
    { id: "usersControl", label: t.usersControl, visible: permissions?.manage_users },
  ].filter((item) => item.visible);
  const canOpenTab = activeTab === "usersControl" ? permissions?.manage_users
    : activeTab === "observability" || activeTab === "logs" ? permissions?.view_monitoring
      : activeTab === "sql" ? canUseSql
        : activeTab === "settings" ? settingsLinks.length > 0 || permissions?.manage_alerts : true;

  const checkSession = useCallback(async (signal?: AbortSignal) => {
    setSessionLoading(true);
    setSessionError(false);
    try {
      const response = await fetch("/api/v1/auth/me", { signal });
      if (response.status === 401) {
        const data = await response.json();
        if (!signal?.aborted) {
          setRegistrationEnabled(data.registrationEnabled === true);
          setCurrentUser(null);
        }
        return;
      }
      if (!response.ok) throw new Error("Session check failed");
      const data = await response.json();
      if (!signal?.aborted) setCurrentUser(data.user);
    } catch {
      if (!signal?.aborted) setSessionError(true);
    } finally {
      if (!signal?.aborted) setSessionLoading(false);
    }
  }, []);

  const refreshProjects = useCallback(async () => {
    projectRequest.current?.abort();
    const controller = new AbortController();
    projectRequest.current = controller;
    setProjectsLoading(true);
    setProjectsError(false);
    try {
      const response = await fetch("/api/v1/projects", { signal: controller.signal });
      if (response.status === 401) {
        if (!controller.signal.aborted) {
          setProjects([]);
          setCurrentUser(null);
        }
        return;
      }
      if (!response.ok) throw new Error("Project list failed");
      const data = await response.json();
      if (!controller.signal.aborted) setProjects(data.projects);
    } catch {
      if (!controller.signal.aborted) setProjectsError(true);
    } finally {
      if (!controller.signal.aborted) setProjectsLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void checkSession(controller.signal);
    return () => controller.abort();
  }, [checkSession]);

  useEffect(() => {
    if (currentUser) void refreshProjects();
    return () => projectRequest.current?.abort();
  }, [currentUser, refreshProjects]);

  useEffect(() => {
    try {
      const savedLanguage = localStorage.getItem("projectos-language");
      if (savedLanguage === "ar" || savedLanguage === "en") setLang(savedLanguage);
    } catch {
      // The language selector also works when storage is unavailable.
    }
    function updateTab() {
      const url = new URL(window.location.href);
      const tab = workspaceTabs.find((item) => item === url.hash.slice(1)) ?? "projects";
      const isPlatformTab = ["projects", "settings", "logs", "usersControl"].includes(tab);
      if (isPlatformTab && url.searchParams.has("project")) {
        url.searchParams.delete("project");
        window.history.replaceState(window.history.state, "", url);
      }
      setProjectId(isPlatformTab ? undefined : url.searchParams.get("project") ?? undefined);
      setActiveTab(tab);
      setModal(null);
    }
    updateTab();
    window.addEventListener("hashchange", updateTab);
    window.addEventListener("popstate", updateTab);
    return () => {
      window.removeEventListener("hashchange", updateTab);
      window.removeEventListener("popstate", updateTab);
    };
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = t.dir;
  }, [lang, t.dir]);

  function changeLanguage(language: Language) {
    setLang(language);
    try { localStorage.setItem("projectos-language", language); } catch { /* storage is optional */ }
  }

  async function handleLogout() {
    setLoggingOut(true);
    setLogoutError(false);
    try {
      const response = await fetch("/api/v1/auth/logout", { method: "POST" });
      if (!response.ok) throw new Error("Sign out failed");
      projectRequest.current?.abort();
      setProjects([]);
      setProjectId(undefined);
      setTableId(undefined);
      setModal(null);
      setCurrentUser(null);
      window.location.hash = "projects";
      void checkSession();
    } catch {
      setLogoutError(true);
    } finally {
      setLoggingOut(false);
    }
  }

  function selectProject(project: Project) {
    const url = new URL(window.location.href);
    url.searchParams.set("project", project.id);
    url.hash = "overview";
    window.history.pushState(window.history.state, "", url);
    setProjectId(project.id);
    setTableId(undefined);
    setActiveTab("overview");
    setModal(null);
  }

  function enterWorkspace(user: User) {
    const url = new URL(window.location.href);
    url.searchParams.delete("project");
    url.hash = "";
    window.history.replaceState(window.history.state, "", url);
    setProjectId(undefined);
    setTableId(undefined);
    setActiveTab("projects");
    setCurrentUser(user);
  }

  function tableCreated(table: TableSchema) {
    setProjects((previous) => previous.map((project) => project.id === table.projectId
      ? { ...project, tables: [...(project.tables ?? []).filter((item) => item.id !== table.id), table] } : project));
    if (new URL(window.location.href).searchParams.get("project") === table.projectId) {
      setTableId(table.id);
      setModal(null);
    }
    void refreshProjects();
  }

  return (
    <div className="flex min-h-dvh flex-col bg-cyber-darker text-slate-100">
      <a href="#workspace-content" onClick={(event) => { event.preventDefault(); document.getElementById("workspace-content")?.focus(); }} className="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-cyber-dark focus:p-3">{copy.skip}</a>
      <Navbar
        lang={lang}
        onLanguageChange={changeLanguage}
        onOpenAlerts={projectId ? undefined : () => setModal("alerts")}
        onOpenDocs={selectedProject ? () => setModal("docs") : undefined}
        currentUser={currentUser}
        loggingOut={loggingOut}
        onLogout={handleLogout}
      />

      <div className="flex flex-1 flex-col lg:flex-row">
        {currentUser && <Sidebar lang={lang} activeTab={activeTab} projectsCount={projects.length} currentUser={currentUser} hasProject={Boolean(selectedProject)} />}
        <main id="workspace-content" tabIndex={-1} className="min-w-0 flex-1 px-4 py-5 sm:px-6 sm:py-7 lg:px-8">
          {logoutError && <p role="alert" className="mb-4 rounded-lg border border-rose-400/30 bg-rose-500/10 p-3 text-sm text-rose-200">{copy.logoutError}</p>}
          {!currentUser ? (
            <section className="mx-auto mt-8 max-w-md rounded-2xl border border-cyber-border bg-cyber-card/70 p-6 sm:mt-16 sm:p-8">
              <div className="mb-5 grid size-12 place-items-center rounded-xl bg-sky-400/10 text-cyber-glow"><Shield className="size-6" aria-hidden="true" /></div>
              {sessionLoading ? <p role="status" className="mt-3 text-slate-300">{copy.sessionLoading}</p> : sessionError ? (
                <div className="mt-3 space-y-5">
                  <p role="alert" className="text-rose-200">{copy.sessionError}</p>
                  <button type="button" className={primaryButton} onClick={() => void checkSession()}>{copy.retry}</button>
                </div>
              ) : (
                <AuthForm lang={lang} registrationEnabled={registrationEnabled} onSuccess={enterWorkspace} />
              )}
            </section>
          ) : !canOpenTab ? (
            <section className="rounded-xl border border-cyber-border bg-cyber-card p-5">
              <p role="status" className="mb-4 text-slate-200">{t.permissionDenied}</p>
              <a href="#projects" className={primaryButton}>{copy.openProjects}</a>
            </section>
          ) : (
            <>
              {activeTab === "projects" && (
                <ProjectsDashboard lang={lang} projects={projects} onSelectProject={selectProject} onRefresh={refreshProjects}
                  projectsLoading={projectsLoading} projectsError={projectsError ? copy.projectError : undefined} canCreateProject={permissions?.create_project === true} />
              )}
              {(activeTab === "overview" || activeTab === "api") && (
                <section className="mx-auto max-w-5xl space-y-5">
                  <a href="#projects" className="inline-flex min-h-11 items-center text-sm font-medium text-sky-200 hover:underline">{copy.openProjects}</a>
                  {selectedProject ? (
                    <>
                      <div className="rounded-2xl border border-cyber-border bg-cyber-card p-5 sm:p-7">
                        <h1 className="break-words text-2xl font-bold text-white">
                          {activeTab === "api" ? t.apiDocs : <bdi>{selectedProject.name}</bdi>}
                        </h1>
                        {activeTab === "api" ? <p className="mt-2 text-slate-300"><bdi>{selectedProject.name}</bdi></p>
                          : selectedProject.description && <p className="mt-2 break-words text-slate-300" dir="auto">{selectedProject.description}</p>}
                      </div>
                      {activeTab === "overview" ? (
                        <>
                          <div className="flex flex-wrap items-center gap-4 rounded-xl border border-cyber-border bg-cyber-dark px-5 py-4 text-sm">
                            <span>{t.tablesCount} <strong className="ms-1 text-white">{selectedProject.tables?.length ?? 0}</strong></span>
                            <span>{t.projectSlug} <bdi className="ms-1 break-all font-mono text-sky-200">{selectedProject.slug}</bdi></span>
                          </div>
                          <ProjectTables key={selectedProject.id} lang={lang} project={selectedProject} selected={selectedTable}
                            selectTable={setTableId} user={currentUser} createTable={canManageSchema ? () => setModal("schema") : undefined} />
                          {permissions?.view_monitoring && <ProjectRequestFailures key={selectedProject.id} lang={lang} projectId={selectedProject.id} />}
                          <h2 className="text-lg font-semibold text-white">{copy.tools}</h2>
                          <div className="grid gap-3 sm:grid-cols-2">
                            {[
                              { id: "tables", title: t.tables, summary: copy.tableTool, icon: Database, enabled: true },
                              { id: "sql", title: copy.sql, summary: copy.sqlTool, icon: Terminal, enabled: canUseSql },
                              { id: "api", title: t.apiDocs, summary: copy.docsTool, icon: BookOpen, enabled: true },
                              { id: "observability", title: t.observability, summary: copy.monitorTool, icon: Activity, enabled: permissions?.view_monitoring },
                            ].filter((item) => item.enabled).map(({ id, title, summary, icon: Icon }) => (
                              <a key={id} href={`#${id}`} className="rounded-xl border border-cyber-border bg-cyber-card p-5 transition-colors hover:border-sky-400/60">
                                <Icon className="mb-3 size-5 text-sky-300" aria-hidden="true" />
                                <h3 className="font-semibold text-white">{title}</h3>
                                <p className="mt-1 text-sm text-slate-300">{summary}</p>
                              </a>
                            ))}
                          </div>
                        </>
                      ) : <DocumentationContent key={selectedProject.id} lang={lang} projectId={selectedProject.id} />}
                    </>
                  ) : projectsLoading ? <p role="status">{copy.projectLoading}</p> : projectsError ? (
                    <div className="space-y-3"><p role="alert">{copy.projectError}</p><button type="button" className={primaryButton} onClick={refreshProjects}>{copy.retry}</button></div>
                  ) : <p>{copy.selectProject}</p>}
                </section>
              )}
              {activeTab === "tables" && (selectedProject ? (
                <section className="space-y-5">
                  <h1 className="break-words text-2xl font-bold text-white"><bdi>{selectedProject.name}</bdi></h1>
                  <ProjectTables key={selectedProject.id} lang={lang} project={selectedProject} selected={selectedTable}
                    selectTable={setTableId} user={currentUser} createTable={canManageSchema ? () => setModal("schema") : undefined} />
                </section>
              ) : <p role="status">{projectsLoading ? copy.projectLoading : projectsError ? copy.projectError : copy.selectProject}</p>)}
              {activeTab === "sql" && (selectedProject ? (
                <ProjectSqlEditor key={selectedProject.id} lang={lang} project={selectedProject} onTableCreated={tableCreated} canRunNative={canRunNative} />
              ) : <p role="status">{projectsLoading ? copy.projectLoading : projectsError ? copy.projectError : t.noProjectsFound}</p>)}
              {activeTab === "observability" && (selectedProject ? (
                <div className="min-w-0 space-y-5">
                  <ObservabilityCenter key={selectedProject.id} lang={lang} project={selectedProject} />
                  <ProjectRequestFailures key={selectedProject.id} lang={lang} projectId={selectedProject.id} />
                </div>
              ) : <p role="status">{projectsLoading ? copy.projectLoading : projectsError ? copy.projectError : t.noProjectsFound}</p>)}
              {inSettings && (
                <section className="space-y-5">
                  {activeTab === "settings" && <h1 className="text-2xl font-bold text-white">{copy.settings}</h1>}
                  <nav aria-label={copy.settings} className="flex flex-wrap gap-2 border-b border-cyber-border pb-3">
                    {settingsLinks.map(({ id, label }) => (
                      <a key={id} href={`#${id}`} aria-current={activeTab === id ? "page" : undefined}
                        className={`inline-flex min-h-11 items-center rounded-lg border px-3 text-sm ${activeTab === id ? "border-sky-400/40 bg-sky-400/10 text-sky-200" : "border-cyber-border text-slate-200 hover:bg-cyber-card"}`}>{label}</a>
                    ))}
                    {permissions?.manage_alerts && (
                      <button type="button" onClick={() => setModal("alerts")} className="min-h-11 rounded-lg border border-cyber-border px-3 text-sm text-slate-200 hover:bg-cyber-card">{t.settings}</button>
                    )}
                  </nav>
                  {activeTab === "logs" && <LiveLogsViewer lang={lang} />}
                  {activeTab === "usersControl" && <UserManagementView lang={lang} currentUser={currentUser} onCurrentUserChanged={() => void checkSession()} />}
                </section>
              )}
            </>
          )}
        </main>
      </div>

      {modal === "schema" && selectedProject && canManageSchema && <SchemaDesigner lang={lang} project={selectedProject} currentUser={currentUser} onTableCreated={tableCreated} onClose={() => setModal(null)} />}
      {modal === "alerts" && permissions?.manage_alerts && <AlertSettingsModal lang={lang} isOpen onClose={() => setModal(null)} />}
      {modal === "docs" && currentUser && selectedProject && <APIDocumentationModal lang={lang} isOpen projectId={selectedProject.id} onClose={() => setModal(null)} />}
    </div>
  );
}

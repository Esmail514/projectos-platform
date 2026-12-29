"use client";

import { startTransition, useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { BarChart3, Link2, Shield, SquareTerminal, Table2 } from "lucide-react";
import { Modal } from "@/components/Modal";
import { Navbar } from "@/components/Navbar";
import { ShimmerBlock, ShimmerLines, ShimmerWorkspace } from "@/components/Shimmer";
import { Sidebar, type WorkspaceTab } from "@/components/Sidebar";
import { ToastProvider } from "@/components/ToastProvider";
import { translations, type Language } from "@/lib/i18n";
import type { Project, TableSchema, User } from "@/types";

const tabFallback = () => <ShimmerWorkspace />;

const loadDashboards = () => import("@/components/ProjectDashboards").then((m) => m.ProjectDashboards);
const loadTables = () => import("@/components/ProjectTables").then((m) => m.ProjectTables);
const loadSql = () => import("@/components/ProjectSqlEditor").then((m) => m.ProjectSqlEditor);
const loadConnect = () => import("@/components/ProjectConnectView").then((m) => m.ProjectConnectView);

const AccountView = dynamic(() => import("./studio/Account").then((m) => m.AccountView), { loading: tabFallback });
const ProjectsDashboard = dynamic(() => import("@/components/ProjectsDashboard").then((m) => m.ProjectsDashboard), {
  loading: tabFallback,
});
const ProjectDashboards = dynamic(loadDashboards, { loading: tabFallback });
const ProjectTables = dynamic(loadTables, { loading: tabFallback });
const ProjectSqlEditor = dynamic(loadSql, { loading: tabFallback });
const ProjectConnectView = dynamic(loadConnect, { loading: tabFallback });

const tabPreloaders: Partial<Record<WorkspaceTab, () => Promise<unknown>>> = {
  dashboards: loadDashboards,
  tables: loadTables,
  sql: loadSql,
  connect: loadConnect,
};
const SchemaDesigner = dynamic(() => import("@/components/SchemaDesigner").then((m) => m.SchemaDesigner));
const UserManagementView = dynamic(
  () => import("@/components/UserManagementView").then((m) => m.UserManagementView),
  { loading: tabFallback },
);
const SystemMonitorView = dynamic(
  () => import("@/components/SystemMonitorView").then((m) => m.SystemMonitorView),
  { loading: tabFallback },
);
const APIDocumentationModal = dynamic(() =>
  import("@/components/APIDocumentationModal").then((m) => m.APIDocumentationModal),
);
const AuthForm = dynamic(() => import("@/components/AuthForm").then((m) => m.AuthForm));
const CommandPaletteModal = dynamic(() =>
  import("@/components/CommandPaletteModal").then((m) => m.CommandPaletteModal),
);
const SecurityAuditDrawer = dynamic(() =>
  import("@/components/SecurityAuditDrawer").then((m) => m.SecurityAuditDrawer),
);

const workspaceTabs: WorkspaceTab[] = [
  "account",
  "projects",
  "system",
  "dashboards",
  "tables",
  "sql",
  "connect",
  "usersControl",
];

// Map legacy hash routes seamlessly into the 4 streamlined tabs
function resolveHashTab(raw: string): WorkspaceTab {
  if (workspaceTabs.includes(raw as WorkspaceTab)) return raw as WorkspaceTab;
  if (raw === "monitor" || raw === "server") return "system";
  if (raw === "overview" || raw === "observability" || raw === "advisors" || raw === "compute" || raw === "realtime") {
    return "dashboards";
  }
  if (raw === "database" || raw === "storage") return "tables";
  if (raw === "settings" || raw === "functions" || raw === "api" || raw === "integrations" || raw === "operations") {
    return "connect";
  }
  return "projects";
}

const primaryButton =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500";

const labels = {
  ar: {
    skip: "انتقل إلى المحتوى",
    sessionLoading: "جاري التحقق من الجلسة…",
    sessionError: "تعذّر التحقق من الجلسة.",
    logoutError: "تعذّر تسجيل الخروج. حاول مرة أخرى.",
    projectLoading: "جاري تحميل المشاريع…",
    projectError: "تعذّر تحميل المشاريع.",
    retry: "إعادة المحاولة",
    openProjects: "← العودة إلى المشاريع",
    selectProject: "اختر مشروعاً من القائمة لعرض لوحة العمل.",
    close: "إغلاق",
  },
  en: {
    skip: "Skip to content",
    sessionLoading: "Checking your session…",
    sessionError: "Could not check your session.",
    logoutError: "Could not sign out. Try again.",
    projectLoading: "Loading projects…",
    projectError: "Could not load projects.",
    retry: "Try again",
    openProjects: "← Back to all projects",
    selectProject: "Select a project from the welcome screen to open its workspace.",
    close: "Close",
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
  const [modal, setModal] = useState<"schema" | "docs" | "command" | "audit" | null>(null);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [sessionLoading, setSessionLoading] = useState(true);
  const [sessionError, setSessionError] = useState(false);
  const [registrationEnabled, setRegistrationEnabled] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [issued, setIssued] = useState<{ projectId: string; secret: string }>();
  const [visitedTabsByProject, setVisitedTabsByProject] = useState<Record<string, WorkspaceTab[]>>({});
  const [tablesLoadingFor, setTablesLoadingFor] = useState<string | null>(null);
  const projectRequest = useRef<AbortController | null>(null);
  const tablesRequest = useRef<AbortController | null>(null);
  const projectIdRef = useRef(projectId);
  projectIdRef.current = projectId;

  const t = translations[lang];
  const copy = labels[lang];
  const selectedProject = useMemo(
    () => projects.find((project) => project.id === projectId),
    [projects, projectId],
  );
  const selectedTable = selectedProject?.tables?.find((table) => table.id === tableId) ?? selectedProject?.tables?.[0];
  const permissions = selectedProject?.projectPermissions ?? currentUser?.permissions;
  const scoped = useMemo(
    () =>
      currentUser && selectedProject
        ? {
            ...currentUser,
            projectRole: selectedProject.projectRole,
            permissions,
          }
        : currentUser,
    [currentUser, selectedProject, permissions],
  );
  const canManageSchema = permissions?.manage_schema === true;
  const canUseSql = canManageSchema && permissions?.execute_sql === true;
  const canRunNative = canUseSql && permissions?.write_records === true && permissions?.delete_records === true;

  const canOpenTab =
    activeTab === "usersControl"
      ? permissions?.manage_users
      : activeTab === "system"
        ? currentUser?.role === "SUPER_ADMIN" && permissions?.view_monitoring !== false
        : activeTab === "sql"
          ? canUseSql
          : true;

  const prefetchTab = useCallback((tab: WorkspaceTab) => {
    void tabPreloaders[tab]?.();
  }, []);

  const checkSession = useCallback(async (signal?: AbortSignal) => {
    setSessionLoading(true);
    setSessionError(false);
    try {
      const response = await fetch("/api/v1/auth/me", { signal, cache: "no-store" });
      if (response.status === 401) {
        const data = await response.json();
        if (!signal?.aborted) {
          setRegistrationEnabled(data.registrationEnabled === true);
          setCurrentUser(null);
          setIssued(undefined);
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
      const currentPid = projectIdRef.current;
      const response = await fetch("/api/v1/projects?details=" + encodeURIComponent(currentPid ?? "summary"), {
        signal: controller.signal,
        cache: "no-store",
      });
      if (response.status === 401) {
        if (!controller.signal.aborted) {
          setProjects([]);
          setCurrentUser(null);
          setIssued(undefined);
        }
        return;
      }
      if (!response.ok) throw new Error("Project list failed");
      const data = (await response.json()) as { projects: Project[] };
      if (!controller.signal.aborted) {
        // Preserve already-loaded table lists on other projects so nothing has to reload unnecessarily.
        setProjects((prev) => {
          const prevTables = new Map(prev.filter((p) => p.tables !== undefined).map((p) => [p.id, p.tables]));
          return data.projects.map((p) =>
            p.tables === undefined && p.status === "active" && prevTables.has(p.id)
              ? { ...p, tables: prevTables.get(p.id) }
              : p,
          );
        });
      }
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

  // Lazily fetch ONLY the selected project's tables when missing, without reloading the project list!
  useEffect(() => {
    if (!currentUser || !selectedProject || selectedProject.status !== "active" || selectedProject.tables !== undefined) {
      return;
    }
    tablesRequest.current?.abort();
    const controller = new AbortController();
    tablesRequest.current = controller;
    const pid = selectedProject.id;
    setTablesLoadingFor(pid);
    fetch(`/api/v1/projects/${encodeURIComponent(pid)}/tables`, { signal: controller.signal, cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) return;
        const data = (await res.json()) as { tables?: TableSchema[] };
        if (!controller.signal.aborted && Array.isArray(data.tables)) {
          setProjects((prev) => prev.map((p) => (p.id === pid ? { ...p, tables: data.tables } : p)));
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) {
          setTablesLoadingFor((curr) => (curr === pid ? null : curr));
        }
      });
    return () => controller.abort();
  }, [currentUser, selectedProject]);

  // Track visited project tabs so switching between Dashboards / Tables / SQL / Connect stays mounted & instant!
  useEffect(() => {
    if (!projectId) return;
    if (activeTab !== "dashboards" && activeTab !== "tables" && activeTab !== "sql" && activeTab !== "connect") return;
    setVisitedTabsByProject((prev) => {
      const current = prev[projectId] ?? [];
      if (current.includes(activeTab)) return prev;
      return { ...prev, [projectId]: [...current, activeTab] };
    });
  }, [projectId, activeTab]);

  useEffect(() => {
    try {
      const savedLanguage = localStorage.getItem("projectos-language");
      if (savedLanguage === "ar" || savedLanguage === "en") setLang(savedLanguage);
      const savedCollapsed = localStorage.getItem("projectos-sidebar-collapsed");
      if (savedCollapsed === "true") setSidebarCollapsed(true);
    } catch {
      // Storage is optional.
    }

    function updateTab() {
      const url = new URL(window.location.href);
      const tab = resolveHashTab(url.hash.slice(1));
      const clearProject =
        tab === "projects" || tab === "account" || tab === "usersControl" || tab === "system";
      if (clearProject && url.searchParams.has("project")) {
        url.searchParams.delete("project");
        window.history.replaceState(window.history.state, "", url);
      }
      const nextProjectId = clearProject ? undefined : (url.searchParams.get("project") ?? undefined);
      startTransition(() => {
        if (nextProjectId !== projectIdRef.current) setIssued(undefined);
        setProjectId(nextProjectId);
        setActiveTab(tab);
        setModal(null);
      });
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
    function onKeyDown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k" && currentUser) {
        event.preventDefault();
        setModal((curr) => (curr === "command" ? null : "command"));
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [currentUser]);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = t.dir;
  }, [lang, t.dir]);

  function changeLanguage(language: Language) {
    setLang(language);
    try {
      localStorage.setItem("projectos-language", language);
    } catch {
      // storage optional
    }
  }

  function toggleSidebar() {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("projectos-sidebar-collapsed", String(next));
      } catch {
        // storage optional
      }
      return next;
    });
  }

  async function handleLogout() {
    setLoggingOut(true);
    setLogoutError(false);
    try {
      const response = await fetch("/api/v1/auth/logout", { method: "POST", cache: "no-store" });
      if (!response.ok) throw new Error("Sign out failed");
      projectRequest.current?.abort();
      tablesRequest.current?.abort();
      setProjects([]);
      setVisitedTabsByProject({});
      setIssued(undefined);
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

  function selectProject(project: Project, issuedKeys?: { publishable?: string; secret?: string }) {
    setIssued(issuedKeys?.secret ? { projectId: project.id, secret: issuedKeys.secret } : undefined);
    const url = new URL(window.location.href);
    url.searchParams.set("project", project.id);
    url.searchParams.delete("tool");
    const targetTab: WorkspaceTab = project.status === "active" ? "dashboards" : "connect";
    url.hash = targetTab;
    window.history.pushState(window.history.state, "", url);
    setProjectId(project.id);
    setTableId(undefined);
    setActiveTab(targetTab);
    setModal(null);
  }

  function navigateTab(tab: WorkspaceTab) {
    window.location.hash = tab;
  }

  function openPlatformTab(tab: "usersControl" | "system" | "logs" | "settings") {
    if (tab !== "usersControl" && tab !== "system") return;
    const url = new URL(window.location.href);
    url.searchParams.delete("project");
    url.hash = tab;
    window.history.pushState(window.history.state, "", url);
    setIssued(undefined);
    setProjectId(undefined);
    setActiveTab(tab);
  }

  function backToProjects() {
    const url = new URL(window.location.href);
    url.searchParams.delete("project");
    url.hash = "projects";
    window.history.pushState(window.history.state, "", url);
    setIssued(undefined);
    setProjectId(undefined);
    setActiveTab("projects");
    setModal(null);
  }

  function enterWorkspace(user: User) {
    const url = new URL(window.location.href);
    url.searchParams.delete("project");
    url.hash = "";
    window.history.replaceState(window.history.state, "", url);
    setIssued(undefined);
    setProjectId(undefined);
    setTableId(undefined);
    setActiveTab("projects");
    setCurrentUser(user);
  }

  function tableCreated(table: TableSchema) {
    setProjects((previous) =>
      previous.map((project) =>
        project.id === table.projectId
          ? {
              ...project,
              tables: [...(project.tables ?? []).filter((item) => item.id !== table.id), table],
            }
          : project,
      ),
    );
    if (new URL(window.location.href).searchParams.get("project") === table.projectId) {
      setTableId(table.id);
      setModal(null);
    }
  }

  function schemaUpdated(updated: TableSchema) {
    setProjects((previous) =>
      previous.map((project) =>
        project.id === updated.projectId
          ? {
              ...project,
              tables: (project.tables ?? []).map((item) => (item.id === updated.id ? updated : item)),
            }
          : project,
      ),
    );
  }

  const showProjectSidebar = Boolean(currentUser && selectedProject && activeTab !== "projects");

  return (
    <ToastProvider>
    <div className="flex min-h-dvh flex-col bg-cyber-darker text-slate-100">
      <a
        href="#workspace-content"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById("workspace-content")?.focus();
        }}
        className="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-cyber-dark focus:p-3"
      >
        {copy.skip}
      </a>

      <Navbar
        lang={lang}
        activeTab={activeTab}
        onLanguageChange={changeLanguage}
        onOpenDocs={selectedProject ? () => setModal("docs") : undefined}
        onOpenConnect={selectedProject ? () => navigateTab("connect") : undefined}
        onOpenCommand={currentUser ? () => setModal("command") : undefined}
        onOpenAudit={permissions?.view_monitoring ? () => setModal("audit") : undefined}
        currentUser={currentUser}
        canUseSql={canUseSql}
        canViewMonitoring={permissions?.view_monitoring === true}
        projects={projects}
        selectedProject={selectedProject}
        onSelectProject={(project) => selectProject(project)}
        onBackToProjects={backToProjects}
        loggingOut={loggingOut}
        onLogout={handleLogout}
      />

      <div className="flex flex-1 flex-col lg:flex-row">
        {showProjectSidebar && currentUser && (
          <Sidebar
            lang={lang}
            activeTab={activeTab}
            currentUser={scoped!}
            collapsed={sidebarCollapsed}
            onToggleCollapse={toggleSidebar}
            onPrefetchTab={prefetchTab}
          />
        )}

        <main
          id="workspace-content"
          tabIndex={-1}
          className={`min-w-0 flex-1 px-4 py-5 sm:px-6 sm:py-7 lg:px-8 ${showProjectSidebar ? "pb-24 lg:pb-7" : ""}`}
        >
          {logoutError && (
            <p
              role="alert"
              className="mb-4 rounded-lg border border-rose-400/30 bg-rose-500/10 p-3 text-sm text-rose-200"
            >
              {copy.logoutError}
            </p>
          )}

          {!currentUser ? (
            <div className="bg-studio-dots relative -mx-4 -my-5 flex min-h-[calc(100dvh-3.5rem)] items-center justify-center px-4 py-10 sm:-mx-6 sm:-my-7 lg:-mx-8">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute h-72 w-72 rounded-full bg-emerald-500/10 blur-[110px]"
              />
              <section className="relative z-10 w-full max-w-md rounded-2xl border border-cyber-border bg-cyber-dark/95 p-6 shadow-2xl backdrop-blur sm:p-8">
                <div className="mb-5 grid size-12 place-items-center rounded-xl bg-emerald-500/10 text-emerald-400 ring-1 ring-inset ring-emerald-400/25">
                  <Shield className="size-6" aria-hidden="true" />
                </div>
                {sessionLoading ? (
                  <div role="status" aria-busy="true" aria-label={copy.sessionLoading} className="mt-3 space-y-4">
                    <span className="sr-only">{copy.sessionLoading}</span>
                    <ShimmerBlock className="h-6 w-44" />
                    <ShimmerLines count={2} label={copy.sessionLoading} />
                    <ShimmerBlock className="h-11 w-full rounded-lg" />
                    <ShimmerBlock className="h-11 w-full rounded-lg" />
                    <ShimmerBlock className="h-11 w-full rounded-lg" />
                  </div>
                ) : sessionError ? (
                  <div className="mt-3 space-y-5">
                    <p role="alert" className="text-rose-200">
                      {copy.sessionError}
                    </p>
                    <button type="button" className={primaryButton} onClick={() => void checkSession()}>
                      {copy.retry}
                    </button>
                  </div>
                ) : (
                  <AuthForm lang={lang} registrationEnabled={registrationEnabled} onSuccess={enterWorkspace} />
                )}
              </section>
            </div>
          ) : activeTab === "account" ? (
            <AccountView ar={lang === "ar"} refresh={refreshProjects} />
          ) : !canOpenTab ? (
            <section className="mx-auto max-w-xl rounded-xl border border-cyber-border bg-cyber-dark p-6">
              <p role="status" className="mb-4 text-slate-200">
                {t.permissionDenied}
              </p>
              <a href="#projects" className={primaryButton}>
                {copy.openProjects}
              </a>
            </section>
          ) : activeTab === "projects" ? (
            <ProjectsDashboard
              lang={lang}
              projects={projects}
              currentUser={currentUser}
              onSelectProject={selectProject}
              onRefresh={refreshProjects}
              projectsLoading={projectsLoading}
              projectsError={projectsError ? copy.projectError : undefined}
              canCreateProject={permissions?.create_project === true}
              onOpenPlatformTab={openPlatformTab}
            />
          ) : activeTab === "system" ? (
            <SystemMonitorView lang={lang} currentUser={currentUser} />
          ) : activeTab === "usersControl" ? (
            <section className="mx-auto max-w-6xl space-y-6">
              <a
                href="#projects"
                className="inline-flex min-h-10 items-center text-sm font-medium text-sky-400 hover:underline"
              >
                {copy.openProjects}
              </a>
              <UserManagementView
                lang={lang}
                currentUser={currentUser}
                onCurrentUserChanged={() => void checkSession()}
              />
            </section>
          ) : !selectedProject ? (
            projectsLoading ? (
              <ShimmerWorkspace label={copy.projectLoading} />
            ) : (
              <section className="mx-auto max-w-2xl space-y-4 rounded-xl border border-cyber-border bg-cyber-dark p-6">
                {projectsError ? (
                  <div className="space-y-3">
                    <p role="alert" className="text-rose-200">
                      {copy.projectError}
                    </p>
                    <button type="button" className={primaryButton} onClick={refreshProjects}>
                      {copy.retry}
                    </button>
                  </div>
                ) : (
                  <>
                    <p className="text-slate-300">{copy.selectProject}</p>
                    <a href="#projects" className={primaryButton}>
                      {copy.openProjects}
                    </a>
                  </>
                )}
              </section>
            )
          ) : (
            (() => {
              const visited = visitedTabsByProject[selectedProject.id] ?? [];
              const hasVisited = (tab: WorkspaceTab) => activeTab === tab || visited.includes(tab);
              return (
                <>
                  {hasVisited("dashboards") && (
                    <div className={activeTab === "dashboards" ? undefined : "hidden"} aria-hidden={activeTab !== "dashboards"}>
                      <ProjectDashboards
                        key={selectedProject.id}
                        lang={lang}
                        project={selectedProject}
                        canSync={permissions?.view_monitoring === true}
                        canManageSchema={canManageSchema}
                        isActive={activeTab === "dashboards"}
                      />
                    </div>
                  )}
                  {hasVisited("tables") && (
                    <div className={activeTab === "tables" ? undefined : "hidden"} aria-hidden={activeTab !== "tables"}>
                      <section className="mx-auto max-w-6xl space-y-5">
                        <h1 className="break-words text-start text-2xl font-bold text-white">
                          <bdi>{selectedProject.name}</bdi>
                        </h1>
                        <ProjectTables
                          key={selectedProject.id}
                          lang={lang}
                          project={selectedProject}
                          selected={selectedTable}
                          selectTable={setTableId}
                          user={scoped!}
                          tablesLoading={tablesLoadingFor === selectedProject.id}
                          createTable={canManageSchema ? () => setModal("schema") : undefined}
                          onSchemaUpdated={schemaUpdated}
                        />
                      </section>
                    </div>
                  )}
                  {canUseSql && hasVisited("sql") && (
                    <div className={activeTab === "sql" ? undefined : "hidden"} aria-hidden={activeTab !== "sql"}>
                      <ProjectSqlEditor
                        key={selectedProject.id}
                        lang={lang}
                        project={selectedProject}
                        canRunNative={canRunNative}
                      />
                    </div>
                  )}
                  {hasVisited("connect") && (
                    <div className={activeTab === "connect" ? undefined : "hidden"} aria-hidden={activeTab !== "connect"}>
                      <ProjectConnectView
                        key={selectedProject.id}
                        lang={lang}
                        project={selectedProject}
                        currentUser={scoped!}
                        onOpenDocs={() => setModal("docs")}
                        onRefresh={refreshProjects}
                      />
                    </div>
                  )}
                </>
              );
            })()
          )}
        </main>
      </div>

      {issued && currentUser && issued.projectId === selectedProject?.id && (
        <Modal
          title={lang === "ar" ? "احفظ المفتاح السري الآن" : "Save your secret key now"}
          description={
            lang === "ar"
              ? "يمكنك إظهار هذا المفتاح لاحقًا من تبويب «الربط والـ API»."
              : "You can reveal this key later in Connect & API."
          }
          closeLabel={copy.close}
          onClose={() => setIssued(undefined)}
        >
          <input
            aria-label="Secret"
            dir="ltr"
            readOnly
            value={issued.secret}
            onFocus={(e) => e.target.select()}
            className="studio-input w-full font-mono"
          />
          <button className="studio-button mt-4" onClick={() => setIssued(undefined)}>
            {copy.close}
          </button>
        </Modal>
      )}
      {modal === "schema" && selectedProject && canManageSchema && (
        <SchemaDesigner
          lang={lang}
          project={selectedProject}
          currentUser={currentUser}
          onTableCreated={tableCreated}
          onClose={() => setModal(null)}
        />
      )}
      {modal === "docs" && currentUser && selectedProject && (
        <APIDocumentationModal lang={lang} isOpen projectId={selectedProject.id} onClose={() => setModal(null)} />
      )}
      {modal === "command" && currentUser && (
        <CommandPaletteModal
          lang={lang}
          currentUser={currentUser}
          projects={projects}
          selectedProject={selectedProject}
          canUseSql={canUseSql}
          canManageSchema={canManageSchema}
          canViewMonitoring={permissions?.view_monitoring === true}
          onSelectProject={(project) => selectProject(project)}
          onSelectTab={(tab) => navigateTab(tab)}
          onSelectTable={(id) => {
            setTableId(id);
            navigateTab("tables");
          }}
          onCreateTable={() => setModal("schema")}
          onOpenDocs={() => setModal("docs")}
          onOpenAudit={() => setModal("audit")}
          onClose={() => setModal(null)}
        />
      )}
      {modal === "audit" && currentUser && (
        <SecurityAuditDrawer
          lang={lang}
          isOpen
          project={selectedProject}
          onClose={() => setModal(null)}
        />
      )}

      {/* Mobile Bottom Navigation Bar inside a project */}
      {showProjectSidebar && (
        <nav
          aria-label={lang === "ar" ? "تنقل الجوال" : "Mobile navigation"}
          className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-cyber-border bg-cyber-dark/95 px-2 pb-[max(0.375rem,env(safe-area-inset-bottom))] pt-1.5 backdrop-blur-md lg:hidden print:hidden"
        >
          {(
            [
              { id: "dashboards" as const, label: lang === "ar" ? "اللوحة" : "Dashboard", icon: BarChart3 },
              { id: "tables" as const, label: lang === "ar" ? "الجداول" : "Tables", icon: Table2 },
              ...(canUseSql ? [{ id: "sql" as const, label: "SQL", icon: SquareTerminal }] : []),
              { id: "connect" as const, label: lang === "ar" ? "الربط" : "Connect", icon: Link2 },
            ]
          ).map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <a
                key={id}
                href={`#${id}`}
                aria-current={active ? "page" : undefined}
                onTouchStart={() => prefetchTab(id)}
                className={`relative flex min-w-14 flex-col items-center gap-0.5 rounded-lg px-2 py-1 text-[10px] font-medium transition-colors ${
                  active ? "text-emerald-400" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {active && (
                  <span className="absolute -top-1.5 h-0.5 w-6 rounded-full bg-emerald-400" aria-hidden="true" />
                )}
                <Icon className="size-4" aria-hidden="true" />
                <span>{label}</span>
              </a>
            );
          })}
        </nav>
      )}
    </div>
    </ToastProvider>
  );
}

"use client";

import { Activity, BookOpen, Database, FolderGit2, LayoutDashboard, Settings, Terminal } from "lucide-react";
import { translations, type Language } from "@/lib/i18n";
import type { User } from "@/types";

export type WorkspaceTab = "projects" | "overview" | "tables" | "sql" | "api" | "observability" | "settings" | "logs" | "usersControl";

interface SidebarProps {
  lang: Language;
  activeTab: WorkspaceTab;
  projectsCount: number;
  currentUser: User;
  hasProject: boolean;
}

export function Sidebar({ lang, activeTab, projectsCount, currentUser, hasProject }: SidebarProps) {
  const t = translations[lang];
  const permissions = currentUser.permissions;
  const items = [
    { id: "projects", label: t.projects, icon: FolderGit2, visible: true },
    { id: "overview", label: lang === "ar" ? "نظرة عامة" : "Project overview", icon: LayoutDashboard, visible: hasProject },
    { id: "tables", label: t.tables, icon: Database, visible: hasProject },
    { id: "sql", label: lang === "ar" ? "محرّر SQL" : "SQL editor", icon: Terminal, visible: hasProject && permissions?.manage_schema && permissions.execute_sql },
    { id: "api", label: t.apiDocs, icon: BookOpen, visible: hasProject },
    { id: "observability", label: t.observability, icon: Activity, visible: hasProject && permissions?.view_monitoring },
    { id: "settings", label: lang === "ar" ? "الإعدادات" : "Settings", icon: Settings, visible: !hasProject && (permissions?.view_monitoring || permissions?.manage_users || permissions?.manage_alerts) },
  ];

  return (
    <aside className="min-w-0 border-b border-cyber-border bg-cyber-dark/70 lg:w-60 lg:shrink-0 lg:border-b-0 lg:border-e lg:p-4">
      <nav aria-label={lang === "ar" ? "مساحة العمل" : "Workspace"} className="flex gap-1 overflow-x-auto p-2 lg:flex-col lg:overflow-visible lg:p-0">
        {items.filter((item) => item.visible).map(({ id, label, icon: Icon }) => {
          const active = activeTab === id || (id === "settings" && (activeTab === "logs" || activeTab === "usersControl"));
          return (
            <a
              key={id}
              href={`#${id}`}
              aria-current={active ? "page" : undefined}
              className={`flex min-h-11 shrink-0 items-center gap-2.5 rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${
                active ? "border-sky-400/30 bg-sky-400/10 text-sky-200" : "border-transparent text-slate-300 hover:bg-cyber-card hover:text-white"
              }`}
            >
              <Icon className="size-4 shrink-0" aria-hidden="true" />
              <span>{label}</span>
              {id === "projects" && projectsCount > 0 && (
                <span className="ms-auto rounded-md bg-cyber-darker px-1.5 py-0.5 text-xs tabular-nums text-slate-300">{projectsCount}</span>
              )}
            </a>
          );
        })}
      </nav>
    </aside>
  );
}

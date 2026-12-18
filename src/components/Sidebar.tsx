"use client";

import {
  Blocks,
  Database,
  FolderClosed,
  Hexagon,
  Home,
  KeyRound,
  Lightbulb,
  List,
  MousePointerClick,
  PanelLeft,
  Settings,
  SquareTerminal,
  Table2,
  Telescope,
  Webhook,
  type LucideIcon,
} from "lucide-react";
import { type Language } from "@/lib/i18n";
import type { User } from "@/types";

export type WorkspaceTab =
  | "operations"
  | "account"
  | "projects"
  | "overview"
  | "tables"
  | "sql"
  | "database"
  | "authentication"
  | "storage"
  | "functions"
  | "compute"
  | "realtime"
  | "advisors"
  | "observability"
  | "logs"
  | "integrations"
  | "settings"
  | "api"
  | "usersControl";

interface SidebarProps {
  lang: Language;
  activeTab: WorkspaceTab;
  currentUser: User;
  collapsed: boolean;
  onToggleCollapse: () => void;
  hasAdvisorWarning?: boolean;
}

interface SidebarItem {
  id: WorkspaceTab;
  label: string;
  icon: LucideIcon;
  visible?: boolean;
  badge?: string;
  dot?: boolean;
}

export function Sidebar({
  lang,
  activeTab,
  currentUser,
  collapsed,
  onToggleCollapse,
  hasAdvisorWarning = false,
}: SidebarProps) {
  const ar = lang === "ar";
  const permissions = currentUser.permissions;

  const groups: SidebarItem[][] = [
    [
      {
        id: "overview",
        label: ar ? "نظرة عامة" : "Project Overview",
        icon: Home,
      },
      {
        id: "operations",
        label: ar ? "إدارة المشروع" : "Project operations",
        icon: Blocks,
      },
    ],
    [
      {
        id: "tables",
        label: ar ? "محرّر الجداول" : "Table Editor",
        icon: Table2,
      },
      {
        id: "sql",
        label: ar ? "محرّر SQL" : "SQL Editor",
        icon: SquareTerminal,
        visible: Boolean(permissions?.manage_schema && permissions?.execute_sql),
      },
      {
        id: "database",
        label: ar ? "قاعدة البيانات" : "Database",
        icon: Database,
      },
      {
        id: "storage",
        label: ar ? "التخزين والصور" : "Storage",
        icon: FolderClosed,
      },
    ],
    [
      {
        id: "authentication",
        label: ar ? "حسابات التطبيق" : "App authentication",
        icon: KeyRound,
      },
      { id: "functions", label: ar ? "واجهات API" : "REST API", icon: Webhook },
      {
        id: "compute",
        label: ar ? "الموارد والأداء" : "Compute",
        icon: Hexagon,
      },
      {
        id: "realtime",
        label: ar ? "البريد والتحديثات" : "Activity & email",
        icon: MousePointerClick,
      },
      {
        id: "integrations",
        label: ar ? "التكاملات" : "Integrations",
        icon: Blocks,
      },
    ],
    [
      {
        id: "advisors",
        label: ar ? "التنبيهات والنصائح" : "Advisors",
        icon: Lightbulb,
        dot: hasAdvisorWarning,
      },
      {
        id: "observability",
        label: ar ? "المراقبة" : "Observability",
        icon: Telescope,
        visible: Boolean(permissions?.view_monitoring),
      },
      {
        id: "logs",
        label: ar ? "السجلات" : "Logs",
        icon: List,
        visible: Boolean(permissions?.view_monitoring),
      },
    ],
    [
      {
        id: "settings",
        label: ar ? "إعدادات المشروع" : "Project Settings",
        icon: Settings,
      },
    ],
  ];
  const groupLabels = ar
    ? ["المشروع", "البيانات", "التطبيق والتكاملات", "المراقبة", "الإعدادات"]
    : ["Project", "Data", "App & integrations", "Monitoring", "Settings"];

  const isActive = (id: WorkspaceTab) =>
    activeTab === id ||
    (id === "functions" && activeTab === "api") ||
    (id === "authentication" && activeTab === "usersControl");

  return (
    <aside
      aria-label={ar ? "قائمة المشروع" : "Project navigation"}
      className={`min-w-0 border-b border-cyber-border bg-cyber-dark transition-[width] duration-200 ease-out lg:flex lg:shrink-0 lg:flex-col lg:justify-between lg:border-b-0 lg:border-e ${
        collapsed ? "lg:w-14" : "lg:w-60"
      }`}
    >
      <nav className="flex gap-1 overflow-x-auto p-2 lg:flex-col lg:gap-0 lg:overflow-visible lg:px-2 lg:py-3">
        {groups.map((group, groupIndex) => {
          const visibleItems = group.filter((item) => item.visible !== false);
          if (!visibleItems.length) return null;
          return (
            <div
              key={groupIndex}
              role="group"
              aria-label={groupLabels[groupIndex]}
              className={`flex gap-1 lg:flex-col lg:gap-0.5 ${
                groupIndex > 0 ? "lg:mt-2.5 lg:border-t lg:border-cyber-border lg:pt-2.5" : ""
              }`}
            >
              {!collapsed && (
                <p className="mb-1 hidden px-2.5 text-xs font-medium text-slate-500 lg:block">
                  {groupLabels[groupIndex]}
                </p>
              )}
              {visibleItems.map(({ id, label, icon: Icon, badge, dot }) => {
                const active = isActive(id);
                return (
                  <a
                    key={id}
                    href={`#${id}`}
                    title={collapsed ? label : undefined}
                    aria-current={active ? "page" : undefined}
                    className={`group relative flex min-h-9 shrink-0 items-center rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors duration-150 ${
                      collapsed ? "lg:justify-center lg:px-0" : "gap-3"
                    } ${active ? "bg-[#252525] text-white" : "text-zinc-400 hover:bg-[#1D1D1D] hover:text-zinc-100"}`}
                  >
                    <span className="relative grid size-5 shrink-0 place-items-center">
                      <Icon
                        className={`size-[17px] transition-colors duration-150 ${active ? "text-white" : "text-zinc-400 group-hover:text-zinc-200"}`}
                        aria-hidden="true"
                      />
                      {dot && (
                        <span
                          aria-hidden="true"
                          className="absolute -end-0.5 -top-0.5 size-2 rounded-full bg-amber-400 ring-2 ring-cyber-dark"
                        />
                      )}
                    </span>
                    <span className={`truncate transition-opacity duration-150 ${collapsed ? "lg:hidden" : ""}`}>
                      {label}
                    </span>
                    {badge && !collapsed && (
                      <span className="ms-auto rounded-full border border-emerald-400/35 bg-emerald-400/15 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-emerald-300">
                        {badge}
                      </span>
                    )}
                    {collapsed && (
                      <span
                        role="tooltip"
                        className="pointer-events-none invisible absolute start-full z-40 ms-2 hidden whitespace-nowrap rounded-md border border-cyber-border bg-cyber-card px-2.5 py-1 text-xs font-medium text-white opacity-0 shadow-lg transition-opacity duration-150 group-hover:visible group-hover:opacity-100 lg:block"
                      >
                        {label}
                      </span>
                    )}
                  </a>
                );
              })}
            </div>
          );
        })}
      </nav>

      <div className="hidden border-t border-cyber-border p-2 lg:flex lg:items-center">
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label={collapsed ? (ar ? "توسيع القائمة" : "Expand sidebar") : ar ? "طي القائمة" : "Collapse sidebar"}
          title={collapsed ? (ar ? "توسيع القائمة" : "Expand sidebar") : ar ? "طي القائمة" : "Collapse sidebar"}
          className={`flex min-h-9 w-full items-center rounded-lg px-2.5 text-xs font-medium text-slate-400 transition-colors hover:bg-[#1E1E1E] hover:text-white ${
            collapsed ? "justify-center px-0" : "gap-2.5"
          }`}
        >
          <PanelLeft
            className={`size-4 shrink-0 transition-transform duration-200 ${collapsed ? "rotate-180" : ""}`}
            aria-hidden="true"
          />
          {!collapsed && <span>{ar ? "طي القائمة" : "Collapse"}</span>}
        </button>
      </div>
    </aside>
  );
}

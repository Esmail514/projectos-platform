"use client";

import { BarChart3, Link2, PanelLeft, SquareTerminal, Table2, type LucideIcon } from "lucide-react";
import { type Language } from "@/lib/i18n";
import type { User } from "@/types";

export type WorkspaceTab =
  | "account"
  | "projects"
  | "system"
  | "dashboards"
  | "tables"
  | "sql"
  | "connect"
  | "usersControl";

interface SidebarProps {
  lang: Language;
  activeTab: WorkspaceTab;
  currentUser: User;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onPrefetchTab?: (tab: WorkspaceTab) => void;
}

interface SidebarItem {
  id: WorkspaceTab;
  label: string;
  icon: LucideIcon;
  visible?: boolean;
  badge?: string;
}

export function Sidebar({ lang, activeTab, currentUser, collapsed, onToggleCollapse, onPrefetchTab }: SidebarProps) {
  const ar = lang === "ar";
  const permissions = currentUser.permissions;

  const items: SidebarItem[] = [
    {
      id: "dashboards",
      label: ar ? "لوحة البيانات" : "Dashboards",
      icon: BarChart3,
      badge: "CH",
    },
    {
      id: "tables",
      label: ar ? "الجداول والبيانات" : "Tables & Data",
      icon: Table2,
    },
    {
      id: "sql",
      label: ar ? "محرّر SQL" : "SQL Editor",
      icon: SquareTerminal,
      visible: Boolean(permissions?.manage_schema && permissions?.execute_sql),
    },
    {
      id: "connect",
      label: ar ? "الربط والـ API" : "Connect & API",
      icon: Link2,
    },
  ];

  const visibleItems = items.filter((item) => item.visible !== false);

  return (
    <aside
      aria-label={ar ? "قائمة المشروع" : "Project navigation"}
      className={`hidden min-w-0 border-b border-cyber-border bg-cyber-dark transition-[width] duration-200 ease-out lg:sticky lg:top-[3.125rem] lg:flex lg:h-[calc(100dvh-3.125rem)] lg:shrink-0 lg:flex-col lg:justify-between lg:border-b-0 lg:border-e print:hidden ${
        collapsed ? "lg:w-14" : "lg:w-60"
      }`}
    >
      <nav className="flex gap-1 overflow-x-auto p-2 lg:flex-col lg:gap-1 lg:overflow-visible lg:px-2 lg:py-3">
        {!collapsed && (
          <p className="mb-1 hidden px-2.5 text-xs font-medium text-slate-500 lg:block">
            {ar ? "مساحة المشروع" : "Workspace"}
          </p>
        )}
        {visibleItems.map(({ id, label, icon: Icon, badge }) => {
          const active = activeTab === id;
          return (
            <a
              key={id}
              href={`#${id}`}
              onMouseEnter={() => onPrefetchTab?.(id)}
              onFocus={() => onPrefetchTab?.(id)}
              title={collapsed ? label : undefined}
              aria-current={active ? "page" : undefined}
              className={`group relative flex min-h-10 shrink-0 items-center rounded-lg border px-2.5 py-2 text-[13px] font-medium transition-colors duration-150 ${
                collapsed ? "lg:justify-center lg:px-0" : "gap-3"
              } ${active ? "border-emerald-500/25 bg-emerald-500/10 text-white" : "border-transparent text-zinc-400 hover:bg-[#1D1D1D] hover:text-zinc-100"}`}
            >
              <span className="relative grid size-5 shrink-0 place-items-center">
                <Icon
                  className={`size-[17px] transition-colors duration-150 ${active ? "text-emerald-400" : "text-zinc-400 group-hover:text-zinc-200"}`}
                  aria-hidden="true"
                />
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

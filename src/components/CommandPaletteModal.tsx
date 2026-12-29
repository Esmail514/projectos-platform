"use client";

import { useEffect, useMemo, useState, type KeyboardEvent } from "react";
import { Activity, BarChart3, BookOpen, Database, FolderGit2, Link2, Plus, Search, Shield, SquareTerminal, Table2 } from "lucide-react";
import { Modal } from "@/components/Modal";
import { type WorkspaceTab } from "@/components/Sidebar";
import { type Language } from "@/lib/i18n";
import type { Project, User } from "@/types";

interface Props {
  lang: Language;
  currentUser?: User | null;
  projects: Project[];
  selectedProject?: Project;
  canUseSql?: boolean;
  canManageSchema?: boolean;
  canViewMonitoring?: boolean;
  onSelectProject: (project: Project) => void;
  onSelectTab: (tab: WorkspaceTab) => void;
  onSelectTable?: (tableId: string) => void;
  onCreateTable?: () => void;
  onOpenDocs?: () => void;
  onOpenAudit?: () => void;
  onClose: () => void;
}

interface PaletteItem {
  key: string;
  group: "platform" | "sections" | "tables" | "actions" | "projects";
  label: string;
  meta?: string;
  icon: typeof BarChart3;
  iconCls: string;
  run: () => void;
}

export function CommandPaletteModal({
  lang,
  currentUser,
  projects,
  selectedProject,
  canUseSql = true,
  canManageSchema = false,
  canViewMonitoring = false,
  onSelectProject,
  onSelectTab,
  onSelectTable,
  onCreateTable,
  onOpenDocs,
  onOpenAudit,
  onClose,
}: Props) {
  const ar = lang === "ar";
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const needle = query.trim().toLowerCase();

  const items = useMemo<PaletteItem[]>(() => {
    const list: PaletteItem[] = [];

    const platformTabs: { id: WorkspaceTab; label: string; icon: typeof Activity; iconCls: string }[] = [];
    if (currentUser?.role === "SUPER_ADMIN") {
      platformTabs.push({
        id: "system",
        label: ar ? "مراقبة النظام والسيرفر بالكامل" : "Full System & Server Monitor",
        icon: Activity,
        iconCls: "text-emerald-400",
      });
    }
    if (currentUser?.permissions?.manage_users) {
      platformTabs.push({
        id: "usersControl",
        label: ar ? "المستخدمون والصلاحيات" : "Users & Permissions",
        icon: Shield,
        iconCls: "text-sky-400",
      });
    }
    for (const tab of platformTabs) {
      if (!needle || tab.label.toLowerCase().includes(needle) || tab.id.toLowerCase().includes(needle)) {
        list.push({
          key: `plat:${tab.id}`,
          group: "platform",
          label: tab.label,
          icon: tab.icon,
          iconCls: tab.iconCls,
          run: () => {
            onSelectTab(tab.id);
            onClose();
          },
        });
      }
    }

    if (selectedProject) {
      const tabs: { id: WorkspaceTab; label: string; icon: typeof BarChart3; iconCls: string }[] = [
        { id: "dashboards", label: ar ? "لوحة البيانات (ClickHouse)" : "Dashboards (ClickHouse)", icon: BarChart3, iconCls: "text-emerald-400" },
        { id: "tables", label: ar ? "الجداول والبيانات" : "Tables & Data", icon: Table2, iconCls: "text-sky-400" },
        ...(canUseSql ? [{ id: "sql" as const, label: ar ? "محرّر SQL" : "SQL Editor", icon: SquareTerminal, iconCls: "text-emerald-400" }] : []),
        { id: "connect", label: ar ? "الربط والـ API" : "Connect & API", icon: Link2, iconCls: "text-emerald-400" },
      ];
      for (const tab of tabs) {
        if (!needle || tab.label.toLowerCase().includes(needle) || tab.id.includes(needle)) {
          list.push({
            key: `tab:${tab.id}`,
            group: "sections",
            label: tab.label,
            icon: tab.icon,
            iconCls: tab.iconCls,
            run: () => {
              onSelectTab(tab.id);
              onClose();
            },
          });
        }
      }

      if (onSelectTable) {
        for (const tbl of selectedProject.tables ?? []) {
          if (
            !needle ||
            tbl.name.toLowerCase().includes(needle) ||
            (tbl.displayName ?? "").toLowerCase().includes(needle)
          ) {
            list.push({
              key: `tbl:${tbl.id}`,
              group: "tables",
              label: tbl.displayName || tbl.name,
              meta: tbl.name,
              icon: Database,
              iconCls: "text-sky-400",
              run: () => {
                onSelectTable(tbl.id);
                onClose();
              },
            });
          }
        }
      }
    }

    const actions = [
      ...(selectedProject && canManageSchema && onCreateTable
        ? [{ id: "new-table", label: ar ? "إنشاء جدول جديد" : "Create New Table", icon: Plus, run: onCreateTable }]
        : []),
      ...(selectedProject && onOpenDocs
        ? [{ id: "docs", label: ar ? "فتح توثيق OpenAPI" : "Open OpenAPI Docs", icon: BookOpen, run: onOpenDocs }]
        : []),
      ...(canViewMonitoring && onOpenAudit
        ? [{ id: "audit", label: ar ? "فتح درع الأمن وسجل التدقيق" : "Open Security & Audit Drawer", icon: Shield, run: onOpenAudit }]
        : []),
    ];
    for (const a of actions) {
      if (!needle || a.label.toLowerCase().includes(needle) || a.id.includes(needle)) {
        list.push({
          key: `act:${a.id}`,
          group: "actions",
          label: a.label,
          icon: a.icon,
          iconCls: "text-emerald-400",
          run: () => {
            onClose();
            a.run();
          },
        });
      }
    }

    for (const project of projects) {
      if (!needle || project.name.toLowerCase().includes(needle) || project.slug.toLowerCase().includes(needle)) {
        list.push({
          key: `prj:${project.id}`,
          group: "projects",
          label: project.name,
          meta: project.slug,
          icon: FolderGit2,
          iconCls: "text-emerald-400",
          run: () => {
            onSelectProject(project);
            onClose();
          },
        });
      }
    }

    return list;
  }, [
    currentUser,
    selectedProject,
    ar,
    canUseSql,
    canManageSchema,
    canViewMonitoring,
    needle,
    projects,
    onSelectTab,
    onSelectTable,
    onCreateTable,
    onOpenDocs,
    onOpenAudit,
    onSelectProject,
    onClose,
  ]);

  useEffect(() => {
    setActiveIndex(0);
  }, [needle]);

  const safeIndex = items.length ? Math.min(activeIndex, items.length - 1) : -1;

  function onInputKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (!items.length) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((i) => (i + 1) % items.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((i) => (i - 1 + items.length) % items.length);
    } else if (event.key === "Enter" && safeIndex >= 0) {
      event.preventDefault();
      items[safeIndex]?.run();
    }
  }

  const groupLabels: Record<PaletteItem["group"], string> = {
    platform: ar ? "إدارة المنصة والسيرفر" : "Platform & Server",
    sections: ar ? "أقسام المشروع" : "Project sections",
    tables: ar ? "جداول المشروع الحالي" : "Current project tables",
    actions: ar ? "إجراءات سريعة" : "Quick actions",
    projects: ar ? "المشاريع" : "Projects",
  };

  const groups = (["platform", "sections", "tables", "actions", "projects"] as const).filter((g) =>
    items.some((i) => i.group === g),
  );

  return (
    <Modal
      title={ar ? "الانتقال السريع (Ctrl+K)" : "Quick Jump (Ctrl+K)"}
      closeLabel={ar ? "إغلاق" : "Close"}
      onClose={onClose}
      className="max-w-xl"
    >
      <div className="space-y-4">
        <label className="relative block">
          <span className="sr-only">{ar ? "ابحث عن تبويب أو جدول أو مشروع" : "Search sections, tables, or projects"}</span>
          <Search className="pointer-events-none absolute start-3 top-3.5 size-4 text-slate-400" aria-hidden="true" />
          <input
            type="search"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onInputKeyDown}
            placeholder={ar ? "ابحث عن قسم، جدول، إجراء، أو مشروع…" : "Search sections, tables, actions, or projects…"}
            className="min-h-11 w-full rounded-xl border border-cyber-border bg-cyber-card pe-3 ps-9 text-sm text-white"
          />
        </label>

        <div className="max-h-80 space-y-4 overflow-y-auto overscroll-contain">
          {!items.length ? (
            <p className="py-8 text-center text-xs text-slate-400">
              {ar ? "لا توجد نتائج مطابقة لبحثك." : "No matching commands or resources."}
            </p>
          ) : (
            groups.map((group) => (
              <div key={group} className="space-y-1">
                <p className="px-2 text-[11px] font-semibold text-slate-400">{groupLabels[group]}</p>
                {items
                  .map((item, globalIdx) => ({ item, globalIdx }))
                  .filter(({ item }) => item.group === group)
                  .slice(0, group === "tables" ? 8 : 20)
                  .map(({ item, globalIdx }) => {
                    const Icon = item.icon;
                    const highlighted = globalIdx === safeIndex;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onMouseEnter={() => setActiveIndex(globalIdx)}
                        onClick={item.run}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-start text-sm transition-colors ${
                          highlighted ? "bg-emerald-500/15 text-white" : "text-slate-200 hover:bg-cyber-card hover:text-white"
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <Icon className={`size-4 shrink-0 ${item.iconCls}`} aria-hidden="true" />
                          <span className="truncate font-medium" dir="auto">
                            {item.label}
                          </span>
                        </span>
                        {item.meta && (
                          <span className="shrink-0 font-mono text-xs text-slate-400" dir="ltr">
                            {item.meta}
                          </span>
                        )}
                      </button>
                    );
                  })}
              </div>
            ))
          )}
        </div>

        <div className="flex items-center justify-between border-t border-cyber-border pt-2.5 text-[11px] text-slate-500">
          <span>{ar ? "استخدم ↑↓ للتنقل و Enter للفتح" : "Use ↑↓ to navigate, Enter to open"}</span>
          <kbd className="rounded border border-cyber-border bg-cyber-card px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
            Esc
          </kbd>
        </div>
      </div>
    </Modal>
  );
}

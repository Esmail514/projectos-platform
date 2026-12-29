"use client";

import { useMemo, useState } from "react";
import { Activity, BarChart3, FolderGit2, Link2, Search, Shield, SquareTerminal, Table2 } from "lucide-react";
import { Modal } from "@/components/Modal";
import { type WorkspaceTab } from "@/components/Sidebar";
import { type Language } from "@/lib/i18n";
import type { Project, User } from "@/types";

interface Props {
  lang: Language;
  currentUser?: User | null;
  projects: Project[];
  selectedProject?: Project;
  onSelectProject: (project: Project) => void;
  onSelectTab: (tab: WorkspaceTab) => void;
  onClose: () => void;
}

export function CommandPaletteModal({
  lang,
  currentUser,
  projects,
  selectedProject,
  onSelectProject,
  onSelectTab,
  onClose,
}: Props) {
  const ar = lang === "ar";
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();

  const platformTabs: { id: WorkspaceTab; label: string }[] = useMemo(() => {
    const list: { id: WorkspaceTab; label: string }[] = [];
    if (currentUser?.role === "SUPER_ADMIN") {
      list.push({ id: "system", label: ar ? "مراقبة النظام والسيرفر بالكامل" : "Full System & Server Monitor" });
    }
    if (currentUser?.permissions?.manage_users) {
      list.push({ id: "usersControl", label: ar ? "المستخدمون والصلاحيات" : "Users & Permissions" });
    }
    return list;
  }, [ar, currentUser]);

  const matchedPlatform = platformTabs.filter(
    (item) => !needle || item.label.toLowerCase().includes(needle) || item.id.toLowerCase().includes(needle),
  );

  const tabs: { id: WorkspaceTab; label: string }[] = useMemo(
    () => [
      { id: "dashboards", label: ar ? "لوحة البيانات (ClickHouse)" : "Dashboards (ClickHouse)" },
      { id: "tables", label: ar ? "الجداول والبيانات" : "Tables & Data" },
      { id: "sql", label: ar ? "محرّر SQL" : "SQL Editor" },
      { id: "connect", label: ar ? "الربط والـ API" : "Connect & API" },
    ],
    [ar],
  );

  const matchedTabs = selectedProject
    ? tabs.filter((item) => !needle || item.label.toLowerCase().includes(needle) || item.id.includes(needle))
    : [];
  const matchedProjects = projects.filter(
    (project) => !needle || project.name.toLowerCase().includes(needle) || project.slug.toLowerCase().includes(needle),
  );

  return (
    <Modal
      title={ar ? "الانتقال السريع" : "Quick Jump"}
      closeLabel={ar ? "إغلاق" : "Close"}
      onClose={onClose}
      className="max-w-xl"
    >
      <div className="space-y-4">
        <label className="relative block">
          <span className="sr-only">{ar ? "ابحث عن تبويب أو مشروع" : "Search tabs or projects"}</span>
          <Search className="pointer-events-none absolute start-3 top-3.5 size-4 text-slate-400" aria-hidden="true" />
          <input
            type="search"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={ar ? "ابحث عن قسم أو مشروع…" : "Search a section or project…"}
            className="min-h-11 w-full rounded-xl border border-cyber-border bg-cyber-card pe-3 ps-9 text-sm text-white"
          />
        </label>

        <div className="max-h-72 space-y-4 overflow-y-auto">
          {matchedPlatform.length > 0 && (
            <div className="space-y-1">
              <p className="px-2 text-[11px] font-semibold uppercase text-slate-400">
                {ar ? "إدارة المنصة والسيرفر" : "Platform & Server"}
              </p>
              {matchedPlatform.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    onSelectTab(tab.id);
                    onClose();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-start text-sm text-slate-200 hover:bg-cyber-card hover:text-white"
                >
                  {tab.id === "system" ? (
                    <Activity className="size-4 text-emerald-400" aria-hidden="true" />
                  ) : (
                    <Shield className="size-4 text-amber-400" aria-hidden="true" />
                  )}
                  <span>{tab.label}</span>
                </button>
              ))}
            </div>
          )}

          {matchedTabs.length > 0 && (
            <div className="space-y-1">
              <p className="px-2 text-[11px] font-semibold uppercase text-slate-400">
                {ar ? "أقسام المشروع" : "Project sections"}
              </p>
              {matchedTabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    onSelectTab(tab.id);
                    onClose();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-start text-sm text-slate-200 hover:bg-cyber-card hover:text-white"
                >
                  {tab.id === "dashboards" ? (
                    <BarChart3 className="size-4 text-emerald-400" aria-hidden="true" />
                  ) : tab.id === "sql" ? (
                    <SquareTerminal className="size-4 text-emerald-400" aria-hidden="true" />
                  ) : tab.id === "connect" ? (
                    <Link2 className="size-4 text-emerald-400" aria-hidden="true" />
                  ) : (
                    <Table2 className="size-4 text-sky-400" aria-hidden="true" />
                  )}
                  <span>{tab.label}</span>
                </button>
              ))}
            </div>
          )}

          {matchedProjects.length > 0 && (
            <div className="space-y-1">
              <p className="px-2 text-[11px] font-semibold uppercase text-slate-400">{ar ? "المشاريع" : "Projects"}</p>
              {matchedProjects.map((project) => (
                <button
                  key={project.id}
                  type="button"
                  onClick={() => {
                    onSelectProject(project);
                    onClose();
                  }}
                  className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-start text-sm text-slate-200 hover:bg-cyber-card hover:text-white"
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <FolderGit2 className="size-4 shrink-0 text-amber-400" aria-hidden="true" />
                    <span className="truncate font-medium" dir="auto">
                      {project.name}
                    </span>
                  </span>
                  <span className="font-mono text-xs text-slate-400">{project.slug}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}

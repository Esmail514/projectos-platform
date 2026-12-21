"use client";

import { useMemo, useState } from "react";
import { FolderGit2, Search, Settings, SquareTerminal, Table2 } from "lucide-react";
import { Modal } from "@/components/Modal";
import { type WorkspaceTab } from "@/components/Sidebar";
import { type Language } from "@/lib/i18n";
import type { Project } from "@/types";

interface Props {
  lang: Language;
  projects: Project[];
  selectedProject?: Project;
  onSelectProject: (project: Project) => void;
  onSelectTab: (tab: WorkspaceTab) => void;
  onClose: () => void;
}

export function CommandPaletteModal({ lang, projects, selectedProject, onSelectProject, onSelectTab, onClose }: Props) {
  const ar = lang === "ar";
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();

  const tabs: { id: WorkspaceTab; label: string }[] = useMemo(
    () => [
      {
        id: "overview",
        label: ar ? "نظرة عامة على المشروع" : "Overview",
      },
      {
        id: "operations",
        label: ar ? "أدوات المشروع (النسخ، الفريق، المهام، الملفات)" : "Project Tools (Backups, Team, Jobs, Files)",
      },
      { id: "tables", label: ar ? "الجداول والبيانات" : "Tables & Data" },
      { id: "sql", label: ar ? "محرّر SQL" : "SQL Editor" },
      { id: "database", label: ar ? "قاعدة البيانات" : "Database" },
      {
        id: "authentication",
        label: ar ? "مستخدمو التطبيق" : "App Users",
      },
      { id: "storage", label: ar ? "مخزن الصور" : "Image Storage" },
      { id: "functions", label: ar ? "توثيق واجهات API" : "REST API Docs" },
      { id: "compute", label: ar ? "أداء الخادم" : "Server Resources" },
      { id: "realtime", label: ar ? "البريد وحركة الطلبات" : "Email & Traffic" },
      { id: "advisors", label: ar ? "فحص الجاهزية" : "Readiness Check" },
      { id: "observability", label: ar ? "مراقبة الأداء والأخطاء" : "Monitoring & Errors" },
      { id: "logs", label: ar ? "سجل النشاط" : "Activity Log" },
      { id: "integrations", label: ar ? "التنبيهات والتكاملات" : "Alerts & Email Setup" },
      {
        id: "settings",
        label: ar ? "الإعدادات ومفاتيح API" : "Settings & API Keys",
      },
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
                  {tab.id === "sql" ? (
                    <SquareTerminal className="size-4 text-emerald-400" aria-hidden="true" />
                  ) : tab.id === "settings" ? (
                    <Settings className="size-4 text-emerald-400" aria-hidden="true" />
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

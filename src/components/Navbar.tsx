"use client";

import { useState } from "react";
import {
  Bell,
  BookOpen,
  Box,
  Check,
  ChevronDown,
  FolderGit2,
  Globe,
  HelpCircle,
  Lightbulb,
  LogOut,
  Plug,
  Search,
  SquareTerminal,
  Zap,
} from "lucide-react";
import { translations, type Language } from "@/lib/i18n";
import type { Project, User } from "@/types";

interface NavbarProps {
  lang: Language;
  onLanguageChange: (lang: Language) => void;
  onOpenAlerts?: () => void;
  onOpenDocs?: () => void;
  onOpenConnect?: () => void;
  onOpenCommand?: () => void;
  currentUser: User | null;
  projects?: Project[];
  selectedProject?: Project;
  onSelectProject?: (project: Project) => void;
  onBackToProjects?: () => void;
  loggingOut: boolean;
  onLogout: () => void;
}

const iconButtonClass =
  "flex size-9 items-center justify-center rounded-lg border border-cyber-border bg-cyber-dark text-slate-300 transition-colors hover:border-slate-500 hover:bg-cyber-card hover:text-white";

export function Navbar({
  lang,
  onLanguageChange,
  onOpenAlerts,
  onOpenDocs,
  onOpenConnect,
  onOpenCommand,
  currentUser,
  projects = [],
  selectedProject,
  onSelectProject,
  onBackToProjects,
  loggingOut,
  onLogout,
}: NavbarProps) {
  const t = translations[lang];
  const ar = lang === "ar";
  const otherLanguage = lang === "ar" ? "en" : "ar";
  const [switcherOpen, setSwitcherOpen] = useState(false);

  const initials = (currentUser?.name || currentUser?.email || "P").trim().slice(0, 2).toUpperCase();

  return (
    <header className="sticky top-0 z-30 border-b border-cyber-border bg-cyber-darker/95 backdrop-blur">
      <div className="flex min-h-12 flex-wrap items-center justify-between gap-2 px-3 py-1.5 sm:px-4">
        {/* Left: Brand + Org / Project Breadcrumb + Connect */}
        <div className="flex min-w-0 flex-wrap items-center gap-1.5 sm:gap-2">
          <a
            href="#projects"
            onClick={() => setSwitcherOpen(false)}
            className="flex shrink-0 items-center gap-2 rounded-lg px-1.5 py-1 transition-colors hover:bg-cyber-card"
            aria-label="ProjectOS"
          >
            <span className="grid size-7 place-items-center rounded-md bg-emerald-500/15 text-emerald-400 ring-1 ring-inset ring-emerald-400/30">
              <Zap className="size-4 fill-current" aria-hidden="true" />
            </span>
            {!selectedProject && <span className="text-sm font-bold tracking-tight text-white">ProjectOS</span>}
          </a>

          {currentUser && selectedProject && (
            <>
              <span className="text-slate-600" aria-hidden="true">
                /
              </span>
              <button
                type="button"
                onClick={onBackToProjects}
                className="hidden items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-slate-300 transition-colors hover:bg-cyber-card hover:text-white sm:inline-flex"
              >
                <FolderGit2 className="size-3.5 text-slate-400" aria-hidden="true" />
                <span className="max-w-36 truncate">{currentUser.name || currentUser.email}</span>
                <span className="rounded border border-cyber-border bg-cyber-dark px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-400">
                  {currentUser.role.replace("_", " ")}
                </span>
              </button>

              <span className="hidden text-slate-600 sm:inline" aria-hidden="true">
                /
              </span>

              {/* Project Switcher Dropdown */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setSwitcherOpen((open) => !open)}
                  aria-expanded={switcherOpen}
                  className="inline-flex min-h-8 items-center gap-1.5 rounded-md px-2 py-1 text-xs font-semibold text-white transition-colors hover:bg-cyber-card"
                >
                  <Box className="size-3.5 text-slate-400" aria-hidden="true" />
                  <span className="max-w-32 truncate sm:max-w-44" dir="auto">
                    {selectedProject.name}
                  </span>
                  <ChevronDown className="size-3.5 text-slate-400" aria-hidden="true" />
                </button>

                {switcherOpen && (
                  <>
                    <div className="fixed inset-0 z-40" onClick={() => setSwitcherOpen(false)} aria-hidden="true" />
                    <div
                      role="menu"
                      className="absolute start-0 top-full z-50 mt-1.5 w-64 rounded-xl border border-cyber-border bg-cyber-dark p-1.5 shadow-2xl"
                    >
                      <p className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        {ar ? "تبديل المشروع" : "Switch project"}
                      </p>
                      <div className="max-h-60 space-y-0.5 overflow-y-auto">
                        {projects.map((project) => (
                          <button
                            key={project.id}
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setSwitcherOpen(false);
                              onSelectProject?.(project);
                            }}
                            className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-start text-xs transition-colors ${
                              project.id === selectedProject.id
                                ? "bg-cyber-card text-white"
                                : "text-slate-300 hover:bg-cyber-card/60 hover:text-white"
                            }`}
                          >
                            <span className="min-w-0 truncate font-medium" dir="auto">
                              {project.name}
                            </span>
                            {project.id === selectedProject.id && (
                              <Check className="size-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
                            )}
                          </button>
                        ))}
                      </div>
                      <div className="mt-1 border-t border-cyber-border pt-1">
                        <a
                          href="#projects"
                          onClick={() => setSwitcherOpen(false)}
                          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-sky-400 hover:bg-cyber-card"
                        >
                          <FolderGit2 className="size-3.5" aria-hidden="true" />
                          {ar ? "جميع المشاريع (الرئيسية)" : "All projects"}
                        </a>
                      </div>
                    </div>
                  </>
                )}
              </div>

              <span className="hidden rounded-full border border-amber-400/35 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-300 md:inline-block">
                {selectedProject.status === "active" ? selectedProject.environment : selectedProject.status}
              </span>

              {onOpenConnect && (
                <button
                  type="button"
                  onClick={onOpenConnect}
                  className="ms-1 inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#1C1C1C] px-2.5 text-xs font-medium text-white transition-colors hover:border-white/25 hover:bg-[#252525]"
                >
                  <Plug className="size-3.5 text-emerald-400" aria-hidden="true" />
                  <span>{ar ? "مفاتيح API" : "API Keys"}</span>
                </button>
              )}
            </>
          )}
        </div>

        {/* Right: Quick Search, Utilities, Language, User */}
        <div className="flex flex-wrap items-center gap-1.5">
          {currentUser && (
            <a href="#account" className="studio-button">
              {ar ? "حسابي" : "Account"}
            </a>
          )}
          {currentUser && selectedProject && onOpenCommand && (
            <button
              type="button"
              onClick={onOpenCommand}
              className="hidden h-9 items-center gap-2 rounded-lg border border-cyber-border bg-cyber-dark px-2.5 text-xs text-slate-400 transition-colors hover:border-slate-500 hover:text-slate-200 md:inline-flex"
            >
              <Search className="size-3.5" aria-hidden="true" />
              <span>{ar ? "بحث سريع…" : "Search…"}</span>
              <kbd className="rounded border border-cyber-border bg-cyber-card px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                Ctrl K
              </kbd>
            </button>
          )}

          {currentUser && selectedProject && (
            <>
              <a
                href="#advisors"
                title={ar ? "التنبيهات والنصائح" : "Advisors"}
                className={`${iconButtonClass} relative hidden sm:flex`}
              >
                <Lightbulb className="size-4" aria-hidden="true" />
              </a>
              {currentUser.permissions?.manage_schema && currentUser.permissions?.execute_sql && (
                <a href="#sql" title={ar ? "محرّر SQL" : "SQL Editor"} className={`${iconButtonClass} hidden sm:flex`}>
                  <SquareTerminal className="size-4" aria-hidden="true" />
                </a>
              )}
            </>
          )}

          {currentUser && onOpenDocs && (
            <button
              type="button"
              onClick={onOpenDocs}
              aria-label={t.apiDocs}
              title={t.apiDocs}
              className={iconButtonClass}
            >
              {selectedProject ? (
                <HelpCircle className="size-4" aria-hidden="true" />
              ) : (
                <BookOpen className="size-4" aria-hidden="true" />
              )}
            </button>
          )}

          {currentUser && onOpenAlerts && currentUser.permissions?.manage_alerts && (
            <button
              type="button"
              onClick={onOpenAlerts}
              aria-label={t.settings}
              title={t.settings}
              className={iconButtonClass}
            >
              <Bell className="size-4 text-amber-300" aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            onClick={() => onLanguageChange(otherLanguage)}
            className="flex h-9 items-center gap-1.5 rounded-lg border border-cyber-border bg-cyber-dark px-2.5 text-xs font-medium text-slate-200 transition-colors hover:border-slate-500 hover:bg-cyber-card hover:text-white"
            lang={otherLanguage}
            aria-label={t.switchLanguage}
          >
            <Globe className="size-3.5 text-emerald-400" aria-hidden="true" />
            <span className="hidden sm:inline">{t.switchLanguage}</span>
          </button>

          {currentUser && (
            <>
              <span
                title={`${currentUser.name} (${currentUser.email})`}
                className="hidden size-8 items-center justify-center rounded-full border border-emerald-400/35 bg-emerald-500/15 text-xs font-bold text-emerald-300 sm:inline-flex"
              >
                {initials}
              </span>
              <button
                type="button"
                onClick={onLogout}
                disabled={loggingOut}
                aria-label={t.logout}
                title={t.logout}
                className={iconButtonClass}
              >
                <LogOut className="size-4" aria-hidden="true" />
              </button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

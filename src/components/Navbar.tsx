"use client";

import { useEffect, useRef, useState } from "react";
import {
  Activity,
  BookOpen,
  Box,
  Check,
  ChevronDown,
  FolderGit2,
  Globe,
  HelpCircle,
  LogOut,
  Plug,
  Search,
  Shield,
  Zap,
} from "lucide-react";
import type { WorkspaceTab } from "@/components/Sidebar";
import { SystemPulsePopover } from "@/components/SystemPulsePopover";
import { translations, type Language } from "@/lib/i18n";
import type { Project, User } from "@/types";

interface NavbarProps {
  lang: Language;
  activeTab?: WorkspaceTab;
  onLanguageChange: (lang: Language) => void;
  onOpenDocs?: () => void;
  onOpenConnect?: () => void;
  onOpenCommand?: () => void;
  onOpenAudit?: () => void;
  currentUser: User | null;
  canUseSql?: boolean;
  canViewMonitoring?: boolean;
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
  activeTab,
  onLanguageChange,
  onOpenDocs,
  onOpenConnect,
  onOpenCommand,
  onOpenAudit,
  currentUser,
  canViewMonitoring = false,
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
  const switcherRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!switcherOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (switcherRef.current && !switcherRef.current.contains(event.target as Node)) {
        setSwitcherOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSwitcherOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [switcherOpen]);

  const initials = (currentUser?.name || currentUser?.email || "P").trim().slice(0, 2).toUpperCase();

  return (
    <header className="sticky top-0 z-30 border-b border-cyber-border bg-cyber-darker/95 backdrop-blur print:hidden">
      <div className="flex min-h-[3.125rem] flex-wrap items-center justify-between gap-2 px-3 py-1.5 sm:px-4">
        {/* Start: Brand + Org / Project Breadcrumb + Connect */}
        <div className="flex min-w-0 flex-wrap items-center gap-1.5 sm:gap-2">
          <a
            href="#projects"
            onClick={() => setSwitcherOpen(false)}
            className="flex h-9 shrink-0 items-center gap-2 rounded-lg px-1.5 transition-colors hover:bg-cyber-card"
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
                className="hidden h-9 items-center gap-1.5 rounded-md px-2 text-xs font-medium text-slate-300 transition-colors hover:bg-cyber-card hover:text-white sm:inline-flex"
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
              <div ref={switcherRef} className="relative">
                <button
                  type="button"
                  onClick={() => setSwitcherOpen((open) => !open)}
                  aria-expanded={switcherOpen}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-white transition-colors hover:bg-cyber-card"
                >
                  <Box className="size-3.5 text-emerald-400" aria-hidden="true" />
                  <span className="max-w-32 truncate sm:max-w-44" dir="auto">
                    {selectedProject.name}
                  </span>
                  <ChevronDown className={`size-3.5 text-slate-400 transition-transform duration-150 ${switcherOpen ? "rotate-180" : ""}`} aria-hidden="true" />
                </button>

                {switcherOpen && (
                  <div
                    role="menu"
                    className="absolute start-0 top-full z-50 mt-1.5 w-64 rounded-xl border border-cyber-border bg-cyber-dark p-1.5 shadow-2xl"
                  >
                    <p className="px-2.5 py-1.5 text-[11px] font-semibold text-slate-400">
                      {ar ? "تبديل المشروع" : "Switch project"}
                    </p>
                    <div className="max-h-60 space-y-0.5 overflow-y-auto overscroll-contain">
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
                              ? "bg-emerald-500/10 text-white"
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
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-emerald-400 hover:bg-cyber-card"
                      >
                        <FolderGit2 className="size-3.5" aria-hidden="true" />
                        {ar ? "جميع المشاريع (الرئيسية)" : "All projects"}
                      </a>
                    </div>
                  </div>
                )}
              </div>

              <span className="hidden rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wide text-emerald-300 md:inline-block">
                {selectedProject.status === "active" ? selectedProject.environment : selectedProject.status}
              </span>

              {onOpenConnect && (
                <button
                  type="button"
                  onClick={onOpenConnect}
                  className="ms-1 hidden h-9 items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#1C1C1C] px-2.5 text-xs font-medium text-white transition-colors hover:border-emerald-500/40 hover:bg-[#242424] sm:inline-flex"
                >
                  <Plug className="size-3.5 text-emerald-400" aria-hidden="true" />
                  <span>{ar ? "مفاتيح API" : "API Keys"}</span>
                </button>
              )}
            </>
          )}
        </div>

        {/* End: Quick Search, Server Monitor, System Pulse, Security Drawer, Docs, Language, Account Pill, Logout */}
        <div className="flex items-center gap-1.5">
          {currentUser?.role === "SUPER_ADMIN" && (
            <a
              href="#system"
              title={ar ? "مراقبة النظام والسيرفر بالكامل" : "Full System & Server Monitor"}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                activeTab === "system"
                  ? "border-emerald-500/45 bg-emerald-500/15 text-emerald-200"
                  : "border-cyber-border bg-cyber-dark text-slate-200 hover:border-slate-500 hover:bg-cyber-card hover:text-white"
              }`}
            >
              <Activity className="size-3.5 text-emerald-400" aria-hidden="true" />
              <span className="hidden xl:inline">{ar ? "السيرفر" : "Server"}</span>
            </a>
          )}
          {currentUser && onOpenCommand && (
            <button
              type="button"
              onClick={onOpenCommand}
              className="hidden h-9 items-center gap-2 rounded-lg border border-cyber-border bg-cyber-dark px-2.5 text-xs text-slate-400 transition-colors hover:border-slate-500 hover:text-slate-200 md:inline-flex"
            >
              <Search className="size-3.5" aria-hidden="true" />
              <span>{ar ? "بحث سريع…" : "Search…"}</span>
              <kbd className="rounded border border-cyber-border bg-cyber-card px-1.5 py-0.5 font-mono text-[10px] text-slate-400" dir="ltr">
                Ctrl K
              </kbd>
            </button>
          )}

          {currentUser && <SystemPulsePopover lang={lang} canViewMonitoring={canViewMonitoring} />}

          {currentUser && canViewMonitoring && onOpenAudit && (
            <button
              type="button"
              onClick={onOpenAudit}
              title={ar ? "درع الأمن وسجل التدقيق" : "Security & Audit Log"}
              aria-label={ar ? "درع الأمن وسجل التدقيق" : "Security & Audit Log"}
              className={iconButtonClass}
            >
              <Shield className="size-4 text-emerald-400" aria-hidden="true" />
            </button>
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
              <a
                href="#account"
                title={`${currentUser.name} (${currentUser.email})`}
                className="inline-flex h-9 items-center gap-2 rounded-lg border border-cyber-border bg-cyber-dark px-2 text-xs font-medium text-slate-200 transition-colors hover:border-emerald-500/40 hover:bg-cyber-card hover:text-white"
              >
                <span className="grid size-6 place-items-center rounded-full border border-emerald-400/35 bg-emerald-500/15 text-[10px] font-bold text-emerald-300">
                  {initials}
                </span>
                <span className="hidden sm:inline">{ar ? "حسابي" : "Account"}</span>
              </a>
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

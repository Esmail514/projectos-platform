"use client";

import React from "react";
import { Language, translations } from "@/lib/i18n";
import { User, Project } from "@/types";
import {
  Globe,
  BookOpen,
  Bell,
  LogIn,
  LogOut,
  Users,
  Layers,
  ChevronRight,
  ChevronLeft,
  Server,
  FolderGit2,
  Database,
  Terminal,
  Sparkles,
  Code2,
  Menu,
  X,
} from "lucide-react";

export interface NavbarProps {
  lang: Language;
  onLanguageChange: (lang: Language) => void;
  activeTab: string;
  onTabChange: (tab: string) => void;
  onOpenAlerts: () => void;
  onOpenDocs: () => void;
  currentUser: User | null;
  onOpenAuth: () => void;
  onLogout: () => void;
  selectedProject?: Project | { name: string } | null;
  workspaceName?: string;
  isMobileMenuOpen?: boolean;
  onToggleMobileMenu?: () => void;
}

export function Navbar({
  lang,
  onLanguageChange,
  activeTab,
  onTabChange,
  onOpenAlerts,
  onOpenDocs,
  currentUser,
  onOpenAuth,
  onLogout,
  selectedProject,
  workspaceName = "ProjectOS",
  isMobileMenuOpen = false,
  onToggleMobileMenu,
}: NavbarProps) {
  const t = translations[lang];
  const isRtl = lang === "ar";
  const BreadcrumbChevron = isRtl ? ChevronLeft : ChevronRight;

  const getRoleBadge = (role?: string) => {
    switch (role) {
      case "SUPER_ADMIN":
        return "bg-violet-500/15 text-violet-300 border-violet-400/35";
      case "ADMIN":
        return "bg-cyan-500/15 text-cyan-300 border-cyan-400/35";
      case "DEVELOPER":
        return "bg-emerald-500/15 text-emerald-300 border-emerald-400/35";
      case "VIEWER":
      default:
        return "bg-white/[0.06] text-slate-300 border-white/[0.12]";
    }
  };

  const getRoleLabel = (role?: string) => {
    switch (role) {
      case "SUPER_ADMIN":
        return t.superAdmin;
      case "ADMIN":
        return t.admin;
      case "DEVELOPER":
        return t.developer;
      case "VIEWER":
        return t.viewer;
      default:
        return role || "Guest";
    }
  };

  const getActiveSectionMeta = () => {
    switch (activeTab) {
      case "projects":
        return { label: t.projects, Icon: FolderGit2 };
      case "tables":
        return { label: t.tables, Icon: Database };
      case "sqlStudio":
        return { label: t.sqlStudio, Icon: Code2 };
      case "logs":
        return { label: t.liveLogs, Icon: Terminal };
      case "usersControl":
        return { label: t.usersControl, Icon: Users };
      case "observability":
      default:
        return { label: t.serverMonitoring, Icon: Server };
    }
  };

  const sectionMeta = getActiveSectionMeta();
  const SectionIcon = sectionMeta.Icon;
  const activeProjectTitle =
    selectedProject?.name || (isRtl ? t.production : "Production");

  return (
    <header
      dir={isRtl ? "rtl" : "ltr"}
      className="sticky top-0 z-40 w-full border-b border-white/[0.14] glass-shell"
    >
      {/* Top Specular Prism Hairline Accent */}
      <div
        className="h-[2px] w-full opacity-95"
        style={{
          background:
            "linear-gradient(90deg, rgba(99,102,241,0.2) 0%, rgba(99,102,241,0.9) 28%, rgba(34,211,238,0.9) 52%, rgba(139,92,246,0.9) 75%, rgba(99,102,241,0.2) 100%)",
        }}
      />

      <div className="flex h-14 sm:h-[62px] items-center justify-between gap-2 sm:gap-3 px-3 sm:px-6">
        {/* Start: Mobile Drawer Toggle + Geometric Prism Brand + Context Breadcrumb Capsule */}
        <div className="flex items-center gap-2 sm:gap-4 min-w-0 select-none">
          {onToggleMobileMenu && (
            <button
              type="button"
              onClick={onToggleMobileMenu}
              aria-label={isRtl ? "فتح قائمة التنقل" : "Toggle navigation menu"}
              aria-expanded={isMobileMenuOpen}
              className="lg:hidden flex h-9 w-9 shrink-0 items-center justify-center rounded-xl glass-well text-slate-200 hover:text-white hover:border-cyan-400/50 transition-all"
            >
              {isMobileMenuOpen ? <X className="h-4 w-4 text-cyan-300" /> : <Menu className="h-4 w-4" />}
            </button>
          )}
          <button
            type="button"
            className="group flex items-center gap-2.5 cursor-pointer shrink-0 text-start rounded-xl focus-visible:ring-2 focus-visible:ring-cyan-400/70"
            onClick={() => onTabChange("projects")}
            title="ProjectOS Cloud Console"
          >
            {/* Layered Geometric Brand Prism */}
            <div className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500/30 via-violet-500/20 to-cyan-500/30 border border-white/[0.22] backdrop-blur-md shadow-[0_0_24px_-4px_rgba(99,102,241,0.55),inset_0_1px_0_0_rgba(255,255,255,0.28)] group-hover:border-cyan-300/70 group-hover:shadow-[0_0_28px_-3px_rgba(34,211,238,0.55)] transition-all">
              <svg
                className="h-5 w-5 text-white drop-shadow-[0_0_8px_rgba(34,211,238,0.65)]"
                viewBox="0 0 24 24"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
              >
                <path
                  d="M12 2.5L20.5 7.25V16.75L12 21.5L3.5 16.75V7.25L12 2.5Z"
                  stroke="url(#navBrandGrad)"
                  strokeWidth="1.8"
                  fill="rgba(99,102,241,0.18)"
                />
                <path
                  d="M12 7.5L16.2 9.9V14.7L12 17.1L7.8 14.7V9.9L12 7.5Z"
                  fill="url(#navInnerGrad)"
                />
                <defs>
                  <linearGradient id="navBrandGrad" x1="3.5" y1="2.5" x2="20.5" y2="21.5" gradientUnits="userSpaceOnUse">
                    <stop stopColor="#818CF8" />
                    <stop offset="1" stopColor="#22D3EE" />
                  </linearGradient>
                  <linearGradient id="navInnerGrad" x1="7.8" y1="7.5" x2="16.2" y2="17.1" gradientUnits="userSpaceOnUse">
                    <stop stopColor="#A5B4FC" />
                    <stop offset="1" stopColor="#22D3EE" />
                  </linearGradient>
                </defs>
              </svg>
            </div>

            <div className="flex flex-col">
              <div className="flex items-center gap-2">
                <span className="text-base sm:text-[17px] font-extrabold tracking-tight text-white group-hover:text-cyan-200 transition-colors leading-none">
                  ProjectOS
                </span>
                <span className="rounded-md bg-white/[0.08] px-1.5 py-0.5 text-[9px] font-mono font-bold text-cyan-300 border border-cyan-400/35 tracking-wider leading-none backdrop-blur-sm">
                  GLASS 2.0
                </span>
              </div>
              <span className="hidden sm:block text-[10px] font-mono text-slate-300 tracking-wide mt-1 leading-none">
                {isRtl ? "وحدة التحكم السحابية" : "CLOUD CONSOLE"}
              </span>
            </div>
          </button>

          {/* Desktop Unified Context Capsule */}
          <div className="hidden md:flex items-center gap-1.5 rounded-xl glass-well px-2.5 py-1.5 text-xs min-w-0">
            <button
              type="button"
              onClick={() => onTabChange("projects")}
              className="flex items-center gap-1.5 font-medium text-slate-200 hover:text-white transition-colors shrink-0 rounded-md px-1"
            >
              <Layers className="h-3.5 w-3.5 text-indigo-300" />
              <span>{workspaceName}</span>
            </button>

            <BreadcrumbChevron className="h-3 w-3 text-slate-400 shrink-0" />

            <button
              type="button"
              onClick={() => onTabChange("tables")}
              className="flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-white/[0.06] border border-white/[0.12] text-slate-100 font-medium hover:border-cyan-400/45 hover:bg-white/[0.1] transition-colors min-w-0"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
              <span className="truncate max-w-[110px] lg:max-w-[160px] font-mono text-[11px]">
                {activeProjectTitle}
              </span>
            </button>

            <BreadcrumbChevron className="h-3 w-3 text-slate-400 shrink-0 hidden xl:block" />

            <span className="hidden xl:inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-indigo-500/15 border border-indigo-300/30 text-indigo-100 font-medium text-[11px] shrink-0">
              <SectionIcon className="h-3 w-3 text-cyan-300" />
              <span className="truncate max-w-[120px]">{sectionMeta.label}</span>
            </span>
          </div>
        </div>

        {/* Center: Telemetry Status & Architecture Capsule */}
        <div className="hidden lg:flex items-center">
          <div className="flex items-center gap-2.5 rounded-full glass-pill px-3.5 py-1.5 text-xs select-none">
            <div className="flex items-center gap-1.5 text-emerald-300 font-semibold">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(16,185,129,0.9)]" />
              </span>
              <span className="text-[11px] tracking-wide">{t.operational}</span>
            </div>

            <span className="h-3.5 w-px bg-white/[0.14]" />

            <div className="flex items-center gap-1.5 text-[10px] font-mono text-slate-200">
              <Sparkles className="h-3 w-3 text-cyan-300" />
              <span>{isRtl ? "REST APIs + مراقبة 360°" : "AUTO-API • 360° ENGINE"}</span>
            </div>
          </div>
        </div>

        {/* End: Segmented Utility Dock & Account Capsule */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          {/* Mobile/Tablet Operational Indicator */}
          <div
            className="flex lg:hidden items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/15 backdrop-blur-md px-2.5 py-1 text-xs font-medium text-emerald-300 select-none"
            title={t.operational}
          >
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
            </span>
            <span className="text-[10px] hidden sm:inline">{t.operational}</span>
          </div>

          {/* Grouped Glass Utility Dock */}
          <div className="flex items-center gap-1 rounded-xl glass-well p-1">
            {currentUser && currentUser.permissions?.manage_users && (
              <button
                type="button"
                onClick={() => onTabChange("usersControl")}
                aria-label={t.usersControl}
                title={t.usersControl}
                className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-all ${
                  activeTab === "usersControl"
                    ? "bg-violet-500/25 text-violet-100 border border-violet-300/45 shadow-[0_0_16px_-4px_rgba(139,92,246,0.45)]"
                    : "text-slate-200 hover:bg-white/[0.08] hover:text-white border border-transparent"
                }`}
              >
                <Users className="h-3.5 w-3.5 text-violet-300" />
                <span className="hidden xl:inline">{t.usersControl}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenDocs}
              aria-label={t.apiDocs}
              title={t.apiDocs}
              className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/[0.08] hover:text-white transition-all"
            >
              <BookOpen className="h-3.5 w-3.5 text-cyan-300" />
              <span className="hidden sm:inline">{t.apiDocs}</span>
            </button>

            <button
              type="button"
              onClick={onOpenAlerts}
              aria-label={t.settings}
              title={t.settings}
              className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/[0.08] hover:text-white transition-all"
            >
              <Bell className="h-3.5 w-3.5 text-amber-300" />
              <span className="hidden sm:inline">{t.settings}</span>
            </button>

            <span className="h-4 w-px bg-white/[0.14] mx-0.5" />

            <button
              type="button"
              onClick={() => onLanguageChange(lang === "ar" ? "en" : "ar")}
              aria-label={t.switchLanguage}
              title={t.switchLanguage}
              className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-100 hover:bg-white/[0.1] hover:text-white transition-all"
            >
              <Globe className="h-3.5 w-3.5 text-cyan-300" />
              <span className="font-mono font-bold text-indigo-200">
                {lang === "ar" ? "EN" : "عربي"}
              </span>
            </button>
          </div>

          {/* Glass Account Capsule or Sign In CTA */}
          {currentUser ? (
            <div className="flex items-center gap-2 sm:gap-2.5 rounded-xl glass-pill border-gradient px-2 sm:px-2.5 py-1">
              <div className="relative flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-tr from-indigo-500/35 to-cyan-500/30 border border-white/[0.25] text-white font-bold text-xs uppercase shrink-0">
                {currentUser.name
                  ? currentUser.name.slice(0, 2)
                  : currentUser.email
                  ? currentUser.email.slice(0, 1)
                  : "U"}
                <span className="absolute -bottom-0.5 -end-0.5 h-2 w-2 rounded-full bg-emerald-400 border border-slate-950" />
              </div>

              <div className="hidden sm:flex flex-col text-start">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-semibold text-white leading-tight truncate max-w-[100px] lg:max-w-[130px]">
                    {currentUser.name || currentUser.email.split("@")[0]}
                  </span>
                  <span
                    className={`text-[9px] font-mono font-semibold px-1.5 py-0.5 rounded border leading-none ${getRoleBadge(
                      currentUser.role
                    )}`}
                  >
                    {getRoleLabel(currentUser.role)}
                  </span>
                </div>
                <span className="text-[10px] text-slate-300 leading-tight truncate max-w-[120px] lg:max-w-[160px] mt-0.5 font-mono">
                  {currentUser.email}
                </span>
              </div>

              <button
                type="button"
                onClick={onLogout}
                aria-label={t.logout}
                title={t.logout}
                className="p-1.5 rounded-lg text-slate-300 hover:text-rose-200 hover:bg-rose-500/20 border border-transparent hover:border-rose-400/40 transition-all ms-0.5"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-500/90 to-violet-600/90 hover:from-indigo-400 hover:to-violet-500 backdrop-blur-md px-3.5 py-1.5 text-xs font-semibold text-white border border-white/25 shadow-[0_6px_20px_-4px_rgba(99,102,241,0.55),inset_0_1px_0_0_rgba(255,255,255,0.25)] transition-all"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span>{t.signIn}</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}

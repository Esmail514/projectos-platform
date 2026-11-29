"use client";

import React, { useEffect } from "react";
import { Language, translations } from "@/lib/i18n";
import { FolderGit2, Database, Users, Shield, Server, Terminal, Code2, X } from "lucide-react";
import { User } from "@/types";

interface SidebarProps {
  lang: Language;
  activeTab: string;
  onTabChange: (tab: string) => void;
  projectsCount: number;
  currentUser: User | null;
  isMobileOpen?: boolean;
  onCloseMobile?: () => void;
}

export function Sidebar({
  lang,
  activeTab,
  onTabChange,
  projectsCount,
  currentUser,
  isMobileOpen = false,
  onCloseMobile,
}: SidebarProps) {
  const t = translations[lang];
  const isRtl = lang === "ar";

  useEffect(() => {
    if (!isMobileOpen || !onCloseMobile) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseMobile();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isMobileOpen, onCloseMobile]);

  const canManageUsers =
    !currentUser ||
    currentUser.permissions?.manage_users ||
    currentUser.role === "SUPER_ADMIN" ||
    currentUser.role === "ADMIN";

  const navigationGroups = [
    {
      title: isRtl ? "المراقبة والبنية التحتية" : "INFRASTRUCTURE & OPS",
      items: [
        {
          id: "observability",
          label: t.serverMonitoring,
          icon: Server,
          badge: "LINUX",
          badgeType: "linux" as const,
        },
        {
          id: "logs",
          label: t.liveLogs,
          icon: Terminal,
        },
      ],
    },
    {
      title: isRtl ? "قواعد البيانات والـ API" : "DATABASE & API",
      items: [
        {
          id: "projects",
          label: t.projects,
          icon: FolderGit2,
          badge: projectsCount,
          badgeType: "count" as const,
        },
        {
          id: "tables",
          label: t.tables,
          icon: Database,
        },
        {
          id: "sqlStudio",
          label: t.sqlStudio,
          icon: Code2,
          badge: "SQL",
          badgeType: "linux" as const,
        },
      ],
    },
    ...(canManageUsers
      ? [
          {
            title: isRtl ? "الأمان والصلاحيات" : "ACCESS & SECURITY",
            items: [
              {
                id: "usersControl",
                label: t.usersControl,
                icon: Users,
                badge: "RBAC",
                badgeType: "rbac" as const,
              },
            ],
          },
        ]
      : []),
  ];

  const getRoleBadgeClass = (role?: string) => {
    switch (role) {
      case "SUPER_ADMIN":
        return "bg-violet-500/15 text-violet-300 border-violet-500/30";
      case "ADMIN":
        return "bg-cyan-500/15 text-cyan-300 border-cyan-500/30";
      case "DEVELOPER":
        return "bg-emerald-500/15 text-emerald-300 border-emerald-500/30";
      case "VIEWER":
        return "bg-white/[0.06] text-slate-300 border-white/[0.12]";
      default:
        return "bg-white/[0.05] text-slate-400 border-white/[0.1]";
    }
  };

  const getRoleDisplay = (role?: string) => {
    if (!role) return isRtl ? "ضيف" : "GUEST";
    switch (role) {
      case "SUPER_ADMIN":
        return isRtl ? "مدير أعلى" : "SUPER ADMIN";
      case "ADMIN":
        return isRtl ? "مدير نظام" : "ADMIN";
      case "DEVELOPER":
        return isRtl ? "مطور" : "DEVELOPER";
      case "VIEWER":
        return isRtl ? "مشاهد" : "VIEWER";
      default:
        return role;
    }
  };

  const renderPermBadge = (allowed: boolean) => (
    <span
      className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-mono font-medium border ${
        allowed
          ? "bg-emerald-500/15 text-emerald-300 border-emerald-400/30"
          : "bg-white/[0.04] text-slate-400 border-white/[0.1]"
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          allowed ? "bg-emerald-400" : "bg-slate-500"
        }`}
      />
      {allowed ? (isRtl ? "مفعل" : "Allowed") : isRtl ? "محظور" : "Blocked"}
    </span>
  );

  const handleSelectTab = (id: string) => {
    onTabChange(id);
    onCloseMobile?.();
  };

  const sidebarContent = (isDrawer: boolean) => (
    <>
      <div className="space-y-4">
        {/* Studio Workspace Frosted Header */}
        <div className="rounded-xl glass-card border-gradient px-3 py-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-cyan-300 shadow-[0_0_8px_rgba(34,211,238,0.85)]" />
            </span>
            <span className="text-[11px] font-mono font-bold tracking-wider text-white uppercase">
              {isRtl ? "استوديو المنصة" : "ProjectOS Studio"}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[9px] font-mono font-bold text-cyan-200 bg-cyan-500/20 px-1.5 py-0.5 rounded-md border border-cyan-300/35">
              PROD
            </span>
            {isDrawer && onCloseMobile && (
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label={isRtl ? "إغلاق القائمة" : "Close navigation menu"}
                className="rounded-lg p-1 text-slate-300 hover:text-white hover:bg-white/[0.1] transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {/* Grouped Navigation */}
        <nav className="space-y-3.5" aria-label={isRtl ? "التنقل الرئيسي" : "Main navigation"}>
          {navigationGroups.map((group, groupIdx) => (
            <div key={groupIdx} className="space-y-1">
              <div className="px-2.5 py-1 text-[10px] font-mono font-semibold uppercase tracking-wider text-slate-300">
                {group.title}
              </div>
              <div className="space-y-1">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;

                  return (
                    <button
                      type="button"
                      key={item.id}
                      onClick={() => handleSelectTab(item.id)}
                      aria-current={isActive ? "page" : undefined}
                      className={`group relative flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs md:text-sm font-medium transition-all duration-150 ${
                        isActive
                          ? "bg-white/[0.11] text-white font-semibold border border-indigo-300/40 backdrop-blur-md shadow-[0_8px_20px_-6px_rgba(99,102,241,0.35),inset_0_1px_0_0_rgba(255,255,255,0.18)]"
                          : "text-slate-300 hover:bg-white/[0.06] hover:text-white hover:border-white/[0.12] border border-transparent"
                      }`}
                    >
                      {/* Active Gradient Indicator on Leading Edge */}
                      {isActive && (
                        <span
                          className="absolute start-0 inset-y-1.5 w-1 rounded-e-full bg-gradient-to-b from-indigo-300 to-cyan-300 shadow-[0_0_12px_rgba(34,211,238,0.8)]"
                          aria-hidden="true"
                        />
                      )}

                      <div className="flex items-center gap-2.5 min-w-0">
                        <Icon
                          className={`h-4 w-4 shrink-0 transition-colors ${
                            isActive
                              ? "text-cyan-300"
                              : "text-slate-400 group-hover:text-white"
                          }`}
                        />
                        <span className="truncate">{item.label}</span>
                      </div>

                      {/* Badges */}
                      {item.badge !== undefined && (
                        <div className="shrink-0 ms-2">
                          {item.badgeType === "count" && (
                            <span
                              className={`inline-flex min-w-[20px] items-center justify-center rounded-full px-2 py-0.5 text-[11px] font-mono font-medium tabular-nums transition-colors ${
                                isActive
                                  ? "bg-indigo-500/25 text-indigo-100 border border-indigo-300/40"
                                  : "bg-white/[0.06] text-slate-300 border border-white/[0.12] group-hover:text-white"
                              }`}
                            >
                              {item.badge}
                            </span>
                          )}

                          {item.badgeType === "linux" && (
                            <span className="inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 text-[10px] font-mono font-semibold tracking-wider bg-cyan-500/15 text-cyan-200 border border-cyan-400/35">
                              <span className="h-1.5 w-1.5 rounded-full bg-cyan-300 animate-pulse" />
                              {item.badge}
                            </span>
                          )}

                          {item.badgeType === "rbac" && (
                            <span className="inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-mono font-semibold tracking-wider bg-violet-500/15 text-violet-200 border border-violet-400/35">
                              {item.badge}
                            </span>
                          )}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
      </div>

      {/* User Role & Permissions Glass Footer Card */}
      <div className="mt-6 pt-3">
        <div className="rounded-xl glass-card border-gradient p-3 text-xs transition-all duration-150">
          {/* Header with Glass Shield Emblem */}
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500/25 to-cyan-500/20 text-cyan-200 border border-white/[0.22] shadow-[0_0_16px_-3px_rgba(99,102,241,0.4)] shrink-0">
              <Shield className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs font-semibold text-white truncate">
                  {currentUser?.name || (isRtl ? "جلسة عامة" : "Guest User")}
                </span>
                <span
                  className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-mono font-semibold uppercase tracking-wider border ${getRoleBadgeClass(
                    currentUser?.role
                  )}`}
                >
                  {getRoleDisplay(currentUser?.role)}
                </span>
              </div>
              <p className="text-[11px] text-slate-300 truncate mt-0.5 font-mono">
                {currentUser?.email || (isRtl ? "وضع القراءة والمراقبة" : "Read-only access")}
              </p>
            </div>
          </div>

          {/* Granular Permissions Section */}
          <div className="mt-3 pt-2.5 border-t border-white/[0.12]">
            <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-slate-300 mb-2 font-semibold">
              <span>{t.permissions}</span>
              <span className="text-cyan-300 font-mono">RBAC v2</span>
            </div>

            <div className="space-y-1.5 text-[11px]">
              <div className="flex items-center justify-between">
                <span className="text-slate-300">
                  {isRtl ? "استعلام SQL:" : "SQL Query:"}
                </span>
                {renderPermBadge(
                  Boolean(
                    currentUser?.permissions?.execute_sql ||
                      currentUser?.role === "SUPER_ADMIN"
                  )
                )}
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-300">
                  {isRtl ? "كتابة بيانات:" : "Write Data:"}
                </span>
                {renderPermBadge(
                  Boolean(
                    currentUser?.permissions?.write_records ||
                      currentUser?.role === "SUPER_ADMIN"
                  )
                )}
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-300">
                  {isRtl ? "تعديل المخطط:" : "Alter Schema:"}
                </span>
                {renderPermBadge(
                  Boolean(
                    currentUser?.permissions?.manage_schema ||
                      currentUser?.role === "SUPER_ADMIN"
                  )
                )}
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-300">
                  {isRtl ? "مراقبة الخادم:" : "Server Monitor:"}
                </span>
                {renderPermBadge(Boolean(currentUser?.permissions?.view_monitoring ?? true))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );

  return (
    <>
      {/* Desktop Static Sidebar */}
      <aside className="hidden lg:flex w-64 flex-shrink-0 glass-shell border-e border-white/[0.14] flex-col justify-between h-full select-none p-3 overflow-y-auto">
        {sidebarContent(false)}
      </aside>

      {/* Mobile & Tablet Slide-Over Glass Navigation Drawer */}
      {isMobileOpen && (
        <div
          dir={isRtl ? "rtl" : "ltr"}
          role="dialog"
          aria-modal="true"
          aria-label={isRtl ? "قائمة التنقل" : "Navigation menu"}
          onClick={onCloseMobile}
          className="fixed inset-0 z-50 flex lg:hidden bg-slate-950/65 backdrop-blur-md"
        >
          <aside
            onClick={(e) => e.stopPropagation()}
            className="w-72 max-w-[85vw] flex-shrink-0 glass-modal border-e border-white/[0.16] flex flex-col justify-between h-full select-none p-3.5 overflow-y-auto shadow-2xl"
          >
            {sidebarContent(true)}
          </aside>
        </div>
      )}
    </>
  );
}

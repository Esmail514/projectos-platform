"use client";

import { Bell, BookOpen, Globe, LogOut, Shield } from "lucide-react";
import { translations, type Language } from "@/lib/i18n";
import type { User } from "@/types";

interface NavbarProps {
  lang: Language;
  onLanguageChange: (lang: Language) => void;
  onOpenAlerts?: () => void;
  onOpenDocs?: () => void;
  currentUser: User | null;
  loggingOut: boolean;
  onLogout: () => void;
}

const actionClass = "flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-lg border border-cyber-border bg-cyber-card px-2.5 text-sm font-medium text-slate-200 transition-colors hover:border-cyber-accent hover:text-white sm:px-3";

export function Navbar({ lang, onLanguageChange, onOpenAlerts, onOpenDocs, currentUser, loggingOut, onLogout }: NavbarProps) {
  const t = translations[lang];
  const otherLanguage = lang === "ar" ? "en" : "ar";

  return (
    <header className="sticky top-0 z-30 border-b border-cyber-border bg-cyber-darker">
      <div className="flex min-h-16 flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-6">
        <a href="#projects" className="flex shrink-0 items-center gap-2.5 rounded-lg" aria-label="ProjectOS">
          <span className="grid size-9 place-items-center rounded-lg bg-sky-400/10 text-cyber-glow ring-1 ring-inset ring-sky-400/30">
            <Shield className="size-5" aria-hidden="true" />
          </span>
          <span className="text-base font-bold tracking-tight text-white">ProjectOS</span>
        </a>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          {currentUser && (
            <>
              {onOpenDocs && <button type="button" onClick={onOpenDocs} aria-label={t.apiDocs} className={actionClass}>
                <BookOpen className="size-4 text-cyber-glow" aria-hidden="true" />
                <span className="hidden lg:inline">{t.apiDocs}</span>
              </button>}
              {onOpenAlerts && currentUser.permissions?.manage_alerts && (
                <button type="button" onClick={onOpenAlerts} aria-label={t.settings} className={actionClass}>
                  <Bell className="size-4 text-amber-300" aria-hidden="true" />
                  <span className="hidden lg:inline">{t.settings}</span>
                </button>
              )}
            </>
          )}
          <button type="button" onClick={() => onLanguageChange(otherLanguage)} className={actionClass} lang={otherLanguage} aria-label={t.switchLanguage}>
            <Globe className="size-4 text-cyber-glow" aria-hidden="true" />
            <span className="hidden sm:inline">{t.switchLanguage}</span>
          </button>
          {currentUser && (
            <>
              <bdi className="mx-1 hidden max-w-44 truncate text-sm font-medium text-slate-300 xl:inline" title={currentUser.name || currentUser.email}>
                {currentUser.name || currentUser.email}
              </bdi>
              <button type="button" onClick={onLogout} disabled={loggingOut} aria-label={t.logout} className={actionClass}>
                <LogOut className="size-4" aria-hidden="true" />
                <span className="hidden lg:inline">{t.logout}</span>
              </button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

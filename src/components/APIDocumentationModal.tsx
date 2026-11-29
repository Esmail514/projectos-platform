"use client";

import React, { useState, useEffect } from "react";
import { Language, translations } from "@/lib/i18n";
import { authHeaders } from "@/lib/client-auth";
import { X, BookOpen, Terminal, Copy, Check } from "lucide-react";

interface Props {
  lang: Language;
  isOpen: boolean;
  onClose: () => void;
}

export function APIDocumentationModal({ lang, isOpen, onClose }: Props) {
  const t = translations[lang];
  const isRtl = lang === "ar";
  const [spec, setSpec] = useState<any>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    fetch("/api/v1/docs", { headers: authHeaders() })
      .then((r) => r.json())
      .then((data) => setSpec(data))
      .catch(() => {});

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const copySnippet = (key: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const paths = spec?.paths || {};
  const pathKeys = Object.keys(paths);

  return (
    <div
      dir={isRtl ? "rtl" : "ltr"}
      role="dialog"
      aria-modal="true"
      aria-labelledby="api-docs-modal-title"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-lg p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl max-h-[85vh] overflow-y-auto rounded-3xl glass-modal border-gradient p-6 space-y-6 relative"
      >
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-cyan-300/70 to-transparent" />

        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-white/[0.12] pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500/25 to-cyan-500/20 border border-white/[0.2] text-cyan-200 shrink-0">
              <BookOpen className="h-5 w-5" />
            </div>
            <div>
              <h2 id="api-docs-modal-title" className="text-lg font-bold text-white tracking-tight">{t.apiDocs}</h2>
              <p className="text-xs text-slate-300">
                {isRtl
                  ? "مواصفات OpenAPI 3.0 ونقاط الـ API المولدة تلقائياً"
                  : "OpenAPI 3.0 specification & auto-generated endpoints"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.cancel || "Close"}
            className="rounded-lg p-1.5 text-slate-300 hover:text-white hover:bg-white/[0.1] transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Endpoint Cards List */}
        {pathKeys.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-white/[0.16] glass-card py-12 px-6 text-center text-sm text-slate-300">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl glass-well text-cyan-300">
              <Terminal className="h-5 w-5" />
            </div>
            <p className="max-w-md leading-relaxed">
              {isRtl
                ? "لا توجد جداول معرفة بعد. أنشئ جداول في مشاريعك لتوليد نقاط REST تلقائياً!"
                : "No tables defined yet. Create tables in your projects to dynamically generate REST endpoints!"}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {pathKeys.map((path) => {
              const methods = paths[path];
              return (
                <div
                  key={path}
                  className="rounded-2xl glass-card p-4 space-y-3 hover:border-cyan-300/40 transition-colors"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span
                      dir="ltr"
                      className="font-mono text-sm font-semibold text-cyan-200 tracking-tight break-all"
                    >
                      {path}
                    </span>
                    <button
                      type="button"
                      onClick={() => copySnippet(path, path)}
                      className="inline-flex items-center gap-1.5 rounded-lg glass-pill px-2.5 py-1 text-xs font-medium text-slate-200 hover:text-white hover:border-cyan-300/45 transition-colors shrink-0"
                    >
                      {copiedKey === path ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-300" />
                          <span className="text-emerald-300">{t.copied}</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          <span>{t.copy}</span>
                        </>
                      )}
                    </button>
                  </div>

                  <div className="space-y-2">
                    {methods.get && (
                      <div className="flex items-center gap-3 rounded-xl glass-well px-3 py-2 text-xs">
                        <span className="rounded-md border border-cyan-400/35 bg-cyan-500/15 px-2 py-0.5 font-mono text-[11px] font-bold text-cyan-200 tracking-wider shrink-0">
                          GET
                        </span>
                        <span className="text-slate-200">{methods.get.summary}</span>
                      </div>
                    )}
                    {methods.post && (
                      <div className="flex items-center gap-3 rounded-xl glass-well px-3 py-2 text-xs">
                        <span className="rounded-md border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-200 tracking-wider shrink-0">
                          POST
                        </span>
                        <span className="text-slate-200">{methods.post.summary}</span>
                      </div>
                    )}
                    {methods.delete && (
                      <div className="flex items-center gap-3 rounded-xl glass-well px-3 py-2 text-xs">
                        <span className="rounded-md border border-rose-400/35 bg-rose-500/15 px-2 py-0.5 font-mono text-[11px] font-bold text-rose-200 tracking-wider shrink-0">
                          DELETE
                        </span>
                        <span className="text-slate-200">{methods.delete.summary}</span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

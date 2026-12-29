"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw, Shield, ShieldAlert, X } from "lucide-react";
import { ShimmerLines } from "@/components/Shimmer";
import type { Language } from "@/lib/i18n";
import type { AuditLogItem, Project } from "@/types";

interface FailureItem {
  id: string;
  path: string;
  method: string;
  statusCode: number;
  durationMs: number;
  createdAt: string;
}

export function SecurityAuditDrawer({
  lang,
  isOpen,
  project,
  onClose,
}: {
  lang: Language;
  isOpen: boolean;
  project?: Project;
  onClose: () => void;
}) {
  const ar = lang === "ar";
  const [tab, setTab] = useState<"audit" | "failures">("audit");
  const [logs, setLogs] = useState<(AuditLogItem & { project?: { name: string; slug: string } | null })[]>([]);
  const [failures, setFailures] = useState<FailureItem[]>([]);
  const [failureCount, setFailureCount] = useState(0);
  const [loading, setLoading] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      if (tab === "audit") {
        const url = project
          ? `/api/v1/monitoring/logs?projectId=${encodeURIComponent(project.id)}`
          : "/api/v1/monitoring/logs";
        const res = await fetch(url, { cache: "no-store" });
        const out = (await res.json().catch(() => null)) as { logs?: typeof logs } | null;
        if (res.ok && Array.isArray(out?.logs)) setLogs(out.logs);
      } else if (project) {
        const res = await fetch(`/api/v1/monitoring/failures?projectId=${encodeURIComponent(project.id)}`, {
          cache: "no-store",
        });
        const out = (await res.json().catch(() => null)) as { failures?: FailureItem[]; failureCount?: number } | null;
        if (res.ok) {
          setFailures(out?.failures ?? []);
          setFailureCount(out?.failureCount ?? 0);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [tab, project]);

  useEffect(() => {
    if (isOpen) void loadData();
  }, [isOpen, loadData]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end print:hidden">
      <div className="fixed inset-0 bg-black/65 backdrop-blur-sm" onClick={onClose} aria-hidden="true" />
      <aside
        role="dialog"
        aria-label={ar ? "سجل الأمن والتدقيق" : "Security & Audit Drawer"}
        className="relative z-10 flex h-full w-full max-w-lg flex-col border-s border-cyber-border bg-cyber-dark shadow-2xl"
      >
        <header className="flex items-center justify-between gap-2 border-b border-cyber-border px-5 py-4">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-white">
              <Shield className="size-4 text-emerald-400" aria-hidden="true" />
              {ar ? "درع الأمن وسجل التدقيق" : "Security & Audit Log"}
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              {project
                ? `${ar ? "نطاق المشروع:" : "Project scope:"} ${project.name}`
                : ar
                  ? "أحداث الأمان والنشاط على مستوى المنصة"
                  : "Platform-wide security and audit events"}
            </p>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => void loadData()}
              disabled={loading}
              aria-label={ar ? "تحديث" : "Refresh"}
              className="grid size-9 place-items-center rounded-lg text-slate-300 hover:bg-cyber-card hover:text-white"
            >
              <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={ar ? "إغلاق" : "Close"}
              className="grid size-9 place-items-center rounded-lg text-slate-300 hover:bg-cyber-card hover:text-white"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
        </header>

        <div className="flex gap-1 border-b border-cyber-border px-5 py-2.5 text-xs">
          <button
            type="button"
            onClick={() => setTab("audit")}
            className={`rounded-lg px-3 py-1.5 font-medium transition-colors ${
              tab === "audit" ? "bg-[#262626] text-white" : "text-slate-400 hover:text-white"
            }`}
          >
            {ar ? "سجل التدقيق" : "Audit Trail"} ({logs.length})
          </button>
          {project && (
            <button
              type="button"
              onClick={() => setTab("failures")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition-colors ${
                tab === "failures" ? "bg-rose-500/20 text-rose-200" : "text-slate-400 hover:text-white"
              }`}
            >
              <ShieldAlert className="size-3.5" aria-hidden="true" />
              {ar ? "الطلبات المرفوضة (24h)" : "Blocked / Failed (24h)"}
              {failureCount > 0 && <span className="font-mono">({failureCount})</span>}
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain p-5">
          {loading ? (
            <ShimmerLines count={6} />
          ) : tab === "audit" ? (
            !logs.length ? (
              <p className="py-10 text-center text-xs text-slate-400">
                {ar ? "لا توجد أحداث تدقيق مسجلة." : "No audit events recorded."}
              </p>
            ) : (
              <ul className="divide-y divide-cyber-border/60">
                {logs.map((item) => (
                  <li key={item.id} className="space-y-1 py-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                          item.action.includes("REVEAL") || item.action.includes("DELETE") || item.action.includes("REVOKE")
                            ? "bg-amber-500/15 text-amber-300"
                            : "bg-emerald-500/15 text-emerald-300"
                        }`}
                      >
                        {item.action}
                      </span>
                      <span className="font-mono text-[10px] text-slate-400" dir="ltr">
                        {String(item.createdAt).slice(0, 19).replace("T", " ")}
                      </span>
                    </div>
                    <p className="truncate font-mono text-slate-200" dir="ltr">
                      {item.target}
                    </p>
                    {item.ipAddress && (
                      <p className="font-mono text-[10px] text-slate-500" dir="ltr">
                        IP: {item.ipAddress}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )
          ) : !failures.length ? (
            <p className="py-10 text-center text-xs text-slate-400">
              {ar ? "ممتاز — لا توجد طلبات فاشلة أو مرفوضة خلال آخر 24 ساعة." : "Clean — no failed requests in the last 24h."}
            </p>
          ) : (
            <ul className="divide-y divide-cyber-border/60">
              {failures.map((f) => (
                <li key={f.id} className="space-y-1 py-2.5 text-xs" dir="ltr">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2">
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                          f.statusCode >= 500 ? "bg-rose-500/20 text-rose-300" : "bg-amber-500/20 text-amber-300"
                        }`}
                      >
                        {f.statusCode}
                      </span>
                      <span className="font-mono font-semibold text-slate-200">{f.method}</span>
                    </span>
                    <span className="font-mono text-[10px] text-slate-400">
                      {f.durationMs}ms · {f.createdAt.slice(11, 19)}
                    </span>
                  </div>
                  <p className="truncate font-mono text-[11px] text-slate-400">{f.path}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </aside>
    </div>
  );
}

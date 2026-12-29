"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Activity, Cpu, Database, HardDrive, RefreshCw, Server } from "lucide-react";
import type { Language } from "@/lib/i18n";
import type { SystemVitals } from "@/types";

interface HealthPayload {
  status: string;
  release?: string;
  cache?: { driver: string; connected: boolean; memoryEntries: number };
  clickhouse?: { enabled: boolean; connected: boolean; database?: string; version?: string };
}

function formatUptime(sec: number) {
  const days = Math.floor(sec / 86400);
  const hours = Math.floor((sec % 86400) / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

export function SystemPulsePopover({
  lang,
  canViewMonitoring,
}: {
  lang: Language;
  canViewMonitoring: boolean;
}) {
  const ar = lang === "ar";
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [health, setHealth] = useState<HealthPayload | null>(null);
  const [vitals, setVitals] = useState<SystemVitals | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const loadPulse = useCallback(async () => {
    setLoading(true);
    try {
      const [healthRes, vitalsRes] = await Promise.all([
        fetch("/api/health", { cache: "no-store" }),
        canViewMonitoring ? fetch("/api/v1/monitoring/vitals", { cache: "no-store" }) : Promise.resolve(null),
      ]);
      if (healthRes.ok) {
        setHealth((await healthRes.json()) as HealthPayload);
      }
      if (vitalsRes && vitalsRes.ok) {
        const out = (await vitalsRes.json()) as { vitals?: SystemVitals };
        if (out.vitals) setVitals(out.vitals);
      }
    } catch {
      // Optional health popover
    } finally {
      setLoading(false);
    }
  }, [canViewMonitoring]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next) void loadPulse();
  };

  const healthy =
    !health ||
    (health.status === "ok" &&
      health.cache?.connected !== false &&
      (!health.clickhouse?.enabled || health.clickhouse.connected));

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-label={ar ? "نبض النظام" : "System Pulse"}
        title={ar ? "حالة الخادم وقواعد البيانات" : "System & Engine Health"}
        className="inline-flex h-9 items-center gap-2 rounded-lg border border-cyber-border bg-cyber-dark px-2.5 text-xs font-medium text-slate-200 transition-colors hover:border-slate-500 hover:bg-cyber-card hover:text-white"
      >
        <span
          className={`size-2 rounded-full ${
            healthy
              ? "bg-emerald-400 shadow-[0_0_8px_rgba(62,207,142,0.75)]"
              : "bg-amber-400 shadow-[0_0_8px_rgba(245,158,11,0.75)]"
          }`}
        />
        <span className="hidden xl:inline">{ar ? "النظام" : "Pulse"}</span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={ar ? "نبض النظام" : "System Pulse"}
          className="absolute end-0 top-full z-50 mt-2 w-72 space-y-3 rounded-xl border border-cyber-border bg-cyber-dark p-4 text-xs shadow-2xl"
        >
          <div className="flex items-center justify-between gap-2 border-b border-cyber-border pb-2.5">
            <span className="flex items-center gap-1.5 font-semibold text-white">
              <Activity className="size-3.5 text-emerald-400" aria-hidden="true" />
              {ar ? "حالة المنصة والخادم" : "System Pulse"}
            </span>
            <button
              type="button"
              onClick={() => void loadPulse()}
              disabled={loading}
              aria-label={ar ? "تحديث" : "Refresh"}
              className="rounded p-1 text-slate-400 hover:bg-cyber-card hover:text-white"
            >
              <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
            </button>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between rounded-lg bg-cyber-darker px-3 py-2">
              <span className="flex items-center gap-2 text-slate-300">
                <Database className="size-3.5 text-sky-400" aria-hidden="true" />
                PostgreSQL
              </span>
              <span className={`font-semibold ${health?.status === "ok" ? "text-emerald-300" : "text-slate-400"}`}>
                {health?.status === "ok" ? (ar ? "متصل" : "Connected") : loading ? "…" : "—"}
              </span>
            </div>

            <div className="flex items-center justify-between rounded-lg bg-cyber-darker px-3 py-2">
              <span className="flex items-center gap-2 text-slate-300">
                <Server className="size-3.5 text-emerald-400" aria-hidden="true" />
                ClickHouse
              </span>
              <span
                className={`font-mono text-[11px] font-semibold ${
                  health?.clickhouse?.connected ? "text-emerald-300" : "text-amber-300"
                }`}
                dir="ltr"
              >
                {health?.clickhouse?.connected
                  ? `v${health.clickhouse.version || "OK"}`
                  : health?.clickhouse?.enabled
                    ? ar
                      ? "غير متصل"
                      : "Offline"
                    : ar
                      ? "معطّل"
                      : "Off"}
              </span>
            </div>

            <div className="flex items-center justify-between rounded-lg bg-cyber-darker px-3 py-2">
              <span className="flex items-center gap-2 text-slate-300">
                <HardDrive className="size-3.5 text-amber-400" aria-hidden="true" />
                Cache ({health?.cache?.driver ?? "redis"})
              </span>
              <span className={`font-semibold ${health?.cache?.connected ? "text-emerald-300" : "text-amber-300"}`}>
                {health?.cache?.connected ? (ar ? "متصل" : "Connected") : loading ? "…" : ar ? "احتياطي" : "Fallback"}
              </span>
            </div>
          </div>

          {vitals && (
            <div className="space-y-2 border-t border-cyber-border pt-2.5 text-[11px]">
              <div className="flex items-center justify-between text-slate-300">
                <span className="flex items-center gap-1.5">
                  <Cpu className="size-3.5 text-sky-400" aria-hidden="true" />
                  CPU ({vitals.cpuCores})
                </span>
                <span className="font-mono font-semibold text-white" dir="ltr">
                  {vitals.cpuUsage !== null ? `${vitals.cpuUsage}%` : "—"}
                </span>
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between text-slate-300">
                  <span>RAM</span>
                  <span className="font-mono text-white" dir="ltr">
                    {Math.round((vitals.usedMemoryMb / 1024) * 10) / 10} / {Math.round((vitals.totalMemoryMb / 1024) * 10) / 10} GB ({vitals.memoryUsagePercent}%)
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                  <div
                    className={`h-full rounded-full ${
                      vitals.memoryUsagePercent > 85 ? "bg-rose-500" : "bg-emerald-500"
                    }`}
                    style={{ width: `${Math.min(100, vitals.memoryUsagePercent)}%` }}
                  />
                </div>
              </div>
              <div className="flex items-center justify-between text-slate-400">
                <span>{ar ? "مدة التشغيل" : "Uptime"}</span>
                <span className="font-mono" dir="ltr">
                  {formatUptime(vitals.uptimeSeconds)} · {vitals.nodeVersion}
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

"use client";

import React, { useState, useEffect } from "react";
import { Language, translations } from "@/lib/i18n";
import { authHeaders } from "@/lib/client-auth";
import {
  SystemVitals,
  TelemetryStats,
  LinuxHostInfo,
  CpuTelemetryExtended,
  MemoryTelemetryExtended,
  StorageSummary,
  LinuxUsersData,
  PlatformUsersTelemetry,
  ProcessSummary,
  NetworkTelemetryData,
  DatabaseTelemetry,
  AlertSettings,
} from "@/types";
import {
  Cpu,
  HardDrive,
  Clock,
  Activity,
  Zap,
  Users,
  Server,
  Terminal,
  Network,
  Search,
  RefreshCw,
  AlertTriangle,
  UserCheck,
  CheckCircle2,
  Database,
  Radio,
  Layers,
  Shield,
  ShieldCheck,
  Key,
  Copy,
  Check,
  FileText,
  Sliders,
  FolderGit2,
  Lock,
  ArrowUpRight,
  TrendingUp,
  CircleDot,
  ServerCrash,
} from "lucide-react";

interface Props {
  lang: Language;
}

const SURFACE_HERO =
  "rounded-3xl glass-card border-gradient p-5 sm:p-6 relative overflow-hidden";
const SURFACE_CARD =
  "rounded-2xl glass-card transition-all";
const SURFACE_WELL = "rounded-xl glass-well";
const TABLE_CONTAINER = "overflow-x-auto rounded-xl glass-well";
const TABLE_HEAD =
  "bg-white/[0.05] text-slate-300 uppercase tracking-wider text-[10px] font-mono border-b border-white/[0.12]";
const TABLE_BODY = "divide-y divide-white/[0.07] font-mono";
const TABLE_ROW = "odd:bg-white/[0.02] hover:bg-indigo-500/[0.08] transition-colors";

function getProgressBarGradient(percent: number, variant: "default" | "storage" = "default") {
  if (percent > 85) return "bg-gradient-to-r from-rose-500 to-pink-500";
  if (percent > 70 || variant === "storage") return "bg-gradient-to-r from-amber-500 to-orange-400";
  return "bg-gradient-to-r from-indigo-500 to-cyan-400";
}

function getRoleBadgeStyle(role: string) {
  switch (role) {
    case "SUPER_ADMIN":
      return "bg-rose-500/15 text-rose-200 border border-rose-400/30";
    case "ADMIN":
      return "bg-amber-500/15 text-amber-200 border border-amber-400/30";
    case "DEVELOPER":
      return "bg-cyan-500/15 text-cyan-200 border border-cyan-400/30";
    default:
      return "bg-white/[0.08] text-slate-200 border border-white/[0.14]";
  }
}

export function ObservabilityCenter({ lang }: Props) {
  const t = translations[lang];
  const isRtl = lang === "ar";

  const [activeTab, setActiveTab] = useState<
    "overview" | "users" | "hardware" | "memory" | "storage" | "processes" | "network" | "telemetry"
  >("overview");

  // Users subtab: platform vs linux
  const [usersSubTab, setUsersSubTab] = useState<"platform" | "linux">("platform");

  // Telemetry state
  const [vitals, setVitals] = useState<SystemVitals | null>(null);
  const [stats, setStats] = useState<TelemetryStats | null>(null);
  const [host, setHost] = useState<LinuxHostInfo | null>(null);
  const [cpuExt, setCpuExt] = useState<CpuTelemetryExtended | null>(null);
  const [memExt, setMemExt] = useState<MemoryTelemetryExtended | null>(null);
  const [storage, setStorage] = useState<StorageSummary | null>(null);
  const [linuxUsers, setLinuxUsers] = useState<LinuxUsersData | null>(null);
  const [platformUsers, setPlatformUsers] = useState<PlatformUsersTelemetry | null>(null);
  const [processes, setProcesses] = useState<ProcessSummary | null>(null);
  const [network, setNetwork] = useState<NetworkTelemetryData | null>(null);
  const [database, setDatabase] = useState<DatabaseTelemetry | null>(null);
  const [alerts, setAlerts] = useState<AlertSettings | null>(null);

  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [copiedText, setCopiedText] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string>("");

  // Search & filter states
  const [platformUserSearch, setPlatformUserSearch] = useState("");
  const [platformRoleFilter, setPlatformRoleFilter] = useState("all");
  const [linuxUserSearch, setLinuxUserSearch] = useState("");
  const [linuxUserFilter, setLinuxUserFilter] = useState<"all" | "interactive" | "system">("all");
  const [procSearch, setProcSearch] = useState("");

  const fetchTelemetry = async (manual = false) => {
    if (manual) setIsRefreshing(true);
    try {
      const res = await fetch("/api/v1/monitoring/vitals", {
        headers: authHeaders(),
      });
      const json = await res.json();
      if (json.success) {
        if (json.vitals) setVitals(json.vitals);
        if (json.stats) setStats(json.stats);
        if (json.host) setHost(json.host);
        if (json.cpuExtended) setCpuExt(json.cpuExtended);
        if (json.memoryExtended) setMemExt(json.memoryExtended);
        if (json.storage) setStorage(json.storage);
        if (json.users) setLinuxUsers(json.users);
        if (json.platformUsers) setPlatformUsers(json.platformUsers);
        if (json.processes) setProcesses(json.processes);
        if (json.network) setNetwork(json.network);
        if (json.database) setDatabase(json.database);
        if (json.alerts) setAlerts(json.alerts);
        setLastUpdated(new Date().toLocaleTimeString());
      }
    } catch (err) {
      console.error("Failed to fetch full server telemetry:", err);
    } finally {
      setLoading(false);
      if (manual) setIsRefreshing(false);
    }
  };

  useEffect(() => {
    fetchTelemetry();
    const interval = setInterval(() => {
      if (typeof document === "undefined" || document.visibilityState === "visible") {
        fetchTelemetry(false);
      }
    }, 3000);
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        fetchTelemetry(false);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedText(id);
    setTimeout(() => setCopiedText(null), 2000);
  };

  const formatUptimeDisplay = (seconds: number) => {
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor((seconds % 86400) / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;
    if (days > 0) return `${days}d ${hours}h ${mins}m`;
    return `${hours}h ${mins}m ${secs}s`;
  };

  // Filtered platform users
  const filteredPlatformUsers = (platformUsers?.usersList || []).filter((u) => {
    const matchesSearch =
      u.name.toLowerCase().includes(platformUserSearch.toLowerCase()) ||
      u.email.toLowerCase().includes(platformUserSearch.toLowerCase()) ||
      u.role.toLowerCase().includes(platformUserSearch.toLowerCase());
    if (!matchesSearch) return false;
    if (platformRoleFilter !== "all" && u.role !== platformRoleFilter) return false;
    return true;
  });

  // Filtered linux users
  const filteredLinuxUsers = (linuxUsers?.systemUsers || []).filter((u) => {
    const matchesSearch =
      u.username.toLowerCase().includes(linuxUserSearch.toLowerCase()) ||
      u.home.toLowerCase().includes(linuxUserSearch.toLowerCase()) ||
      u.shell.toLowerCase().includes(linuxUserSearch.toLowerCase()) ||
      String(u.uid).includes(linuxUserSearch);
    if (!matchesSearch) return false;
    if (linuxUserFilter === "interactive") return u.isInteractive;
    if (linuxUserFilter === "system") return !u.isInteractive;
    return true;
  });

  // Filtered processes
  const filteredCpuProcs = (processes?.topByCpu || []).filter(
    (p) =>
      p.command.toLowerCase().includes(procSearch.toLowerCase()) ||
      p.user.toLowerCase().includes(procSearch.toLowerCase()) ||
      String(p.pid).includes(procSearch)
  );

  const filteredMemProcs = (processes?.topByMem || []).filter(
    (p) =>
      p.command.toLowerCase().includes(procSearch.toLowerCase()) ||
      p.user.toLowerCase().includes(procSearch.toLowerCase()) ||
      String(p.pid).includes(procSearch)
  );

  return (
    <div dir={isRtl ? "rtl" : "ltr"} className="space-y-6 text-slate-100 font-sans">
      {/* ======================================================== */}
      {/* ARCHITECTURAL COMMAND HERO HEADER                        */}
      {/* ======================================================== */}
      <div className={SURFACE_HERO}>
        {/* Top Prism Hairline Accent & Architectural Dot Grid */}
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-[2px] opacity-90"
          style={{
            background:
              "linear-gradient(90deg, rgba(99,102,241,0.15) 0%, rgba(99,102,241,0.85) 30%, rgba(34,211,238,0.85) 55%, rgba(139,92,246,0.85) 80%, rgba(99,102,241,0.15) 100%)",
          }}
        />
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(rgba(255,255,255,0.06)_1px,transparent_1px)] [background-size:20px_20px] [mask-image:linear-gradient(to_bottom,#000_20%,transparent_100%)] opacity-45" />
        <div className="pointer-events-none absolute top-0 end-0 h-72 w-72 -me-24 -mt-24 rounded-full bg-indigo-500/[0.12] blur-3xl"></div>
        <div className="pointer-events-none absolute bottom-0 start-0 h-56 w-56 -ms-20 -mb-24 rounded-full bg-cyan-400/[0.08] blur-3xl"></div>

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 relative z-10">
          <div>
            <div className="flex items-start sm:items-center gap-3.5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500/25 via-violet-500/15 to-cyan-500/20 border border-indigo-400/35 text-indigo-200 shadow-[0_0_26px_-4px_rgba(99,102,241,0.5),inset_0_1px_0_0_rgba(255,255,255,0.16)]">
                <Activity className="h-5 w-5 text-cyan-300" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <h1 className="text-lg sm:text-xl font-extrabold text-white tracking-tight">
                    {t.allMonitoringThings}
                  </h1>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-cyan-500/10 border border-cyan-400/30 px-2.5 py-0.5 text-[10px] font-mono font-semibold text-cyan-300 tracking-wide">
                    <span className="h-1.5 w-1.5 rounded-full bg-cyan-400 animate-pulse shadow-[0_0_8px_rgba(34,211,238,0.8)]"></span>
                    360° LIVE TELEMETRY
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] font-mono text-slate-200">
                  <span className="rounded-md glass-well px-2 py-0.5 text-slate-100">
                    {host?.osName || "Linux Server"}
                  </span>
                  <span className="rounded-md glass-well px-2 py-0.5 text-slate-300" dir="ltr">
                    Kernel {host?.kernel || "6.8"}
                  </span>
                  <span className="rounded-md glass-well px-2 py-0.5 text-indigo-200" dir="ltr">
                    Host: {host?.hostname || "localhost"}
                  </span>
                  <span className="rounded-md glass-well px-2 py-0.5 text-cyan-200" dir="ltr">
                    Node {vitals?.nodeVersion || "v20"}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 self-start md:self-center">
            <div className="flex items-center gap-2 rounded-xl glass-well px-3 py-2 text-xs text-slate-200 font-mono">
              <span
                className={`h-2 w-2 rounded-full ${
                  loading
                    ? "bg-indigo-400 animate-ping"
                    : "bg-emerald-400 animate-pulse shadow-[0_0_8px_rgba(16,185,129,0.7)]"
                }`}
              ></span>
              <span>Real-Time (3s)</span>
              {lastUpdated && (
                <span className="text-[11px] text-slate-400 tabular-nums" dir="ltr">
                  [{lastUpdated}]
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => fetchTelemetry(true)}
              disabled={isRefreshing}
              className="flex items-center gap-2 rounded-xl glass-pill hover:bg-white/[0.12] hover:border-cyan-300/45 px-3.5 py-2 text-xs font-semibold text-white transition-all disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin text-cyan-300" : "text-indigo-200"}`}
              />
              <span>{isRefreshing ? "..." : t.status}</span>
            </button>
          </div>
        </div>

        {/* Sleek Frosted Glass Segmented Tab Dock */}
        <div className="relative z-10 mt-6 flex items-center gap-1.5 glass-well p-1.5 rounded-2xl overflow-x-auto scrollbar-none">
          {[
            { id: "overview", label: t.overview, icon: Activity },
            {
              id: "users",
              label: t.users360,
              icon: Users,
              badge: `${platformUsers?.activeSessionsCount || 0} active`,
              highlight: true,
            },
            { id: "hardware", label: t.hardwareTab, icon: Cpu, badge: `${vitals?.cpuUsage ?? 0}%` },
            { id: "memory", label: t.memoryTab, icon: Layers, badge: `${vitals?.memoryUsagePercent ?? 0}%` },
            { id: "storage", label: t.storageTab, icon: HardDrive, badge: `${storage?.usePercent ?? 0}%` },
            { id: "processes", label: t.processesTab, icon: Terminal, badge: processes?.total },
            { id: "network", label: t.networkTab, icon: Network, badge: network?.listeningPorts?.length },
            { id: "telemetry", label: t.databaseTab, icon: Database, badge: `${database?.totalRecords || 0} recs` },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                type="button"
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={`relative flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium whitespace-nowrap transition-all ${
                  isActive
                    ? "bg-white/[0.14] text-white border border-indigo-300/45 backdrop-blur-md shadow-[0_4px_16px_-2px_rgba(99,102,241,0.35),inset_0_1px_0_0_rgba(255,255,255,0.2)] font-semibold"
                    : "text-slate-300 hover:text-white hover:bg-white/[0.08] border border-transparent"
                }`}
              >
                <Icon className={`h-4 w-4 ${isActive ? "text-cyan-300" : "text-slate-300"}`} />
                <span>{tab.label}</span>
                {tab.badge !== undefined && tab.badge !== null && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-mono tabular-nums transition-colors ${
                      isActive
                        ? "bg-indigo-500/30 text-indigo-100 font-bold border border-indigo-300/40"
                        : tab.highlight
                        ? "bg-violet-500/20 text-violet-200 border border-violet-300/35"
                        : "bg-white/[0.07] text-slate-300 border border-white/[0.12]"
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* ======================================================== */}
      {/* TAB 1: OVERVIEW (360° Panoramic Live Summary)             */}
      {/* ======================================================== */}
      {activeTab === "overview" && (
        <div className="space-y-6">
          {/* System Health Score Banner */}
          <div
            className={`${SURFACE_CARD} p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 relative overflow-hidden`}
          >
            <div className="pointer-events-none absolute top-0 start-0 h-32 w-64 -ms-12 -mt-12 rounded-full bg-emerald-500/[0.06] blur-2xl"></div>

            <div className="flex items-center gap-3.5 relative z-10">
              <div className="rounded-xl bg-emerald-500/10 p-2.5 text-emerald-400 border border-emerald-500/25 shadow-[0_0_18px_-4px_rgba(16,185,129,0.35)]">
                <CheckCircle2 className="h-5 w-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-semibold text-white tracking-tight">{t.systemHealthScore}</h3>
                  <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-mono font-bold text-emerald-300">
                    99.8% OPTIMAL
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-0.5">{t.healthySystem}</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 text-xs font-mono relative z-10">
              <div className={`${SURFACE_WELL} px-3 py-1.5 text-start`}>
                <span className="text-[10px] text-slate-400 block font-sans">{t.activeSessions}</span>
                <span className="font-semibold text-white tabular-nums" dir="ltr">
                  {platformUsers?.activeSessionsCount || 0} Web / {linuxUsers?.activeSessionsCount || 0} OS
                </span>
              </div>
              <div className={`${SURFACE_WELL} px-3 py-1.5 text-start`}>
                <span className="text-[10px] text-slate-400 block font-sans">DB Records</span>
                <span className="font-semibold text-cyan-400 tabular-nums" dir="ltr">
                  {database?.totalRecords || 0} Records
                </span>
              </div>
              <div className={`${SURFACE_WELL} px-3 py-1.5 text-start`}>
                <span className="text-[10px] text-slate-400 block font-sans">{t.totalRequests}</span>
                <span className="font-semibold text-indigo-300 tabular-nums" dir="ltr">
                  {stats?.totalRequests || 0} calls
                </span>
              </div>
            </div>
          </div>

          {/* 6 High-Contrast KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
            {/* 1. CPU Load */}
            <div
              role="button"
              tabIndex={0}
              onClick={() => setActiveTab("hardware")}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setActiveTab("hardware");
                }
              }}
              className={`${SURFACE_CARD} p-4 hover:border-indigo-400/35 hover:bg-white/[0.08] cursor-pointer transition-all duration-200 group flex flex-col justify-between focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70`}
            >
              <div>
                <div className="flex items-center justify-between text-slate-400 text-xs font-medium">
                  <span>{t.cpuUsage}</span>
                  <div className="p-1.5 rounded-lg glass-well text-slate-300 group-hover:text-cyan-300 group-hover:border-indigo-400/35 transition-colors">
                    <Cpu className="h-3.5 w-3.5" />
                  </div>
                </div>
                <div className="mt-3 flex items-baseline gap-1">
                  <span className="text-3xl font-extrabold font-mono tabular-nums tracking-tight text-white">
                    {vitals?.cpuUsage ?? "--"}
                  </span>
                  <span className="text-sm font-mono text-slate-400">%</span>
                </div>
              </div>
              <div className="mt-3">
                <div className="h-1.5 w-full bg-white/[0.1] rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${getProgressBarGradient(
                      vitals?.cpuUsage || 0
                    )}`}
                    style={{ width: `${vitals?.cpuUsage || 0}%` }}
                  ></div>
                </div>
                <span className="mt-2 text-[11px] text-slate-400 font-mono tabular-nums block truncate" dir="ltr">
                  {vitals?.cpuCores} Cores • Load: {host?.loadAvg?.[0] || 0}
                </span>
              </div>
            </div>

            {/* 2. RAM & Swap */}
            <div
              role="button"
              tabIndex={0}
              onClick={() => setActiveTab("memory")}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setActiveTab("memory");
                }
              }}
              className={`${SURFACE_CARD} p-4 hover:border-indigo-400/35 hover:bg-white/[0.08] cursor-pointer transition-all duration-200 group flex flex-col justify-between focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70`}
            >
              <div>
                <div className="flex items-center justify-between text-slate-400 text-xs font-medium">
                  <span>{t.ramUsage}</span>
                  <div className="p-1.5 rounded-lg glass-well text-slate-300 group-hover:text-cyan-300 group-hover:border-indigo-400/35 transition-colors">
                    <Layers className="h-3.5 w-3.5" />
                  </div>
                </div>
                <div className="mt-3 flex items-baseline gap-1">
                  <span className="text-3xl font-extrabold font-mono tabular-nums tracking-tight text-white">
                    {vitals?.memoryUsagePercent ?? "--"}
                  </span>
                  <span className="text-sm font-mono text-slate-400">%</span>
                </div>
              </div>
              <div className="mt-3">
                <div className="h-1.5 w-full bg-white/[0.1] rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${getProgressBarGradient(
                      vitals?.memoryUsagePercent || 0
                    )}`}
                    style={{ width: `${vitals?.memoryUsagePercent || 0}%` }}
                  ></div>
                </div>
                <span className="mt-2 text-[11px] text-slate-400 font-mono tabular-nums block truncate" dir="ltr">
                  {vitals?.usedMemoryMb} / {vitals?.totalMemoryMb} MB
                </span>
              </div>
            </div>

            {/* 3. Storage & Disks */}
            <div
              role="button"
              tabIndex={0}
              onClick={() => setActiveTab("storage")}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setActiveTab("storage");
                }
              }}
              className={`${SURFACE_CARD} p-4 hover:border-amber-400/35 hover:bg-white/[0.08] cursor-pointer transition-all duration-200 group flex flex-col justify-between focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70`}
            >
              <div>
                <div className="flex items-center justify-between text-slate-400 text-xs font-medium">
                  <span>{t.storageDisks}</span>
                  <div className="p-1.5 rounded-lg glass-well text-amber-300/80 group-hover:text-amber-300 group-hover:border-amber-400/35 transition-colors">
                    <HardDrive className="h-3.5 w-3.5" />
                  </div>
                </div>
                <div className="mt-3 flex items-baseline gap-1">
                  <span className="text-3xl font-extrabold font-mono tabular-nums tracking-tight text-white">
                    {storage?.usePercent ?? 0}
                  </span>
                  <span className="text-sm font-mono text-slate-400">%</span>
                </div>
              </div>
              <div className="mt-3">
                <div className="h-1.5 w-full bg-white/[0.1] rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${getProgressBarGradient(
                      storage?.usePercent || 0,
                      "storage"
                    )}`}
                    style={{ width: `${storage?.usePercent || 0}%` }}
                  ></div>
                </div>
                <span className="mt-2 text-[11px] text-slate-400 font-mono tabular-nums block truncate" dir="ltr">
                  {storage?.usedGb} / {storage?.totalGb} GB Used
                </span>
              </div>
            </div>

            {/* 4. Users 360° (Platform + Linux) */}
            <div
              role="button"
              tabIndex={0}
              onClick={() => setActiveTab("users")}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setActiveTab("users");
                }
              }}
              className={`${SURFACE_CARD} p-4 hover:border-violet-400/40 hover:bg-white/[0.08] cursor-pointer transition-all duration-200 group flex flex-col justify-between focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70`}
            >
              <div>
                <div className="flex items-center justify-between text-slate-400 text-xs font-medium">
                  <span>{t.users360}</span>
                  <div className="p-1.5 rounded-lg glass-well text-violet-300 group-hover:text-violet-200 group-hover:border-violet-400/35 transition-colors">
                    <Users className="h-3.5 w-3.5" />
                  </div>
                </div>
                <div className="mt-3 flex items-baseline gap-1.5">
                  <span className="text-3xl font-extrabold font-mono tabular-nums tracking-tight text-white">
                    {platformUsers?.totalUsers || 0}
                  </span>
                  <span className="text-xs font-mono text-violet-400">users</span>
                </div>
              </div>
              <div className="mt-3">
                <div className="flex items-center gap-1.5 text-[11px]">
                  <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse shadow-[0_0_8px_rgba(16,185,129,0.7)]"></span>
                  <span className="text-emerald-400 font-medium font-mono tabular-nums">
                    {platformUsers?.activeSessionsCount || 0} live sessions
                  </span>
                </div>
                <span className="mt-1 text-[11px] text-slate-400 font-mono tabular-nums block truncate" dir="ltr">
                  {linuxUsers?.totalSystemUsers || 0} Linux OS accounts
                </span>
              </div>
            </div>

            {/* 5. Network Traffic & Ports */}
            <div
              role="button"
              tabIndex={0}
              onClick={() => setActiveTab("network")}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setActiveTab("network");
                }
              }}
              className={`${SURFACE_CARD} p-4 hover:border-cyan-400/35 hover:bg-white/[0.08] cursor-pointer transition-all duration-200 group flex flex-col justify-between focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70`}
            >
              <div>
                <div className="flex items-center justify-between text-slate-400 text-xs font-medium">
                  <span>{t.networkPorts}</span>
                  <div className="p-1.5 rounded-lg glass-well text-cyan-300/80 group-hover:text-cyan-300 group-hover:border-cyan-400/35 transition-colors">
                    <Network className="h-3.5 w-3.5" />
                  </div>
                </div>
                <div className="mt-3 flex items-baseline gap-1.5">
                  <span className="text-3xl font-extrabold font-mono tabular-nums tracking-tight text-white">
                    {network?.listeningPorts?.length || 0}
                  </span>
                  <span className="text-xs font-mono text-slate-400">ports</span>
                </div>
              </div>
              <div className="mt-3">
                <span className="text-[11px] text-cyan-400 block truncate font-mono tabular-nums" dir="ltr">
                  {network?.connectionsSummary?.established || 0} Active TCP Conns
                </span>
                <span className="mt-1 text-[11px] text-slate-400 font-mono tabular-nums block truncate" dir="ltr">
                  {network?.interfaces?.length || 0} Net Interfaces
                </span>
              </div>
            </div>

            {/* 6. Database & Vitals */}
            <div
              role="button"
              tabIndex={0}
              onClick={() => setActiveTab("telemetry")}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setActiveTab("telemetry");
                }
              }}
              className={`${SURFACE_CARD} p-4 hover:border-indigo-400/35 hover:bg-white/[0.08] cursor-pointer transition-all duration-200 group flex flex-col justify-between focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70`}
            >
              <div>
                <div className="flex items-center justify-between text-slate-400 text-xs font-medium">
                  <span>{t.databaseTelemetry}</span>
                  <div className="p-1.5 rounded-lg glass-well text-indigo-300 group-hover:text-indigo-200 group-hover:border-indigo-400/35 transition-colors">
                    <Database className="h-3.5 w-3.5" />
                  </div>
                </div>
                <div className="mt-3 flex items-baseline gap-1.5">
                  <span className="text-3xl font-extrabold font-mono tabular-nums tracking-tight text-white">
                    {database?.totalRecords || 0}
                  </span>
                  <span className="text-xs font-mono text-slate-400">recs</span>
                </div>
              </div>
              <div className="mt-3">
                <span className="text-[11px] text-slate-300 block truncate font-mono tabular-nums" dir="ltr">
                  Size: {database?.dbSizeFormatted || "0 B"}
                </span>
                <span className="mt-1 text-[11px] text-slate-400 font-mono tabular-nums block truncate" dir="ltr">
                  {database?.totalProjects || 0} Projs • {database?.totalTables || 0} Tables
                </span>
              </div>
            </div>
          </div>

          {/* Panoramic Subsystem Status Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Card 1: Users & Sessions Quick Spotlight */}
            <div className={`${SURFACE_CARD} p-5 space-y-4`}>
              <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-violet-400" />
                  <h3 className="text-sm font-semibold text-white tracking-tight">{t.users360}</h3>
                </div>
                <button
                  onClick={() => setActiveTab("users")}
                  className="text-xs text-indigo-300 hover:text-cyan-300 font-mono font-medium flex items-center gap-1 transition-colors"
                >
                  <span>{isRtl ? "عرض الكل" : "View All"}</span>
                  <ArrowUpRight className={`h-3 w-3 ${isRtl ? "-scale-x-100" : ""}`} />
                </button>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between rounded-xl glass-well border-violet-400/30 p-3 text-xs">
                  <div>
                    <span className="text-violet-300 font-medium block">{t.activeWebSessions}</span>
                    <span className="text-[11px] text-slate-400 font-mono">Platform JWT & session tokens</span>
                  </div>
                  <span className="text-lg font-bold text-white font-mono tabular-nums" dir="ltr">
                    {platformUsers?.activeSessionsCount || 0}
                  </span>
                </div>

                <div className="flex items-center justify-between rounded-xl glass-well p-3 text-xs">
                  <div>
                    <span className="text-slate-100 font-medium block">{t.registeredUsers}</span>
                    <span className="text-[11px] text-slate-400 font-mono">Total registered accounts</span>
                  </div>
                  <span className="text-lg font-bold text-white font-mono tabular-nums" dir="ltr">
                    {platformUsers?.totalUsers || 0}
                  </span>
                </div>

                <div className="flex items-center justify-between rounded-xl glass-well border-emerald-400/30 p-3 text-xs">
                  <div>
                    <span className="text-emerald-400 font-medium block">{t.terminalSessions}</span>
                    <span className="text-[11px] text-slate-400 font-mono">Active SSH & TTY logins</span>
                  </div>
                  <span className="text-lg font-bold text-emerald-400 font-mono tabular-nums" dir="ltr">
                    {linuxUsers?.activeSessionsCount || 0}
                  </span>
                </div>
              </div>
            </div>

            {/* Card 2: Hardware & Host Overview */}
            <div className={`${SURFACE_CARD} p-5 space-y-4`}>
              <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
                <div className="flex items-center gap-2">
                  <Server className="h-4 w-4 text-cyan-400" />
                  <h3 className="text-sm font-semibold text-white tracking-tight">{t.systemVitals}</h3>
                </div>
                <button
                  onClick={() => setActiveTab("hardware")}
                  className="text-xs text-indigo-300 hover:text-cyan-300 font-mono font-medium flex items-center gap-1 transition-colors"
                >
                  <span>{isRtl ? "التفاصيل" : "Details"}</span>
                  <ArrowUpRight className={`h-3 w-3 ${isRtl ? "-scale-x-100" : ""}`} />
                </button>
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex justify-between py-1.5 border-b border-white/[0.06]">
                  <span className="text-slate-400">{t.osDistro}:</span>
                  <span className="font-medium text-white">{host?.osName || "Linux"}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-white/[0.06]">
                  <span className="text-slate-400">{t.kernel}:</span>
                  <span className="font-mono text-cyan-300 tabular-nums" dir="ltr">
                    {host?.kernel || "6.8.0"}
                  </span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-white/[0.06]">
                  <span className="text-slate-400">{t.uptime}:</span>
                  <span className="font-mono text-emerald-400 font-semibold tabular-nums" dir="ltr">
                    {host?.uptimeFormatted || formatUptimeDisplay(vitals?.uptimeSeconds || 0)}
                  </span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-white/[0.06]">
                  <span className="text-slate-400">{t.loadAverage}:</span>
                  <span className="font-mono text-amber-400 font-medium tabular-nums" dir="ltr">
                    {host?.loadAvg?.join(", ") || "-"}
                  </span>
                </div>
                <div className="flex justify-between py-1.5">
                  <span className="text-slate-400">{t.fileDescriptors}:</span>
                  <span className="font-mono text-slate-200 tabular-nums" dir="ltr">
                    {host?.openFileDescriptors || 0} open
                  </span>
                </div>
              </div>
            </div>

            {/* Card 3: Storage & Database Health */}
            <div className={`${SURFACE_CARD} p-5 space-y-4`}>
              <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
                <div className="flex items-center gap-2">
                  <Database className="h-4 w-4 text-amber-400" />
                  <h3 className="text-sm font-semibold text-white tracking-tight">
                    {isRtl ? "صحة قاعدة البيانات والأقراص" : "Database & Disk Health"}
                  </h3>
                </div>
                <button
                  onClick={() => setActiveTab("telemetry")}
                  className="text-xs text-indigo-300 hover:text-cyan-300 font-mono font-medium flex items-center gap-1 transition-colors"
                >
                  <span>{isRtl ? "فحص" : "Inspect"}</span>
                  <ArrowUpRight className={`h-3 w-3 ${isRtl ? "-scale-x-100" : ""}`} />
                </button>
              </div>

              <div className="space-y-3">
                <div className={`${SURFACE_WELL} p-3`}>
                  <div className="flex items-center justify-between text-xs font-medium">
                    <span className="text-white">{isRtl ? "التخزين الفعلي" : "Physical Storage"}</span>
                    <span className="text-slate-400 font-mono tabular-nums" dir="ltr">
                      {storage?.usedGb} / {storage?.totalGb} GB ({storage?.usePercent}%)
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 w-full bg-white/[0.1] rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${getProgressBarGradient(
                        storage?.usePercent || 0,
                        "storage"
                      )}`}
                      style={{ width: `${storage?.usePercent || 0}%` }}
                    ></div>
                  </div>
                </div>

                <div className={`${SURFACE_WELL} p-3`}>
                  <div className="flex items-center justify-between text-xs font-medium">
                    <span className="text-white">SQLite Database Storage</span>
                    <span className="text-cyan-400 font-mono font-bold tabular-nums" dir="ltr">
                      {database?.dbSizeFormatted || "0 B"}
                    </span>
                  </div>
                  <div className="mt-2 text-[11px] text-slate-400 flex justify-between font-mono tabular-nums">
                    <span>{database?.totalTables || 0} Tables</span>
                    <span className="text-indigo-300 font-medium">{database?.totalRecords || 0} Rows</span>
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs pt-1">
                  <span className="text-slate-400">
                    {isRtl ? "تنبيهات القنوات المتعددة:" : "Multi-Channel Alerts:"}
                  </span>
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-mono font-medium ${
                        alerts?.isTelegramEnabled
                          ? "bg-emerald-500/10 text-emerald-300 border border-emerald-500/25"
                          : "bg-white/[0.08] text-slate-300 border border-white/[0.12]"
                      }`}
                    >
                      Telegram {alerts?.isTelegramEnabled ? "ON" : "OFF"}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-mono font-medium ${
                        alerts?.isDiscordEnabled
                          ? "bg-emerald-500/10 text-emerald-300 border border-emerald-500/25"
                          : "bg-white/[0.08] text-slate-300 border border-white/[0.12]"
                      }`}
                    >
                      Discord {alerts?.isDiscordEnabled ? "ON" : "OFF"}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* TAB 2: USERS 360° (Deep Focus on Platform + OS Users)    */}
      {/* ======================================================== */}
      {activeTab === "users" && (
        <div className="space-y-6">
          {/* Sub-navigation between Platform Users & Linux OS Users */}
          <div className="flex flex-wrap items-center gap-2 border-b border-white/[0.06] pb-4">
            <button
              onClick={() => setUsersSubTab("platform")}
              className={`flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-all ${
                usersSubTab === "platform"
                  ? "bg-gradient-to-r from-cyan-500/20 to-indigo-500/20 text-white border border-cyan-400/40 shadow-[0_4px_16px_rgba(6,182,212,0.2)] backdrop-blur-md"
                  : "glass-well text-slate-300 hover:text-white hover:bg-white/[0.08]"
              }`}
            >
              <Shield className={`h-4 w-4 ${usersSubTab === "platform" ? "text-violet-300" : "text-slate-400"}`} />
              <span>{t.platformUsers}</span>
              <span className="rounded-full bg-white/[0.08] border border-white/[0.14] text-slate-100 px-2 py-0.5 text-[10px] font-mono tabular-nums">
                {platformUsers?.totalUsers || 0}
              </span>
            </button>

            <button
              onClick={() => setUsersSubTab("linux")}
              className={`flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-all ${
                usersSubTab === "linux"
                  ? "bg-gradient-to-r from-cyan-500/20 to-indigo-500/20 text-white border border-cyan-400/40 shadow-[0_4px_16px_rgba(6,182,212,0.2)] backdrop-blur-md"
                  : "glass-well text-slate-300 hover:text-white hover:bg-white/[0.08]"
              }`}
            >
              <Terminal className={`h-4 w-4 ${usersSubTab === "linux" ? "text-cyan-300" : "text-slate-400"}`} />
              <span>{t.linuxOsUsers}</span>
              <span className="rounded-full bg-white/[0.08] border border-white/[0.14] text-slate-100 px-2 py-0.5 text-[10px] font-mono tabular-nums">
                {linuxUsers?.totalSystemUsers || 0}
              </span>
            </button>
          </div>

          {/* --- SECTION A: PLATFORM APPLICATION USERS & SESSIONS --- */}
          {usersSubTab === "platform" && (
            <div className="space-y-6">
              {/* Top Platform KPI Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                <div className={`${SURFACE_CARD} p-4 text-start`}>
                  <span className="text-xs text-slate-400 font-medium">{t.registeredUsers}</span>
                  <p className="mt-2 text-2xl font-bold text-white font-mono tabular-nums">
                    {platformUsers?.totalUsers || 0}
                  </p>
                </div>
                <div className={`${SURFACE_CARD} border-emerald-400/30 p-4 text-start`}>
                  <span className="text-xs text-emerald-300 font-medium">{t.activeAccounts}</span>
                  <p className="mt-2 text-2xl font-bold text-white font-mono tabular-nums">
                    {platformUsers?.activeUsers || 0}
                  </p>
                </div>
                <div className={`${SURFACE_CARD} border-violet-400/30 p-4 text-start`}>
                  <span className="text-xs text-violet-300 font-medium">{t.activeWebSessions}</span>
                  <p className="mt-2 text-2xl font-bold text-white font-mono tabular-nums">
                    {platformUsers?.activeSessionsCount || 0}
                  </p>
                </div>
                <div className={`${SURFACE_CARD} p-4 text-start`}>
                  <span className="text-xs text-slate-400 font-medium">{t.apiKeysCount}</span>
                  <p className="mt-2 text-2xl font-bold text-cyan-400 font-mono tabular-nums">
                    {platformUsers?.totalApiKeys || 0}
                  </p>
                </div>
                <div className={`${SURFACE_CARD} p-4 text-start`}>
                  <span className="text-xs text-slate-400 font-medium">{t.customPermsCount}</span>
                  <p className="mt-2 text-2xl font-bold text-indigo-300 font-mono tabular-nums">
                    {platformUsers?.customPermissionsCount || 0}
                  </p>
                </div>
                <div className={`${SURFACE_CARD} p-4 text-start`}>
                  <span className="text-xs text-slate-400 font-medium">{t.inactiveAccounts}</span>
                  <p className="mt-2 text-2xl font-bold text-slate-400 font-mono tabular-nums">
                    {platformUsers?.inactiveUsers || 0}
                  </p>
                </div>
              </div>

              {/* Roles Breakdown */}
              <div className={`${SURFACE_CARD} p-5 space-y-3`}>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-indigo-400" />
                    <h3 className="text-sm font-semibold text-white tracking-tight">{t.rolesDistribution}</h3>
                  </div>
                  <span className="text-xs text-slate-400 font-mono">
                    {isRtl ? "مصفوفة حوكمة الصلاحيات (RBAC)" : "RBAC Governance Matrix"}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono">
                  <div className="rounded-xl glass-well border-rose-400/30 p-3 text-start">
                    <span className="text-[11px] font-semibold text-rose-400 uppercase font-sans">{t.superAdmin}</span>
                    <p className="mt-1 text-xl font-bold text-white tabular-nums">
                      {platformUsers?.roleDistribution.superAdmin || 0}
                    </p>
                    <span className="text-[10px] text-slate-400 font-sans">
                      {isRtl ? "صلاحيات شاملة غير مقيدة" : "Unrestricted Access"}
                    </span>
                  </div>
                  <div className="rounded-xl glass-well border-amber-400/30 p-3 text-start">
                    <span className="text-[11px] font-semibold text-amber-400 uppercase font-sans">{t.admin}</span>
                    <p className="mt-1 text-xl font-bold text-white tabular-nums">
                      {platformUsers?.roleDistribution.admin || 0}
                    </p>
                    <span className="text-[10px] text-slate-400 font-sans">
                      {isRtl ? "إدارة النظام" : "System Management"}
                    </span>
                  </div>
                  <div className="rounded-xl glass-well border-cyan-400/30 p-3 text-start">
                    <span className="text-[11px] font-semibold text-cyan-400 uppercase font-sans">{t.developer}</span>
                    <p className="mt-1 text-xl font-bold text-white tabular-nums">
                      {platformUsers?.roleDistribution.developer || 0}
                    </p>
                    <span className="text-[10px] text-slate-400 font-sans">
                      {isRtl ? "المشاريع والمخططات" : "Projects & Schema"}
                    </span>
                  </div>
                  <div className={`${SURFACE_WELL} p-3 text-start`}>
                    <span className="text-[11px] font-semibold text-slate-400 uppercase font-sans">{t.viewer}</span>
                    <p className="mt-1 text-xl font-bold text-white tabular-nums">
                      {platformUsers?.roleDistribution.viewer || 0}
                    </p>
                    <span className="text-[10px] text-slate-400 font-sans">
                      {isRtl ? "مراجعة وقراءة فقط" : "Read-Only Audits"}
                    </span>
                  </div>
                </div>
              </div>

              {/* Table 1: Live Active Web Sessions Table */}
              <div className={`${SURFACE_CARD} p-5 space-y-4`}>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Key className="h-4 w-4 text-violet-400" />
                    <h3 className="text-sm font-semibold text-white tracking-tight">{t.activeWebSessions}</h3>
                  </div>
                  <span className="rounded-full bg-violet-500/10 text-violet-300 px-2.5 py-0.5 text-xs font-mono font-medium border border-violet-500/25 tabular-nums">
                    {platformUsers?.activeSessionsCount || 0} Live Tokens
                  </span>
                </div>

                {platformUsers && platformUsers.activeSessions.length > 0 ? (
                  <div className={TABLE_CONTAINER}>
                    <table className="w-full text-start text-xs text-slate-300">
                      <thead className={TABLE_HEAD}>
                        <tr>
                          <th className="py-2.5 px-4 text-start font-medium">{t.name}</th>
                          <th className="py-2.5 px-4 text-start font-medium">{t.email}</th>
                          <th className="py-2.5 px-4 text-start font-medium">{t.role}</th>
                          <th className="py-2.5 px-4 text-start font-medium">{t.sessionToken}</th>
                          <th className="py-2.5 px-4 text-start font-medium">{t.expiresIn}</th>
                          <th className="py-2.5 px-4 text-start font-medium">{t.sessionStatus}</th>
                        </tr>
                      </thead>
                      <tbody className={TABLE_BODY}>
                        {platformUsers.activeSessions.map((sess) => (
                          <tr key={sess.id} className={TABLE_ROW}>
                            <td className="py-2.5 px-4 font-sans font-medium text-white flex items-center gap-2">
                              <span
                                className={`h-2 w-2 rounded-full ${
                                  sess.isExpired
                                    ? "bg-slate-600"
                                    : "bg-emerald-400 animate-pulse shadow-[0_0_8px_rgba(16,185,129,0.7)]"
                                }`}
                              ></span>
                              <span>{sess.userName}</span>
                            </td>
                            <td className="py-2.5 px-4 text-slate-400 text-start" dir="ltr">
                              {sess.userEmail}
                            </td>
                            <td className="py-2.5 px-4 font-sans">
                              <span
                                className={`rounded px-2 py-0.5 text-[10px] font-mono font-medium ${getRoleBadgeStyle(
                                  sess.userRole
                                )}`}
                              >
                                {sess.userRole}
                              </span>
                            </td>
                            <td className="py-2.5 px-4 text-slate-400">
                              <div className="flex items-center gap-1.5" dir="ltr">
                                <span>{sess.tokenPreview}</span>
                                <button
                                  type="button"
                                  onClick={() => handleCopy(sess.tokenPreview, sess.id)}
                                  aria-label={isRtl ? "نسخ الرمز" : "Copy token"}
                                  className="text-slate-400 hover:text-white p-1 rounded hover:bg-white/[0.1] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70"
                                  title={isRtl ? "نسخ الرمز" : "Copy Token"}
                                >
                                  {copiedText === sess.id ? (
                                    <Check className="h-3 w-3 text-emerald-400" />
                                  ) : (
                                    <Copy className="h-3 w-3" />
                                  )}
                                </button>
                              </div>
                            </td>
                            <td className="py-2.5 px-4 text-slate-300 tabular-nums" dir="ltr">
                              {sess.timeLeftFormatted}
                            </td>
                            <td className="py-2.5 px-4">
                              <span
                                className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-mono font-medium ${
                                  sess.isExpired
                                    ? "bg-white/[0.06] text-slate-400 border border-white/[0.12]"
                                    : "bg-emerald-500/10 text-emerald-300 border border-emerald-500/25"
                                }`}
                              >
                                {sess.isExpired
                                  ? isRtl
                                    ? "منتهية"
                                    : "Expired"
                                  : isRtl
                                  ? "نشطة"
                                  : "Active"}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-white/[0.14] glass-well p-6 text-center text-xs text-slate-400 font-mono">
                    {isRtl ? "لا توجد جلسات نشطة مسجلة حالياً." : "No active sessions recorded."}
                  </div>
                )}
              </div>

              {/* Table 2: Platform Users Directory Table */}
              <div className={`${SURFACE_CARD} p-5 space-y-4`}>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-2">
                    <Users className="h-4 w-4 text-cyan-400" />
                    <h3 className="text-sm font-semibold text-white tracking-tight">{t.registeredUsers}</h3>
                    <span className="text-xs text-slate-400 font-mono tabular-nums" dir="ltr">
                      ({filteredPlatformUsers.length} / {platformUsers?.totalUsers || 0})
                    </span>
                  </div>

                  {/* Filter and Search */}
                  <div className="flex items-center gap-2.5">
                    <select
                      aria-label={isRtl ? "تصفية حسب الدور" : "Filter by role"}
                      value={platformRoleFilter}
                      onChange={(e) => setPlatformRoleFilter(e.target.value)}
                      className="rounded-lg border border-white/[0.14] bg-white/[0.06] backdrop-blur-md px-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-400/60 focus-visible:ring-2 focus-visible:ring-cyan-400/70"
                    >
                      <option value="all" className="bg-slate-950 text-slate-100">
                        {isRtl ? "جميع الأدوار" : "All Roles"}
                      </option>
                      <option value="SUPER_ADMIN" className="bg-slate-950 text-slate-100">
                        {t.superAdmin}
                      </option>
                      <option value="ADMIN" className="bg-slate-950 text-slate-100">
                        {t.admin}
                      </option>
                      <option value="DEVELOPER" className="bg-slate-950 text-slate-100">
                        {t.developer}
                      </option>
                      <option value="VIEWER" className="bg-slate-950 text-slate-100">
                        {t.viewer}
                      </option>
                    </select>

                    <div className="relative">
                      <Search className="absolute top-2.5 start-3 h-3.5 w-3.5 text-slate-400 pointer-events-none" />
                      <input
                        type="text"
                        aria-label={isRtl ? "البحث في مستخدمي المنصة" : "Search platform users"}
                        value={platformUserSearch}
                        onChange={(e) => setPlatformUserSearch(e.target.value)}
                        placeholder={t.search}
                        className="rounded-lg border border-white/[0.14] bg-white/[0.06] backdrop-blur-md py-1.5 ps-9 pe-3 text-xs text-slate-200 placeholder-slate-400 focus:border-indigo-400/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70"
                      />
                    </div>
                  </div>
                </div>

                <div className={`${TABLE_CONTAINER} max-h-96`}>
                  <table className="w-full text-start text-xs text-slate-300">
                    <thead className={`${TABLE_HEAD} sticky top-0 z-10`}>
                      <tr>
                        <th className="py-2.5 px-4 text-start font-medium">{t.name}</th>
                        <th className="py-2.5 px-4 text-start font-medium">{t.email}</th>
                        <th className="py-2.5 px-4 text-start font-medium">{t.role}</th>
                        <th className="py-2.5 px-4 text-start font-medium">{t.status}</th>
                        <th className="py-2.5 px-4 text-start font-medium">{t.apiKey}</th>
                        <th className="py-2.5 px-4 text-start font-medium">{t.customPermsCount}</th>
                        <th className="py-2.5 px-4 text-start font-medium">{t.date}</th>
                      </tr>
                    </thead>
                    <tbody className={TABLE_BODY}>
                      {filteredPlatformUsers.map((u) => (
                        <tr key={u.id} className={TABLE_ROW}>
                          <td className="py-2.5 px-4 font-sans font-medium text-white">{u.name}</td>
                          <td className="py-2.5 px-4 text-slate-400 text-start" dir="ltr">
                            {u.email}
                          </td>
                          <td className="py-2.5 px-4 font-sans">
                            <span
                              className={`rounded px-2 py-0.5 text-[10px] font-mono font-medium ${getRoleBadgeStyle(
                                u.role
                              )}`}
                            >
                              {u.role}
                            </span>
                          </td>
                          <td className="py-2.5 px-4 font-sans">
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-mono font-medium ${
                                u.isActive
                                  ? "bg-emerald-500/10 text-emerald-300 border border-emerald-500/25"
                                  : "bg-white/[0.06] text-slate-400 border border-white/[0.12]"
                              }`}
                            >
                              {u.isActive ? t.active : t.inactive}
                            </span>
                          </td>
                          <td className="py-2.5 px-4 text-slate-400" dir="ltr">
                            {u.apiKey || "-"}
                          </td>
                          <td className="py-2.5 px-4">
                            {u.customOverridesCount > 0 ? (
                              <span className="rounded bg-violet-500/15 text-violet-300 px-2 py-0.5 text-[10px] font-mono border border-violet-500/25">
                                {u.customOverridesCount} overrides
                              </span>
                            ) : (
                              <span className="text-slate-400 text-[11px] font-sans">Role default</span>
                            )}
                          </td>
                          <td className="py-2.5 px-4 text-slate-400 text-[11px] tabular-nums" dir="ltr">
                            {new Date(u.createdAt).toLocaleDateString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Real-Time User Activity & Audit Stream */}
              <div className={`${SURFACE_CARD} p-5 space-y-4`}>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Activity className="h-4 w-4 text-indigo-400" />
                    <h3 className="text-sm font-semibold text-white tracking-tight">{t.userActivityStream}</h3>
                  </div>
                  <span className="text-xs text-slate-400 font-mono">
                    {isRtl ? "سجل تدقيق حي" : "Live Audit Trail"}
                  </span>
                </div>

                <div className="space-y-2 max-h-72 overflow-y-auto">
                  {(platformUsers?.recentUserActivity || []).length === 0 ? (
                    <div className="text-center py-6 text-xs text-slate-400 font-mono">
                      {isRtl ? "لا يوجد نشاط مسجل للمستخدمين مؤخراً." : "No recent user activity recorded."}
                    </div>
                  ) : (
                    platformUsers?.recentUserActivity.map((act) => (
                      <div
                        key={act.id}
                        className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${SURFACE_WELL} p-2.5 text-xs font-mono hover:border-indigo-400/30 transition-colors`}
                      >
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                              act.action.includes("CREATE")
                                ? "bg-emerald-500/10 text-emerald-300 border border-emerald-500/25"
                                : act.action.includes("DELETE")
                                ? "bg-rose-500/10 text-rose-400 border border-rose-500/25"
                                : "bg-indigo-500/10 text-indigo-300 border border-indigo-400/25"
                            }`}
                          >
                            {act.action}
                          </span>
                          <span className="font-sans font-medium text-white">{act.target}</span>
                          {act.project && (
                            <span className="text-slate-400 font-mono text-[11px]">[{act.project.name}]</span>
                          )}
                        </div>
                        <div className="flex items-center gap-3 text-[11px] text-slate-400 tabular-nums" dir="ltr">
                          <span>IP: {act.ipAddress || "127.0.0.1"}</span>
                          <span>{new Date(act.createdAt).toLocaleTimeString()}</span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* --- SECTION B: LINUX OPERATING SYSTEM USERS --- */}
          {usersSubTab === "linux" && (
            <div className="space-y-6">
              {/* Table 3: Resource Usage Per Linux User */}
              <div className={`${SURFACE_CARD} p-5 space-y-4`}>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <TrendingUp className="h-4 w-4 text-cyan-400" />
                    <h3 className="text-sm font-semibold text-white tracking-tight">{t.userResourceUsage}</h3>
                  </div>
                  <span className="text-xs text-slate-400 font-mono">Aggregated by System User</span>
                </div>

                <div className={TABLE_CONTAINER}>
                  <table className="w-full text-start text-xs text-slate-300">
                    <thead className={TABLE_HEAD}>
                      <tr>
                        <th className="py-2.5 px-4 text-start font-medium">System User</th>
                        <th className="py-2.5 px-4 text-start font-medium">{t.procsCount}</th>
                        <th className="py-2.5 px-4 text-start font-medium">Total CPU %</th>
                        <th className="py-2.5 px-4 text-start font-medium">Total RAM %</th>
                        <th className="py-2.5 px-4 text-start font-medium">{t.topCommand}</th>
                      </tr>
                    </thead>
                    <tbody className={TABLE_BODY}>
                      {(linuxUsers?.userResourceUsage || []).map((ru, idx) => (
                        <tr key={idx} className={TABLE_ROW}>
                          <td className="py-2.5 px-4 font-bold text-white">{ru.user}</td>
                          <td className="py-2.5 px-4 text-slate-300 tabular-nums">{ru.processCount}</td>
                          <td className="py-2.5 px-4 font-bold text-cyan-400 tabular-nums">{ru.totalCpu}%</td>
                          <td className="py-2.5 px-4 font-bold text-emerald-400 tabular-nums">{ru.totalMem}%</td>
                          <td className="py-2.5 px-4 text-xs text-slate-400 truncate max-w-xs">{ru.topCommand}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Active Terminal Sessions (TTY/SSH) */}
              <div className={`${SURFACE_CARD} p-5 space-y-4`}>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <UserCheck className="h-4 w-4 text-emerald-400" />
                    <h3 className="text-sm font-semibold text-white tracking-tight">{t.terminalSessions}</h3>
                  </div>
                  <span className="rounded-full bg-emerald-500/10 text-emerald-300 px-2.5 py-0.5 text-xs font-mono font-medium border border-emerald-500/25 tabular-nums">
                    {linuxUsers?.activeSessionsCount || 0} Connected
                  </span>
                </div>

                {linuxUsers && linuxUsers.activeSessions.length > 0 ? (
                  <div className={TABLE_CONTAINER}>
                    <table className="w-full text-start text-xs text-slate-300">
                      <thead className={TABLE_HEAD}>
                        <tr>
                          <th className="py-2.5 px-4 text-start font-medium">User</th>
                          <th className="py-2.5 px-4 text-start font-medium">Terminal (TTY)</th>
                          <th className="py-2.5 px-4 text-start font-medium">From Host / IP</th>
                          <th className="py-2.5 px-4 text-start font-medium">Login Time</th>
                          <th className="py-2.5 px-4 text-start font-medium">Idle</th>
                          <th className="py-2.5 px-4 text-start font-medium">Active Command</th>
                        </tr>
                      </thead>
                      <tbody className={TABLE_BODY}>
                        {linuxUsers.activeSessions.map((session, idx) => (
                          <tr key={idx} className={TABLE_ROW}>
                            <td className="py-2.5 px-4 font-bold text-white flex items-center gap-2 font-sans">
                              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse shadow-[0_0_8px_rgba(16,185,129,0.7)]"></span>
                              <span>{session.user}</span>
                            </td>
                            <td className="py-2.5 px-4 text-slate-300" dir="ltr">
                              {session.tty}
                            </td>
                            <td className="py-2.5 px-4 text-cyan-400" dir="ltr">
                              {session.from}
                            </td>
                            <td className="py-2.5 px-4 text-slate-400 tabular-nums" dir="ltr">
                              {session.loginAt}
                            </td>
                            <td className="py-2.5 px-4 text-slate-400 tabular-nums" dir="ltr">
                              {session.idle}
                            </td>
                            <td className="py-2.5 px-4 text-slate-300">{session.what}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-white/[0.14] glass-well p-6 text-center text-xs text-slate-400 font-mono">
                    No active external terminal sessions detected.
                  </div>
                )}
              </div>

              {/* Sudoers & Recent System Logins Grid */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Sudoers Accounts */}
                <div className={`${SURFACE_CARD} p-5 space-y-4`}>
                  <div className="flex items-center gap-2 border-b border-white/[0.06] pb-3">
                    <Shield className="h-4 w-4 text-rose-400" />
                    <h3 className="text-sm font-semibold text-white tracking-tight">{t.sudoersAccounts}</h3>
                  </div>

                  <p className="text-xs text-slate-400">
                    Users belonging to administrative groups (
                    <span className="font-mono text-slate-300">root, sudo, wheel, admin</span>):
                  </p>

                  <div className="flex flex-wrap gap-2">
                    {(linuxUsers?.sudoers || ["root"]).map((sUser, idx) => (
                      <span
                        key={idx}
                        className="rounded-lg bg-rose-500/10 border border-rose-500/25 px-2.5 py-1 text-xs font-mono font-medium text-rose-300 flex items-center gap-1.5"
                      >
                        <ShieldCheck className="h-3.5 w-3.5 text-rose-400" />
                        <span>{sUser}</span>
                      </span>
                    ))}
                  </div>
                </div>

                {/* Recent Logins (last) */}
                <div className={`${SURFACE_CARD} p-5 space-y-4`}>
                  <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
                    <div className="flex items-center gap-2">
                      <Clock className="h-4 w-4 text-amber-400" />
                      <h3 className="text-sm font-semibold text-white tracking-tight">{t.recentLogins}</h3>
                    </div>
                    <span className="text-xs text-slate-400 font-mono" dir="ltr">
                      last -n 15
                    </span>
                  </div>

                  <div className="space-y-2 max-h-56 overflow-y-auto text-xs font-mono">
                    {(linuxUsers?.recentLogins || []).length === 0 ? (
                      <div className="text-center py-4 text-slate-400">No login history recorded.</div>
                    ) : (
                      linuxUsers?.recentLogins.map((rec, idx) => (
                        <div
                          key={idx}
                          className={`flex items-center justify-between ${SURFACE_WELL} p-2 text-[11px]`}
                          dir="ltr"
                        >
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-white">{rec.user}</span>
                            <span className="text-slate-400">({rec.tty})</span>
                            <span className="text-cyan-400">{rec.ip}</span>
                          </div>
                          <span className="text-slate-400 tabular-nums">{rec.duration}</span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>

              {/* Linux System Accounts Table (/etc/passwd) */}
              <div className={`${SURFACE_CARD} p-5 space-y-4`}>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-2">
                    <Users className="h-4 w-4 text-violet-400" />
                    <h3 className="text-sm font-semibold text-white tracking-tight">{t.systemAccounts}</h3>
                    <span className="text-xs text-slate-400 font-mono tabular-nums" dir="ltr">
                      ({filteredLinuxUsers.length} / {linuxUsers?.totalSystemUsers || 0})
                    </span>
                  </div>

                  {/* Filters & Search */}
                  <div className="flex flex-wrap items-center gap-2.5">
                    <div className={`flex ${SURFACE_WELL} p-1 text-xs font-mono`}>
                      <button
                        onClick={() => setLinuxUserFilter("all")}
                        className={`px-2.5 py-1 rounded-md transition-all ${
                          linuxUserFilter === "all"
                            ? "bg-white/[0.14] text-white border border-cyan-400/40 shadow-[0_2px_10px_rgba(6,182,212,0.18)]"
                            : "text-slate-400 hover:text-white border border-transparent"
                        }`}
                      >
                        All
                      </button>
                      <button
                        onClick={() => setLinuxUserFilter("interactive")}
                        className={`px-2.5 py-1 rounded-md transition-all ${
                          linuxUserFilter === "interactive"
                            ? "bg-white/[0.14] text-white border border-cyan-400/40 shadow-[0_2px_10px_rgba(6,182,212,0.18)]"
                            : "text-slate-400 hover:text-white border border-transparent"
                        }`}
                      >
                        {t.interactive}
                      </button>
                      <button
                        onClick={() => setLinuxUserFilter("system")}
                        className={`px-2.5 py-1 rounded-md transition-all ${
                          linuxUserFilter === "system"
                            ? "bg-white/[0.14] text-white border border-cyan-400/40 shadow-[0_2px_10px_rgba(6,182,212,0.18)]"
                            : "text-slate-400 hover:text-white border border-transparent"
                        }`}
                      >
                        {t.systemDaemon}
                      </button>
                    </div>

                    <div className="relative">
                      <Search className="absolute top-2.5 start-3 h-3.5 w-3.5 text-slate-400 pointer-events-none" />
                      <input
                        type="text"
                        aria-label={isRtl ? "البحث في مستخدمي النظام" : "Search Linux users"}
                        value={linuxUserSearch}
                        onChange={(e) => setLinuxUserSearch(e.target.value)}
                        placeholder={t.search}
                        className="rounded-lg border border-white/[0.14] bg-white/[0.06] backdrop-blur-md py-1.5 ps-9 pe-3 text-xs text-slate-200 placeholder-slate-400 focus:border-indigo-400/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70"
                      />
                    </div>
                  </div>
                </div>

                <div className={`${TABLE_CONTAINER} max-h-96`}>
                  <table className="w-full text-start text-xs text-slate-300 font-mono">
                    <thead className={`${TABLE_HEAD} sticky top-0 z-10`}>
                      <tr>
                        <th className="py-2.5 px-4 text-start font-medium">Username</th>
                        <th className="py-2.5 px-4 text-start font-medium">UID : GID</th>
                        <th className="py-2.5 px-4 text-start font-medium">Home Directory</th>
                        <th className="py-2.5 px-4 text-start font-medium">Default Shell</th>
                        <th className="py-2.5 px-4 text-start font-medium">Type</th>
                      </tr>
                    </thead>
                    <tbody className={TABLE_BODY}>
                      {filteredLinuxUsers.map((u, idx) => (
                        <tr key={idx} className={TABLE_ROW}>
                          <td className="py-2.5 px-4 font-bold text-white">{u.username}</td>
                          <td className="py-2.5 px-4 text-slate-400 tabular-nums" dir="ltr">
                            {u.uid} : {u.gid}
                          </td>
                          <td className="py-2.5 px-4 text-slate-400" dir="ltr">
                            {u.home}
                          </td>
                          <td className="py-2.5 px-4 text-xs text-cyan-400" dir="ltr">
                            {u.shell}
                          </td>
                          <td className="py-2.5 px-4 font-sans">
                            <span
                              className={`rounded px-2 py-0.5 text-[10px] font-mono font-medium ${
                                u.isInteractive
                                  ? "bg-emerald-500/10 text-emerald-300 border border-emerald-500/25"
                                  : "bg-white/[0.08] text-slate-300 border border-white/[0.12]"
                              }`}
                            >
                              {u.isInteractive ? t.interactive : t.systemDaemon}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ======================================================== */}
      {/* TAB 3: HARDWARE & MULTI-CORE CPU                          */}
      {/* ======================================================== */}
      {activeTab === "hardware" && (
        <div className="space-y-6">
          {/* Multi-Core CPU Visualizer Grid */}
          <div className={`${SURFACE_CARD} p-5 space-y-4`}>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/[0.06] pb-3">
              <div className="flex items-center gap-2">
                <Cpu className="h-4 w-4 text-cyan-400" />
                <h3 className="text-sm font-semibold text-white tracking-tight">{t.cpuCoresGrid}</h3>
              </div>
              <span className="text-xs text-slate-400 font-mono" dir="ltr">
                Model: <span className="text-white font-semibold">{vitals?.cpuModel}</span>
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3.5">
              {(cpuExt?.cores || []).map((core) => (
                <div key={core.coreId} className={`${SURFACE_WELL} p-3.5 space-y-2 hover:border-indigo-400/30 transition-colors`}>
                  <div className="flex items-center justify-between text-xs font-medium">
                    <span className="text-white">
                      {t.core} #{core.coreId}
                    </span>
                    <span
                      className={`font-mono font-bold tabular-nums ${
                        core.usagePercent > 85
                          ? "text-rose-400"
                          : core.usagePercent > 70
                          ? "text-amber-400"
                          : "text-cyan-400"
                      }`}
                    >
                      {core.usagePercent}%
                    </span>
                  </div>

                  <div className="h-1.5 w-full bg-white/[0.1] rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${getProgressBarGradient(
                        core.usagePercent
                      )}`}
                      style={{ width: `${core.usagePercent}%` }}
                    ></div>
                  </div>

                  <div className="flex justify-between text-[10px] text-slate-400 font-mono tabular-nums" dir="ltr">
                    <span>{t.clockSpeed}</span>
                    <span>{core.speedMhz} MHz</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Kernel & CPU Execution Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
            <div className={`${SURFACE_CARD} p-4 text-start`}>
              <span className="text-xs text-slate-400 font-medium">{t.contextSwitches}</span>
              <p className="mt-2 text-xl font-bold text-white font-mono tabular-nums" dir="ltr">
                {cpuExt?.contextSwitches ? cpuExt.contextSwitches.toLocaleString() : "--"}
              </p>
            </div>
            <div className={`${SURFACE_CARD} p-4 text-start`}>
              <span className="text-xs text-slate-400 font-medium">{t.interrupts}</span>
              <p className="mt-2 text-xl font-bold text-amber-400 font-mono tabular-nums" dir="ltr">
                {cpuExt?.interrupts ? cpuExt.interrupts.toLocaleString() : "--"}
              </p>
            </div>
            <div className="glass-card border-emerald-400/30 p-4 text-start">
              <span className="text-xs text-emerald-400 font-medium">{t.runningBlockedTasks}</span>
              <p className="mt-2 text-xl font-bold text-white font-mono tabular-nums" dir="ltr">
                {cpuExt?.procsRunning || 1}{" "}
                <span className="text-xs font-normal text-slate-400">
                  / {cpuExt?.procsBlocked ?? 0} {isRtl ? "معلقة" : "blocked"}
                </span>
              </p>
            </div>
            <div className={`${SURFACE_CARD} p-4 text-start`}>
              <span className="text-xs text-slate-400 font-medium">{t.fileDescriptors}</span>
              <p className="mt-2 text-xl font-bold text-cyan-300 font-mono tabular-nums" dir="ltr">
                {host?.openFileDescriptors || 0}
              </p>
            </div>
          </div>

          {/* Linux Host Hardware Identity Card */}
          <div className={`${SURFACE_CARD} p-5 space-y-4`}>
            <h3 className="text-sm font-semibold text-white tracking-tight border-b border-white/[0.06] pb-3">
              {isRtl ? "مواصفات العتاد والهوية الكاملة للخادم" : "Full Hardware & Host Specifications"}
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5 text-xs">
              <div className={`p-3 ${SURFACE_WELL}`}>
                <span className="text-slate-400 block">{t.hostname}</span>
                <span className="text-sm font-bold text-white font-mono" dir="ltr">
                  {host?.hostname}
                </span>
              </div>
              <div className={`p-3 ${SURFACE_WELL}`}>
                <span className="text-slate-400 block">{t.osDistro}</span>
                <span className="text-sm font-bold text-white">{host?.osName}</span>
              </div>
              <div className={`p-3 ${SURFACE_WELL}`}>
                <span className="text-slate-400 block">{t.kernel}</span>
                <span className="text-sm font-bold text-cyan-400 font-mono" dir="ltr">
                  {host?.kernel}
                </span>
              </div>
              <div className={`p-3 ${SURFACE_WELL}`}>
                <span className="text-slate-400 block">{isRtl ? "المعمارية (Architecture)" : "Architecture"}</span>
                <span className="text-sm font-bold text-white font-mono" dir="ltr">
                  {host?.arch}
                </span>
              </div>
              <div className={`p-3 ${SURFACE_WELL}`}>
                <span className="text-slate-400 block">{t.loadAverage} (1m, 5m, 15m)</span>
                <span className="text-sm font-bold text-amber-400 font-mono tabular-nums" dir="ltr">
                  {host?.loadAvg.join(", ")}
                </span>
              </div>
              <div className={`p-3 ${SURFACE_WELL}`}>
                <span className="text-slate-400 block">{t.uptime}</span>
                <span className="text-sm font-bold text-emerald-400 font-mono tabular-nums" dir="ltr">
                  {host?.uptimeFormatted}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* TAB 4: MEMORY & SWAP MATRIX                               */}
      {/* ======================================================== */}
      {activeTab === "memory" && (
        <div className="space-y-6">
          {/* Memory Matrix Breakdown KPI Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
            <div className={`${SURFACE_CARD} p-4 text-start`}>
              <span className="text-xs text-slate-400 font-medium">Total Physical RAM</span>
              <p className="mt-2 text-2xl font-extrabold text-white font-mono tabular-nums" dir="ltr">
                {memExt?.totalMb || vitals?.totalMemoryMb} MB
              </p>
              <span className="text-xs text-slate-400 font-mono">Installed Hardware</span>
            </div>
            <div className="glass-card border-emerald-400/30 p-4 text-start">
              <span className="text-xs text-emerald-400 font-medium">{t.availableMem}</span>
              <p className="mt-2 text-2xl font-extrabold text-emerald-400 font-mono tabular-nums" dir="ltr">
                {memExt?.availableMb || vitals?.freeMemoryMb} MB
              </p>
              <span className="text-xs text-emerald-400/80 font-mono">Ready for allocation</span>
            </div>
            <div className={`${SURFACE_CARD} p-4 text-start`}>
              <span className="text-xs text-slate-400 font-medium">{t.cachedBuffers}</span>
              <p className="mt-2 text-2xl font-extrabold text-cyan-400 font-mono tabular-nums" dir="ltr">
                {(memExt?.cachedMb || 0) + (memExt?.buffersMb || 0)} MB
              </p>
              <span className="text-xs text-slate-400 font-mono tabular-nums">
                Cached: {memExt?.cachedMb || 0} MB
              </span>
            </div>
            <div className={`${SURFACE_CARD} p-4 text-start`}>
              <span className="text-xs text-slate-400 font-medium">{t.swapMemory}</span>
              <p className="mt-2 text-2xl font-extrabold text-violet-400 font-mono tabular-nums" dir="ltr">
                {memExt?.swapPercent || 0}%
              </p>
              <span className="text-xs text-slate-400 font-mono tabular-nums" dir="ltr">
                {memExt?.swapUsedMb || 0} / {memExt?.swapTotalMb || 0} MB
              </span>
            </div>
          </div>

          {/* Visual Memory Strip */}
          <div className={`${SURFACE_CARD} p-5 space-y-4`}>
            <h3 className="text-sm font-semibold text-white tracking-tight">{t.memoryMatrix}</h3>

            <div className="h-4 w-full bg-white/[0.06] backdrop-blur-md rounded-xl overflow-hidden flex p-0.5 gap-0.5 border border-white/[0.14]">
              <div
                className="bg-gradient-to-r from-rose-500 to-pink-500 h-full rounded-sm transition-all duration-500"
                style={{ width: `${Math.round(((memExt?.usedMb || 1) / (memExt?.totalMb || 100)) * 100)}%` }}
                title={`Used RAM: ${memExt?.usedMb} MB`}
              ></div>
              <div
                className="bg-gradient-to-r from-indigo-500 to-cyan-400 h-full rounded-sm transition-all duration-500"
                style={{ width: `${Math.round(((memExt?.cachedMb || 1) / (memExt?.totalMb || 100)) * 100)}%` }}
                title={`Cached RAM: ${memExt?.cachedMb} MB`}
              ></div>
              <div
                className="bg-gradient-to-r from-emerald-500 to-teal-400 h-full rounded-sm transition-all duration-500 flex-1"
                title={`Free / Available: ${memExt?.availableMb} MB`}
              ></div>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums">
              <div className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-rose-500"></span>
                <span className="text-slate-300">Used Active ({memExt?.usedMb} MB)</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-cyan-400"></span>
                <span className="text-slate-300">Page Cache & Buffers ({memExt?.cachedMb} MB)</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-400"></span>
                <span className="text-slate-300">Available Free ({memExt?.availableMb} MB)</span>
              </div>
            </div>

            {/* Detailed Table */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 border-t border-white/[0.06] text-xs font-mono">
              <div className={`p-3 ${SURFACE_WELL}`}>
                <span className="text-slate-400 block font-sans">Active Anonymous</span>
                <span className="text-sm font-bold text-white tabular-nums">{memExt?.activeMb || 0} MB</span>
              </div>
              <div className={`p-3 ${SURFACE_WELL}`}>
                <span className="text-slate-400 block font-sans">Inactive Memory</span>
                <span className="text-sm font-bold text-white tabular-nums">{memExt?.inactiveMb || 0} MB</span>
              </div>
              <div className={`p-3 ${SURFACE_WELL}`}>
                <span className="text-slate-400 block font-sans">{t.dirtyPages}</span>
                <span className="text-sm font-bold text-amber-400 tabular-nums">{memExt?.dirtyMb || 0} MB</span>
              </div>
              <div className={`p-3 ${SURFACE_WELL}`}>
                <span className="text-slate-400 block font-sans">Free Swap Space</span>
                <span className="text-sm font-bold text-emerald-400 tabular-nums">{memExt?.swapFreeMb || 0} MB</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* TAB 5: STORAGE, INODES & DISK I/O                        */}
      {/* ======================================================== */}
      {activeTab === "storage" && (
        <div className="space-y-6">
          {/* Storage Summary Banner */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className={`${SURFACE_CARD} p-4 text-start`}>
              <span className="text-xs text-slate-400 font-medium">{t.diskSize}</span>
              <p className="mt-2 text-2xl font-extrabold text-white font-mono tabular-nums" dir="ltr">
                {storage?.totalGb || 0} GB
              </p>
              <span className="text-xs text-slate-400 font-mono">Physical filesystems</span>
            </div>
            <div className={`${SURFACE_CARD} p-4 text-start`}>
              <span className="text-xs text-slate-400 font-medium">{t.diskUsed}</span>
              <p className="mt-2 text-2xl font-extrabold text-amber-400 font-mono tabular-nums" dir="ltr">
                {storage?.usedGb || 0} GB
              </p>
              <div className="mt-2 h-1.5 w-full bg-white/[0.1] rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${getProgressBarGradient(
                    storage?.usePercent || 0,
                    "storage"
                  )}`}
                  style={{ width: `${storage?.usePercent || 0}%` }}
                ></div>
              </div>
            </div>
            <div className="glass-card border-emerald-400/30 p-4 text-start">
              <span className="text-xs text-slate-400 font-medium">{t.diskAvail}</span>
              <p className="mt-2 text-2xl font-extrabold text-emerald-400 font-mono tabular-nums" dir="ltr">
                {storage?.freeGb || 0} GB
              </p>
              <span className="text-xs text-emerald-400/90 font-mono tabular-nums">
                {100 - (storage?.usePercent || 0)}% Available
              </span>
            </div>
          </div>

          {/* Partitions Data Table */}
          <div className={`${SURFACE_CARD} p-5 space-y-4`}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <HardDrive className="h-4 w-4 text-amber-400" />
                <h3 className="text-sm font-semibold text-white tracking-tight">{t.allPartitions}</h3>
              </div>
              <span className="text-xs text-slate-400 font-mono tabular-nums" dir="ltr">
                Total {storage?.partitions.length || 0} Filesystems
              </span>
            </div>

            <div className={TABLE_CONTAINER}>
              <table className="w-full text-start text-xs text-slate-300 font-mono">
                <thead className={TABLE_HEAD}>
                  <tr>
                    <th className="py-2.5 px-4 text-start font-medium">{t.filesystem}</th>
                    <th className="py-2.5 px-4 text-start font-medium">{t.mountPoint}</th>
                    <th className="py-2.5 px-4 text-start font-medium">{t.fsType}</th>
                    <th className="py-2.5 px-4 text-start font-medium">{t.diskSize}</th>
                    <th className="py-2.5 px-4 text-start font-medium">{t.diskUsed}</th>
                    <th className="py-2.5 px-4 text-start font-medium">{t.diskAvail}</th>
                    <th className="py-2.5 px-4 text-start font-medium w-44">{t.diskUsage}</th>
                  </tr>
                </thead>
                <tbody className={TABLE_BODY}>
                  {(storage?.partitions || []).map((p, idx) => (
                    <tr key={idx} className={TABLE_ROW}>
                      <td className="py-2.5 px-4 font-bold text-white" dir="ltr">
                        {p.fs}
                      </td>
                      <td className="py-2.5 px-4 text-cyan-400" dir="ltr">
                        {p.mount}
                      </td>
                      <td className="py-2.5 px-4">
                        <span className="rounded bg-white/[0.08] border border-white/[0.12] px-2 py-0.5 text-[10px] text-slate-300">
                          {p.type}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-white tabular-nums" dir="ltr">
                        {p.size}
                      </td>
                      <td className="py-2.5 px-4 text-amber-400 tabular-nums" dir="ltr">
                        {p.used}
                      </td>
                      <td className="py-2.5 px-4 text-emerald-400 tabular-nums" dir="ltr">
                        {p.avail}
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-1.5 bg-white/[0.1] rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-500 ${getProgressBarGradient(
                                p.usePercent
                              )}`}
                              style={{ width: `${Math.min(100, p.usePercent)}%` }}
                            ></div>
                          </div>
                          <span className="font-bold text-white w-8 text-end tabular-nums">{p.usePercent}%</span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Inodes & Disk I/O Side-by-Side */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Inodes Table */}
            <div className={`${SURFACE_CARD} p-5 space-y-4`}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Layers className="h-4 w-4 text-indigo-400" />
                  <h3 className="text-sm font-semibold text-white tracking-tight">{t.inodes}</h3>
                </div>
                <span className="text-xs text-slate-400 font-mono" dir="ltr">
                  df -iP
                </span>
              </div>

              <div className={TABLE_CONTAINER}>
                <table className="w-full text-start text-xs text-slate-300 font-mono">
                  <thead className={TABLE_HEAD}>
                    <tr>
                      <th className="py-2 px-3 text-start font-medium">{t.mountPoint}</th>
                      <th className="py-2 px-3 text-start font-medium">{t.inodesTotal}</th>
                      <th className="py-2 px-3 text-start font-medium">{t.inodesUsed}</th>
                      <th className="py-2 px-3 text-start font-medium">{t.diskUsage}</th>
                    </tr>
                  </thead>
                  <tbody className={TABLE_BODY}>
                    {(storage?.inodes || []).map((ino, idx) => (
                      <tr key={idx} className={TABLE_ROW}>
                        <td className="py-2 px-3 font-bold text-white" dir="ltr">
                          {ino.mount}
                        </td>
                        <td className="py-2 px-3 text-slate-400 tabular-nums">{ino.inodesTotal.toLocaleString()}</td>
                        <td className="py-2 px-3 text-amber-400 tabular-nums">{ino.inodesUsed.toLocaleString()}</td>
                        <td className="py-2 px-3 font-bold text-cyan-400 tabular-nums">{ino.usePercent}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Real-time Disk I/O Activity */}
            <div className={`${SURFACE_CARD} p-5 space-y-4`}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Activity className="h-4 w-4 text-cyan-400" />
                  <h3 className="text-sm font-semibold text-white tracking-tight">{t.diskIoActivity}</h3>
                </div>
                <span className="text-xs text-slate-400 font-mono" dir="ltr">
                  /proc/diskstats
                </span>
              </div>

              {(storage?.diskIo || []).length === 0 ? (
                <div className="text-center py-6 text-xs text-slate-400 font-mono">
                  No physical block I/O detected.
                </div>
              ) : (
                <div className={TABLE_CONTAINER}>
                  <table className="w-full text-start text-xs text-slate-300 font-mono">
                    <thead className={TABLE_HEAD}>
                      <tr>
                        <th className="py-2 px-3 text-start font-medium">Device</th>
                        <th className="py-2 px-3 text-start font-medium">{t.readsCompleted}</th>
                        <th className="py-2 px-3 text-start font-medium">{t.writesCompleted}</th>
                        <th className="py-2 px-3 text-start font-medium">{t.readMb}</th>
                        <th className="py-2 px-3 text-start font-medium">{t.writeMb}</th>
                      </tr>
                    </thead>
                    <tbody className={TABLE_BODY}>
                      {(storage?.diskIo || []).map((dio, idx) => (
                        <tr key={idx} className={TABLE_ROW}>
                          <td className="py-2 px-3 font-bold text-cyan-400" dir="ltr">
                            {dio.device}
                          </td>
                          <td className="py-2 px-3 text-slate-400 tabular-nums">
                            {dio.readsCompleted.toLocaleString()}
                          </td>
                          <td className="py-2 px-3 text-slate-400 tabular-nums">
                            {dio.writesCompleted.toLocaleString()}
                          </td>
                          <td className="py-2 px-3 text-emerald-400 font-bold tabular-nums" dir="ltr">
                            {dio.readMb} MB
                          </td>
                          <td className="py-2 px-3 text-amber-400 font-bold tabular-nums" dir="ltr">
                            {dio.writeMb} MB
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* TAB 6: PROCESSES & TASKS                                  */}
      {/* ======================================================== */}
      {activeTab === "processes" && (
        <div className="space-y-6">
          {/* Process Breakdown KPI Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className={`${SURFACE_CARD} p-4 text-start font-mono`}>
              <span className="text-xs text-slate-400 font-medium font-sans">{t.totalProcesses}</span>
              <p className="mt-2 text-2xl font-bold text-white tabular-nums">{processes?.total || 0}</p>
            </div>
            <div className="glass-card border-emerald-400/30 p-4 text-start font-mono">
              <span className="text-xs text-emerald-400 font-medium font-sans">{t.runningProcesses}</span>
              <p className="mt-2 text-2xl font-bold text-white tabular-nums">{processes?.running || 0}</p>
            </div>
            <div className={`${SURFACE_CARD} p-4 text-start font-mono`}>
              <span className="text-xs text-slate-400 font-medium font-sans">{t.sleepingProcesses}</span>
              <p className="mt-2 text-2xl font-bold text-slate-300 tabular-nums">{processes?.sleeping || 0}</p>
            </div>
            <div className="glass-card border-amber-400/30 p-4 text-start font-mono">
              <span className="text-xs text-amber-400 font-medium font-sans">{t.stoppedProcesses}</span>
              <p className="mt-2 text-2xl font-bold text-white tabular-nums">{processes?.stopped || 0}</p>
            </div>
            <div className="glass-card border-rose-400/30 p-4 text-start font-mono">
              <span className="text-xs text-rose-400 font-medium font-sans">{t.zombieProcesses}</span>
              <p className="mt-2 text-2xl font-bold text-white tabular-nums">{processes?.zombie || 0}</p>
            </div>
          </div>

          {/* Search Filter */}
          <div className="flex items-center justify-between gap-4">
            <div className="relative w-full max-w-sm">
              <Search className="absolute top-2.5 start-3 h-3.5 w-3.5 text-slate-400 pointer-events-none" />
              <input
                type="text"
                aria-label={isRtl ? "تصفية العمليات الجارية" : "Filter running processes"}
                value={procSearch}
                onChange={(e) => setProcSearch(e.target.value)}
                placeholder={
                  isRtl ? "تصفية باسم العملية أو المستخدم أو PID..." : "Filter by process name, user, or PID..."
                }
                className="w-full rounded-lg border border-white/[0.14] bg-white/[0.06] backdrop-blur-md py-2 ps-9 pe-3 text-xs text-slate-200 placeholder-slate-400 focus:border-indigo-400/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 font-mono"
              />
            </div>
          </div>

          {/* Top CPU Consumers */}
          <div className={`${SURFACE_CARD} p-5 space-y-4`}>
            <div className="flex items-center gap-2">
              <Cpu className="h-4 w-4 text-cyan-400" />
              <h3 className="text-sm font-semibold text-white tracking-tight">{t.topCpuProcesses}</h3>
            </div>

            <div className={TABLE_CONTAINER}>
              <table className="w-full text-start text-xs text-slate-300 font-mono">
                <thead className={TABLE_HEAD}>
                  <tr>
                    <th className="py-2.5 px-4 text-start font-medium">PID</th>
                    <th className="py-2.5 px-4 text-start font-medium">User</th>
                    <th className="py-2.5 px-4 text-start font-medium">% CPU</th>
                    <th className="py-2.5 px-4 text-start font-medium">% Memory</th>
                    <th className="py-2.5 px-4 text-start font-medium">State</th>
                    <th className="py-2.5 px-4 text-start font-medium">Command</th>
                  </tr>
                </thead>
                <tbody className={TABLE_BODY}>
                  {filteredCpuProcs.map((proc, idx) => (
                    <tr key={idx} className={TABLE_ROW}>
                      <td className="py-2.5 px-4 font-bold text-white tabular-nums">{proc.pid}</td>
                      <td className="py-2.5 px-4 text-slate-300">{proc.user}</td>
                      <td className="py-2.5 px-4 font-bold text-cyan-400 tabular-nums">{proc.cpu}%</td>
                      <td className="py-2.5 px-4 text-emerald-400 tabular-nums">{proc.mem}%</td>
                      <td className="py-2.5 px-4">
                        <span className="rounded bg-white/[0.08] border border-white/[0.12] px-1.5 py-0.5 text-[10px] text-slate-300">
                          {proc.stat}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-200 truncate max-w-md" dir="ltr">
                        {proc.command}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Top Memory Consumers */}
          <div className={`${SURFACE_CARD} p-5 space-y-4`}>
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-indigo-400" />
              <h3 className="text-sm font-semibold text-white tracking-tight">{t.topMemProcesses}</h3>
            </div>

            <div className={TABLE_CONTAINER}>
              <table className="w-full text-start text-xs text-slate-300 font-mono">
                <thead className={TABLE_HEAD}>
                  <tr>
                    <th className="py-2.5 px-4 text-start font-medium">PID</th>
                    <th className="py-2.5 px-4 text-start font-medium">User</th>
                    <th className="py-2.5 px-4 text-start font-medium">% Memory</th>
                    <th className="py-2.5 px-4 text-start font-medium">% CPU</th>
                    <th className="py-2.5 px-4 text-start font-medium">State</th>
                    <th className="py-2.5 px-4 text-start font-medium">Command</th>
                  </tr>
                </thead>
                <tbody className={TABLE_BODY}>
                  {filteredMemProcs.map((proc, idx) => (
                    <tr key={idx} className={TABLE_ROW}>
                      <td className="py-2.5 px-4 font-bold text-white tabular-nums">{proc.pid}</td>
                      <td className="py-2.5 px-4 text-slate-300">{proc.user}</td>
                      <td className="py-2.5 px-4 font-bold text-emerald-400 tabular-nums">{proc.mem}%</td>
                      <td className="py-2.5 px-4 font-bold text-cyan-400 tabular-nums">{proc.cpu}%</td>
                      <td className="py-2.5 px-4">
                        <span className="rounded bg-white/[0.08] border border-white/[0.12] px-1.5 py-0.5 text-[10px] text-slate-300">
                          {proc.stat}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-200 truncate max-w-md" dir="ltr">
                        {proc.command}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* TAB 7: NETWORK, SOCKETS & ACTIVE CONNECTIONS              */}
      {/* ======================================================== */}
      {activeTab === "network" && (
        <div className="space-y-6">
          {/* Active TCP Connections Summary */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 font-mono">
            <div className={`${SURFACE_CARD} p-4 text-start`}>
              <span className="text-xs text-slate-400 font-medium font-sans">Total Sockets</span>
              <p className="mt-2 text-2xl font-bold text-white tabular-nums">
                {network?.connectionsSummary?.total || 0}
              </p>
            </div>
            <div className="glass-card border-emerald-400/30 p-4 text-start">
              <span className="text-xs text-emerald-400 font-medium font-sans">Established</span>
              <p className="mt-2 text-2xl font-bold text-white tabular-nums">
                {network?.connectionsSummary?.established || 0}
              </p>
            </div>
            <div className={`${SURFACE_CARD} p-4 text-start`}>
              <span className="text-xs text-cyan-300 font-medium font-sans">Listening</span>
              <p className="mt-2 text-2xl font-bold text-white tabular-nums">
                {network?.connectionsSummary?.listen || 0}
              </p>
            </div>
            <div className="glass-card border-amber-400/30 p-4 text-start">
              <span className="text-xs text-amber-400 font-medium font-sans">Time-Wait</span>
              <p className="mt-2 text-2xl font-bold text-white tabular-nums">
                {network?.connectionsSummary?.timeWait || 0}
              </p>
            </div>
            <div className={`${SURFACE_CARD} p-4 text-start`}>
              <span className="text-xs text-slate-400 font-medium font-sans">Close-Wait</span>
              <p className="mt-2 text-2xl font-bold text-slate-400 tabular-nums">
                {network?.connectionsSummary?.closeWait || 0}
              </p>
            </div>
          </div>

          {/* Network Interfaces */}
          <div className={`${SURFACE_CARD} p-5 space-y-4`}>
            <div className="flex items-center gap-2">
              <Network className="h-4 w-4 text-cyan-400" />
              <h3 className="text-sm font-semibold text-white tracking-tight">{t.interfaces}</h3>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {(network?.interfaces || []).map((iface, idx) => (
                <div key={idx} className={`${SURFACE_WELL} p-4 space-y-3 font-mono`}>
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-white text-base">{iface.name}</span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-medium ${
                        iface.state === "UP"
                          ? "bg-emerald-500/10 text-emerald-300 border border-emerald-500/25"
                          : "bg-white/[0.08] text-slate-300 border border-white/[0.12]"
                      }`}
                    >
                      {iface.state}
                    </span>
                  </div>

                  <div className="space-y-1.5 text-xs" dir="ltr">
                    <div className="flex justify-between">
                      <span className="text-slate-400 font-sans">IPv4:</span>
                      <span className="text-white font-medium">{iface.ipv4.join(", ") || "-"}</span>
                    </div>
                    {iface.ipv6.length > 0 && (
                      <div className="flex justify-between">
                        <span className="text-slate-400 font-sans">IPv6:</span>
                        <span className="text-slate-400 truncate max-w-[200px]">{iface.ipv6[0]}</span>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span className="text-slate-400 font-sans">MAC:</span>
                      <span className="text-slate-400">{iface.mac}</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/[0.06] text-xs">
                    <div className="rounded-lg glass-well p-2">
                      <span className="text-[10px] text-slate-400 block font-sans">{t.rxData}</span>
                      <span className="font-bold text-emerald-400 tabular-nums" dir="ltr">
                        {iface.rxFormatted}
                      </span>
                      <span className="text-[10px] text-slate-400 block mt-0.5 tabular-nums" dir="ltr">
                        {iface.rxPackets.toLocaleString()} pkts • {iface.rxErrors} errs
                      </span>
                    </div>
                    <div className="rounded-lg glass-well p-2">
                      <span className="text-[10px] text-slate-400 block font-sans">{t.txData}</span>
                      <span className="font-bold text-cyan-400 tabular-nums" dir="ltr">
                        {iface.txFormatted}
                      </span>
                      <span className="text-[10px] text-slate-400 block mt-0.5 tabular-nums" dir="ltr">
                        {iface.txPackets.toLocaleString()} pkts • {iface.txErrors} errs
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Listening Ports & Active TCP Connections Side-by-Side */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Table 4: Listening Ports */}
            <div className={`${SURFACE_CARD} p-5 space-y-4`}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Radio className="h-4 w-4 text-amber-400" />
                  <h3 className="text-sm font-semibold text-white tracking-tight">{t.listeningPorts}</h3>
                </div>
                <span className="text-xs text-slate-400 font-mono tabular-nums" dir="ltr">
                  {network?.listeningPorts?.length || 0} Open Sockets
                </span>
              </div>

              <div className={`${TABLE_CONTAINER} max-h-96`}>
                <table className="w-full text-start text-xs text-slate-300 font-mono">
                  <thead className={`${TABLE_HEAD} sticky top-0 z-10`}>
                    <tr>
                      <th className="py-2.5 px-4 text-start font-medium">{t.protocol}</th>
                      <th className="py-2.5 px-4 text-start font-medium">{t.port}</th>
                      <th className="py-2.5 px-4 text-start font-medium">Local Address</th>
                      <th className="py-2.5 px-4 text-start font-medium">{t.status}</th>
                    </tr>
                  </thead>
                  <tbody className={TABLE_BODY}>
                    {(network?.listeningPorts || []).map((port, idx) => (
                      <tr key={idx} className={TABLE_ROW}>
                        <td className="py-2 px-4 font-bold text-cyan-400">{port.proto}</td>
                        <td className="py-2 px-4 font-bold text-white tabular-nums" dir="ltr">
                          {port.port}
                        </td>
                        <td className="py-2 px-4 text-slate-400" dir="ltr">
                          {port.localAddress}
                        </td>
                        <td className="py-2 px-4">
                          <span className="rounded px-2 py-0.5 text-[10px] font-medium bg-emerald-500/10 text-emerald-300 border border-emerald-500/25">
                            {port.state}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Active Connections */}
            <div className={`${SURFACE_CARD} p-5 space-y-4`}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Activity className="h-4 w-4 text-cyan-400" />
                  <h3 className="text-sm font-semibold text-white tracking-tight">{t.activeConnections}</h3>
                </div>
                <span className="text-xs text-slate-400 font-mono" dir="ltr">
                  ss -tuna
                </span>
              </div>

              {(network?.activeConnections || []).length === 0 ? (
                <div className="text-center py-6 text-xs text-slate-400 font-mono">
                  No active external peer connections.
                </div>
              ) : (
                <div className={`${TABLE_CONTAINER} max-h-96`}>
                  <table className="w-full text-start text-xs text-slate-300 font-mono">
                    <thead className={`${TABLE_HEAD} sticky top-0 z-10`}>
                      <tr>
                        <th className="py-2 px-3 text-start font-medium">State</th>
                        <th className="py-2 px-3 text-start font-medium">Local Endpoint</th>
                        <th className="py-2 px-3 text-start font-medium">Peer Endpoint</th>
                      </tr>
                    </thead>
                    <tbody className={TABLE_BODY}>
                      {(network?.activeConnections || []).map((conn, idx) => (
                        <tr key={idx} className={TABLE_ROW}>
                          <td className="py-2 px-3">
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                                conn.state.includes("ESTAB")
                                  ? "bg-emerald-500/10 text-emerald-300 border border-emerald-500/25"
                                  : "bg-white/[0.08] text-slate-300 border border-white/[0.12]"
                              }`}
                            >
                              {conn.state}
                            </span>
                          </td>
                          <td className="py-2 px-3 text-slate-300" dir="ltr">
                            {conn.localAddress}
                          </td>
                          <td className="py-2 px-3 text-cyan-400" dir="ltr">
                            {conn.remoteAddress}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* TAB 8: DATABASE & REST APIS TELEMETRY                     */}
      {/* ======================================================== */}
      {activeTab === "telemetry" && (
        <div className="space-y-6">
          {/* Database Health KPI Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3.5">
            <div className={`${SURFACE_CARD} p-4 text-start`}>
              <span className="text-xs text-slate-400 font-medium">{t.dbSize}</span>
              <p className="mt-2 text-2xl font-extrabold text-rose-400 font-mono tabular-nums" dir="ltr">
                {database?.dbSizeFormatted || "0 B"}
              </p>
              <span className="text-xs text-slate-400 font-mono">{database?.engine}</span>
            </div>
            <div className={`${SURFACE_CARD} p-4 text-start`}>
              <span className="text-xs text-slate-400 font-medium">{t.totalRecords}</span>
              <p className="mt-2 text-2xl font-extrabold text-white font-mono tabular-nums" dir="ltr">
                {database?.totalRecords || 0}
              </p>
              <span className="text-xs text-indigo-300 font-mono">Across all tables</span>
            </div>
            <div className={`${SURFACE_CARD} p-4 text-start`}>
              <span className="text-xs text-slate-400 font-medium">{t.totalRequests}</span>
              <p className="mt-2 text-2xl font-extrabold text-cyan-400 font-mono tabular-nums" dir="ltr">
                {stats?.totalRequests || 0}
              </p>
              <span className="text-xs text-slate-400 font-mono tabular-nums" dir="ltr">
                {stats?.requestsPerSecond || 0} req/sec
              </span>
            </div>
            <div className="glass-card border-emerald-400/30 p-4 text-start">
              <span className="text-xs text-slate-400 font-medium">{t.avgLatency}</span>
              <p className="mt-2 text-2xl font-extrabold text-emerald-400 font-mono tabular-nums" dir="ltr">
                {stats?.avgLatencyMs || 0} ms
              </p>
              <span className="text-xs text-emerald-400/90 font-mono">High Speed Engine</span>
            </div>
          </div>

          {/* Tables Breakdown Table */}
          <div className={`${SURFACE_CARD} p-5 space-y-4`}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Database className="h-4 w-4 text-amber-400" />
                <h3 className="text-sm font-semibold text-white tracking-tight">{t.tablesBreakdown}</h3>
              </div>
              <span className="text-xs text-slate-400 font-mono tabular-nums" dir="ltr">
                {database?.tables?.length || 0} Active Tables
              </span>
            </div>

            <div className={TABLE_CONTAINER}>
              <table className="w-full text-start text-xs text-slate-300 font-mono">
                <thead className={TABLE_HEAD}>
                  <tr>
                    <th className="py-2.5 px-4 text-start font-medium">Table Name</th>
                    <th className="py-2.5 px-4 text-start font-medium">Project</th>
                    <th className="py-2.5 px-4 text-start font-medium">Columns</th>
                    <th className="py-2.5 px-4 text-start font-medium">Records Count</th>
                  </tr>
                </thead>
                <tbody className={TABLE_BODY}>
                  {(database?.tables || []).map((tbl) => (
                    <tr key={tbl.id} className={TABLE_ROW}>
                      <td className="py-2.5 px-4 font-bold text-white">{tbl.displayName || tbl.name}</td>
                      <td className="py-2.5 px-4 text-slate-400">
                        <span className="rounded bg-white/[0.08] px-2 py-0.5 text-[11px] border border-white/[0.14]">
                          {tbl.projectName}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-slate-300 tabular-nums">{tbl.columnsCount}</td>
                      <td className="py-2.5 px-4 font-bold text-cyan-400 tabular-nums">{tbl.recordsCount} rows</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* HTTP Status Breakdown & Recent Telemetry Events */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Status Breakdown */}
            <div className={`${SURFACE_CARD} p-5 space-y-4`}>
              <h3 className="text-sm font-semibold text-white tracking-tight">
                {isRtl ? "توزيع رموز استجابة HTTP" : "HTTP Status Code Breakdown"}
              </h3>
              <div className="grid grid-cols-3 gap-3 font-mono">
                <div className="rounded-xl glass-well border-emerald-400/30 p-3 text-start">
                  <span className="text-xs font-medium text-emerald-400 font-sans">
                    {isRtl ? "2xx نجاح" : "2xx Success"}
                  </span>
                  <p className="mt-2 text-2xl font-bold text-white tabular-nums">{stats?.status2xx || 0}</p>
                </div>
                <div className="rounded-xl glass-well border-amber-400/30 p-3 text-start">
                  <span className="text-xs font-medium text-amber-400 font-sans">
                    {isRtl ? "4xx أخطاء" : "4xx Errors"}
                  </span>
                  <p className="mt-2 text-2xl font-bold text-white tabular-nums">{stats?.status4xx || 0}</p>
                </div>
                <div className="rounded-xl glass-well border-rose-400/30 p-3 text-start">
                  <span className="text-xs font-medium text-rose-400 font-sans">
                    {isRtl ? "5xx أخطاء" : "5xx Errors"}
                  </span>
                  <p className="mt-2 text-2xl font-bold text-white tabular-nums">{stats?.status5xx || 0}</p>
                </div>
              </div>
            </div>

            {/* Recent API Requests Log */}
            <div className={`${SURFACE_CARD} p-5 space-y-4`}>
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-white tracking-tight">{t.recentApiRequests}</h3>
                <span className="text-xs text-slate-400 font-mono">
                  {isRtl ? "حركة الـ API الحية" : "Live API Traffic"}
                </span>
              </div>

              <div className="space-y-2 max-h-56 overflow-y-auto text-xs font-mono">
                {(database?.recentTelemetryEvents || []).length === 0 ? (
                  <div className="text-center py-4 text-slate-400">
                    {isRtl ? "لا توجد طلبات API مسجلة بعد." : "No API telemetry events recorded yet."}
                  </div>
                ) : (
                  database?.recentTelemetryEvents.map((evt) => (
                    <div
                      key={evt.id}
                      className={`flex items-center justify-between ${SURFACE_WELL} p-2 text-[11px] hover:border-indigo-400/30 transition-colors`}
                      dir="ltr"
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                            evt.method === "GET"
                              ? "bg-cyan-500/10 text-cyan-300 border border-cyan-500/25"
                              : evt.method === "POST"
                              ? "bg-emerald-500/10 text-emerald-300 border border-emerald-500/25"
                              : evt.method === "PUT" || evt.method === "PATCH"
                              ? "bg-amber-500/10 text-amber-300 border border-amber-500/25"
                              : "bg-rose-500/10 text-rose-300 border border-rose-500/25"
                          }`}
                        >
                          {evt.method}
                        </span>
                        <span className="text-slate-200 truncate max-w-[150px]">{evt.path}</span>
                        <span
                          className={`rounded px-1 text-[10px] tabular-nums ${
                            evt.statusCode < 400 ? "text-emerald-400" : "text-rose-400"
                          }`}
                        >
                          {evt.statusCode}
                        </span>
                      </div>
                      <span className="text-slate-400 tabular-nums">{evt.durationMs}ms</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

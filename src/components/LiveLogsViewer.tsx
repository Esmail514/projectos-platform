"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import { Language, translations } from "@/lib/i18n";
import { authHeaders } from "@/lib/client-auth";
import { AuditLogItem } from "@/types";
import {
  Terminal,
  RefreshCw,
  Search,
  X,
  Copy,
  Check,
  Play,
  Pause,
  ChevronRight,
  Code,
  Filter,
  Maximize2,
  Minimize2,
} from "lucide-react";

interface Props {
  lang: Language;
}

type ActionCategory = "ALL" | "CREATE" | "UPDATE" | "DELETE" | "SQL";
type InspectorTab = "formatted" | "raw" | "full";

export function LiveLogsViewer({ lang }: Props) {
  const t = translations[lang];
  const isRtl = lang === "ar";

  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<ActionCategory>("ALL");
  const [selectedLog, setSelectedLog] = useState<AuditLogItem | null>(null);
  const [isLiveStreaming, setIsLiveStreaming] = useState(true);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>("formatted");
  const [isInspectorExpanded, setIsInspectorExpanded] = useState(false);

  const listContainerRef = useRef<HTMLDivElement>(null);

  // Fetch audit logs with auth header
  const fetchLogs = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/v1/monitoring/logs", {
        headers: authHeaders(),
      });
      const json = await res.json();
      if (json.success && Array.isArray(json.logs)) {
        setLogs(json.logs);
      }
    } catch (err) {
      console.error("Failed to fetch live audit logs:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLogs();
  }, []);

  // Live stream polling interval (pauses cleanly when tab is hidden)
  useEffect(() => {
    if (!isLiveStreaming) return;
    const interval = setInterval(() => {
      if (typeof document === "undefined" || document.visibilityState === "visible") {
        fetchLogs();
      }
    }, 5000);
    const onVis = () => {
      if (document.visibilityState === "visible") fetchLogs();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [isLiveStreaming]);

  // Keep selected log updated if logs change
  useEffect(() => {
    if (selectedLog) {
      const found = logs.find((l) => l.id === selectedLog.id);
      if (found) setSelectedLog(found);
    }
  }, [logs]);

  // Escape collapses expanded inspector or clears selected log drawer
  useEffect(() => {
    if (!isInspectorExpanded && !selectedLog) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (isInspectorExpanded) setIsInspectorExpanded(false);
      else setSelectedLog(null);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isInspectorExpanded, selectedLog]);

  // Clipboard copy helper
  const handleCopy = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? null : prev));
    }, 2000);
  };

  // Action badge color styling for Aurora Obsidian Logs Explorer
  const getBadgeStyle = (action: string) => {
    const act = (action || "").toUpperCase();

    if (act.includes("CREATE") || act.includes("INSERT") || act.includes("POST")) {
      return "bg-emerald-500/10 text-emerald-400 border-emerald-500/25";
    }
    if (act.includes("DELETE") || act.includes("DROP") || act.includes("REMOVE")) {
      return "bg-rose-500/10 text-rose-400 border-rose-500/25";
    }
    if (act.includes("SQL") || act.includes("EXEC")) {
      return "bg-cyan-500/10 text-cyan-400 border-cyan-500/25";
    }
    if (
      act.includes("UPDATE") ||
      act.includes("PUT") ||
      act.includes("PATCH") ||
      act.includes("ALTER")
    ) {
      return "bg-indigo-500/10 text-indigo-300 border-indigo-500/25";
    }
    if (act.includes("AUTH") || act.includes("LOGIN") || act.includes("SIGNIN")) {
      return "bg-amber-500/10 text-amber-400 border-amber-500/25";
    }
    return "bg-white/[0.04] text-slate-300 border-white/[0.08]";
  };

  // Filter logs by search query & action category
  const filteredLogs = useMemo(() => {
    return logs.filter((log) => {
      const act = (log.action || "").toUpperCase();

      // Category filter
      if (selectedCategory === "CREATE" && !act.includes("CREATE") && !act.includes("INSERT")) {
        return false;
      }
      if (
        selectedCategory === "UPDATE" &&
        !act.includes("UPDATE") &&
        !act.includes("PUT") &&
        !act.includes("PATCH") &&
        !act.includes("ALTER")
      ) {
        return false;
      }
      if (selectedCategory === "DELETE" && !act.includes("DELETE") && !act.includes("DROP")) {
        return false;
      }
      if (selectedCategory === "SQL" && !act.includes("SQL") && !act.includes("EXEC")) {
        return false;
      }

      // Query filter
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase().trim();
        const searchable = [
          log.action,
          log.target,
          log.details || "",
          log.ipAddress || "",
          log.project?.name || "",
          log.project?.slug || "",
          log.id,
        ]
          .join(" ")
          .toLowerCase();

        return searchable.includes(query);
      }

      return true;
    });
  }, [logs, selectedCategory, searchQuery]);

  // Parse JSON helper
  const parseJsonDetails = (details?: string | null) => {
    if (!details) return { isJson: false, value: null, raw: "" };
    try {
      const parsed = JSON.parse(details);
      if (typeof parsed === "object" && parsed !== null) {
        return { isJson: true, value: parsed, raw: details };
      }
      return { isJson: false, value: null, raw: details };
    } catch {
      return { isJson: false, value: null, raw: details };
    }
  };

  // Format tabular timestamp
  const formatTime = (dateStr: string | Date) => {
    try {
      const date = new Date(dateStr);
      const hours = String(date.getHours()).padStart(2, "0");
      const minutes = String(date.getMinutes()).padStart(2, "0");
      const seconds = String(date.getSeconds()).padStart(2, "0");
      const ms = String(date.getMilliseconds()).padStart(3, "0");
      return `${hours}:${minutes}:${seconds}.${ms}`;
    } catch {
      return String(dateStr);
    }
  };

  const formatIso = (dateStr: string | Date) => {
    try {
      return new Date(dateStr).toISOString();
    } catch {
      return String(dateStr);
    }
  };

  const getRelativeTime = (dateStr: string | Date) => {
    try {
      const now = Date.now();
      const diffMs = now - new Date(dateStr).getTime();
      const diffSec = Math.floor(diffMs / 1000);
      if (diffSec < 5) return isRtl ? "الآن" : "just now";
      if (diffSec < 60) return isRtl ? `منذ ${diffSec} ث` : `${diffSec}s ago`;
      const diffMin = Math.floor(diffSec / 60);
      if (diffMin < 60) return isRtl ? `منذ ${diffMin} د` : `${diffMin}m ago`;
      const diffHr = Math.floor(diffMin / 60);
      return isRtl ? `منذ ${diffHr} س` : `${diffHr}h ago`;
    } catch {
      return "";
    }
  };

  // Highlight scalar JSON values (emerald strings, amber numbers, violet booleans)
  const renderJsonValue = (valueStr: string) => {
    const trimmed = valueStr.trim();
    const hasComma = trimmed.endsWith(",");
    const core = hasComma ? trimmed.slice(0, -1).trim() : trimmed;
    const leadingSpace = valueStr.match(/^\s*/)?.[0] || "";
    const trailingComma = hasComma ? "," : "";

    if (core.startsWith('"') && core.endsWith('"')) {
      return (
        <>
          <span>{leadingSpace}</span>
          <span className="text-emerald-400">{core}</span>
          {trailingComma && <span className="text-slate-400">{trailingComma}</span>}
        </>
      );
    }
    if (core === "true" || core === "false") {
      return (
        <>
          <span>{leadingSpace}</span>
          <span className="text-violet-400 font-semibold">{core}</span>
          {trailingComma && <span className="text-slate-400">{trailingComma}</span>}
        </>
      );
    }
    if (core === "null") {
      return (
        <>
          <span>{leadingSpace}</span>
          <span className="text-slate-400 italic">{core}</span>
          {trailingComma && <span className="text-slate-400">{trailingComma}</span>}
        </>
      );
    }
    if (core !== "" && !isNaN(Number(core))) {
      return (
        <>
          <span>{leadingSpace}</span>
          <span className="text-amber-400 font-mono tabular-nums">{core}</span>
          {trailingComma && <span className="text-slate-400">{trailingComma}</span>}
        </>
      );
    }
    return <span className="text-slate-300">{valueStr}</span>;
  };

  // Syntax highlighting for JSON payload (cyan keys, emerald strings, amber numbers, violet booleans)
  const renderJsonPretty = (obj: unknown) => {
    const jsonStr = JSON.stringify(obj, null, 2);
    const lines = jsonStr.split("\n");
    return (
      <pre className="font-mono text-xs leading-relaxed select-text tabular-nums" dir="ltr">
        {lines.map((line, idx) => {
          const keyMatch = line.match(/^(\s*)(".*?")(\s*:\s*)(.*)$/);
          if (keyMatch) {
            const [, indent, key, colon, rest] = keyMatch;
            return (
              <div key={idx} className="hover:bg-white/[0.03] px-1.5 rounded transition-colors">
                <span className="text-slate-400 select-none me-2.5 text-[10px] inline-block w-6 text-end tabular-nums">
                  {idx + 1}
                </span>
                <span>{indent}</span>
                <span className="text-cyan-400 font-medium">{key}</span>
                <span className="text-slate-400">{colon}</span>
                {renderJsonValue(rest)}
              </div>
            );
          }

          const arrayMatch = line.match(/^(\s*)(.+)$/);
          const trimmed = line.trim();
          const isBracketOnly =
            trimmed === "{" ||
            trimmed === "}" ||
            trimmed === "}," ||
            trimmed === "[" ||
            trimmed === "]" ||
            trimmed === "],";

          return (
            <div key={idx} className="hover:bg-white/[0.03] px-1.5 rounded transition-colors">
              <span className="text-slate-400 select-none me-2.5 text-[10px] inline-block w-6 text-end tabular-nums">
                {idx + 1}
              </span>
              {isBracketOnly || !arrayMatch ? (
                <span className="text-slate-400">{line}</span>
              ) : (
                <>
                  <span>{arrayMatch[1]}</span>
                  {renderJsonValue(arrayMatch[2])}
                </>
              )}
            </div>
          );
        })}
      </pre>
    );
  };

  return (
    <div className="space-y-3" dir={isRtl ? "rtl" : "ltr"}>
      {/* 1. Frosted Glass Terminal Header Bar */}
      <div className="relative overflow-hidden flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl glass-card border-gradient px-5 py-4">
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-[2px] opacity-95"
          style={{
            background:
              "linear-gradient(90deg, rgba(99,102,241,0.2) 0%, rgba(34,211,238,0.9) 45%, rgba(16,185,129,0.85) 85%, rgba(99,102,241,0.2) 100%)",
          }}
        />
        <div className="relative z-10 flex items-center flex-wrap gap-3">
          <div className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg glass-well">
            <span className="h-2 w-2 rounded-full bg-rose-400 inline-block" />
            <span className="h-2 w-2 rounded-full bg-amber-400 inline-block" />
            <span className="h-2 w-2 rounded-full bg-emerald-400 inline-block" />
          </div>

          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-500/15 border border-cyan-300/35 text-cyan-200">
              <Terminal className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold font-sans text-white tracking-tight leading-none">
                {t.logsExplorer || "Logs Explorer"}
              </h2>
              <span className="text-slate-300 font-mono text-[10px] hidden md:inline-block mt-1">
                [projectos.audit.stream]
              </span>
            </div>
          </div>

          {/* Live / Paused Status Indicator */}
          <div
            className={`flex items-center gap-1.5 ms-1 px-2.5 py-1 rounded-full border text-[11px] font-mono backdrop-blur-md ${
              isLiveStreaming
                ? "bg-emerald-500/15 border-emerald-400/35"
                : "bg-amber-500/15 border-amber-400/35"
            }`}
          >
            {isLiveStreaming ? (
              <>
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
                </span>
                <span className="text-emerald-300 font-semibold uppercase text-[10px] tracking-wider">
                  {t.liveStreaming || "LIVE"}
                </span>
              </>
            ) : (
              <>
                <span className="h-2 w-2 rounded-full bg-amber-400 inline-block" />
                <span className="text-amber-300 font-semibold uppercase text-[10px] tracking-wider">
                  {t.streamPaused || "PAUSED"}
                </span>
              </>
            )}
          </div>
        </div>

        {/* Header Right Actions */}
        <div className="relative z-10 flex items-center gap-2">
          {/* Events Count Pill */}
          <div className="px-2.5 py-1 rounded-lg glass-well text-xs font-mono tabular-nums text-slate-300">
            <span className="text-white font-semibold">{filteredLogs.length}</span>
            <span className="text-slate-400 mx-1">/</span>
            <span>{logs.length}</span>{" "}
            <span className="text-slate-400">{t.eventsCount || "events"}</span>
          </div>

          {/* Pause / Resume Live Stream */}
          <button
            type="button"
            onClick={() => setIsLiveStreaming((prev) => !prev)}
            title={
              isLiveStreaming
                ? t.streamPaused || "Pause Stream"
                : t.liveStreaming || "Resume Stream"
            }
            className={`px-2.5 py-1.5 rounded-lg border transition-all text-xs font-mono flex items-center gap-1.5 ${
              isLiveStreaming
                ? "glass-pill text-slate-100 hover:text-white hover:border-cyan-300/45 hover:bg-white/[0.12]"
                : "border-amber-400/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
            }`}
          >
            {isLiveStreaming ? (
              <>
                <Pause className="h-3.5 w-3.5 text-slate-300" />
                <span className="hidden lg:inline text-[11px]">
                  {isRtl ? "إيقاف" : "Pause"}
                </span>
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5 text-amber-300" />
                <span className="hidden lg:inline text-[11px]">
                  {isRtl ? "استئناف" : "Resume"}
                </span>
              </>
            )}
          </button>

          {/* Refresh Button */}
          <button
            type="button"
            onClick={fetchLogs}
            disabled={loading}
            aria-label={t.autoRefresh || "Refresh"}
            title={t.autoRefresh || "Refresh"}
            className="p-1.5 rounded-lg glass-pill text-slate-200 hover:text-white hover:border-cyan-300/45 hover:bg-white/[0.12] transition-all disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? "animate-spin text-cyan-300" : ""}`}
            />
          </button>
        </div>
      </div>

      {/* 2. Search & Category Filter Bar */}
      <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-2.5 rounded-xl glass-card p-2.5">
        {/* Search Query Input */}
        <div className="relative flex-1">
          <div className="absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none text-slate-400">
            <Search className="h-3.5 w-3.5" />
          </div>

          <input
            type="text"
            dir={isRtl ? "rtl" : "ltr"}
            aria-label={t.filterByQuery || "Filter logs"}
            placeholder={
              t.filterByQuery || "Filter logs by action, target, IP, or payload..."
            }
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full rounded-lg glass-well ps-9 pe-9 py-1.5 text-xs font-mono text-white placeholder-slate-400 focus:border-cyan-400/60 focus:ring-2 focus:ring-cyan-400/20 focus:outline-none transition-all"
          />

          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label={t.clearFilter || "Clear query"}
              title={t.clearFilter || "Clear query"}
              className="absolute top-1/2 -translate-y-1/2 end-2 p-1 text-slate-400 hover:text-white transition-colors"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Action Category Filter Chips */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0 scrollbar-none">
          <span className="text-[11px] text-slate-400 font-mono flex items-center gap-1 px-1 shrink-0">
            <Filter className="h-3 w-3" />
            <span className="hidden sm:inline">{t.action || "Type"}:</span>
          </span>

          {(["ALL", "CREATE", "UPDATE", "DELETE", "SQL"] as ActionCategory[]).map((cat) => {
            const isActive = selectedCategory === cat;
            let activeStyle =
              "bg-indigo-500/20 text-indigo-200 border-indigo-400/50 shadow-[0_0_16px_-4px_rgba(99,102,241,0.45)]";
            let inactiveHover = "hover:border-indigo-300/40 hover:text-white";

            if (cat === "CREATE") {
              activeStyle = "bg-emerald-500/20 text-emerald-200 border-emerald-400/50";
              inactiveHover = "hover:border-emerald-400/40 hover:text-emerald-200";
            } else if (cat === "UPDATE") {
              activeStyle = "bg-indigo-500/20 text-indigo-200 border-indigo-400/50";
              inactiveHover = "hover:border-indigo-300/40 hover:text-indigo-200";
            } else if (cat === "DELETE") {
              activeStyle = "bg-rose-500/20 text-rose-200 border-rose-400/50";
              inactiveHover = "hover:border-rose-400/40 hover:text-rose-200";
            } else if (cat === "SQL") {
              activeStyle = "bg-cyan-500/20 text-cyan-200 border-cyan-400/50";
              inactiveHover = "hover:border-cyan-400/40 hover:text-cyan-200";
            }

            return (
              <button
                type="button"
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-mono uppercase font-semibold tracking-wider border transition-all shrink-0 ${
                  isActive
                    ? activeStyle
                    : `glass-well text-slate-300 ${inactiveHover}`
                }`}
              >
                {cat === "ALL" ? t.allLogs || "ALL" : cat}
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. Split Glass Log Stream & Inspector Container */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
        {/* Left/Main Log Stream Table */}
        <div
          className={`rounded-2xl glass-card border-gradient overflow-hidden transition-all duration-200 ${
            selectedLog ? "lg:col-span-7" : "lg:col-span-12"
          }`}
        >
          {/* Table Header Bar */}
          <div
            className="flex items-center gap-2 border-b border-white/[0.1] bg-white/[0.04] px-3.5 py-2.5 text-[11px] font-mono uppercase tracking-wider text-slate-300 select-none"
            dir="ltr"
          >
            <span className="w-24 shrink-0 font-semibold">
              {t.timestamp || "TIMESTAMP"}
            </span>
            <span className="w-24 shrink-0 font-semibold">{t.action || "ACTION"}</span>
            <span className="w-32 shrink-0 font-semibold">
              {t.targetEntity || "TARGET"}
            </span>
            <span className="flex-1 min-w-0 font-semibold">
              {t.details || "DETAILS / PAYLOAD"}
            </span>
            <span className="w-20 shrink-0 text-end font-semibold hidden md:inline">
              {t.clientIp || "IP"}
            </span>
          </div>

          {/* Scrollable Frosted Well Terminal Stream */}
          <div
            ref={listContainerRef}
            className="max-h-[580px] min-h-[360px] overflow-y-auto divide-y divide-white/[0.07] bg-slate-950/35 font-mono text-xs"
            dir="ltr"
          >
            {filteredLogs.length === 0 ? (
              <div className="py-20 text-center px-4">
                <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl glass-well">
                  <Terminal className="h-5 w-5 text-slate-400" />
                </div>
                <p className="text-slate-200 text-xs font-mono mb-1">
                  {searchQuery || selectedCategory !== "ALL"
                    ? t.noMatchingLogs || "No logs match your filter criteria."
                    : t.noLogsRecorded || "No live logs recorded yet."}
                </p>
                {(searchQuery || selectedCategory !== "ALL") && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery("");
                      setSelectedCategory("ALL");
                    }}
                    className="mt-3 px-3 py-1 rounded-lg glass-pill text-slate-200 hover:text-white hover:border-cyan-300/45 text-xs transition-all"
                  >
                    {t.clearFilter || "Reset Filters"}
                  </button>
                )}
              </div>
            ) : (
              filteredLogs.map((log) => {
                const isSelected = selectedLog?.id === log.id;
                const timeStr = formatTime(log.createdAt);
                const relTime = getRelativeTime(log.createdAt);
                const badgeClass = getBadgeStyle(log.action);
                const parsed = parseJsonDetails(log.details);

                return (
                  <div
                    key={log.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => setSelectedLog(log)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setSelectedLog(log);
                      }
                    }}
                    className={`group flex items-center gap-2 px-3.5 py-2 cursor-pointer transition-colors border-s-2 ${
                      isSelected
                        ? "bg-indigo-500/15 border-cyan-300 text-white"
                        : "border-transparent hover:bg-white/[0.06] text-slate-200"
                    }`}
                  >
                    {/* Timestamp */}
                    <div className="w-24 shrink-0 flex flex-col tabular-nums">
                      <span
                        className={`text-[11px] font-mono transition-colors ${
                          isSelected
                            ? "text-indigo-200"
                            : "text-slate-300 group-hover:text-white"
                        }`}
                      >
                        {timeStr}
                      </span>
                      <span className="text-slate-400 text-[9px] font-mono">{relTime}</span>
                    </div>

                    {/* Action Badge */}
                    <div className="w-24 shrink-0">
                      <span
                        className={`inline-block truncate max-w-[90px] rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider border ${badgeClass}`}
                        title={log.action}
                      >
                        {log.action}
                      </span>
                    </div>

                    {/* Target Entity */}
                    <div className="w-32 shrink-0 truncate">
                      <span
                        className="font-semibold text-slate-200 group-hover:text-cyan-300 transition-colors text-[11px]"
                        title={log.target}
                      >
                        {log.target}
                      </span>
                      {log.project?.slug && (
                        <span className="block text-indigo-400/80 text-[9px] truncate">
                          @{log.project.slug}
                        </span>
                      )}
                    </div>

                    {/* Details Snippet */}
                    <div className="flex-1 min-w-0 truncate text-slate-400 group-hover:text-slate-200 text-[11px]">
                      {parsed.isJson ? (
                        <span className="font-mono">
                          <span className="text-indigo-400 font-bold me-1">&#123;</span>
                          <span className="truncate">
                            {Object.entries(parsed.value)
                              .slice(0, 3)
                              .map(([k, v], idx, arr) => (
                                <React.Fragment key={k}>
                                  <span className="text-cyan-400/90">{k}</span>
                                  <span className="text-slate-400">: </span>
                                  <span className="text-slate-300">{JSON.stringify(v)}</span>
                                  {idx < arr.length - 1 && (
                                    <span className="text-slate-400">, </span>
                                  )}
                                </React.Fragment>
                              ))}
                          </span>
                          <span className="text-indigo-400 font-bold ms-1">&#125;</span>
                        </span>
                      ) : (
                        <span>
                          {log.details || (
                            <span className="text-slate-400 italic">No payload</span>
                          )}
                        </span>
                      )}
                    </div>

                    {/* Client IP & View Action */}
                    <div className="w-20 shrink-0 text-end flex items-center justify-end gap-1.5">
                      <span className="text-slate-400 text-[10px] hidden md:inline font-mono tabular-nums">
                        {log.ipAddress || "127.0.0.1"}
                      </span>
                      <ChevronRight
                        className={`h-3.5 w-3.5 transition-transform ${
                          isSelected
                            ? "rotate-90 text-indigo-400"
                            : "text-slate-400 group-hover:text-cyan-400"
                        }`}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Terminal Footer Info Bar */}
          <div
            className="flex items-center justify-between border-t border-white/[0.1] bg-white/[0.04] px-3.5 py-2 text-[10px] font-mono tabular-nums text-slate-300"
            dir="ltr"
          >
            <div className="flex items-center gap-2">
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(16,185,129,0.85)]" />
              <span className="text-slate-200">STDOUT: 200 OK</span>
              <span className="text-slate-400">|</span>
              <span>BUFFER: {logs.length} ITEMS</span>
            </div>

            <div className="flex items-center gap-2">
              {selectedLog && (
                <button
                  type="button"
                  onClick={() => setSelectedLog(null)}
                  className="text-cyan-300 hover:text-white transition-colors"
                >
                  [Dismiss selection]
                </button>
              )}
              <span className="text-slate-400">UTF-8</span>
            </div>
          </div>
        </div>

        {/* Right/Detail Glass Log Inspector Drawer/Panel */}
        {selectedLog && (
          <div
            role={isInspectorExpanded ? "dialog" : undefined}
            aria-modal={isInspectorExpanded ? "true" : undefined}
            aria-label={isInspectorExpanded ? (t.logInspector || "Log Inspector") : undefined}
            className={`rounded-2xl glass-card border-gradient flex flex-col font-mono text-xs overflow-hidden lg:col-span-5 ${
              isInspectorExpanded
                ? "fixed inset-4 z-50 glass-modal shadow-2xl"
                : ""
            }`}
          >
            {/* Inspector Header */}
            <div className="flex items-center justify-between border-b border-white/[0.1] bg-white/[0.04] px-4 py-3">
              <div className="flex items-center gap-2 min-w-0">
                <div className="flex h-6 w-6 items-center justify-center rounded-md bg-cyan-500/15 border border-cyan-300/35 text-cyan-200 shrink-0">
                  <Code className="h-3.5 w-3.5" />
                </div>
                <h3 className="font-sans font-bold text-white text-xs tracking-tight truncate">
                  {t.logInspector || "Log Inspector"}
                </h3>
                <span className="px-1.5 py-0.5 rounded glass-well text-[10px] text-cyan-200 font-mono tabular-nums truncate max-w-[120px]">
                  {selectedLog.id.slice(0, 8)}...
                </span>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsInspectorExpanded((prev) => !prev)}
                  aria-label={isInspectorExpanded ? "Collapse" : "Expand"}
                  title={isInspectorExpanded ? "Collapse" : "Expand"}
                  className="p-1.5 rounded-lg hover:bg-white/[0.1] text-slate-300 hover:text-white transition-colors"
                >
                  {isInspectorExpanded ? (
                    <Minimize2 className="h-3.5 w-3.5" />
                  ) : (
                    <Maximize2 className="h-3.5 w-3.5" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setSelectedLog(null)}
                  aria-label={t.closeInspector || "Close Inspector"}
                  title={t.closeInspector || "Close Inspector"}
                  className="p-1.5 rounded-lg hover:bg-white/[0.1] text-slate-300 hover:text-white transition-colors"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Metadata Grid */}
            <div className="border-b border-white/[0.1] bg-white/[0.02] p-3.5 space-y-2.5">
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                {/* Action Badge */}
                <div className="rounded-lg glass-well p-2 space-y-1">
                  <span className="text-slate-400 text-[10px] block">
                    {t.action || "Action"}
                  </span>
                  <span
                    className={`inline-block rounded px-2 py-0.5 text-[11px] font-bold uppercase border ${getBadgeStyle(
                      selectedLog.action
                    )}`}
                  >
                    {selectedLog.action}
                  </span>
                </div>

                {/* Target Entity */}
                <div className="rounded-lg glass-well p-2 space-y-1 truncate">
                  <span className="text-slate-400 text-[10px] block">
                    {t.targetEntity || "Target"}
                  </span>
                  <span
                    className="text-white font-semibold truncate block"
                    title={selectedLog.target}
                  >
                    {selectedLog.target}
                  </span>
                </div>

                {/* Timestamp */}
                <div className="rounded-lg glass-well p-2 space-y-0.5">
                  <span className="text-slate-400 text-[10px] block">
                    {t.timestamp || "Time"}
                  </span>
                  <span className="text-slate-100 font-mono tabular-nums text-[11px] block" dir="ltr">
                    {formatTime(selectedLog.createdAt)}
                  </span>
                  <span className="text-slate-400 text-[10px] block" dir="ltr">
                    ({getRelativeTime(selectedLog.createdAt)})
                  </span>
                </div>

                {/* Client IP & Project */}
                <div className="rounded-lg glass-well p-2 space-y-0.5">
                  <span className="text-slate-400 text-[10px] block">
                    {t.clientIp || "IP Address"}
                  </span>
                  <span className="text-cyan-200 font-mono tabular-nums text-[11px] block" dir="ltr">
                    {selectedLog.ipAddress || "127.0.0.1"}
                  </span>
                  {selectedLog.project?.name && (
                    <span className="text-indigo-200 text-[10px] block truncate">
                      Project: {selectedLog.project.name}
                    </span>
                  )}
                </div>
              </div>

              {/* Exact ISO String with Copy */}
              <div className="flex items-center justify-between rounded-lg glass-well px-2.5 py-1.5 text-[10px] font-mono">
                <span className="text-slate-400 shrink-0 me-2">ISO:</span>
                <span className="text-slate-200 tabular-nums truncate" dir="ltr">
                  {formatIso(selectedLog.createdAt)}
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy(formatIso(selectedLog.createdAt), "iso")}
                  aria-label="Copy ISO string"
                  className="p-1 rounded text-slate-300 hover:text-cyan-200 hover:bg-white/[0.1] transition-colors ms-1"
                  title="Copy ISO string"
                >
                  {copiedKey === "iso" ? (
                    <Check className="h-3 w-3 text-emerald-300" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                </button>
              </div>
            </div>

            {/* Payload View Tabs Bar */}
            <div className="flex items-center justify-between border-b border-white/[0.1] bg-white/[0.04] px-3.5 py-2">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setInspectorTab("formatted")}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-mono border transition-all ${
                    inspectorTab === "formatted"
                      ? "bg-white/[0.14] text-cyan-200 border-cyan-300/40 font-semibold"
                      : "border-transparent text-slate-300 hover:text-white hover:bg-white/[0.06]"
                  }`}
                >
                  {t.formattedPayload || "Formatted"}
                </button>

                <button
                  type="button"
                  onClick={() => setInspectorTab("raw")}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-mono border transition-all ${
                    inspectorTab === "raw"
                      ? "bg-white/[0.14] text-cyan-200 border-cyan-300/40 font-semibold"
                      : "border-transparent text-slate-300 hover:text-white hover:bg-white/[0.06]"
                  }`}
                >
                  {t.rawPayload || "Raw"}
                </button>

                <button
                  type="button"
                  onClick={() => setInspectorTab("full")}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-mono border transition-all ${
                    inspectorTab === "full"
                      ? "bg-white/[0.14] text-cyan-200 border-cyan-300/40 font-semibold"
                      : "border-transparent text-slate-300 hover:text-white hover:bg-white/[0.06]"
                  }`}
                >
                  {t.fullEventJson || "Full Event"}
                </button>
              </div>

              {/* Copy Current Payload */}
              <button
                type="button"
                onClick={() => {
                  let textToCopy = "";
                  if (inspectorTab === "full") {
                    textToCopy = JSON.stringify(selectedLog, null, 2);
                  } else {
                    const parsed = parseJsonDetails(selectedLog.details);
                    textToCopy = parsed.isJson
                      ? JSON.stringify(parsed.value, null, 2)
                      : selectedLog.details || "";
                  }
                  handleCopy(textToCopy, "payload");
                }}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-md glass-pill text-slate-200 hover:text-white hover:border-cyan-300/45 text-[11px] transition-all"
              >
                {copiedKey === "payload" ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-300" />
                    <span className="text-emerald-300">{t.copied || "Copied!"}</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3 text-cyan-300" />
                    <span>{t.copyPayload || "Copy JSON"}</span>
                  </>
                )}
              </button>
            </div>

            {/* Inspector Payload Body */}
            <div
              className={`flex-1 p-3.5 overflow-y-auto bg-slate-950/35 text-xs ${
                isInspectorExpanded ? "" : "max-h-[420px]"
              }`}
            >
              {inspectorTab === "full" && (
                <div className="rounded-xl glass-well p-3 overflow-x-auto">
                  {renderJsonPretty(selectedLog)}
                </div>
              )}

              {inspectorTab === "formatted" && (
                <>
                  {(() => {
                    const parsed = parseJsonDetails(selectedLog.details);
                    if (parsed.isJson) {
                      return (
                        <div className="rounded-xl glass-well p-3 overflow-x-auto">
                          {renderJsonPretty(parsed.value)}
                        </div>
                      );
                    }
                    if (selectedLog.details) {
                      return (
                        <div
                          className="rounded-xl glass-well p-3 font-mono text-slate-100 whitespace-pre-wrap break-words leading-relaxed select-text"
                          dir="ltr"
                        >
                          {selectedLog.details}
                        </div>
                      );
                    }
                    return (
                      <div className="py-12 text-center text-slate-400 font-mono">
                        No details payload recorded for this event.
                      </div>
                    );
                  })()}
                </>
              )}

              {inspectorTab === "raw" && (
                <div
                  className="rounded-xl glass-well p-3 font-mono text-slate-200 whitespace-pre-wrap break-all text-xs select-text leading-relaxed"
                  dir="ltr"
                >
                  {selectedLog.details || "null"}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

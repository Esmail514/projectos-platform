"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import { Language, translations } from "@/lib/i18n";
import { authHeaders } from "@/lib/client-auth";
import { Project, TableSchema, User, ColumnSchema } from "@/types";
import {
  Plus,
  Trash2,
  Terminal,
  Copy,
  Check,
  Lock,
  RefreshCw,
  Search,
  X,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Play,
  Zap,
  Database,
  Code2,
  Table as TableIcon,
  AlertCircle,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  CheckCircle2,
  SlidersHorizontal,
  Braces,
  Calendar,
  Hash,
  Type,
  KeyRound,
  FileCode,
  Eye,
} from "lucide-react";

interface Props {
  lang: Language;
  project: Project;
  table: TableSchema;
  onRefresh: () => void;
  currentUser?: User | null;
}

type SortDirection = "asc" | "desc" | null;

interface FilterConfig {
  column: string;
  operator: "contains" | "equals" | "not_equals" | "gt" | "lt" | "is_null" | "is_not_null";
  value: string;
}

interface SQLResultState {
  success: boolean;
  rows?: any[];
  rowsCount?: number;
  affectedRows?: number;
  statementsCount?: number;
  message?: string;
  durationMs?: number;
  error?: string;
  query?: string;
}

export function DataGrid({ lang, project, table, onRefresh, currentUser }: Props) {
  const t = translations[lang];
  const isRtl = lang === "ar";
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [newRowPayload, setNewRowPayload] = useState<Record<string, any>>({});
  const [copied, setCopied] = useState(false);
  const [copiedRowId, setCopiedRowId] = useState<string | null>(null);
  const [selectedRow, setSelectedRow] = useState<any | null>(null);
  const [rowToDelete, setRowToDelete] = useState<string | null>(null);
  const [isDeletingRow, setIsDeletingRow] = useState(false);
  const [isCreatingRow, setIsCreatingRow] = useState(false);
  const [createRowError, setCreateRowError] = useState<string | null>(null);
  const [gridNotice, setGridNotice] = useState<{ text: string; ok: boolean } | null>(null);

  // Search & Filter State
  const [searchQuery, setSearchQuery] = useState("");
  const [showFilterBar, setShowFilterBar] = useState(false);
  const [activeFilter, setActiveFilter] = useState<FilterConfig>({
    column: table.columns[0]?.name || "id",
    operator: "contains",
    value: "",
  });
  const [filterApplied, setFilterApplied] = useState(false);

  // Sorting
  const [sortColumn, setSortColumn] = useState<string | null>(null);
  const [sortDirection, setSortDirection] = useState<SortDirection>(null);

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // SQL Editor State
  const defaultSqlQuery = `SELECT * FROM "${table.name}" LIMIT 20;`;
  const [sqlQuery, setSqlQuery] = useState(defaultSqlQuery);
  const [sqlLoading, setSqlLoading] = useState(false);
  const [sqlResult, setSqlResult] = useState<SQLResultState | null>(null);
  const [sqlResultViewMode, setSqlResultViewMode] = useState<"table" | "json">("table");
  const [sqlCopied, setSqlCopied] = useState(false);
  const sqlTextareaRef = useRef<HTMLTextAreaElement>(null);

  const canWrite = !currentUser || currentUser.permissions?.write_records !== false;
  const canDelete = !currentUser || currentUser.permissions?.delete_records !== false;
  const canExecuteSql =
    !currentUser ||
    currentUser.role === "SUPER_ADMIN" ||
    currentUser.permissions?.execute_sql !== false;

  const apiEndpoint = `/api/v1/projects/${project.id}/${table.name}`;

  // Reset SQL query & view state when table changes
  useEffect(() => {
    setSqlQuery(`SELECT * FROM "${table.name}" LIMIT 20;`);
    setSqlResult(null);
    setCurrentPage(1);
    setSearchQuery("");
    setFilterApplied(false);
    setActiveFilter({
      column: table.columns[0]?.name || "id",
      operator: "contains",
      value: "",
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [table.name, project.id]);

  const fetchRecords = async () => {
    setLoading(true);
    try {
      const res = await fetch(apiEndpoint, {
        headers: authHeaders(),
      });
      const json = await res.json();
      if (json.success && json.data) {
        setRows(json.data);
      }
    } catch {
      // Error handling
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRecords();
  }, [project.id, table.name]);

  // Global Escape key dismissal for all DataGrid modals
  useEffect(() => {
    if (!rowToDelete && !selectedRow && !showAddModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (rowToDelete && !isDeletingRow) setRowToDelete(null);
      else if (selectedRow) setSelectedRow(null);
      else if (showAddModal && !isCreatingRow) setShowAddModal(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [rowToDelete, selectedRow, showAddModal, isDeletingRow, isCreatingRow]);

  const handleCreateRow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWrite) return;
    setIsCreatingRow(true);
    setCreateRowError(null);
    try {
      const res = await fetch(apiEndpoint, {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify(newRowPayload),
      });
      const json = await res.json().catch(() => null);
      if (res.ok) {
        setNewRowPayload({});
        setShowAddModal(false);
        setGridNotice({
          text: isRtl ? "تمت إضافة السجل بنجاح" : "Record added successfully",
          ok: true,
        });
        setTimeout(() => setGridNotice(null), 3000);
        fetchRecords();
        onRefresh();
      } else {
        setCreateRowError(
          json?.error || (isRtl ? "تعذر إضافة السجل، تحقق من القيم" : "Failed to insert record")
        );
      }
    } catch (err: any) {
      setCreateRowError(err?.message || (isRtl ? "خطأ في الاتصال بالخادم" : "Network error"));
    } finally {
      setIsCreatingRow(false);
    }
  };

  const confirmDeleteRow = async () => {
    if (!canDelete || !rowToDelete) return;
    setIsDeletingRow(true);
    try {
      const res = await fetch(`${apiEndpoint}?id=${encodeURIComponent(rowToDelete)}`, {
        method: "DELETE",
        headers: authHeaders(),
      });
      const json = await res.json().catch(() => null);
      if (res.ok) {
        setRowToDelete(null);
        setGridNotice({
          text: isRtl ? "تم حذف السجل بنجاح" : "Record deleted successfully",
          ok: true,
        });
        setTimeout(() => setGridNotice(null), 3000);
        fetchRecords();
        onRefresh();
      } else {
        setGridNotice({
          text: json?.error || (isRtl ? "تعذر حذف السجل" : "Failed to delete record"),
          ok: false,
        });
        setRowToDelete(null);
      }
    } catch (err: any) {
      setGridNotice({
        text: err?.message || (isRtl ? "خطأ في الاتصال بالخادم" : "Network error"),
        ok: false,
      });
      setRowToDelete(null);
    } finally {
      setIsDeletingRow(false);
    }
  };

  const copyEndpoint = () => {
    if (typeof window !== "undefined") {
      navigator.clipboard.writeText(`${window.location.origin}${apiEndpoint}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const copyRowId = (id: string) => {
    if (typeof window !== "undefined") {
      navigator.clipboard.writeText(id);
      setCopiedRowId(id);
      setTimeout(() => {
        setCopiedRowId((prev) => (prev === id ? null : prev));
      }, 1500);
    }
  };

  const handleRunSQL = async () => {
    if (!canExecuteSql || !sqlQuery.trim()) return;
    setSqlLoading(true);
    try {
      const res = await fetch(`/api/v1/projects/${project.id}/sql`, {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ query: sqlQuery }),
      });
      const data = await res.json();
      setSqlResult(data);
      if (data.success && (data.affectedRows > 0 || (data.statementsCount && data.statementsCount > 1))) {
        fetchRecords();
        onRefresh();
      }
    } catch (err: any) {
      setSqlResult({ success: false, error: err.message });
    } finally {
      setSqlLoading(false);
    }
  };

  const handleSqlKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      handleRunSQL();
    }
  };

  const handleSort = (columnName: string) => {
    if (sortColumn === columnName) {
      if (sortDirection === "asc") setSortDirection("desc");
      else if (sortDirection === "desc") {
        setSortColumn(null);
        setSortDirection(null);
      }
    } else {
      setSortColumn(columnName);
      setSortDirection("asc");
    }
  };

  // Filter & Search processing
  const filteredRows = useMemo(() => {
    return rows.filter((row) => {
      // Free-text Search across all columns
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase();
        const matchesQuery =
          String(row.id || "").toLowerCase().includes(query) ||
          table.columns.some((col) => {
            const val = row[col.name];
            if (val === null || val === undefined) return false;
            return String(val).toLowerCase().includes(query);
          });
        if (!matchesQuery) return false;
      }

      // Column-specific filter
      if (filterApplied && (activeFilter.value !== "" || ["is_null", "is_not_null"].includes(activeFilter.operator))) {
        const val = row[activeFilter.column];
        const targetVal = activeFilter.value.toLowerCase();
        const strVal = val === null || val === undefined ? "" : String(val).toLowerCase();

        switch (activeFilter.operator) {
          case "contains":
            return strVal.includes(targetVal);
          case "equals":
            return strVal === targetVal;
          case "not_equals":
            return strVal !== targetVal;
          case "gt":
            return Number(val) > Number(activeFilter.value);
          case "lt":
            return Number(val) < Number(activeFilter.value);
          case "is_null":
            return val === null || val === undefined;
          case "is_not_null":
            return val !== null && val !== undefined;
          default:
            return true;
        }
      }

      return true;
    });
  }, [rows, searchQuery, filterApplied, activeFilter, table.columns]);

  // Sort processing
  const sortedRows = useMemo(() => {
    if (!sortColumn || !sortDirection) return filteredRows;
    return [...filteredRows].sort((a, b) => {
      const valA = a[sortColumn];
      const valB = b[sortColumn];

      if (valA === valB) return 0;
      if (valA === null || valA === undefined) return 1;
      if (valB === null || valB === undefined) return -1;

      if (typeof valA === "number" && typeof valB === "number") {
        return sortDirection === "asc" ? valA - valB : valB - valA;
      }

      const strA = String(valA).toLowerCase();
      const strB = String(valB).toLowerCase();
      if (strA < strB) return sortDirection === "asc" ? -1 : 1;
      if (strA > strB) return sortDirection === "asc" ? 1 : -1;
      return 0;
    });
  }, [filteredRows, sortColumn, sortDirection]);

  // Pagination processing
  const totalRecords = sortedRows.length;
  const totalPages = Math.max(1, Math.ceil(totalRecords / pageSize));
  const currentPageSafe = Math.min(currentPage, totalPages);
  const startIndex = (currentPageSafe - 1) * pageSize;
  const paginatedRows = sortedRows.slice(startIndex, startIndex + pageSize);

  // SQL line numbers
  const sqlLineCount = Math.max(4, sqlQuery.split("\n").length);

  // Column helper
  const getColumnIcon = (col: ColumnSchema) => {
    switch (col.type) {
      case "number":
        return <Hash className="h-3 w-3 text-amber-400 shrink-0" />;
      case "boolean":
        return <CheckCircle2 className="h-3 w-3 text-emerald-400 shrink-0" />;
      case "datetime":
        return <Calendar className="h-3 w-3 text-cyan-400 shrink-0" />;
      case "json":
        return <Braces className="h-3 w-3 text-violet-400 shrink-0" />;
      default:
        return <Type className="h-3 w-3 text-slate-300 shrink-0" />;
    }
  };

  const getSqlTypeBadge = (col: ColumnSchema) => {
    switch (col.type) {
      case "number":
        return "int8";
      case "boolean":
        return "bool";
      case "datetime":
        return "timestamptz";
      case "json":
        return "jsonb";
      default:
        return "text";
    }
  };

  return (
    <div dir={isRtl ? "rtl" : "ltr"} className="space-y-4 font-sans">
      {gridNotice && (
        <div
          role="status"
          className={`flex items-center justify-between gap-2 rounded-xl px-4 py-2.5 text-xs font-medium backdrop-blur-md ${
            gridNotice.ok
              ? "bg-emerald-500/15 text-emerald-200 border border-emerald-400/35"
              : "bg-rose-500/15 text-rose-200 border border-rose-400/35"
          }`}
        >
          <div className="flex items-center gap-2">
            {gridNotice.ok ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-300 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 text-rose-300 shrink-0" />
            )}
            <span>{gridNotice.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setGridNotice(null)}
            aria-label={t.cancel || "Dismiss"}
            className="p-1 rounded-lg text-slate-300 hover:text-white hover:bg-white/[0.1] transition-colors"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      {/* 1. Frosted Glass Table View Header & Action Toolbar */}
      <div className="rounded-2xl glass-card border-gradient overflow-hidden relative">
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-[2px] opacity-90"
          style={{
            background:
              "linear-gradient(90deg, rgba(99,102,241,0.2) 0%, rgba(99,102,241,0.9) 35%, rgba(34,211,238,0.9) 65%, rgba(99,102,241,0.2) 100%)",
          }}
        />
        {/* Top Header Bar */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-white/[0.1] px-5 py-4 bg-white/[0.04] backdrop-blur-xl">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500/25 to-violet-600/20 border border-white/[0.2] text-cyan-200 shadow-[0_0_20px_-4px_rgba(99,102,241,0.45)]">
              <TableIcon className="h-4 w-4" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 dir="ltr" className="text-sm font-semibold text-white tracking-tight flex items-center">
                  <span className="font-mono text-cyan-300 font-medium">public.</span>
                  <span className="font-mono">{table.name}</span>
                </h2>
                {table.displayName && table.displayName !== table.name && (
                  <span className="text-xs font-medium text-slate-300">
                    ({table.displayName})
                  </span>
                )}
                <span className="rounded-md glass-well px-2 py-0.5 text-[10px] font-mono tabular-nums font-medium text-indigo-200">
                  {table.columns.length + 1} {isRtl ? "أعمدة" : "cols"}
                </span>
              </div>
              <p className="text-[11px] text-slate-300 mt-0.5 font-mono tabular-nums">
                {rows.length} {t.recordsCount}
                {table.description ? ` • ${table.description}` : ""}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* REST API Endpoint Copy Pill */}
            <button
              type="button"
              onClick={copyEndpoint}
              title={isRtl ? "نسخ رابط الـ API" : "Copy REST API endpoint"}
              className="group flex items-center gap-2 rounded-xl glass-pill px-3 py-1.5 text-xs text-slate-200 hover:border-cyan-300/50 hover:bg-white/[0.12] hover:text-cyan-200 transition-all"
            >
              <Terminal className="h-3.5 w-3.5 text-cyan-300 group-hover:scale-110 transition-transform shrink-0" />
              <span dir="ltr" className="font-mono text-[11px] max-w-[180px] sm:max-w-xs truncate text-slate-200">
                {apiEndpoint}
              </span>
              {copied ? (
                <span className="flex items-center gap-1 text-[11px] font-medium text-emerald-300">
                  <Check className="h-3 w-3" />
                  <span>{t.copied || "Copied!"}</span>
                </span>
              ) : (
                <Copy className="h-3 w-3 text-slate-400 group-hover:text-cyan-200 transition-colors shrink-0" />
              )}
            </button>

            {/* Refresh Grid Button */}
            <button
              type="button"
              onClick={fetchRecords}
              disabled={loading}
              aria-label={isRtl ? "تحديث السجلات" : "Refresh records"}
              title={isRtl ? "تحديث السجلات" : "Refresh records"}
              className="flex h-8 w-8 items-center justify-center rounded-xl glass-pill text-slate-300 hover:text-white hover:border-cyan-300/45 hover:bg-white/[0.12] transition-all disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin text-cyan-300" : ""}`} />
            </button>

            {/* Gradient Primary Add Row CTA */}
            {canWrite ? (
              <button
                type="button"
                onClick={() => {
                  setCreateRowError(null);
                  setShowAddModal(true);
                }}
                className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 border border-white/25 px-3.5 py-1.5 text-xs font-semibold text-white shadow-[0_0_24px_-4px_rgba(99,102,241,0.5)] hover:from-indigo-400 hover:to-violet-500 active:scale-[0.98] transition-all"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{t.addRow}</span>
              </button>
            ) : (
              <div className="flex items-center gap-1.5 rounded-xl glass-well px-2.5 py-1.5 text-xs text-slate-300">
                <Lock className="h-3.5 w-3.5 text-amber-300" />
                <span>{isRtl ? "للقراءة فقط" : "Read-Only"}</span>
              </div>
            )}
          </div>
        </div>

        {/* Toolbar: High-Density Search & Filters */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-4 py-2.5 bg-white/[0.02]">
          <div className="flex flex-wrap items-center gap-2">
            {/* Quick Search Input */}
            <div className="relative min-w-[200px] sm:min-w-[270px]">
              <Search className="pointer-events-none absolute start-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                aria-label={isRtl ? `بحث في ${table.name}` : `Search in ${table.name}`}
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder={isRtl ? `بحث في ${table.name}...` : `Search in ${table.name}...`}
                className="w-full rounded-lg glass-well ps-9 pe-8 py-1.5 text-xs text-white placeholder:text-slate-400 focus:border-cyan-400/70 focus:outline-none focus:ring-1 focus:ring-cyan-400/35 transition-all font-mono"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Clear table search"
                  className="absolute end-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white transition-colors"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>

            {/* Filter Toggle Button */}
            <button
              type="button"
              onClick={() => setShowFilterBar(!showFilterBar)}
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-all ${
                filterApplied || showFilterBar
                  ? "border-cyan-300/50 bg-indigo-500/20 text-indigo-100 shadow-[0_0_16px_-4px_rgba(99,102,241,0.45)]"
                  : "glass-pill text-slate-300 hover:text-white hover:bg-white/[0.1]"
              }`}
            >
              <SlidersHorizontal className="h-3 w-3" />
              <span>{isRtl ? "تصفية" : "Filter"}</span>
              {filterApplied && (
                <span className="h-1.5 w-1.5 rounded-full bg-cyan-300" />
              )}
            </button>

            {/* Active Filter Pill */}
            {filterApplied && (
              <div className="flex items-center gap-1.5 rounded-lg bg-indigo-500/15 border border-indigo-300/35 px-2.5 py-1 text-[11px] font-mono text-indigo-200">
                <span>{activeFilter.column}</span>
                <span className="text-slate-400">{activeFilter.operator}</span>
                {!["is_null", "is_not_null"].includes(activeFilter.operator) && (
                  <span className="font-semibold text-white">&apos;{activeFilter.value}&apos;</span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setFilterApplied(false);
                    setActiveFilter({ ...activeFilter, value: "" });
                  }}
                  aria-label="Clear filter"
                  className="ms-1 text-slate-300 hover:text-white transition-colors"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            )}
          </div>

          {/* Quick Counter Info */}
          <div className="flex items-center gap-3 text-xs text-slate-300">
            {sortColumn && (
              <button
                type="button"
                onClick={() => {
                  setSortColumn(null);
                  setSortDirection(null);
                }}
                className="flex items-center gap-1 text-[11px] text-slate-300 hover:text-white transition-colors"
              >
                <span>
                  {isRtl ? "ترتيب حسب" : "Sorted by"}{" "}
                  <strong className="text-cyan-200 font-mono">{sortColumn}</strong> ({sortDirection})
                </span>
                <X className="h-2.5 w-2.5" />
              </button>
            )}
            <span className="text-[11px] font-mono tabular-nums text-slate-300">
              {filteredRows.length !== rows.length
                ? isRtl
                  ? `${filteredRows.length} من ${rows.length} سجل`
                  : `${filteredRows.length} of ${rows.length} records`
                : isRtl
                ? `${rows.length} سجل`
                : `${rows.length} records`}
            </span>
          </div>
        </div>

        {/* Collapsible WHERE Filter Builder Bar */}
        {showFilterBar && (
          <div className="flex flex-wrap items-center gap-2 border-t border-white/[0.1] bg-slate-950/40 px-4 py-2.5 text-xs">
            <span className="rounded-md bg-cyan-500/15 border border-cyan-300/35 px-2 py-0.5 font-mono font-semibold text-[10px] tracking-wider text-cyan-200">
              WHERE
            </span>
            <select
              aria-label="Filter column"
              value={activeFilter.column}
              onChange={(e) => setActiveFilter({ ...activeFilter, column: e.target.value })}
              className="rounded-lg glass-well px-2.5 py-1.5 text-xs text-white focus:border-cyan-400/70 focus:ring-2 focus:ring-cyan-400/25 focus:outline-none font-mono"
            >
              <option value="id" className="bg-slate-950">id (uuid)</option>
              {table.columns.map((col) => (
                <option key={col.name} value={col.name} className="bg-slate-950">
                  {col.name} ({col.type})
                </option>
              ))}
            </select>

            <select
              aria-label="Filter operator"
              value={activeFilter.operator}
              onChange={(e) =>
                setActiveFilter({
                  ...activeFilter,
                  operator: e.target.value as FilterConfig["operator"],
                })
              }
              className="rounded-lg glass-well px-2.5 py-1.5 text-xs text-white focus:border-cyan-400/70 focus:ring-2 focus:ring-cyan-400/25 focus:outline-none"
            >
              <option value="contains" className="bg-slate-950">{isRtl ? "يحتوي على (contains)" : "contains"}</option>
              <option value="equals" className="bg-slate-950">{isRtl ? "يساوي (=)" : "equals (=)"}</option>
              <option value="not_equals" className="bg-slate-950">{isRtl ? "لا يساوي (!=)" : "not equals (!=)"}</option>
              <option value="gt" className="bg-slate-950">{isRtl ? "أكبر من (>)" : "greater than (>)"}</option>
              <option value="lt" className="bg-slate-950">{isRtl ? "أصغر من (<)" : "less than (<)"}</option>
              <option value="is_null" className="bg-slate-950">{isRtl ? "فارغ (is null)" : "is null"}</option>
              <option value="is_not_null" className="bg-slate-950">{isRtl ? "غير فارغ (is not null)" : "is not null"}</option>
            </select>

            {!["is_null", "is_not_null"].includes(activeFilter.operator) && (
              <input
                type="text"
                aria-label={isRtl ? "قيمة التصفية" : "Filter value"}
                placeholder={isRtl ? "القيمة..." : "Value..."}
                value={activeFilter.value}
                onChange={(e) => setActiveFilter({ ...activeFilter, value: e.target.value })}
                className="rounded-lg glass-well px-2.5 py-1.5 text-xs text-white placeholder:text-slate-400 focus:border-cyan-400/70 focus:ring-2 focus:ring-cyan-400/25 focus:outline-none font-mono"
              />
            )}

            <button
              type="button"
              onClick={() => {
                setFilterApplied(true);
                setCurrentPage(1);
              }}
              className="rounded-lg bg-gradient-to-r from-indigo-500 to-violet-600 px-3 py-1.5 font-medium text-white hover:from-indigo-400 hover:to-violet-500 text-xs shadow-sm transition-all"
            >
              {isRtl ? "تطبيق التصفية" : "Apply Filter"}
            </button>

            <button
              type="button"
              onClick={() => {
                setFilterApplied(false);
                setActiveFilter({ ...activeFilter, value: "" });
              }}
              className="rounded-lg glass-pill px-2.5 py-1.5 text-slate-300 hover:text-white text-xs transition-colors"
            >
              {isRtl ? "إعادة تعيين" : "Reset"}
            </button>
          </div>
        )}

        {/* 2. Frosted High-Density Crisp Data Table Grid */}
        <div className="relative overflow-x-auto border-t border-white/[0.12] bg-slate-950/30">
          <table className="w-full text-start text-xs border-collapse">
            <thead className="sticky top-0 z-10 select-none bg-slate-900/80 backdrop-blur-md text-slate-200 font-medium border-b border-white/[0.12]">
              <tr>
                <th className="w-12 px-3 py-2.5 text-center font-mono text-[11px] text-slate-400 border-e border-white/[0.08] bg-slate-950/40">
                  #
                </th>

                <th
                  aria-sort={sortColumn === "id" ? (sortDirection === "asc" ? "ascending" : "descending") : "none"}
                  className="font-mono text-[11px] font-semibold text-white border-e border-white/[0.08] whitespace-nowrap"
                >
                  <button
                    type="button"
                    onClick={() => handleSort("id")}
                    className="group w-full flex items-center justify-between gap-2 px-3.5 py-2.5 hover:bg-white/[0.08] transition-colors text-start"
                  >
                    <div className="flex items-center gap-1.5">
                      <KeyRound className="h-3 w-3 text-amber-300" />
                      <span>id</span>
                      <span className="rounded glass-well px-1.5 py-0.5 text-[9px] font-mono text-cyan-200">
                        uuid
                      </span>
                    </div>
                    {sortColumn === "id" ? (
                      sortDirection === "asc" ? (
                        <ArrowUp className="h-3 w-3 text-cyan-300" />
                      ) : (
                        <ArrowDown className="h-3 w-3 text-cyan-300" />
                      )
                    ) : (
                      <ArrowUpDown className="h-2.5 w-2.5 text-slate-400 opacity-0 group-hover:opacity-100 transition-opacity" />
                    )}
                  </button>
                </th>

                {table.columns.map((col) => (
                  <th
                    key={col.id || col.name}
                    aria-sort={sortColumn === col.name ? (sortDirection === "asc" ? "ascending" : "descending") : "none"}
                    className="text-[11px] font-semibold text-white border-e border-white/[0.08] whitespace-nowrap"
                  >
                    <button
                      type="button"
                      onClick={() => handleSort(col.name)}
                      className="group w-full flex items-center justify-between gap-3 px-3.5 py-2.5 hover:bg-white/[0.08] transition-colors text-start"
                    >
                      <div className="flex items-center gap-1.5">
                        {getColumnIcon(col)}
                        <span>{col.displayName || col.name}</span>
                        {col.isRequired && <span className="text-cyan-300 font-bold">*</span>}
                        <span className="rounded glass-well px-1.5 py-0.5 text-[9px] font-mono text-slate-300">
                          {getSqlTypeBadge(col)}
                        </span>
                      </div>
                      {sortColumn === col.name ? (
                        sortDirection === "asc" ? (
                          <ArrowUp className="h-3 w-3 text-cyan-300" />
                        ) : (
                          <ArrowDown className="h-3 w-3 text-cyan-300" />
                        )
                      ) : (
                        <ArrowUpDown className="h-2.5 w-2.5 text-slate-400 group-hover:text-slate-200 transition-colors" />
                      )}
                    </button>
                  </th>
                ))}

                <th className="w-20 px-3 py-2.5 text-end text-[11px] font-semibold text-slate-300">
                  {t.actions}
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-white/[0.07] text-slate-100">
              {loading && rows.length === 0 ? (
                <tr>
                  <td colSpan={table.columns.length + 3} className="py-12 text-center text-slate-300">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <RefreshCw className="h-5 w-5 animate-spin text-cyan-300" />
                      <span className="text-xs font-medium">
                        {isRtl ? "جاري تحميل السجلات من الجدول..." : "Loading records from table..."}
                      </span>
                    </div>
                  </td>
                </tr>
              ) : paginatedRows.length === 0 ? (
                <tr>
                  <td colSpan={table.columns.length + 3} className="py-12 text-center text-slate-300">
                    <div className="flex flex-col items-center justify-center gap-2 max-w-sm mx-auto">
                      <Database className="h-8 w-8 text-slate-400" />
                      <p className="text-xs font-medium text-white">
                        {searchQuery || filterApplied
                          ? isRtl
                            ? "لا توجد سجلات تطابق شروط البحث أو التصفية."
                            : "No records matched your search filter."
                          : isRtl
                          ? "لا توجد سجلات في هذا الجدول بعد."
                          : "No records found in this table."}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {searchQuery || filterApplied
                          ? isRtl
                            ? "جرّب مسح عوامل التصفية أو توسيع نطاق البحث."
                            : "Try clearing filters or broadening search terms."
                          : isRtl
                          ? `أضف أول سجل عبر زر "${t.addRow}" أو استخدم مسار REST API المولد تلقائياً.`
                          : "Insert your first row using the 'Add New Record' button or the auto-generated REST API endpoint."}
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                paginatedRows.map((row, index) => {
                  const globalIndex = startIndex + index + 1;
                  return (
                    <tr
                      key={row.id || index}
                      className="group odd:bg-white/[0.025] even:bg-transparent hover:bg-indigo-500/[0.1] transition-colors"
                    >
                      <td className="px-3 py-2.5 text-center font-mono tabular-nums text-[11px] text-slate-400 border-e border-white/[0.07] bg-slate-950/30">
                        {globalIndex}
                      </td>

                      <td className="px-3.5 py-2.5 font-mono tabular-nums text-[11px] text-slate-300 border-e border-white/[0.07] whitespace-nowrap">
                        <button
                          type="button"
                          dir="ltr"
                          aria-label={`Copy ID ${String(row.id)}`}
                          title={String(row.id)}
                          className="inline-flex items-center gap-1.5 cursor-pointer hover:text-cyan-200 transition-colors rounded"
                          onClick={() => copyRowId(String(row.id))}
                        >
                          <span>{String(row.id || "").substring(0, 8)}...</span>
                          {copiedRowId === String(row.id) && (
                            <Check className="h-3 w-3 text-emerald-300" />
                          )}
                        </button>
                      </td>

                      {table.columns.map((col) => {
                        const cellVal = row[col.name];
                        return (
                          <td
                            key={col.name}
                            className="px-3.5 py-2.5 text-[12px] border-e border-white/[0.07] max-w-xs truncate"
                          >
                            {cellVal === null || cellVal === undefined ? (
                              <span className="italic text-slate-400 font-mono text-[11px]">null</span>
                            ) : typeof cellVal === "boolean" ? (
                              cellVal ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-mono font-medium bg-emerald-500/15 text-emerald-300 border border-emerald-400/35">
                                  true
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-mono font-medium bg-white/[0.06] text-slate-300 border border-white/[0.12]">
                                  false
                                </span>
                              )
                            ) : col.type === "json" ? (
                              <button
                                type="button"
                                dir="ltr"
                                aria-label={`Inspect JSON in ${col.name}`}
                                onClick={() => setSelectedRow(row)}
                                className="inline-flex items-center gap-1 cursor-pointer font-mono text-[11px] text-violet-200 hover:text-white bg-violet-500/15 border border-violet-400/35 px-2 py-0.5 rounded-md transition-colors"
                              >
                                <Braces className="h-2.5 w-2.5" />
                                <span>{typeof cellVal === "object" ? "{...}" : String(cellVal).substring(0, 16)}</span>
                              </button>
                            ) : col.type === "datetime" ? (
                              <span className="font-mono tabular-nums text-[11px] text-cyan-200">
                                {new Date(cellVal).toLocaleString(isRtl ? "ar-EG" : "en-US", {
                                  year: "numeric",
                                  month: "short",
                                  day: "numeric",
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}
                              </span>
                            ) : col.type === "number" ? (
                              <span className="font-mono tabular-nums text-amber-200">{String(cellVal)}</span>
                            ) : (
                              <span className="text-slate-100">{String(cellVal)}</span>
                            )}
                          </td>
                        );
                      })}

                      <td className="px-3 py-2.5 text-end whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5 opacity-85 group-hover:opacity-100 transition-opacity">
                          <button
                            type="button"
                            onClick={() => setSelectedRow(row)}
                            aria-label={isRtl ? "معاينة السجل" : "View Row Details"}
                            title={isRtl ? "معاينة السجل" : "View Row Details"}
                            className="p-1.5 rounded-lg text-slate-300 hover:text-cyan-200 hover:bg-cyan-500/15 transition-colors"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          {canDelete ? (
                            <button
                              type="button"
                              onClick={() => setRowToDelete(String(row.id))}
                              aria-label={isRtl ? "حذف السجل" : "Delete Row"}
                              title={isRtl ? "حذف السجل" : "Delete Row"}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-rose-500/15 transition-colors"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          ) : (
                            <span className="text-[10px] text-slate-400">
                              {isRtl ? "مقفل" : "Locked"}
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* 3. Frosted Pagination Footer */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-white/[0.1] bg-white/[0.04] px-4 py-2.5 text-xs text-slate-300">
          <div className="flex items-center gap-3">
            <span className="font-mono tabular-nums text-[11px] text-slate-200">
              {totalRecords === 0
                ? isRtl
                  ? "0 سجل"
                  : "0 records"
                : isRtl
                ? `عرض ${startIndex + 1} إلى ${Math.min(startIndex + pageSize, totalRecords)} من ${totalRecords} سجل`
                : `Showing ${startIndex + 1} to ${Math.min(startIndex + pageSize, totalRecords)} of ${totalRecords} records`}
            </span>
            {filteredRows.length !== rows.length && (
              <span className="text-[10px] text-slate-400 font-mono tabular-nums">
                {isRtl ? `(${rows.length} إجمالي)` : `(${rows.length} total in table)`}
              </span>
            )}
          </div>

          <div className="flex items-center gap-4">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] text-slate-300">
                {isRtl ? "عدد الصفوف:" : "Rows per page:"}
              </span>
              <select
                aria-label={isRtl ? "عدد الصفوف" : "Rows per page"}
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setCurrentPage(1);
                }}
                className="rounded-lg glass-well px-2 py-0.5 text-xs text-white focus:border-cyan-400/70 focus:ring-2 focus:ring-cyan-400/25 focus:outline-none font-mono tabular-nums"
              >
                <option value={10} className="bg-slate-950">10</option>
                <option value={25} className="bg-slate-950">25</option>
                <option value={50} className="bg-slate-950">50</option>
                <option value={100} className="bg-slate-950">100</option>
              </select>
            </div>

            <div className="flex items-center gap-1">
              <span className="font-mono tabular-nums text-[11px] text-slate-300 me-2">
                {isRtl ? "صفحة" : "Page"}{" "}
                <strong className="text-white">{currentPageSafe}</strong>{" "}
                {isRtl ? "من" : "of"}{" "}
                <strong className="text-white">{totalPages}</strong>
              </span>

              <button
                type="button"
                onClick={() => setCurrentPage(1)}
                disabled={currentPageSafe <= 1}
                aria-label={isRtl ? "الصفحة الأولى" : "First Page"}
                title={isRtl ? "الصفحة الأولى" : "First Page"}
                className="flex h-7 w-7 items-center justify-center rounded-lg glass-well text-slate-300 hover:text-white hover:border-cyan-300/45 disabled:opacity-30 disabled:pointer-events-none transition-all"
              >
                <ChevronsLeft className="h-3.5 w-3.5 rtl:rotate-180" />
              </button>
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={currentPageSafe <= 1}
                aria-label={isRtl ? "الصفحة السابقة" : "Previous Page"}
                title={isRtl ? "الصفحة السابقة" : "Previous Page"}
                className="flex h-7 w-7 items-center justify-center rounded-lg glass-well text-slate-300 hover:text-white hover:border-cyan-300/45 disabled:opacity-30 disabled:pointer-events-none transition-all"
              >
                <ChevronLeft className="h-3.5 w-3.5 rtl:rotate-180" />
              </button>
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={currentPageSafe >= totalPages}
                aria-label={isRtl ? "الصفحة التالية" : "Next Page"}
                title={isRtl ? "الصفحة التالية" : "Next Page"}
                className="flex h-7 w-7 items-center justify-center rounded-lg glass-well text-slate-300 hover:text-white hover:border-cyan-300/45 disabled:opacity-30 disabled:pointer-events-none transition-all"
              >
                <ChevronRight className="h-3.5 w-3.5 rtl:rotate-180" />
              </button>
              <button
                type="button"
                onClick={() => setCurrentPage(totalPages)}
                disabled={currentPageSafe >= totalPages}
                aria-label={isRtl ? "الصفحة الأخيرة" : "Last Page"}
                title={isRtl ? "الصفحة الأخيرة" : "Last Page"}
                className="flex h-7 w-7 items-center justify-center rounded-lg glass-well text-slate-300 hover:text-white hover:border-cyan-300/45 disabled:opacity-30 disabled:pointer-events-none transition-all"
              >
                <ChevronsRight className="h-3.5 w-3.5 rtl:rotate-180" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 4. Frosted Direct SQL Editor Studio Panel */}
      <div className="rounded-2xl glass-card border-gradient overflow-hidden">
        {/* SQL Editor Tabs & Top Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-white/[0.1] bg-white/[0.04] px-4 py-2.5">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 rounded-lg glass-well px-3 py-1.5 text-xs text-white">
              <Code2 className="h-3.5 w-3.5 text-cyan-300" />
              <span dir="ltr" className="font-mono font-medium text-[12px]">{table.name}_query.sql</span>
            </div>

            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-mono tabular-nums font-medium text-emerald-200">
              <Zap className="h-3 w-3 fill-emerald-300/40 text-emerald-300 animate-pulse" />
              <span>{isRtl ? "تنفيذ < 5ms" : "sub-5ms execution"}</span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] text-slate-400 font-mono">
              {isRtl ? "نماذج:" : "Presets:"}
            </span>
            <button
              type="button"
              onClick={() => setSqlQuery(`SELECT * FROM "${table.name}" LIMIT 20;`)}
              className="rounded-lg glass-well hover:bg-white/[0.12] hover:border-cyan-300/45 px-2.5 py-1 text-[10px] font-mono text-slate-200 hover:text-cyan-200 transition-colors"
            >
              SELECT *
            </button>
            <button
              type="button"
              onClick={() => setSqlQuery(`SELECT COUNT(*) as total_count FROM "${table.name}";`)}
              className="rounded-lg glass-well hover:bg-white/[0.12] hover:border-cyan-300/45 px-2.5 py-1 text-[10px] font-mono text-slate-200 hover:text-cyan-200 transition-colors"
            >
              COUNT(*)
            </button>
            <button
              type="button"
              onClick={() => setSqlQuery(`SELECT * FROM "${table.name}" ORDER BY "id" DESC LIMIT 5;`)}
              className="rounded-lg glass-well hover:bg-white/[0.12] hover:border-cyan-300/45 px-2.5 py-1 text-[10px] font-mono text-slate-200 hover:text-cyan-200 transition-colors"
            >
              ORDER BY id DESC
            </button>
          </div>
        </div>

        {/* Code Input Area */}
        <div className="relative bg-slate-950/35 p-3.5">
          <div dir="ltr" className="flex rounded-xl glass-well p-2 transition-all focus-within:border-cyan-400/60 focus-within:ring-2 focus-within:ring-cyan-400/20">
            <div className="select-none pe-3 pt-2 text-end font-mono tabular-nums text-[11px] text-slate-400 leading-relaxed border-e border-white/[0.1] me-2">
              {Array.from({ length: sqlLineCount }, (_, i) => (
                <div key={i + 1}>{i + 1}</div>
              ))}
            </div>

            <textarea
              ref={sqlTextareaRef}
              aria-label={isRtl ? `محرر استعلام ${table.name}` : `${table.name} SQL query editor`}
              value={sqlQuery}
              onChange={(e) => setSqlQuery(e.target.value)}
              onKeyDown={handleSqlKeyDown}
              disabled={!canExecuteSql}
              rows={4}
              placeholder={`SELECT * FROM "${table.name}" WHERE ...`}
              className={`w-full resize-y rounded-lg bg-transparent p-2 font-mono text-xs text-cyan-100 placeholder:text-slate-400 leading-relaxed focus:outline-none ${
                !canExecuteSql ? "opacity-40 cursor-not-allowed" : ""
              }`}
              spellCheck={false}
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-t border-white/[0.1] pt-3 mt-2">
            <div className="flex items-center gap-2 text-[11px] text-slate-300">
              <span className="font-mono text-slate-400">
                {isRtl ? "اختصار:" : "Shortcut:"}
              </span>
              <kbd dir="ltr" className="rounded-md glass-well px-1.5 py-0.5 font-mono text-[10px] text-slate-100">
                Ctrl + Enter
              </kbd>
              <span>{isRtl ? "أو" : "or"}</span>
              <kbd dir="ltr" className="rounded-md glass-well px-1.5 py-0.5 font-mono text-[10px] text-slate-100">
                ⌘ + Enter
              </kbd>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSqlQuery(`SELECT * FROM "${table.name}" LIMIT 20;`)}
                className="rounded-xl glass-pill px-3 py-1.5 text-xs text-slate-300 hover:text-white transition-colors"
              >
                {isRtl ? "إعادة تعيين" : "Reset"}
              </button>

              <button
                type="button"
                onClick={handleRunSQL}
                disabled={sqlLoading || !canExecuteSql || !sqlQuery.trim()}
                className={`flex items-center gap-1.5 rounded-xl px-4 py-1.5 text-xs font-semibold transition-all ${
                  canExecuteSql && sqlQuery.trim()
                    ? "bg-gradient-to-r from-indigo-500 to-violet-600 text-white border border-white/25 shadow-[0_0_24px_-4px_rgba(99,102,241,0.55)] hover:from-indigo-400 hover:to-violet-500 active:scale-[0.98]"
                    : "glass-well text-slate-400 cursor-not-allowed"
                }`}
              >
                <Play className={`h-3.5 w-3.5 ${sqlLoading ? "animate-spin" : "fill-current"}`} />
                <span>
                  {sqlLoading
                    ? isRtl
                      ? "جاري التنفيذ..."
                      : "Executing..."
                    : t.runQuery || "Execute Query"}
                </span>
              </button>
            </div>
          </div>
        </div>

        {/* SQL Execution Result Section */}
        {sqlResult && (
          <div className="border-t border-white/[0.12] bg-white/[0.03] p-4 text-xs font-mono">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 mb-3 border-b border-white/[0.1]">
              <div className="flex flex-wrap items-center gap-2.5">
                {sqlResult.success ? (
                  <span className="flex items-center gap-1.5 text-emerald-300 font-semibold font-sans">
                    <CheckCircle2 className="h-4 w-4" />
                    <span>{isRtl ? "تم تنفيذ الاستعلام بنجاح" : "Query successful"}</span>
                  </span>
                ) : (
                  <span className="flex items-center gap-1.5 text-rose-300 font-semibold font-sans">
                    <AlertCircle className="h-4 w-4" />
                    <span>{isRtl ? "خطأ في الاستعلام" : "Query error"}</span>
                  </span>
                )}

                {sqlResult.durationMs !== undefined && (
                  <span className="rounded-md bg-emerald-500/15 border border-emerald-400/35 px-2 py-0.5 text-[11px] tabular-nums text-emerald-200">
                    ⚡ {sqlResult.durationMs}ms
                  </span>
                )}

                {sqlResult.rowsCount !== undefined && (
                  <span className="rounded-md glass-well px-2 py-0.5 text-[11px] tabular-nums text-slate-200">
                    {sqlResult.rowsCount}{" "}
                    {isRtl
                      ? "نتيجة"
                      : sqlResult.rowsCount === 1
                      ? "row returned"
                      : "rows returned"}
                  </span>
                )}

                {sqlResult.affectedRows !== undefined && sqlResult.affectedRows > 0 && (
                  <span className="rounded-md bg-cyan-500/15 border border-cyan-300/35 px-2 py-0.5 text-[11px] tabular-nums text-cyan-200">
                    {sqlResult.affectedRows} {isRtl ? "متأثر" : "affected"}
                  </span>
                )}
              </div>

              {sqlResult.success && sqlResult.rows && sqlResult.rows.length > 0 && (
                <div className="flex items-center gap-2">
                  <div className="flex rounded-lg glass-well p-0.5 text-[11px] font-sans">
                    <button
                      type="button"
                      onClick={() => setSqlResultViewMode("table")}
                      className={`px-2.5 py-0.5 rounded-md transition-all ${
                        sqlResultViewMode === "table"
                          ? "bg-gradient-to-r from-indigo-500 to-violet-600 text-white font-medium shadow-sm"
                          : "text-slate-300 hover:text-white"
                      }`}
                    >
                      {isRtl ? "جدول" : "Table"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSqlResultViewMode("json")}
                      className={`px-2.5 py-0.5 rounded-md transition-all ${
                        sqlResultViewMode === "json"
                          ? "bg-gradient-to-r from-indigo-500 to-violet-600 text-white font-medium shadow-sm"
                          : "text-slate-300 hover:text-white"
                      }`}
                    >
                      JSON
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      if (typeof window !== "undefined") {
                        navigator.clipboard.writeText(JSON.stringify(sqlResult.rows, null, 2));
                        setSqlCopied(true);
                        setTimeout(() => setSqlCopied(false), 2000);
                      }
                    }}
                    className="flex items-center gap-1 rounded-lg glass-pill px-2.5 py-1 text-[11px] font-sans text-slate-200 hover:text-white transition-colors"
                  >
                    {sqlCopied ? <Check className="h-3 w-3 text-emerald-300" /> : <Copy className="h-3 w-3" />}
                    <span>{sqlCopied ? (t.copied || "Copied") : (t.copy || "Copy")}</span>
                  </button>
                </div>
              )}
            </div>

            {sqlResult.success ? (
              sqlResult.rows && sqlResult.rows.length > 0 ? (
                sqlResultViewMode === "table" ? (
                  <div className="overflow-x-auto rounded-xl glass-well max-h-72">
                    <table className="w-full text-start text-xs border-collapse">
                      <thead className="sticky top-0 bg-slate-900/90 backdrop-blur-md text-slate-200 border-b border-white/[0.12] font-semibold">
                        <tr>
                          {Object.keys(sqlResult.rows[0] || {}).map((key) => (
                            <th key={key} className="px-3 py-2 border-e border-white/[0.08] whitespace-nowrap">
                              {key}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.07] text-slate-100">
                        {sqlResult.rows.map((row, rIdx) => (
                          <tr key={rIdx} className="hover:bg-indigo-500/[0.1] transition-colors">
                            {Object.keys(sqlResult.rows![0] || {}).map((key) => (
                              <td key={key} className="px-3 py-1.5 border-e border-white/[0.06] max-w-xs truncate tabular-nums">
                                {typeof row[key] === "object" && row[key] !== null
                                  ? JSON.stringify(row[key])
                                  : String(row[key] ?? "null")}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <pre dir="ltr" className="max-h-72 overflow-auto rounded-xl glass-well p-3.5 text-xs text-cyan-200">
                    {JSON.stringify(sqlResult.rows, null, 2)}
                  </pre>
                )
              ) : (
                <div className="py-4 text-center text-emerald-300 font-sans">
                  {sqlResult.message ||
                    (isRtl
                      ? `تم تنفيذ أمر SQL بنجاح (الصفوف المتأثرة: ${sqlResult.affectedRows ?? 0}).`
                      : `SQL executed successfully (${sqlResult.affectedRows ?? 0} row(s) affected).`)}
                </div>
              )
            ) : (
              <div role="alert" className="rounded-xl border border-rose-400/35 bg-rose-500/15 backdrop-blur-md p-3.5 text-rose-200 text-xs">
                <div className="font-semibold font-sans mb-1">
                  {isRtl ? "فشل التنفيذ:" : "Execution Failed:"}
                </div>
                <div dir="ltr" className="font-mono">{sqlResult.error}</div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Row Details Inspection Glass Modal */}
      {selectedRow && (
        <div
          dir={isRtl ? "rtl" : "ltr"}
          role="dialog"
          aria-modal="true"
          aria-labelledby="datagrid-details-title"
          onClick={() => setSelectedRow(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-lg p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl rounded-3xl glass-modal border-gradient p-6"
          >
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.12]">
              <div className="flex items-center gap-2.5">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-cyan-500/20 border border-cyan-300/35 text-cyan-200">
                  <FileCode className="h-4 w-4" />
                </div>
                <h3 id="datagrid-details-title" className="text-sm font-semibold text-white">
                  {isRtl ? "تفاصيل السجل:" : "Record Details:"}{" "}
                  <span dir="ltr" className="font-mono text-cyan-200">{String(selectedRow.id)}</span>
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRow(null)}
                aria-label="Close record details"
                className="rounded-lg p-1.5 text-slate-300 hover:text-white hover:bg-white/[0.1] transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-2.5 max-h-[60vh] overflow-y-auto pe-1">
              {Object.entries(selectedRow).map(([key, val]) => (
                <div key={key} className="rounded-xl glass-well p-3">
                  <div className="text-[11px] font-mono text-cyan-300 font-semibold mb-1">{key}:</div>
                  <pre dir="ltr" className="text-xs font-mono text-slate-100 overflow-x-auto whitespace-pre-wrap">
                    {typeof val === "object" && val !== null ? JSON.stringify(val, null, 2) : String(val ?? "null")}
                  </pre>
                </div>
              ))}
            </div>

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedRow(null)}
                className="rounded-xl glass-pill px-4 py-2 text-xs font-medium text-white hover:bg-white/[0.14] transition-colors"
              >
                {t.closeInspector || (isRtl ? "إغلاق" : "Close")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add New Record Glass Modal */}
      {showAddModal && canWrite && (
        <div
          dir={isRtl ? "rtl" : "ltr"}
          role="dialog"
          aria-modal="true"
          aria-labelledby="datagrid-add-title"
          onClick={() => !isCreatingRow && setShowAddModal(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-lg p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-3xl glass-modal border-gradient p-6"
          >
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.12]">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-500/20 border border-white/[0.2] text-cyan-200">
                  <Plus className="h-4 w-4" />
                </div>
                <div>
                  <h3 id="datagrid-add-title" className="text-sm font-bold text-white">{t.addRow}</h3>
                  <p dir="ltr" className="text-[11px] text-slate-300 font-mono">
                    Insert into public.{table.name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !isCreatingRow && setShowAddModal(false)}
                aria-label="Close add row modal"
                className="rounded-lg p-1.5 text-slate-300 hover:text-white hover:bg-white/[0.1] transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {createRowError && (
              <div role="alert" className="mt-4 flex items-center gap-2 rounded-xl border border-rose-400/40 bg-rose-500/15 p-3 text-xs text-rose-200">
                <AlertCircle className="h-4 w-4 text-rose-300 shrink-0" />
                <span>{createRowError}</span>
              </div>
            )}

            <form onSubmit={handleCreateRow} className="mt-4 space-y-3.5 max-h-[60vh] overflow-y-auto pe-1">
              {table.columns.map((col) => {
                const fieldId = `grid-add-${col.name}`;
                return (
                  <div key={col.name}>
                    <div className="flex items-center justify-between">
                      <label htmlFor={fieldId} className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                        {getColumnIcon(col)}
                        <span>{col.displayName || col.name}</span>
                        {col.isRequired && <span className="text-cyan-300">*</span>}
                      </label>
                      <span className="text-[10px] font-mono text-slate-400">{col.type}</span>
                    </div>

                    {col.type === "boolean" ? (
                      <select
                        id={fieldId}
                        onChange={(e) =>
                          setNewRowPayload({ ...newRowPayload, [col.name]: e.target.value === "true" })
                        }
                        className="mt-1.5 w-full rounded-xl glass-well px-3 py-2 text-xs text-white focus:border-cyan-400/70 focus:outline-none focus:ring-1 focus:ring-cyan-400/30"
                      >
                        <option value="true" className="bg-slate-950">true</option>
                        <option value="false" className="bg-slate-950">false</option>
                      </select>
                    ) : col.type === "json" ? (
                      <textarea
                        id={fieldId}
                        dir="ltr"
                        rows={3}
                        placeholder='{"key": "value"}'
                        onChange={(e) => {
                          try {
                            const parsed = JSON.parse(e.target.value);
                            setNewRowPayload({ ...newRowPayload, [col.name]: parsed });
                          } catch {
                            setNewRowPayload({ ...newRowPayload, [col.name]: e.target.value });
                          }
                        }}
                        className="mt-1.5 w-full rounded-xl glass-well px-3 py-2 text-xs text-cyan-200 font-mono placeholder:text-slate-400 focus:border-cyan-400/70 focus:outline-none focus:ring-1 focus:ring-cyan-400/30"
                      />
                    ) : (
                      <input
                        id={fieldId}
                        type={col.type === "number" ? "number" : col.type === "datetime" ? "datetime-local" : "text"}
                        required={col.isRequired}
                        placeholder={isRtl ? `أدخل ${col.name}...` : `Enter ${col.name}...`}
                        onChange={(e) =>
                          setNewRowPayload({
                            ...newRowPayload,
                            [col.name]: col.type === "number" ? parseFloat(e.target.value) : e.target.value,
                          })
                        }
                        className="mt-1.5 w-full rounded-xl glass-well px-3 py-2 text-xs text-white placeholder:text-slate-400 focus:border-cyan-400/70 focus:outline-none focus:ring-1 focus:ring-cyan-400/30"
                      />
                    )}
                  </div>
                );
              })}

              <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-white/[0.12]">
                <button
                  type="button"
                  disabled={isCreatingRow}
                  onClick={() => setShowAddModal(false)}
                  className="rounded-xl glass-pill px-4 py-2 text-xs font-semibold text-slate-300 hover:text-white transition-colors"
                >
                  {t.cancel || "Cancel"}
                </button>
                <button
                  type="submit"
                  disabled={isCreatingRow}
                  className="rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 border border-white/25 px-5 py-2 text-xs font-bold text-white shadow-[0_0_24px_-4px_rgba(99,102,241,0.55)] hover:from-indigo-400 hover:to-violet-500 transition-all disabled:opacity-50"
                >
                  {isCreatingRow ? "..." : (t.save || "Save Row")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirm Delete Record Glass Modal */}
      {rowToDelete && (
        <div
          dir={isRtl ? "rtl" : "ltr"}
          role="dialog"
          aria-modal="true"
          aria-labelledby="datagrid-delete-title"
          onClick={() => !isDeletingRow && setRowToDelete(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-lg p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl glass-modal border border-rose-400/40 p-6 space-y-4 relative overflow-hidden"
          >
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-500/20 border border-rose-400/35 text-rose-300 shrink-0">
                <Trash2 className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h3 id="datagrid-delete-title" className="text-base font-bold text-white tracking-tight">
                  {isRtl ? "تأكيد حذف السجل" : "Confirm Delete Record"}
                </h3>
                <p dir="ltr" className="text-xs font-mono text-slate-300 truncate">
                  {rowToDelete}
                </p>
              </div>
            </div>

            <p className="text-xs text-slate-200 leading-relaxed">
              {isRtl
                ? "هل أنت متأكد من حذف هذا السجل نهائياً من الجدول؟ لا يمكن التراجع عن هذا الإجراء."
                : "Are you sure you want to permanently remove this record from the table? This action cannot be undone."}
            </p>

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-white/[0.12]">
              <button
                type="button"
                disabled={isDeletingRow}
                onClick={() => setRowToDelete(null)}
                className="rounded-xl glass-pill px-4 py-2 text-xs font-semibold text-slate-200 hover:text-white transition-colors"
              >
                {t.cancel || "Cancel"}
              </button>
              <button
                type="button"
                disabled={isDeletingRow}
                onClick={confirmDeleteRow}
                className="rounded-xl bg-rose-500 hover:bg-rose-400 px-4 py-2 text-xs font-bold text-white border border-white/20 shadow-[0_0_20px_-4px_rgba(244,63,94,0.55)] transition-all disabled:opacity-50"
              >
                {isDeletingRow ? "..." : (t.delete || "Delete")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

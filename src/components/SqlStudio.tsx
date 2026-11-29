"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import { Language, translations } from "@/lib/i18n";
import { authHeaders } from "@/lib/client-auth";
import { Project, User } from "@/types";
import {
  Terminal,
  Database,
  Play,
  RefreshCw,
  Copy,
  Check,
  Search,
  X,
  Plus,
  Trash2,
  Key,
  Eye,
  Table as TableIcon,
  Code2,
  ChevronDown,
  ChevronRight,
  Layers,
  Sparkles,
  ShieldAlert,
  CheckCircle2,
  AlertCircle,
  Clock,
  Download,
  History,
  FileCode2,
  FolderGit2,
} from "lucide-react";

interface DatabaseColumnInfo {
  cid: number;
  name: string;
  type: string;
  notnull: boolean;
  defaultValue: string | null;
  pk: boolean;
}

interface DatabaseObjectInfo {
  name: string;
  type: "table" | "view";
  sql: string | null;
  rowCount: number;
  isSystem: boolean;
  columns: DatabaseColumnInfo[];
}

interface DatabaseIndexOrTrigger {
  name: string;
  type: "index" | "trigger";
  tableName: string;
  sql: string | null;
}

interface DatabaseSchemaOverview {
  tables: DatabaseObjectInfo[];
  views: DatabaseObjectInfo[];
  indexes: DatabaseIndexOrTrigger[];
  triggers: DatabaseIndexOrTrigger[];
  summary: {
    totalTables: number;
    customTables: number;
    systemTables: number;
    totalViews: number;
    totalIndexes: number;
    totalTriggers: number;
    totalRows: number;
  };
}

interface SqlStatementResult {
  index: number;
  statement: string;
  kind: "QUERY" | "DML" | "DDL" | "PRAGMA" | "TRANSACTION" | "COMMAND";
  rows: Record<string, any>[];
  rowsCount: number;
  affectedRows: number;
  durationMs: number;
}

interface SqlExecutionResponse {
  success: boolean;
  query?: string;
  statements?: SqlStatementResult[];
  statementsCount?: number;
  rowsCount?: number;
  rows?: Record<string, any>[];
  affectedRows?: number;
  durationMs?: number;
  message?: string;
  error?: string;
  schema?: DatabaseSchemaOverview;
}

interface QueryHistoryEntry {
  id: string;
  query: string;
  success: boolean;
  durationMs?: number;
  timestamp: string;
}

interface Props {
  lang: Language;
  currentUser: User | null;
  projects: Project[];
  onRefreshProjects?: () => void;
}

const HISTORY_STORAGE_KEY = "projectos_sql_studio_history";

const SQL_TEMPLATES = [
  {
    id: "create_table",
    labelEn: "CREATE TABLE",
    labelAr: "إنشاء جدول",
    sql: `-- Create a new custom table & insert sample data
CREATE TABLE IF NOT EXISTS "customers" (
  "id" INTEGER PRIMARY KEY AUTOINCREMENT,
  "full_name" TEXT NOT NULL,
  "email" TEXT UNIQUE NOT NULL,
  "plan" TEXT DEFAULT 'pro',
  "balance" REAL DEFAULT 0.0,
  "is_active" INTEGER DEFAULT 1,
  "created_at" DATETIME DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO "customers" ("full_name", "email", "plan", "balance")
VALUES ('Esmail Somah', 'esmail@somah.com', 'enterprise', 1500.00);

SELECT * FROM "customers";`,
  },
  {
    id: "alter_table",
    labelEn: "ALTER TABLE",
    labelAr: "تعديل جدول",
    sql: `ALTER TABLE "customers" ADD COLUMN "notes" TEXT DEFAULT '';`,
  },
  {
    id: "insert",
    labelEn: "INSERT ROW",
    labelAr: "إدراج صف",
    sql: `INSERT INTO "customers" ("full_name", "email", "plan", "balance")
VALUES ('Alex Hunter', 'alex@company.com', 'starter', 250.00)
RETURNING *;`,
  },
  {
    id: "update",
    labelEn: "UPDATE",
    labelAr: "تحديث بيانات",
    sql: `UPDATE "customers"
SET "balance" = "balance" + 100
WHERE "id" = 1
RETURNING *;`,
  },
  {
    id: "delete",
    labelEn: "DELETE",
    labelAr: "حذف صف",
    sql: `DELETE FROM "customers" WHERE "id" = 1 RETURNING *;`,
  },
  {
    id: "create_index",
    labelEn: "CREATE INDEX",
    labelAr: "إنشاء فهرس",
    sql: `CREATE INDEX IF NOT EXISTS "idx_customers_email" ON "customers" ("email");`,
  },
  {
    id: "create_view",
    labelEn: "CREATE VIEW",
    labelAr: "إنشاء View",
    sql: `CREATE VIEW IF NOT EXISTS "active_customers_view" AS
SELECT "id", "full_name", "email", "plan", "balance"
FROM "customers"
WHERE "is_active" = 1;`,
  },
  {
    id: "list_all",
    labelEn: "INSPECT DB",
    labelAr: "فحص كل الجداول",
    sql: `SELECT type, name, tbl_name, sql
FROM sqlite_master
WHERE name NOT LIKE 'sqlite_%'
ORDER BY type, name;`,
  },
];

export function SqlStudio({ lang, currentUser, projects, onRefreshProjects }: Props) {
  const t = translations[lang];
  const isRtl = lang === "ar";

  const [schema, setSchema] = useState<DatabaseSchemaOverview | null>(null);
  const [schemaLoading, setSchemaLoading] = useState(true);
  const [schemaSearch, setSchemaSearch] = useState("");
  const [objectFilter, setObjectFilter] = useState<"all" | "custom" | "system" | "views">("all");
  const [expandedTables, setExpandedTables] = useState<Record<string, boolean>>({});
  const [showIndexesSection, setShowIndexesSection] = useState(false);

  const [selectedProjectId, setSelectedProjectId] = useState<string>("");
  const [sqlQuery, setSqlQuery] = useState<string>(
    `-- Full Database SQL Command Console\n-- Run any CREATE TABLE, ALTER, DROP, INSERT, UPDATE, DELETE, PRAGMA, or SELECT command\nSELECT type, name, tbl_name\nFROM sqlite_master\nWHERE name NOT LIKE 'sqlite_%'\nORDER BY type, name;`
  );
  const [executing, setExecuting] = useState(false);
  const [result, setResult] = useState<SqlExecutionResponse | null>(null);
  const [activeStmtIdx, setActiveStmtIdx] = useState<number>(0);
  const [viewMode, setViewMode] = useState<"table" | "json">("table");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [history, setHistory] = useState<QueryHistoryEntry[]>([]);

  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const canExecuteSql =
    !currentUser ||
    currentUser.role === "SUPER_ADMIN" ||
    currentUser.permissions?.execute_sql !== false;

  // Load history from localStorage
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const saved = window.localStorage.getItem(HISTORY_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) setHistory(parsed.slice(0, 12));
      }
    } catch {}
  }, []);

  const saveHistoryEntry = (entry: QueryHistoryEntry) => {
    setHistory((prev) => {
      const next = [entry, ...prev.filter((h) => h.query.trim() !== entry.query.trim())].slice(0, 12);
      if (typeof window !== "undefined") {
        try {
          window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(next));
        } catch {}
      }
      return next;
    });
  };

  const fetchSchema = async () => {
    setSchemaLoading(true);
    try {
      const res = await fetch("/api/v1/sql", { headers: authHeaders() });
      const data = await res.json();
      if (data.success && data.schema) {
        setSchema(data.schema);
      }
    } catch {
      // ignore
    } finally {
      setSchemaLoading(false);
    }
  };

  useEffect(() => {
    fetchSchema();
  }, []);

  const handleCopy = (key: string, text: string) => {
    if (typeof window === "undefined") return;
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
  };

  const handleExecuteSql = async (overrideSql?: string) => {
    const queryToRun = (overrideSql ?? sqlQuery).trim();
    if (!canExecuteSql || !queryToRun) return;

    setExecuting(true);
    try {
      const res = await fetch("/api/v1/sql", {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          query: queryToRun,
          projectId: selectedProjectId || null,
        }),
      });
      const data: SqlExecutionResponse = await res.json();
      setResult(data);

      if (data.schema) {
        setSchema(data.schema);
      } else {
        fetchSchema();
      }

      // Focus the last statement with rows, or the first statement
      if (data.statements && data.statements.length > 0) {
        let bestIdx = data.statements.length - 1;
        for (let i = data.statements.length - 1; i >= 0; i--) {
          if (data.statements[i].rows.length > 0) {
            bestIdx = i;
            break;
          }
        }
        setActiveStmtIdx(bestIdx);
      } else {
        setActiveStmtIdx(0);
      }

      saveHistoryEntry({
        id: `${Date.now()}`,
        query: queryToRun,
        success: Boolean(res.ok && data.success),
        durationMs: data.durationMs,
        timestamp: new Date().toLocaleTimeString(),
      });

      if (res.ok && data.success && onRefreshProjects) {
        onRefreshProjects();
      }
    } catch (err: any) {
      setResult({
        success: false,
        error: err?.message || "Network error during SQL execution",
      });
    } finally {
      setExecuting(false);
    }
  };

  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      handleExecuteSql();
      return;
    }
    if (e.key === "Tab") {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const next = sqlQuery.substring(0, start) + "  " + sqlQuery.substring(end);
      setSqlQuery(next);
      requestAnimationFrame(() => {
        if (textareaRef.current) {
          textareaRef.current.selectionStart = textareaRef.current.selectionEnd = start + 2;
        }
      });
    }
  };

  const insertTextAtCursor = (snippet: string) => {
    const el = textareaRef.current;
    if (!el) {
      setSqlQuery((prev) => `${prev}${prev.endsWith(" ") || prev === "" ? "" : " "}${snippet}`);
      return;
    }
    const start = el.selectionStart ?? sqlQuery.length;
    const end = el.selectionEnd ?? sqlQuery.length;
    const next = sqlQuery.substring(0, start) + snippet + sqlQuery.substring(end);
    setSqlQuery(next);
    requestAnimationFrame(() => {
      el.focus();
      el.selectionStart = el.selectionEnd = start + snippet.length;
    });
  };

  const exportCsv = (rowsToExport: Record<string, any>[]) => {
    if (!rowsToExport.length || typeof window === "undefined") return;
    const headers = Object.keys(rowsToExport[0]);
    const escapeCell = (val: unknown) => {
      const str = val === null || val === undefined ? "" : typeof val === "object" ? JSON.stringify(val) : String(val);
      return `"${str.replace(/"/g, '""')}"`;
    };
    const csv = [
      headers.map(escapeCell).join(","),
      ...rowsToExport.map((r) => headers.map((h) => escapeCell(r[h])).join(",")),
    ].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `projectos_query_${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const filteredSchemaObjects = useMemo(() => {
    if (!schema) return [];
    const baseList =
      objectFilter === "views"
        ? schema.views
        : objectFilter === "custom"
        ? schema.tables.filter((tbl) => !tbl.isSystem)
        : objectFilter === "system"
        ? schema.tables.filter((tbl) => tbl.isSystem)
        : [...schema.tables, ...schema.views];

    const q = schemaSearch.trim().toLowerCase();
    if (!q) return baseList;
    return baseList.filter(
      (obj) =>
        obj.name.toLowerCase().includes(q) ||
        obj.columns.some((c) => c.name.toLowerCase().includes(q))
    );
  }, [schema, objectFilter, schemaSearch]);

  const activeStatement =
    result?.statements && result.statements.length > 0
      ? result.statements[Math.min(activeStmtIdx, result.statements.length - 1)]
      : null;

  const displayedRows = activeStatement ? activeStatement.rows : result?.rows || [];
  const lineCount = Math.max(8, sqlQuery.split("\n").length);

  return (
    <div dir={isRtl ? "rtl" : "ltr"} className="space-y-6 font-sans text-slate-100">
      {/* 1. Frosted Glass SQL Studio Command Header */}
      <div className="rounded-3xl glass-card border-gradient p-6 relative overflow-hidden">
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-[2px] opacity-95"
          style={{
            background:
              "linear-gradient(90deg, rgba(99,102,241,0.2) 0%, rgba(99,102,241,0.9) 35%, rgba(34,211,238,0.9) 65%, rgba(139,92,246,0.25) 100%)",
          }}
        />
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(rgba(255,255,255,0.06)_1px,transparent_1px)] [background-size:20px_20px] [mask-image:linear-gradient(to_bottom,#000_20%,transparent_100%)] opacity-45" />
        <div className="pointer-events-none absolute -top-24 -end-20 w-80 h-80 rounded-full bg-indigo-500/[0.16] blur-3xl" />
        <div className="pointer-events-none absolute -bottom-20 start-1/4 w-64 h-64 rounded-full bg-cyan-400/[0.12] blur-3xl" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500/30 via-violet-500/20 to-cyan-500/25 border border-white/[0.22] text-cyan-200 shadow-[0_0_24px_-4px_rgba(99,102,241,0.5),inset_0_1px_0_0_rgba(255,255,255,0.2)]">
              <Terminal className="h-6 w-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight">
                  {t.sqlStudio}
                </h1>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-cyan-500/15 border border-cyan-300/35 px-2.5 py-0.5 text-[10px] font-mono font-semibold text-cyan-200 tracking-wide">
                  <Sparkles className="h-3 w-3" />
                  <span>FULL DB ACCESS</span>
                </span>
                <span className="rounded-full glass-well px-2.5 py-0.5 text-[10px] font-mono text-indigo-200">
                  SQLite Raw Engine
                </span>
              </div>
              <p className="mt-1.5 text-xs sm:text-sm text-slate-300 max-w-2xl leading-relaxed">
                {isRtl
                  ? "نفّذ أوامر SQL كاملة على قاعدة البيانات بالكامل: إنشاء وتعديل وحذف الجداول (DDL)، إدارة البيانات (DML)، الفهارس، العروض، والاستعلامات المركبة متعددة الأسطر."
                  : "Execute SQL scripts across the database: CREATE/ALTER/DROP tables, INSERT/UPDATE/DELETE rows, views, indexes, triggers, and multi-statement queries."}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 self-start lg:self-center">
            <button
              type="button"
              onClick={fetchSchema}
              disabled={schemaLoading}
              className="flex items-center gap-2 rounded-xl glass-pill hover:bg-white/[0.12] hover:border-cyan-300/45 px-3.5 py-2 text-xs font-semibold text-white transition-all disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${schemaLoading ? "animate-spin text-cyan-300" : "text-indigo-200"}`} />
              <span>{isRtl ? "تحديث المخطط" : "Refresh Schema"}</span>
            </button>
          </div>
        </div>

        {/* Quick DB Summary Glass Pills */}
        <div className="relative z-10 mt-6 pt-5 border-t border-white/[0.12] grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl glass-well">
            <Database className="h-4 w-4 text-indigo-300 shrink-0" />
            <div>
              <div className="text-[11px] text-slate-300">{isRtl ? "إجمالي الجداول" : "Total Tables"}</div>
              <div className="text-base font-bold font-mono tabular-nums text-white">
                {schema?.summary.totalTables ?? "--"}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl glass-well">
            <TableIcon className="h-4 w-4 text-emerald-300 shrink-0" />
            <div>
              <div className="text-[11px] text-slate-300">{isRtl ? "جداول مخصصة (SQL)" : "Custom SQL Tables"}</div>
              <div className="text-base font-bold font-mono tabular-nums text-emerald-300">
                {schema?.summary.customTables ?? "--"}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl glass-well">
            <Eye className="h-4 w-4 text-cyan-300 shrink-0" />
            <div>
              <div className="text-[11px] text-slate-300">{isRtl ? "العروض والفهارس" : "Views & Indexes"}</div>
              <div className="text-base font-bold font-mono tabular-nums text-cyan-200">
                {(schema?.summary.totalViews ?? 0) + (schema?.summary.totalIndexes ?? 0)}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl glass-well">
            <Layers className="h-4 w-4 text-violet-300 shrink-0" />
            <div>
              <div className="text-[11px] text-slate-300">{isRtl ? "إجمالي السجلات" : "Total DB Rows"}</div>
              <div className="text-base font-bold font-mono tabular-nums text-white">
                {schema?.summary.totalRows ?? "--"}
              </div>
            </div>
          </div>
        </div>
      </div>

      {!canExecuteSql && (
        <div role="alert" className="flex items-center gap-3 rounded-xl border border-rose-400/40 bg-rose-500/15 backdrop-blur-md p-4 text-xs text-rose-200">
          <ShieldAlert className="h-5 w-5 text-rose-300 shrink-0" />
          <div>
            <span className="font-bold block">
              {isRtl ? "تم تقييد صلاحية تنفيذ SQL (execute_sql)" : "SQL Execution Restricted (execute_sql)"}
            </span>
            <span className="text-rose-200/90">
              {isRtl
                ? "يمكنك استعراض المخطط ولكن يلزم امتلاك صلاحية execute_sql لتنفيذ الأوامر."
                : "You can browse schema metadata, but execute_sql permission is required to run commands."}
            </span>
          </div>
        </div>
      )}

      {/* 2. Split Frosted IDE Workspace: Schema Explorer + SQL Command Editor */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left/Start: Live Full DB Schema Explorer */}
        <aside className="lg:col-span-4 rounded-2xl glass-card border-gradient overflow-hidden">
          <div className="border-b border-white/[0.1] bg-white/[0.04] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Database className="h-4 w-4 text-cyan-300" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-white">
                  {isRtl ? "مستكشف قاعدة البيانات" : "DB Schema Explorer"}
                </h2>
              </div>
              <span className="text-[10px] font-mono text-cyan-200 bg-cyan-500/15 border border-cyan-300/30 px-2 py-0.5 rounded-full">
                sqlite_master
              </span>
            </div>

            {/* Search input */}
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 -translate-y-1/2 start-3 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                aria-label={isRtl ? "بحث في الجداول والأعمدة" : "Search tables & columns"}
                value={schemaSearch}
                onChange={(e) => setSchemaSearch(e.target.value)}
                placeholder={isRtl ? "بحث في الجداول والأعمدة..." : "Search tables & columns..."}
                className="w-full rounded-xl glass-well ps-9 pe-8 py-2 text-xs text-white placeholder-slate-400 focus:border-cyan-400/70 focus:ring-2 focus:ring-cyan-400/25 focus:outline-none transition-all"
              />
              {schemaSearch && (
                <button
                  type="button"
                  onClick={() => setSchemaSearch("")}
                  aria-label="Clear schema search"
                  className="absolute top-1/2 -translate-y-1/2 end-2.5 text-slate-400 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* Filter Pills */}
            <div className="grid grid-cols-4 gap-1 rounded-xl glass-well p-1 text-[10px] font-semibold">
              {(
                [
                  { id: "all", label: isRtl ? "الكل" : "All" },
                  { id: "custom", label: isRtl ? "مخصص" : "Custom" },
                  { id: "system", label: isRtl ? "النظام" : "System" },
                  { id: "views", label: isRtl ? "عروض" : "Views" },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setObjectFilter(f.id)}
                  className={`rounded-lg py-1 transition-all ${
                    objectFilter === f.id
                      ? "bg-white/[0.14] text-white border border-cyan-300/40"
                      : "text-slate-300 hover:text-white border border-transparent"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {/* Tables Accordion List */}
          <div className="max-h-[540px] overflow-y-auto divide-y divide-white/[0.08] p-2">
            {schemaLoading && !schema ? (
              <div className="py-12 text-center text-xs text-slate-300">
                <RefreshCw className="h-5 w-5 animate-spin mx-auto text-cyan-300 mb-2" />
                <span>{isRtl ? "جاري قراءة هيكل قاعدة البيانات..." : "Introspecting database schema..."}</span>
              </div>
            ) : filteredSchemaObjects.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400 px-4">
                {isRtl ? "لا توجد جداول مطابقة." : "No matching database objects found."}
              </div>
            ) : (
              filteredSchemaObjects.map((obj) => {
                const isExpanded = Boolean(expandedTables[obj.name]);
                return (
                  <div key={`${obj.type}:${obj.name}`} className="py-1.5">
                    <div className="group flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 hover:bg-white/[0.08] transition-colors">
                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        onClick={() =>
                          setExpandedTables((prev) => ({ ...prev, [obj.name]: !prev[obj.name] }))
                        }
                        className="flex items-center gap-2 min-w-0 flex-1 text-start"
                      >
                        {isExpanded ? (
                          <ChevronDown className="h-3.5 w-3.5 text-cyan-300 shrink-0" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5 text-slate-400 rtl:rotate-180 shrink-0" />
                        )}
                        <TableIcon
                          className={`h-3.5 w-3.5 shrink-0 ${
                            obj.type === "view"
                              ? "text-cyan-300"
                              : obj.isSystem
                              ? "text-violet-300"
                              : "text-emerald-300"
                          }`}
                        />
                        <span dir="ltr" className="font-mono text-xs font-semibold text-white truncate">
                          {obj.name}
                        </span>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <span className="rounded-md glass-well px-1.5 py-0.5 text-[10px] font-mono tabular-nums text-slate-300">
                          {obj.rowCount}
                        </span>
                        <button
                          type="button"
                          onClick={() => setSqlQuery(`SELECT * FROM "${obj.name}" LIMIT 50;`)}
                          title={`SELECT * FROM "${obj.name}"`}
                          className="rounded-md glass-well hover:bg-indigo-500/25 hover:border-cyan-300/45 px-1.5 py-0.5 text-[10px] font-mono text-cyan-200 transition-colors"
                        >
                          SELECT
                        </button>
                        {obj.sql && (
                          <button
                            type="button"
                            onClick={() => setSqlQuery(`${obj.sql};`)}
                            title={isRtl ? "عرض DDL" : "Inspect DDL"}
                            className="rounded-md glass-well hover:bg-violet-500/25 hover:border-violet-300/45 px-1.5 py-0.5 text-[10px] font-mono text-violet-200 transition-colors"
                          >
                            DDL
                          </button>
                        )}
                        {!obj.isSystem && (
                          <button
                            type="button"
                            onClick={() =>
                              setSqlQuery(
                                `DROP ${obj.type === "view" ? "VIEW" : "TABLE"} IF EXISTS "${obj.name}";`
                              )
                            }
                            aria-label={`Prepare DROP for ${obj.name}`}
                            title={isRtl ? "تحضير أمر الحذف" : "Prepare DROP command"}
                            className="rounded-md glass-well hover:bg-rose-500/25 hover:border-rose-300/45 p-1 text-rose-300 transition-colors"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="mt-1 ms-6 me-2 rounded-xl glass-well p-2 space-y-1">
                        {obj.columns.length === 0 ? (
                          <span className="text-[11px] text-slate-400 px-2">No column metadata</span>
                        ) : (
                          obj.columns.map((col) => (
                            <button
                              key={col.name}
                              type="button"
                              onClick={() => insertTextAtCursor(`"${col.name}"`)}
                              className="w-full flex items-center justify-between gap-2 rounded-lg px-2 py-1 text-[11px] font-mono hover:bg-white/[0.08] transition-colors text-start"
                              title={isRtl ? "انقر للإدراج في المحرر" : "Click to insert into editor"}
                            >
                              <div className="flex items-center gap-1.5 min-w-0">
                                {col.pk ? (
                                  <Key className="h-3 w-3 text-amber-300 shrink-0" />
                                ) : (
                                  <span className="h-1.5 w-1.5 rounded-full bg-slate-400 shrink-0 ms-0.5 me-1" />
                                )}
                                <span className="text-slate-100 truncate" dir="ltr">
                                  {col.name}
                                </span>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <span className="text-[10px] text-cyan-200 uppercase">{col.type}</span>
                                {col.notnull && (
                                  <span className="text-[9px] text-amber-200 bg-amber-500/15 px-1 rounded">
                                    NN
                                  </span>
                                )}
                              </div>
                            </button>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Indexes & Triggers Collapsible Footer */}
          {schema && (schema.indexes.length > 0 || schema.triggers.length > 0) && (
            <div className="border-t border-white/[0.1] bg-white/[0.03] p-3">
              <button
                type="button"
                aria-expanded={showIndexesSection}
                onClick={() => setShowIndexesSection((v) => !v)}
                className="w-full flex items-center justify-between text-[11px] font-mono font-semibold text-slate-200 hover:text-white"
              >
                <span>
                  {isRtl ? "الفهارس والمشغلات" : "Indexes & Triggers"} (
                  {schema.indexes.length + schema.triggers.length})
                </span>
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform ${showIndexesSection ? "rotate-180" : ""}`}
                />
              </button>
              {showIndexesSection && (
                <div className="mt-2 max-h-40 overflow-y-auto space-y-1">
                  {[...schema.indexes, ...schema.triggers].map((idxObj) => (
                    <button
                      key={`${idxObj.type}:${idxObj.name}`}
                      type="button"
                      onClick={() => idxObj.sql && setSqlQuery(`${idxObj.sql};`)}
                      className="w-full flex items-center justify-between rounded-lg glass-well px-2.5 py-1.5 text-[10px] font-mono text-slate-200 hover:bg-white/[0.08] text-start"
                    >
                      <span className="truncate" dir="ltr">{idxObj.name}</span>
                      <span className="uppercase text-violet-200 shrink-0 ms-2">{idxObj.type}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </aside>

        {/* Right/End: SQL Command Studio Editor, Results & History */}
        <section className="lg:col-span-8 space-y-5">
          {/* SQL Editor Frosted Card */}
          <div className="rounded-2xl glass-card border-gradient overflow-hidden">
            {/* Editor Top Bar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.1] bg-white/[0.04] px-4 py-3">
              <div className="flex items-center flex-wrap gap-2.5">
                <div className="flex items-center gap-2 rounded-lg glass-well px-3 py-1.5 text-xs text-white">
                  <Code2 className="h-3.5 w-3.5 text-cyan-300" />
                  <span dir="ltr" className="font-mono font-semibold">full_db_console.sql</span>
                </div>

                {projects.length > 0 && (
                  <div className="flex items-center gap-1.5 rounded-lg glass-well px-2.5 py-1 text-[11px]">
                    <FolderGit2 className="h-3.5 w-3.5 text-indigo-300" />
                    <select
                      aria-label={isRtl ? "نطاق المشروع" : "Project SQL Context"}
                      value={selectedProjectId}
                      onChange={(e) => setSelectedProjectId(e.target.value)}
                      className="rounded-md bg-transparent px-1 text-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 cursor-pointer"
                    >
                      <option value="" className="bg-slate-950 text-white">
                        {isRtl ? "قاعدة البيانات الكاملة (Global)" : "Global DB Context"}
                      </option>
                      {projects.map((p) => (
                        <option key={p.id} value={p.id} className="bg-slate-950 text-white">
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCopy("sql", sqlQuery)}
                  className="flex items-center gap-1.5 rounded-lg glass-pill hover:bg-white/[0.12] px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:text-white transition-colors"
                >
                  {copiedKey === "sql" ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-300" />
                      <span className="text-emerald-300">{t.copied}</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      <span>{t.copy}</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setSqlQuery("")}
                  className="rounded-lg glass-pill hover:bg-white/[0.12] px-2.5 py-1.5 text-[11px] font-medium text-slate-300 hover:text-white transition-colors"
                >
                  {isRtl ? "مسح" : "Clear"}
                </button>
              </div>
            </div>

            {/* One-Click SQL Command Templates */}
            <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none border-b border-white/[0.08] bg-slate-950/35 px-4 py-2">
              <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 shrink-0 me-1">
                {isRtl ? "قوالب سريعة:" : "Templates:"}
              </span>
              {SQL_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => setSqlQuery(tpl.sql)}
                  className="inline-flex items-center gap-1 rounded-lg glass-pill hover:bg-white/[0.12] hover:border-cyan-300/45 px-2.5 py-1 text-[10px] font-mono text-slate-200 hover:text-cyan-200 whitespace-nowrap transition-all shrink-0"
                >
                  <Plus className="h-2.5 w-2.5 text-cyan-300" />
                  <span>{isRtl ? `${tpl.labelAr} (${tpl.labelEn})` : tpl.labelEn}</span>
                </button>
              ))}
            </div>

            {/* Frosted Code Input Surface */}
            <div className="bg-slate-950/35 p-4">
              <div dir="ltr" className="flex rounded-xl glass-well p-2 transition-all focus-within:border-cyan-400/60 focus-within:ring-2 focus-within:ring-cyan-400/20">
                <div className="select-none pe-3 pt-2 text-end font-mono tabular-nums text-[11px] text-slate-400 leading-relaxed border-e border-white/[0.1] me-2 min-w-[2.25rem]">
                  {Array.from({ length: lineCount }, (_, i) => (
                    <div key={i + 1}>{i + 1}</div>
                  ))}
                </div>
                <textarea
                  ref={textareaRef}
                  aria-label={isRtl ? "محرر أوامر SQL" : "SQL command editor"}
                  value={sqlQuery}
                  onChange={(e) => setSqlQuery(e.target.value)}
                  onKeyDown={handleEditorKeyDown}
                  disabled={!canExecuteSql}
                  rows={10}
                  spellCheck={false}
                  placeholder="CREATE TABLE ... ; INSERT INTO ... ; SELECT * FROM ... ;"
                  className={`w-full resize-y bg-transparent p-2 font-mono text-xs sm:text-[13px] text-cyan-100 placeholder:text-slate-400 leading-relaxed focus:outline-none ${
                    !canExecuteSql ? "opacity-45 cursor-not-allowed" : ""
                  }`}
                />
              </div>

              {/* Execution Footer */}
              <div className="mt-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-300">
                  <span className="font-mono text-slate-400">
                    {isRtl ? "اختصار التنفيذ:" : "Run shortcut:"}
                  </span>
                  <kbd
                    dir="ltr"
                    className="rounded-md glass-well px-2 py-0.5 font-mono text-[10px] text-slate-100"
                  >
                    Ctrl / ⌘ + Enter
                  </kbd>
                  <span className="text-slate-400">•</span>
                  <span>
                    {isRtl
                      ? "يدعم تنفيذ عدة أوامر مفصولة بـ (;)"
                      : "Supports multi-statement SQL scripts (;)"}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => handleExecuteSql()}
                  disabled={executing || !canExecuteSql || !sqlQuery.trim()}
                  className={`flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold transition-all ${
                    canExecuteSql && sqlQuery.trim()
                      ? "bg-gradient-to-r from-indigo-500 to-violet-600 hover:from-indigo-400 hover:to-violet-500 border border-white/25 text-white shadow-[0_8px_24px_-4px_rgba(99,102,241,0.55),inset_0_1px_0_0_rgba(255,255,255,0.22)] active:scale-[0.98]"
                      : "glass-well text-slate-400 cursor-not-allowed"
                  }`}
                >
                  <Play className={`h-3.5 w-3.5 ${executing ? "animate-spin" : "fill-current"}`} />
                  <span>
                    {executing
                      ? isRtl
                        ? "جاري التنفيذ..."
                        : "Executing..."
                      : isRtl
                      ? "تنفيذ أمر SQL"
                      : "Execute SQL"}
                  </span>
                </button>
              </div>
            </div>

            {/* Results & Multi-Statement Execution Output */}
            {result && (
              <div className="border-t border-white/[0.12] bg-white/[0.03] p-4 sm:p-5 space-y-4">
                {/* Summary Status Bar */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-white/[0.1]">
                  <div className="flex flex-wrap items-center gap-2">
                    {result.success ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-300">
                        <CheckCircle2 className="h-4 w-4" />
                        <span>{result.message || (isRtl ? "تم التنفيذ بنجاح" : "Executed successfully")}</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-300">
                        <AlertCircle className="h-4 w-4" />
                        <span>{isRtl ? "فشل تنفيذ SQL" : "SQL Execution Failed"}</span>
                      </span>
                    )}

                    {result.durationMs !== undefined && (
                      <span className="rounded-md bg-emerald-500/15 border border-emerald-400/35 px-2 py-0.5 text-[11px] font-mono tabular-nums text-emerald-200">
                        {result.durationMs}ms
                      </span>
                    )}

                    {result.statementsCount !== undefined && result.statementsCount > 1 && (
                      <span className="rounded-md bg-indigo-500/20 border border-indigo-300/35 px-2 py-0.5 text-[11px] font-mono tabular-nums text-indigo-100">
                        {result.statementsCount} {isRtl ? "أوامر" : "statements"}
                      </span>
                    )}

                    {result.affectedRows !== undefined && result.affectedRows > 0 && (
                      <span className="rounded-md bg-cyan-500/15 border border-cyan-300/35 px-2 py-0.5 text-[11px] font-mono tabular-nums text-cyan-200">
                        {result.affectedRows} {isRtl ? "صف متأثر" : "affected"}
                      </span>
                    )}
                  </div>

                  {result.success && displayedRows.length > 0 && (
                    <div className="flex items-center gap-2">
                      <div className="flex rounded-lg glass-well p-0.5 text-[11px]">
                        <button
                          type="button"
                          onClick={() => setViewMode("table")}
                          className={`px-2.5 py-0.5 rounded-md transition-all ${
                            viewMode === "table"
                              ? "bg-gradient-to-r from-indigo-500 to-violet-600 text-white font-medium"
                              : "text-slate-300 hover:text-white"
                          }`}
                        >
                          {isRtl ? "جدول" : "Table"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setViewMode("json")}
                          className={`px-2.5 py-0.5 rounded-md transition-all ${
                            viewMode === "json"
                              ? "bg-gradient-to-r from-indigo-500 to-violet-600 text-white font-medium"
                              : "text-slate-300 hover:text-white"
                          }`}
                        >
                          JSON
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleCopy("res_json", JSON.stringify(displayedRows, null, 2))}
                        className="flex items-center gap-1 rounded-lg glass-pill px-2.5 py-1 text-[11px] text-slate-200 hover:text-white hover:border-cyan-300/45"
                      >
                        {copiedKey === "res_json" ? (
                          <Check className="h-3 w-3 text-emerald-300" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        <span>JSON</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => exportCsv(displayedRows)}
                        className="flex items-center gap-1 rounded-lg glass-pill px-2.5 py-1 text-[11px] text-slate-200 hover:text-white hover:border-cyan-300/45"
                      >
                        <Download className="h-3 w-3 text-cyan-300" />
                        <span>CSV</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Multi-statement Step Tabs */}
                {result.success && result.statements && result.statements.length > 1 && (
                  <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-1">
                    {result.statements.map((stmt, idx) => {
                      const isActive = activeStmtIdx === idx;
                      return (
                        <button
                          key={stmt.index}
                          type="button"
                          onClick={() => setActiveStmtIdx(idx)}
                          className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-mono whitespace-nowrap transition-all ${
                            isActive
                              ? "bg-white/[0.14] border-cyan-300/45 text-white font-semibold"
                              : "glass-well text-slate-300 hover:text-white"
                          }`}
                        >
                          <span className="text-cyan-300">#{stmt.index}</span>
                          <span>{stmt.kind}</span>
                          <span className="text-[10px] text-slate-400">
                            {stmt.rowsCount > 0
                              ? `(${stmt.rowsCount} rows)`
                              : `(${stmt.affectedRows} aff.)`}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Result Error or Output Grid */}
                {!result.success ? (
                  <div role="alert" className="rounded-xl border border-rose-400/35 bg-rose-500/15 backdrop-blur-md p-4 text-xs text-rose-200">
                    <div dir="ltr" className="font-mono whitespace-pre-wrap break-words">
                      {result.error}
                    </div>
                  </div>
                ) : displayedRows.length > 0 ? (
                  viewMode === "table" ? (
                    <div
                      dir="ltr"
                      className="overflow-x-auto rounded-xl glass-well max-h-96"
                    >
                      <table className="w-full text-start text-xs font-mono border-collapse">
                        <thead className="sticky top-0 bg-slate-900/90 backdrop-blur-md text-slate-200 border-b border-white/[0.12] font-semibold">
                          <tr>
                            <th className="px-3 py-2.5 border-e border-white/[0.08] text-slate-400 w-10">
                              #
                            </th>
                            {Object.keys(displayedRows[0] || {}).map((col) => (
                              <th
                                key={col}
                                className="px-3 py-2.5 border-e border-white/[0.08] whitespace-nowrap text-start"
                              >
                                {col}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/[0.07] text-slate-100">
                          {displayedRows.map((row, rIdx) => (
                            <tr key={rIdx} className="hover:bg-indigo-500/[0.1] transition-colors">
                              <td className="px-3 py-2 border-e border-white/[0.06] text-slate-400 tabular-nums">
                                {rIdx + 1}
                              </td>
                              {Object.keys(displayedRows[0] || {}).map((col) => {
                                const val = row[col];
                                return (
                                  <td
                                    key={col}
                                    className="px-3 py-2 border-e border-white/[0.06] max-w-xs truncate tabular-nums"
                                  >
                                    {val === null || val === undefined ? (
                                      <span className="italic text-slate-400">NULL</span>
                                    ) : typeof val === "object" ? (
                                      JSON.stringify(val)
                                    ) : (
                                      String(val)
                                    )}
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <pre
                      dir="ltr"
                      className="max-h-96 overflow-auto rounded-xl glass-well p-4 font-mono text-xs text-cyan-200"
                    >
                      {JSON.stringify(displayedRows, null, 2)}
                    </pre>
                  )
                ) : (
                  <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-4 text-xs text-emerald-200 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <FileCode2 className="h-4 w-4 text-emerald-300 shrink-0" />
                      <span>
                        {activeStatement
                          ? isRtl
                            ? `تم تنفيذ (${activeStatement.kind}) بنجاح — الصفوف المتأثرة: ${activeStatement.affectedRows}`
                            : `${activeStatement.kind} completed successfully — ${activeStatement.affectedRows} row(s) affected.`
                          : isRtl
                          ? "تم تنفيذ الأمر بنجاح."
                          : "Command executed successfully."}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Frosted Query History Strip */}
          {history.length > 0 && (
            <div className="rounded-2xl glass-card p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-bold text-white">
                  <History className="h-4 w-4 text-indigo-300" />
                  <span>{isRtl ? "سجل الأوامر الأخيرة" : "Recent SQL History"}</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setHistory([]);
                    if (typeof window !== "undefined") {
                      window.localStorage.removeItem(HISTORY_STORAGE_KEY);
                    }
                  }}
                  className="text-[11px] text-slate-300 hover:text-rose-300 transition-colors"
                >
                  {isRtl ? "مسح السجل" : "Clear history"}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {history.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => setSqlQuery(h.query)}
                    className="flex items-center justify-between gap-2 rounded-xl glass-well hover:bg-white/[0.1] hover:border-cyan-300/40 px-3 py-2 text-start transition-all"
                  >
                    <span
                      dir="ltr"
                      className="font-mono text-[11px] text-slate-200 truncate flex-1"
                    >
                      {h.query.replace(/\s+/g, " ")}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0 text-[10px] font-mono">
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          h.success ? "bg-emerald-400" : "bg-rose-400"
                        }`}
                      />
                      {h.durationMs !== undefined && (
                        <span className="text-slate-300 tabular-nums">{h.durationMs}ms</span>
                      )}
                      <Clock className="h-3 w-3 text-slate-400" />
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

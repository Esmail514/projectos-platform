"use client";

import React, { useState, useEffect, useMemo } from "react";
import { Language, translations } from "@/lib/i18n";
import { authHeaders } from "@/lib/client-auth";
import { Project, ColumnSchema, User, TableSchema } from "@/types";
import {
  Plus,
  Trash2,
  X,
  Sparkles,
  Lock,
  Check,
  Copy,
  Table as TableIcon,
  Columns as ColumnsIcon,
  Code,
  Eye,
  Key,
  Type,
  Hash,
  ToggleLeft,
  ToggleRight,
  Clock,
  Braces,
  Zap,
  RefreshCw,
  Sliders,
  CheckCircle2,
  AlertCircle,
  FileCode2,
} from "lucide-react";

interface Props {
  lang: Language;
  project: Project;
  onTableCreated: () => void;
  onClose: () => void;
  currentUser?: User | null;
  tableToEdit?: TableSchema | null;
}

type ColumnType = "string" | "number" | "boolean" | "datetime" | "json";

interface ColumnTypeOption {
  type: ColumnType;
  label: string;
  sqlType: string;
  badgeColor: string;
  textColor: string;
  icon: React.ComponentType<{ className?: string }>;
  description: string;
}

const COLUMN_TYPES: ColumnTypeOption[] = [
  {
    type: "string",
    label: "Text (string)",
    sqlType: "VARCHAR / TEXT",
    badgeColor: "bg-emerald-500/10 border-emerald-500/25",
    textColor: "text-emerald-400",
    icon: Type,
    description: "Strings, email, titles, UUIDs, paragraphs",
  },
  {
    type: "number",
    label: "Number (numeric)",
    sqlType: "INT8 / NUMERIC",
    badgeColor: "bg-amber-500/10 border-amber-500/25",
    textColor: "text-amber-400",
    icon: Hash,
    description: "Integers, floats, decimals, amounts, counts",
  },
  {
    type: "boolean",
    label: "Boolean (flag)",
    sqlType: "BOOL",
    badgeColor: "bg-violet-500/10 border-violet-500/25",
    textColor: "text-violet-400",
    icon: ToggleRight,
    description: "True/false flags, active states, switches",
  },
  {
    type: "datetime",
    label: "DateTime (timestamp)",
    sqlType: "TIMESTAMPTZ",
    badgeColor: "bg-rose-500/10 border-rose-500/25",
    textColor: "text-rose-400",
    icon: Clock,
    description: "Dates, times, ISO8601 timestamps with TZ",
  },
  {
    type: "json",
    label: "JSON (jsonb)",
    sqlType: "JSONB",
    badgeColor: "bg-cyan-500/10 border-cyan-500/25",
    textColor: "text-cyan-400",
    icon: Braces,
    description: "Arbitrary structured objects, metadata, arrays",
  },
];

export function SchemaDesigner({
  lang,
  project,
  onTableCreated,
  onClose,
  currentUser,
  tableToEdit = null,
}: Props) {
  const isRTL = lang === "ar";
  const t = translations[lang];

  // Active mode and table target
  const [isEditing, setIsEditing] = useState<boolean>(!!tableToEdit);
  const [selectedExistingTableId, setSelectedExistingTableId] = useState<string>(
    tableToEdit?.id || ""
  );

  // Form states
  const [name, setName] = useState<string>(tableToEdit?.name || "");
  const [displayName, setDisplayName] = useState<string>(
    tableToEdit?.displayName || ""
  );
  const [description, setDescription] = useState<string>(
    tableToEdit?.description || ""
  );
  const [enableRealtime, setEnableRealtime] = useState<boolean>(true);

  // Columns state
  const [columns, setColumns] = useState<ColumnSchema[]>(() => {
    if (tableToEdit?.columns && tableToEdit.columns.length > 0) {
      return tableToEdit.columns.map((c) => ({
        name: c.name,
        displayName: c.displayName || c.name,
        type: c.type,
        isRequired: !!c.isRequired,
        isUnique: !!c.isUnique,
        defaultValue: c.defaultValue || "",
      }));
    }
    return [
      {
        name: "title",
        displayName: isRTL ? "العنوان" : "Title",
        type: "string",
        isRequired: true,
        isUnique: false,
        defaultValue: "",
      },
      {
        name: "price",
        displayName: isRTL ? "السعر" : "Price",
        type: "number",
        isRequired: false,
        isUnique: false,
        defaultValue: "0",
      },
      {
        name: "is_active",
        displayName: isRTL ? "مفعل" : "Is Active",
        type: "boolean",
        isRequired: true,
        isUnique: false,
        defaultValue: "true",
      },
      {
        name: "metadata",
        displayName: isRTL ? "البيانات الإضافية" : "Metadata",
        type: "json",
        isRequired: false,
        isUnique: false,
        defaultValue: "{}",
      },
    ];
  });

  // UI tabs and controls
  const [activeTab, setActiveTab] = useState<"columns" | "preview" | "api" | "sql">(
    "columns"
  );
  const [copiedEndpoint, setCopiedEndpoint] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const canManageSchema =
    !currentUser || currentUser.permissions?.manage_schema !== false;

  // Sync when tableToEdit changes or existing table selected
  useEffect(() => {
    if (selectedExistingTableId) {
      const found = project.tables?.find((tbl) => tbl.id === selectedExistingTableId);
      if (found) {
        setIsEditing(true);
        setName(found.name);
        setDisplayName(found.displayName || found.name);
        setDescription(found.description || "");
        if (found.columns && found.columns.length > 0) {
          setColumns(
            found.columns.map((c) => ({
              name: c.name,
              displayName: c.displayName || c.name,
              type: c.type,
              isRequired: !!c.isRequired,
              isUnique: !!c.isUnique,
              defaultValue: c.defaultValue || "",
            }))
          );
        }
      }
    } else if (!tableToEdit) {
      setIsEditing(false);
    }
  }, [selectedExistingTableId, project.tables, tableToEdit]);

  // Close modal cleanly with Escape key when not actively saving
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, saving]);

  // Clean identifier
  const sanitizeIdentifier = (val: string) =>
    val.toLowerCase().replace(/[^a-z0-9_]/g, "_");

  // Add new blank column
  const handleAddColumn = () => {
    const colNum = columns.length + 1;
    setColumns([
      ...columns,
      {
        name: `column_${colNum}`,
        displayName: isRTL ? `حقل ${colNum}` : `Column ${colNum}`,
        type: "string",
        isRequired: false,
        isUnique: false,
        defaultValue: "",
      },
    ]);
  };

  // Quick preset append
  const handleAddPreset = (type: ColumnType, defaultName?: string) => {
    const baseName = defaultName || `${type}_field_${columns.length + 1}`;
    setColumns([
      ...columns,
      {
        name: sanitizeIdentifier(baseName),
        displayName: defaultName
          ? defaultName.replace(/_/g, " ").replace(/\b\w/g, (l) => l.toUpperCase())
          : `Field ${columns.length + 1}`,
        type,
        isRequired: false,
        isUnique: false,
        defaultValue:
          type === "number"
            ? "0"
            : type === "boolean"
            ? "false"
            : type === "json"
            ? "{}"
            : "",
      },
    ]);
  };

  const handleRemoveColumn = (index: number) => {
    if (columns.length <= 1) return;
    setColumns(columns.filter((_, idx) => idx !== index));
  };

  const handleColumnChange = (
    index: number,
    key: keyof ColumnSchema,
    value: any
  ) => {
    const updated = [...columns];
    if (key === "name") {
      (updated[index] as any)[key] = sanitizeIdentifier(value);
    } else {
      (updated[index] as any)[key] = value;
    }
    setColumns(updated);
  };

  // Generated API endpoint URL
  const sanitizedTableName = name ? sanitizeIdentifier(name) : "table_name";
  const apiEndpointUrl = `/api/v1/projects/${project.id}/${sanitizedTableName}`;

  // Generated SQL DDL Preview
  const sqlPreview = useMemo(() => {
    const colsSql = [
      `  "id" TEXT PRIMARY KEY DEFAULT gen_random_uuid()`,
      ...columns.map((c) => {
        const typeMapping: Record<ColumnType, string> = {
          string: "TEXT",
          number: "NUMERIC",
          boolean: "BOOLEAN",
          datetime: "TIMESTAMPTZ",
          json: "JSONB",
        };
        const sqlT = typeMapping[c.type] || "TEXT";
        const reqStr = c.isRequired ? " NOT NULL" : "";
        const unqStr = c.isUnique ? " UNIQUE" : "";
        const defStr = c.defaultValue ? ` DEFAULT '${c.defaultValue}'` : "";
        return `  "${c.name}" ${sqlT}${reqStr}${unqStr}${defStr}`;
      }),
      `  "created_at" TIMESTAMPTZ DEFAULT NOW()`,
      `  "updated_at" TIMESTAMPTZ DEFAULT NOW()`,
    ].join(",\n");

    return `CREATE TABLE public."${sanitizedTableName}" (\n${colsSql}\n);\n\n-- ProjectOS Realtime REST API Exposure\nCOMMENT ON TABLE public."${sanitizedTableName}" IS '${
      description || "ProjectOS Managed Table"
    }';`;
  }, [sanitizedTableName, columns, description]);

  // Synthetic sample records for the live table preview
  const sampleRows = useMemo(() => {
    return [1, 2, 3].map((rowIdx) => {
      const row: Record<string, any> = {
        id: `e7f${rowIdx}a0b-99c${rowIdx}-44de`,
      };
      columns.forEach((col) => {
        const colName = col.name.toLowerCase();
        if (col.type === "string") {
          if (colName.includes("title") || colName.includes("name")) {
            row[col.name] =
              rowIdx === 1
                ? isRTL
                  ? "عنصر ألفا المميز"
                  : "Alpha Product Suite"
                : rowIdx === 2
                ? isRTL
                  ? "اشتراك الخدمة السحابية"
                  : "Cloud Storage Plan"
                : isRTL
                ? "خادم لينكس المدار"
                : "Managed Edge Server";
          } else if (colName.includes("email")) {
            row[col.name] = `dev_${rowIdx}@projectos.internal`;
          } else if (colName.includes("status")) {
            row[col.name] = rowIdx === 2 ? "pending" : "active";
          } else {
            row[col.name] = `${col.name}_value_${rowIdx}`;
          }
        } else if (col.type === "number") {
          if (colName.includes("price") || colName.includes("cost")) {
            row[col.name] = rowIdx === 1 ? 49.99 : rowIdx === 2 ? 149.0 : 9.5;
          } else {
            row[col.name] = rowIdx * 10 + 5;
          }
        } else if (col.type === "boolean") {
          row[col.name] = rowIdx !== 2;
        } else if (col.type === "datetime") {
          row[col.name] = `2026-11-25T0${8 + rowIdx}:30:00Z`;
        } else if (col.type === "json") {
          row[col.name] = {
            tier: rowIdx === 1 ? "premium" : "standard",
            sync: true,
          };
        }
      });
      return row;
    });
  }, [columns, isRTL]);

  // Handle Save (Create or Update)
  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !canManageSchema) return;

    if (columns.length === 0) {
      setError(
        isRTL
          ? "يجب إضافة حقل واحد على الأقل للجدول."
          : "Please specify at least one column for the table."
      );
      return;
    }

    // Check for duplicate column names
    const namesSet = new Set<string>();
    for (const c of columns) {
      if (!c.name.trim()) {
        setError(
          isRTL
            ? "جميع الحقول يجب أن تحتوي على اسم برمجي صالح."
            : "All columns must have a valid identifier name."
        );
        return;
      }
      if (namesSet.has(c.name.toLowerCase())) {
        setError(
          isRTL
            ? `اسم الحقل (${c.name}) مكرر، يرجى استخدام أسماء فريدة لكل حقل.`
            : `Duplicate column name (${c.name}) detected.`
        );
        return;
      }
      namesSet.add(c.name.toLowerCase());
    }

    setSaving(true);
    setError(null);
    setSuccessMessage(null);

    try {
      const cleanName = sanitizeIdentifier(name);
      const method = isEditing ? "PUT" : "POST";
      const payload: any = {
        name: cleanName,
        displayName: displayName.trim() || cleanName,
        description: description.trim(),
        columns: columns.map((c) => ({
          name: sanitizeIdentifier(c.name),
          displayName: c.displayName || c.name,
          type: c.type,
          isRequired: !!c.isRequired,
          isUnique: !!c.isUnique,
          defaultValue: c.defaultValue ? String(c.defaultValue) : null,
        })),
      };

      if (isEditing && selectedExistingTableId) {
        payload.id = selectedExistingTableId;
      }

      const res = await fetch(`/api/v1/projects/${project.id}/tables`, {
        method,
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setSuccessMessage(
          isRTL
            ? `تم حفظ الجدول [${cleanName}] بنجاح وتوليد واجهات REST API الفورية!`
            : `Table [${cleanName}] saved successfully with realtime REST APIs!`
        );
        setTimeout(() => {
          onTableCreated();
          onClose();
        }, 750);
      } else {
        setError(data.error || "Failed to persist table schema.");
      }
    } catch (err: any) {
      setError(err.message || "Network error while saving table.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      dir={isRTL ? "rtl" : "ltr"}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-md p-2 sm:p-4 md:p-6 font-sans"
      role="dialog"
      aria-modal="true"
      aria-labelledby="schema-designer-title"
    >
      <div className="relative flex flex-col w-full max-w-6xl max-h-[94vh] rounded-2xl glass-modal border-gradient overflow-hidden text-slate-100">
        {/* Aurora Top Accent Gradient Bar */}
        <div className="h-[2px] w-full bg-gradient-to-r from-cyan-400 via-indigo-400 to-emerald-400 opacity-90" />

        {/* Modal Header */}
        <div className="flex flex-wrap items-center justify-between border-b border-white/[0.1] px-6 py-4 bg-white/[0.04] backdrop-blur-md gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-500/25 to-indigo-500/20 border border-cyan-400/35 text-cyan-200 shadow-[0_0_20px_-4px_rgba(34,211,238,0.4)]">
              <TableIcon className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 id="schema-designer-title" className="text-base sm:text-lg font-bold text-white tracking-tight">
                  {isEditing
                    ? isRTL
                      ? `تعديل جدول: ${name || t.tableName}`
                      : `Edit Table: ${name || "Table"}`
                    : isRTL
                    ? "إنشاء جدول جديد ومخطط البيانات"
                    : "Create a New Table & Schema"}
                </h2>
                <span className="inline-flex items-center gap-1 rounded-full bg-cyan-500/15 border border-cyan-400/30 px-2.5 py-0.5 text-[10px] font-mono font-medium text-cyan-200">
                  <Sparkles className="h-3 w-3 text-cyan-300" />
                  <span>ProjectOS / PostgREST</span>
                </span>
              </div>
              <p className="text-xs text-slate-300 flex flex-wrap items-center gap-2 mt-1">
                <span className="inline-flex items-center gap-1.5">
                  <span>{isRTL ? "المشروع:" : "Project:"}</span>
                  <strong className="rounded-md glass-well px-2 py-0.5 text-[11px] text-slate-100 font-medium">
                    {project.name}
                  </strong>
                </span>
                <span className="text-slate-400">•</span>
                <span>
                  {isRTL ? "المخطط:" : "Schema:"}{" "}
                  <code className="text-cyan-300 font-mono">public</code>
                </span>
                <span className="text-slate-400">•</span>
                <span className="font-mono text-[11px] text-slate-200">
                  {project.dbType.toUpperCase()} Engine
                </span>
              </p>
            </div>
          </div>

          {/* Navigation Views & Actions */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Table Switcher (New vs Existing) */}
            {project.tables && project.tables.length > 0 && (
              <div className="hidden sm:flex items-center gap-1 glass-well rounded-xl p-1 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedExistingTableId("");
                    setIsEditing(false);
                    setName("");
                    setDisplayName("");
                    setDescription("");
                  }}
                  className={`px-2.5 py-1 rounded-lg font-medium transition-all ${
                    !selectedExistingTableId
                      ? "bg-gradient-to-r from-cyan-500/80 to-indigo-500/80 border border-cyan-300/35 text-white shadow-[0_0_16px_-4px_rgba(34,211,238,0.45)]"
                      : "text-slate-300 hover:text-white border border-transparent"
                  }`}
                >
                  {isRTL ? "+ جدول جديد" : "+ New Table"}
                </button>
                <select
                  aria-label={isRTL ? "اختر جدولاً للتعديل" : "Select existing table to edit"}
                  value={selectedExistingTableId}
                  onChange={(e) => setSelectedExistingTableId(e.target.value)}
                  className="bg-transparent text-slate-200 text-xs px-2 py-1 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 cursor-pointer"
                >
                  <option value="" disabled className="bg-slate-950 text-slate-400">
                    {isRTL ? "اختر للتعديل..." : "Select to Edit..."}
                  </option>
                  {project.tables.map((tbl) => (
                    <option
                      key={tbl.id}
                      value={tbl.id}
                      className="bg-slate-950 text-white"
                    >
                      {tbl.name} ({tbl.displayName || tbl.name})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* View Tabs */}
            <div className="flex items-center rounded-xl glass-well p-1 text-xs">
              <button
                type="button"
                onClick={() => setActiveTab("columns")}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition-all ${
                  activeTab === "columns"
                    ? "bg-white/[0.14] text-white border border-cyan-400/40 shadow-[0_0_16px_-6px_rgba(34,211,238,0.35)]"
                    : "text-slate-300 hover:text-white border border-transparent"
                }`}
              >
                <Sliders className="h-3.5 w-3.5 text-indigo-300" />
                <span>{isRTL ? "المخطط والحقول" : "Columns"}</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("preview")}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition-all ${
                  activeTab === "preview"
                    ? "bg-white/[0.14] text-white border border-cyan-400/40 shadow-[0_0_16px_-6px_rgba(34,211,238,0.35)]"
                    : "text-slate-300 hover:text-white border border-transparent"
                }`}
              >
                <Eye className="h-3.5 w-3.5 text-cyan-300" />
                <span>{isRTL ? "معاينة الجدول" : "Live Preview"}</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("api")}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition-all ${
                  activeTab === "api"
                    ? "bg-white/[0.14] text-white border border-cyan-400/40 shadow-[0_0_16px_-6px_rgba(34,211,238,0.35)]"
                    : "text-slate-300 hover:text-white border border-transparent"
                }`}
              >
                <Code className="h-3.5 w-3.5 text-amber-300" />
                <span>{isRTL ? "واجهات الـ REST" : "REST API"}</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("sql")}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition-all ${
                  activeTab === "sql"
                    ? "bg-white/[0.14] text-white border border-violet-400/40 shadow-[0_0_16px_-6px_rgba(139,92,246,0.4)]"
                    : "text-slate-300 hover:text-white border border-transparent"
                }`}
              >
                <FileCode2 className="h-3.5 w-3.5 text-violet-300" />
                <span>SQL</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="rounded-xl p-2 text-slate-300 hover:bg-white/[0.1] hover:text-white focus:outline-none focus:ring-2 focus:ring-cyan-400/50 transition-colors"
              aria-label="Close"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Content Area */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6 bg-transparent">
          {/* Alerts / Error feedback */}
          {error && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-400/35 bg-rose-500/15 backdrop-blur-md p-3.5 text-xs text-rose-200">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {successMessage && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-400/35 bg-emerald-500/15 backdrop-blur-md p-3.5 text-xs text-emerald-200">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{successMessage}</span>
            </div>
          )}

          {/* ProjectOS Realtime Feature Callout Banner */}
          <div className="relative overflow-hidden rounded-2xl border border-cyan-400/25 bg-gradient-to-r from-cyan-500/12 via-white/[0.05] to-indigo-500/12 backdrop-blur-md p-4 shadow-[0_8px_32px_-8px_rgba(0,0,0,0.45),inset_0_1px_0_0_rgba(255,255,255,0.12)]">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="mt-0.5 rounded-xl bg-indigo-500/15 border border-indigo-400/25 p-2 text-cyan-400">
                  <Zap className="h-4 w-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-white uppercase tracking-wider flex flex-wrap items-center gap-2">
                    <span>
                      {isRTL
                        ? "محرك ProjectOS Realtime لتوليد REST API الفوري"
                        : "ProjectOS Realtime Automated REST Engine"}
                    </span>
                    <span className="rounded-md bg-emerald-500/10 border border-emerald-500/25 px-2 py-0.5 text-[9px] font-mono tabular-nums text-emerald-400">
                      Sub-5ms Latency
                    </span>
                  </h4>
                  <p className="mt-1 text-xs text-zinc-400 leading-relaxed max-w-3xl">
                    {isRTL
                      ? "عند حفظ هذا الجدول، سيقوم النظام تلقائياً بتوليد نقاط نهاية REST API كاملة (GET, POST, PUT, DELETE) مع التحقق الصارم من صحة الحقول، وتتبع العمليات في سجل التدقيق Audit Log."
                      : "Creating this table instantly generates type-safe REST API endpoints (GET, POST, PUT, DELETE) with column schema validation, zero-config indexing, and instant audit logging."}
                  </p>
                </div>
              </div>

              {/* Realtime API Toggle */}
              <div className="flex items-center gap-2 shrink-0 glass-well rounded-xl px-3 py-1.5">
                <button
                  type="button"
                  onClick={() => setEnableRealtime(!enableRealtime)}
                  className="flex items-center gap-2 text-xs text-slate-200 hover:text-white transition-colors"
                >
                  {enableRealtime ? (
                    <ToggleRight className="h-5 w-5 text-cyan-400" />
                  ) : (
                    <ToggleLeft className="h-5 w-5 text-slate-400" />
                  )}
                  <span className="font-medium text-[11px]">
                    {isRTL ? "تفعيل الـ REST API الحية" : "Enable Realtime API"}
                  </span>
                </button>
              </div>
            </div>
          </div>

          {/* TAB 1: COLUMNS & SCHEMA DEFINITION */}
          {activeTab === "columns" && (
            <div className="space-y-6">
              {/* Table Info Form Fields */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 glass-card p-4">
                {/* Table Name (DB Identifier) */}
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-zinc-300 flex items-center gap-1.5">
                      <span>{t.tableName}</span>
                      <span className="text-rose-400">*</span>
                    </label>
                    <span dir="ltr" className="text-[10px] font-mono text-cyan-400/90">
                      public.{sanitizedTableName}
                    </span>
                  </div>
                  <div className="relative mt-1.5">
                    <input
                      dir="ltr"
                      type="text"
                      required
                      placeholder="e.g. products, orders, customers"
                      value={name}
                      onChange={(e) => {
                        const clean = sanitizeIdentifier(e.target.value);
                        setName(clean);
                        if (!displayName) {
                          setDisplayName(
                            clean.replace(/_/g, " ").replace(/\b\w/g, (c) =>
                              c.toUpperCase()
                            )
                          );
                        }
                      }}
                      className="w-full rounded-xl border border-white/[0.14] bg-white/[0.06] backdrop-blur-md px-3.5 py-2 text-xs font-mono text-cyan-300 placeholder:text-slate-400 focus:border-indigo-500/70 focus:ring-1 focus:ring-indigo-500/30 focus:outline-none transition-all"
                    />
                  </div>
                  <p className="mt-1.5 text-[10px] text-slate-400">
                    {isRTL
                      ? "أحرف إنجليزية صغيرة وأرقام وشرطة سفلية فقط."
                      : "Lowercase snake_case SQL identifier used in REST routes."}
                  </p>
                </div>

                {/* Display Name */}
                <div>
                  <label className="text-xs font-semibold text-zinc-300">
                    {t.tableDisplayName}
                  </label>
                  <input
                    type="text"
                    placeholder={
                      isRTL ? "مثال: المنتجات / المخزن" : "e.g. Product Catalog"
                    }
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-white/[0.14] bg-white/[0.06] backdrop-blur-md px-3.5 py-2 text-xs text-white placeholder:text-slate-400 focus:border-indigo-500/70 focus:ring-1 focus:ring-indigo-500/30 focus:outline-none transition-all"
                  />
                  <p className="mt-1.5 text-[10px] text-slate-400">
                    {isRTL
                      ? "الاسم التعريفي المعروض في لوحات التحكم."
                      : "Human-friendly label displayed in dashboards and grids."}
                  </p>
                </div>

                {/* Description */}
                <div>
                  <label className="text-xs font-semibold text-zinc-300">
                    {isRTL ? "الوصف والتوثيق" : "Description & Documentation"}
                  </label>
                  <input
                    type="text"
                    placeholder={
                      isRTL
                        ? "وصف الكيان والبيانات المخزنة..."
                        : "Describe entity, relationships and permissions..."
                    }
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-white/[0.14] bg-white/[0.06] backdrop-blur-md px-3.5 py-2 text-xs text-zinc-200 placeholder:text-slate-400 focus:border-indigo-500/70 focus:ring-1 focus:ring-indigo-500/30 focus:outline-none transition-all"
                  />
                  <p className="mt-1.5 text-[10px] text-slate-400">
                    {isRTL
                      ? "يتم تضمينه في وثائق الـ OpenAPI و Swagger."
                      : "Documented in OpenAPI specifications and team schema."}
                  </p>
                </div>
              </div>

              {/* Columns Configurator Section */}
              <div className="space-y-3">
                {/* Columns Toolbar */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-3">
                  <div className="flex items-center gap-2">
                    <ColumnsIcon className="h-4 w-4 text-cyan-300" />
                    <span className="text-xs font-bold uppercase tracking-wider text-white">
                      {isRTL ? "الحقول والأعمدة" : "Table Columns"}
                    </span>
                    <span className="rounded-full glass-pill px-2.5 py-0.5 text-[11px] font-mono tabular-nums text-slate-200">
                      {columns.length + 1} {isRTL ? "حقول" : "columns"}
                    </span>
                  </div>

                  {/* Quick-add presets & Add Column Button */}
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="hidden lg:inline text-[11px] text-slate-400">
                      {isRTL ? "إضافة سريعة:" : "Quick Add:"}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleAddPreset("string", "name")}
                      className="rounded-lg glass-well px-2.5 py-1 text-[11px] font-medium text-emerald-300 hover:bg-white/[0.1] hover:border-emerald-400/40 transition-all"
                    >
                      + Text
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAddPreset("number", "amount")}
                      className="rounded-lg glass-well px-2.5 py-1 text-[11px] font-medium text-amber-300 hover:bg-white/[0.1] hover:border-amber-400/40 transition-all"
                    >
                      + Number
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAddPreset("boolean", "status")}
                      className="rounded-lg glass-well px-2.5 py-1 text-[11px] font-medium text-violet-300 hover:bg-white/[0.1] hover:border-violet-400/40 transition-all"
                    >
                      + Bool
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAddPreset("datetime", "created_date")}
                      className="rounded-lg glass-well px-2.5 py-1 text-[11px] font-medium text-rose-300 hover:bg-white/[0.1] hover:border-rose-400/40 transition-all"
                    >
                      + Date
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAddPreset("json", "payload")}
                      className="rounded-lg glass-well px-2.5 py-1 text-[11px] font-medium text-cyan-300 hover:bg-white/[0.1] hover:border-cyan-400/40 transition-all"
                    >
                      + JSON
                    </button>

                    <button
                      type="button"
                      onClick={handleAddColumn}
                      className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500/85 to-indigo-500/85 hover:from-cyan-400 hover:to-indigo-400 border border-cyan-300/35 px-3.5 py-1.5 text-xs font-bold text-white shadow-[0_0_20px_-4px_rgba(34,211,238,0.45)] transition-all"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>{t.addColumn}</span>
                    </button>
                  </div>
                </div>

                {/* Columns Table Header */}
                <div className="hidden md:grid grid-cols-12 gap-3 px-4 py-2 text-[11px] font-semibold text-slate-300 uppercase tracking-wider glass-well rounded-xl">
                  <div className="col-span-1 text-center">#</div>
                  <div className="col-span-3">{isRTL ? "اسم الحقل البرمجي" : "Column Name"}</div>
                  <div className="col-span-3">{isRTL ? "نوع البيانات" : "Data Type"}</div>
                  <div className="col-span-2">{isRTL ? "القيمة الافتراضية" : "Default Value"}</div>
                  <div className="col-span-1 text-center">{isRTL ? "مطلوب" : "Required"}</div>
                  <div className="col-span-1 text-center">{isRTL ? "فريد" : "Unique"}</div>
                  <div className="col-span-1 text-center">{isRTL ? "إجراء" : "Action"}</div>
                </div>

                {/* System Row: Primary Key "id" */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center rounded-xl border border-indigo-400/25 bg-indigo-500/[0.07] p-3 text-xs">
                  <div className="col-span-1 flex items-center justify-center">
                    <span className="flex items-center justify-center h-6 w-6 rounded-lg bg-indigo-500/20 border border-indigo-400/25 text-indigo-300">
                      <Key className="h-3.5 w-3.5" />
                    </span>
                  </div>

                  <div className="col-span-3 flex items-center gap-2">
                    <code className="font-mono font-bold text-cyan-300">id</code>
                    <span className="rounded-md bg-indigo-500/20 border border-indigo-400/30 px-1.5 py-0.5 text-[9px] font-bold text-indigo-200">
                      PRIMARY KEY
                    </span>
                  </div>

                  <div className="col-span-3 flex items-center gap-2 text-zinc-300">
                    <span className="rounded-md border border-cyan-500/25 bg-cyan-500/10 px-2 py-0.5 text-[10px] font-mono text-cyan-300">
                      uuid / string
                    </span>
                    <span className="text-[10px] text-slate-400">
                      UUIDv4 Identifier
                    </span>
                  </div>

                  <div dir="ltr" className="col-span-2 font-mono text-[11px] text-zinc-400">
                    gen_random_uuid()
                  </div>

                  <div className="col-span-1 flex items-center justify-center">
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
                      <Check className="h-3.5 w-3.5" />
                      <span className="md:hidden">NOT NULL</span>
                    </span>
                  </div>

                  <div className="col-span-1 flex items-center justify-center">
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
                      <Check className="h-3.5 w-3.5" />
                      <span className="md:hidden">UNIQUE</span>
                    </span>
                  </div>

                  <div className="col-span-1 flex items-center justify-center">
                    <span className="text-[10px] text-slate-400">
                      {isRTL ? "مضمّن" : "System"}
                    </span>
                  </div>
                </div>

                {/* User Defined Columns List */}
                <div className="space-y-2.5">
                  {columns.map((col, idx) => {
                    const typeOption =
                      COLUMN_TYPES.find((opt) => opt.type === col.type) ||
                      COLUMN_TYPES[0];
                    const TypeIcon = typeOption.icon;

                    return (
                      <div
                        key={idx}
                        className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center glass-well p-3 hover:border-cyan-400/40 hover:bg-white/[0.08] transition-all text-xs"
                      >
                        {/* Index */}
                        <div className="col-span-1 hidden md:flex items-center justify-center text-slate-400 font-mono tabular-nums text-[11px]">
                          #{idx + 1}
                        </div>

                        {/* Column Name Input */}
                        <div className="col-span-3">
                          <label className="md:hidden text-[11px] font-semibold text-zinc-400 mb-1 block">
                            {isRTL ? "اسم الحقل البرمجي:" : "Column Identifier:"}
                          </label>
                          <input
                            dir="ltr"
                            type="text"
                            required
                            placeholder="column_name"
                            value={col.name}
                            onChange={(e) =>
                              handleColumnChange(idx, "name", e.target.value)
                            }
                            className="w-full rounded-lg border border-white/[0.14] bg-white/[0.06] backdrop-blur-md px-3 py-1.5 font-mono text-xs text-white placeholder:text-slate-400 focus:border-cyan-400/70 focus:ring-2 focus:ring-cyan-400/25 focus:outline-none"
                          />
                        </div>

                        {/* Data Type Selector */}
                        <div className="col-span-3">
                          <label className="md:hidden text-[11px] font-semibold text-zinc-400 mb-1 block">
                            {isRTL ? "نوع البيانات:" : "Data Type:"}
                          </label>
                          <div className="relative flex items-center">
                            <TypeIcon
                              className={`pointer-events-none absolute start-2.5 h-3.5 w-3.5 ${typeOption.textColor}`}
                            />
                            <select
                              aria-label={isRTL ? "نوع البيانات" : "Column data type"}
                              value={col.type}
                              onChange={(e) =>
                                handleColumnChange(
                                  idx,
                                  "type",
                                  e.target.value as ColumnType
                                )
                              }
                              className={`w-full rounded-lg border border-white/[0.14] bg-white/[0.06] backdrop-blur-md ps-8 pe-3 py-1.5 text-xs focus:border-cyan-400/70 focus:ring-2 focus:ring-cyan-400/25 focus:outline-none cursor-pointer ${typeOption.textColor}`}
                            >
                              {COLUMN_TYPES.map((opt) => (
                                <option
                                  key={opt.type}
                                  value={opt.type}
                                  className="bg-slate-950 text-white"
                                >
                                  {opt.label} ({opt.sqlType})
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        {/* Default Value Input */}
                        <div className="col-span-2">
                          <label className="md:hidden text-[11px] font-semibold text-zinc-400 mb-1 block">
                            {isRTL ? "القيمة الافتراضية:" : "Default Value:"}
                          </label>
                          <input
                            dir="ltr"
                            type="text"
                            placeholder={
                              col.type === "number"
                                ? "0"
                                : col.type === "boolean"
                                ? "false"
                                : col.type === "datetime"
                                ? "now()"
                                : col.type === "json"
                                ? "{}"
                                : "NULL"
                            }
                            value={col.defaultValue || ""}
                            onChange={(e) =>
                              handleColumnChange(
                                idx,
                                "defaultValue",
                                e.target.value
                              )
                            }
                            className="w-full rounded-lg border border-white/[0.14] bg-white/[0.06] backdrop-blur-md px-2.5 py-1.5 font-mono text-xs text-slate-200 placeholder:text-slate-400 focus:border-cyan-400/70 focus:ring-2 focus:ring-cyan-400/25 focus:outline-none"
                          />
                        </div>

                        {/* Required Toggle (NOT NULL) */}
                        <div className="col-span-1 flex items-center md:justify-center justify-between">
                          <span className="md:hidden text-[11px] text-zinc-400">
                            {isRTL ? "مطلوب (NOT NULL)" : "Required (NOT NULL)"}:
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              handleColumnChange(
                                idx,
                                "isRequired",
                                !col.isRequired
                              )
                            }
                            title={
                              isRTL
                                ? "مطلوب: منع القيم الفارغة (NOT NULL)"
                                : "Required: Enforce NOT NULL"
                            }
                            className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition-all ${
                              col.isRequired
                                ? "bg-indigo-500/15 text-indigo-300 border border-indigo-400/35"
                                : "bg-white/[0.05] text-slate-400 border border-white/[0.12] hover:text-white hover:border-white/25 hover:bg-white/[0.1]"
                            }`}
                          >
                            {col.isRequired ? (
                              <Check className="h-3 w-3" />
                            ) : (
                              <span className="h-3 w-3 block" />
                            )}
                            <span className="text-[10px]">
                              {isRTL ? "مطلوب" : "Req"}
                            </span>
                          </button>
                        </div>

                        {/* Unique Toggle (UNIQUE constraint) */}
                        <div className="col-span-1 flex items-center md:justify-center justify-between">
                          <span className="md:hidden text-[11px] text-zinc-400">
                            {isRTL ? "فريد (UNIQUE)" : "Unique (UNIQUE)"}:
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              handleColumnChange(idx, "isUnique", !col.isUnique)
                            }
                            title={
                              isRTL
                                ? "فريد: منع تكرار القيمة عبر السجلات (UNIQUE)"
                                : "Unique: Prevent duplicate values"
                            }
                            className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition-all ${
                              col.isUnique
                                ? "bg-cyan-500/15 text-cyan-300 border border-cyan-400/35"
                                : "bg-white/[0.05] text-slate-400 border border-white/[0.12] hover:text-white hover:border-white/25 hover:bg-white/[0.1]"
                            }`}
                          >
                            {col.isUnique ? (
                              <Check className="h-3 w-3" />
                            ) : (
                              <span className="h-3 w-3 block" />
                            )}
                            <span className="text-[10px]">
                              {isRTL ? "فريد" : "Uniq"}
                            </span>
                          </button>
                        </div>

                        {/* Delete Action */}
                        <div className="col-span-1 flex items-center md:justify-center justify-end">
                          <button
                            type="button"
                            onClick={() => handleRemoveColumn(idx)}
                            disabled={columns.length <= 1}
                            aria-label={isRTL ? `حذف الحقل ${col.name || idx + 1}` : `Remove column ${col.name || idx + 1}`}
                            title={
                              columns.length <= 1
                                ? isRTL
                                  ? "يجب بقاء حقل واحد على الأقل"
                                  : "At least one column required"
                                : isRTL
                                ? "حذف الحقل"
                                : "Remove column"
                            }
                            className={`rounded-lg p-1.5 transition-colors ${
                              columns.length <= 1
                                ? "text-slate-400 opacity-40 cursor-not-allowed"
                                : "text-slate-400 hover:text-rose-400 hover:bg-rose-500/10"
                            }`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: LIVE TABLE PREVIEW (ProjectOS Data Grid Preview) */}
          {activeTab === "preview" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <TableIcon className="h-4 w-4 text-cyan-400" />
                    <span>{isRTL ? "معاينة هيكل وسجلات الجدول" : "Live Table Grid Preview"}</span>
                  </h3>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    {isRTL
                      ? "شاهد كيف ستظهر الحقول والبيانات في لوحة إدارة البيانات ومخرجات الـ API."
                      : "Preview how records will appear in the ProjectOS Data Grid and REST payloads."}
                  </p>
                </div>
                <span dir="ltr" className="text-[11px] font-mono text-cyan-300 bg-cyan-500/10 border border-cyan-500/25 px-2.5 py-1 rounded-lg">
                  public.{sanitizedTableName}
                </span>
              </div>

              {/* Data Table Mock Container */}
              <div className="overflow-x-auto glass-card">
                <table className="w-full text-xs text-start border-collapse">
                  <thead>
                    <tr className="border-b border-white/[0.1] bg-white/[0.06] text-slate-200">
                      {/* ID Column Header */}
                      <th className="px-4 py-3 font-semibold border-e border-white/[0.06]">
                        <div className="flex items-center gap-1.5">
                          <Key className="h-3.5 w-3.5 text-amber-400" />
                          <span className="font-mono text-cyan-300">id</span>
                          <span className="rounded bg-indigo-500/15 border border-indigo-400/25 px-1.5 py-0.5 text-[9px] font-mono text-indigo-300">
                            uuid
                          </span>
                        </div>
                      </th>

                      {/* Configured Columns Headers */}
                      {columns.map((col, idx) => {
                        const opt =
                          COLUMN_TYPES.find((t) => t.type === col.type) ||
                          COLUMN_TYPES[0];
                        return (
                          <th key={idx} className="px-4 py-3 font-semibold border-e border-white/[0.06] last:border-e-0">
                            <div className="flex flex-col gap-1">
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono text-white">
                                  {col.name || `col_${idx + 1}`}
                                </span>
                                <span
                                  className={`rounded border px-1.5 py-0.5 text-[9px] font-mono ${opt.badgeColor} ${opt.textColor}`}
                                >
                                  {opt.sqlType.split(" ")[0].toLowerCase()}
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5 text-[9px]">
                                {col.isRequired && (
                                  <span className="text-indigo-300 font-medium">
                                    NOT NULL
                                  </span>
                                )}
                                {col.isUnique && (
                                  <span className="text-cyan-300 font-medium">
                                    UNIQUE
                                  </span>
                                )}
                              </div>
                            </div>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05] font-mono tabular-nums">
                    {sampleRows.map((sampleRow, rowIdx) => (
                      <tr
                        key={rowIdx}
                        className="hover:bg-indigo-500/[0.06] transition-colors"
                      >
                        <td dir="ltr" className="px-4 py-3 text-cyan-300/90 text-[11px] truncate max-w-[140px] border-e border-white/[0.05]">
                          {sampleRow.id}
                        </td>
                        {columns.map((col, colIdx) => {
                          const val = sampleRow[col.name];
                          let rendered = String(val ?? "");
                          if (col.type === "boolean") {
                            rendered = val ? "true" : "false";
                          } else if (col.type === "json") {
                            rendered = JSON.stringify(val);
                          }

                          return (
                            <td
                              key={colIdx}
                              className={`px-4 py-3 text-xs border-e border-white/[0.05] last:border-e-0 ${
                                col.type === "number"
                                  ? "text-amber-300"
                                  : col.type === "boolean"
                                  ? val
                                    ? "text-emerald-400"
                                    : "text-rose-400"
                                  : col.type === "datetime"
                                  ? "text-rose-300"
                                  : col.type === "json"
                                  ? "text-cyan-300"
                                  : "text-zinc-200"
                              }`}
                            >
                              {rendered}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-[11px] text-slate-400 text-center">
                {isRTL
                  ? "معاينة حية تمثيلية. سيتم تخزين البيانات الفعلية في المحرك المدار بمجرد نشر الجدول."
                  : "Synthetic sample rows generated from schema. Real records will be managed through the DataGrid & APIs."}
              </p>
            </div>
          )}

          {/* TAB 3: REST API ENDPOINTS SPECIFICATION */}
          {activeTab === "api" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <Code className="h-4 w-4 text-amber-400" />
                    <span>
                      {isRTL
                        ? "واجهات الـ REST API المولدة للجدول"
                        : "Auto-Generated RESTful Endpoints"}
                    </span>
                  </h3>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    {isRTL
                      ? "نقاط نهاية HTTP القياسية الجاهزة للاستخدام فوراً في تطبيقات الويب والجوال."
                      : "Standard HTTP endpoints exposed instantly with JSON schema enforcement."}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(
                      `${window.location.origin}${apiEndpointUrl}`
                    );
                    setCopiedEndpoint(true);
                    setTimeout(() => setCopiedEndpoint(false), 2000);
                  }}
                  className="flex items-center gap-1.5 rounded-xl glass-well hover:bg-white/[0.12] px-3 py-1.5 text-xs text-slate-200 hover:text-white hover:border-cyan-400/40 transition-all"
                >
                  {copiedEndpoint ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5 text-zinc-400" />
                  )}
                  <span>{copiedEndpoint ? t.copied : t.copy} Base URL</span>
                </button>
              </div>

              {/* Endpoints List */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {/* GET list */}
                <div className="rounded-xl glass-well p-3.5 space-y-2 hover:border-cyan-400/25 transition-colors">
                  <div className="flex items-center justify-between">
                    <span className="rounded-md bg-cyan-500/10 border border-cyan-500/25 px-2 py-0.5 font-mono text-[11px] font-bold text-cyan-400">
                      GET
                    </span>
                    <span className="text-[11px] text-zinc-400">
                      {isRTL ? "استرجاع السجلات" : "List records"}
                    </span>
                  </div>
                  <code dir="ltr" className="block font-mono text-xs text-zinc-100 break-all">
                    {apiEndpointUrl}
                  </code>
                </div>

                {/* POST create */}
                <div className="rounded-xl glass-well p-3.5 space-y-2 hover:border-emerald-400/25 transition-colors">
                  <div className="flex items-center justify-between">
                    <span className="rounded-md bg-emerald-500/10 border border-emerald-500/25 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-400">
                      POST
                    </span>
                    <span className="text-[11px] text-zinc-400">
                      {isRTL ? "إنشاء سجل جديد" : "Insert new record"}
                    </span>
                  </div>
                  <code dir="ltr" className="block font-mono text-xs text-zinc-100 break-all">
                    {apiEndpointUrl}
                  </code>
                </div>

                {/* PUT update */}
                <div className="rounded-xl glass-well p-3.5 space-y-2 hover:border-amber-400/25 transition-colors">
                  <div className="flex items-center justify-between">
                    <span className="rounded-md bg-amber-500/10 border border-amber-500/25 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-400">
                      PUT
                    </span>
                    <span className="text-[11px] text-zinc-400">
                      {isRTL ? "تحديث السجل" : "Update record"}
                    </span>
                  </div>
                  <code dir="ltr" className="block font-mono text-xs text-zinc-100 break-all">
                    {apiEndpointUrl}?id=:recordId
                  </code>
                </div>

                {/* DELETE */}
                <div className="rounded-xl glass-well p-3.5 space-y-2 hover:border-rose-400/25 transition-colors">
                  <div className="flex items-center justify-between">
                    <span className="rounded-md bg-rose-500/10 border border-rose-500/25 px-2 py-0.5 font-mono text-[11px] font-bold text-rose-400">
                      DELETE
                    </span>
                    <span className="text-[11px] text-zinc-400">
                      {isRTL ? "حذف السجل" : "Delete record"}
                    </span>
                  </div>
                  <code dir="ltr" className="block font-mono text-xs text-zinc-100 break-all">
                    {apiEndpointUrl}?id=:recordId
                  </code>
                </div>
              </div>

              {/* Sample cURL command */}
              <div className="glass-card p-4 space-y-2">
                <span className="text-xs font-semibold text-slate-200">
                  {isRTL ? "أمر cURL للتجربة الفورية:" : "Sample cURL Request:"}
                </span>
                <pre dir="ltr" className="font-mono text-xs text-cyan-200 overflow-x-auto p-3 glass-well rounded-lg">
                  {`curl -X POST "${typeof window !== "undefined" ? window.location.origin : "http://localhost:3000"}${apiEndpointUrl}" \\
  -H "Content-Type: application/json" \\
  -d '${JSON.stringify(
    columns.reduce((acc, c) => {
      acc[c.name] =
        c.type === "number"
          ? 100
          : c.type === "boolean"
          ? true
          : c.type === "datetime"
          ? "2026-11-25T00:00:00Z"
          : c.type === "json"
          ? { key: "val" }
          : "Sample text";
      return acc;
    }, {} as Record<string, any>),
    null,
    2
  )}'`}
                </pre>
              </div>
            </div>
          )}

          {/* TAB 4: SQL DDL SCHEMA */}
          {activeTab === "sql" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <FileCode2 className="h-4 w-4 text-violet-400" />
                    <span>
                      {isRTL
                        ? "مخطط الـ SQL DDL المنفذ"
                        : "Generated PostgreSQL / SQLite DDL"}
                    </span>
                  </h3>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    {isRTL
                      ? "استعلام إنشاء الجدول المطبق مباشرة في محرك قاعدة البيانات."
                      : "Native SQL schema statement executed in the underlying database engine."}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(sqlPreview);
                    setCopiedSql(true);
                    setTimeout(() => setCopiedSql(false), 2000);
                  }}
                  className="flex items-center gap-1.5 rounded-xl glass-well hover:bg-white/[0.12] px-3 py-1.5 text-xs text-slate-200 hover:text-white hover:border-cyan-400/40 transition-all"
                >
                  {copiedSql ? (
                    <Check className="h-3.5 w-3.5 text-cyan-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5 text-slate-400" />
                  )}
                  <span>{copiedSql ? t.copied : t.copy} SQL</span>
                </button>
              </div>

              <div className="glass-well p-4">
                <pre dir="ltr" className="font-mono text-xs text-cyan-200 overflow-x-auto leading-relaxed">
                  {sqlPreview}
                </pre>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer / Action Bar */}
        <div className="flex flex-wrap items-center justify-between border-t border-white/[0.1] bg-white/[0.04] backdrop-blur-md px-6 py-4 gap-3">
          <div className="flex items-center gap-2">
            <span className="flex h-2 w-2 rounded-full bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.8)] animate-pulse" />
            <span className="text-xs text-slate-300 font-mono tabular-nums">
              {columns.length}{" "}
              <span className="font-sans">
                {isRTL
                  ? "حقول مخصصة + حقل المعرف الأساسي (id)"
                  : "custom columns + primary key (id)"}
              </span>
            </span>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="rounded-xl glass-well hover:bg-white/[0.12] px-4 py-2.5 text-xs font-semibold text-slate-200 hover:text-white transition-all"
            >
              {t.cancel}
            </button>

            {canManageSchema ? (
              <button
                type="button"
                onClick={handleSave}
                disabled={saving || !name.trim()}
                className={`flex items-center gap-2 rounded-xl px-6 py-2.5 text-xs font-bold text-white transition-all ${
                  saving || !name.trim()
                    ? "bg-white/[0.06] border border-white/[0.1] text-slate-400 cursor-not-allowed"
                    : "bg-gradient-to-r from-cyan-500/90 to-indigo-500/90 hover:from-cyan-400 hover:to-indigo-400 border border-cyan-300/35 shadow-[0_0_24px_-4px_rgba(34,211,238,0.45)] hover:shadow-[0_0_30px_-2px_rgba(34,211,238,0.65)] active:scale-[0.98]"
                }`}
              >
                {saving ? (
                  <RefreshCw className="h-4 w-4 animate-spin text-white" />
                ) : (
                  <Sparkles className="h-4 w-4 text-white" />
                )}
                <span>
                  {saving
                    ? isRTL
                      ? "جاري الحفظ وتوليد الـ API..."
                      : "Generating REST API..."
                    : isEditing
                    ? isRTL
                      ? "حفظ التعديلات وتحديث الـ REST API"
                      : "Save Changes & Update REST API"
                    : isRTL
                    ? "حفظ الجدول وتوليد الـ REST API"
                    : "Save Table & Generate REST API"}
                </span>
              </button>
            ) : (
              <div className="flex items-center gap-2 rounded-xl border border-amber-500/25 bg-amber-500/10 px-4 py-2 text-xs font-semibold text-amber-400">
                <Lock className="h-4 w-4" />
                <span>
                  {isRTL
                    ? "مطلوب صلاحية (manage_schema)"
                    : "Permission Required (manage_schema)"}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

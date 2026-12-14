"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { Plus, Save, Trash2 } from "lucide-react";
import { Modal } from "@/components/Modal";
import { type Language, translations } from "@/lib/i18n";
import type { ColumnSchema, Project, TableSchema, User } from "@/types";

interface Props {
  lang: Language;
  project: Project;
  onTableCreated: (table: TableSchema) => void;
  onClose: () => void;
  currentUser?: User | null;
}

type DraftColumn = ColumnSchema & { key: number };

const copy = {
  ar: {
    close: "إغلاق",
    identifier: "استخدم أحرفًا إنجليزية صغيرة أو أرقامًا أو شرطات سفلية.",
    fieldDisplayName: "الاسم المعروض للحقل",
    field: "الحقل",
    remove: "إزالة",
    saving: "جارٍ حفظ الجدول…",
    saveError: "تعذّر إنشاء الجدول.",
    duplicateTable: "يوجد جدول بهذا الاسم البرمجي في المشروع.",
    duplicateColumn: "استخدم اسمًا برمجيًا مختلفًا لكل حقل.",
    reservedColumn: "الاسم id محجوز لمعرّف السجل.",
    reservedTable: "الاسمان tables وsql محجوزان في مسارات واجهة البرمجة.",
    title: "العنوان",
    price: "السعر",
    isActive: "نشط",
    types: { string: "نص", number: "رقم", boolean: "قيمة منطقية", json: "JSON", datetime: "تاريخ ووقت" },
  },
  en: {
    close: "Close",
    identifier: "Use lowercase English letters, digits, or underscores.",
    fieldDisplayName: "Field display name",
    field: "Field",
    remove: "Remove",
    saving: "Saving table…",
    saveError: "Could not create the table.",
    duplicateTable: "A table with this identifier already exists in the project.",
    duplicateColumn: "Use a different identifier for each field.",
    reservedColumn: "The identifier id is reserved for the record ID.",
    reservedTable: "The identifiers tables and sql are reserved API routes.",
    title: "Title",
    price: "Price",
    isActive: "Is active",
    types: { string: "Text", number: "Number", boolean: "Boolean", json: "JSON", datetime: "Date and time" },
  },
};

const columnTypes: ColumnSchema["type"][] = ["string", "number", "boolean", "json", "datetime"];
const reservedTables = new Set(["tables", "sql"]);
const controlClass =
  "mt-1 w-full min-w-0 rounded-lg border border-cyber-border bg-cyber-card px-3 py-2.5 text-base text-white sm:text-sm";

export function SchemaDesigner({ lang, project, onTableCreated, onClose, currentUser }: Props) {
  const t = translations[lang];
  const labels = copy[lang];
  const formId = useId();
  const nextColumnKey = useRef(4);
  const [name, setName] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [description, setDescription] = useState("");
  const [columns, setColumns] = useState<DraftColumn[]>(() => [
    { key: 1, name: "title", displayName: labels.title, type: "string", isRequired: true },
    { key: 2, name: "price", displayName: labels.price, type: "number", isRequired: false },
    { key: 3, name: "is_active", displayName: labels.isActive, type: "boolean", isRequired: false },
  ]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canManageSchema = currentUser?.permissions?.manage_schema === true;

  const addColumn = () => {
    const key = nextColumnKey.current++;
    setColumns((previous) => [
      ...previous,
      { key, name: `field_${key}`, displayName: "", type: "string", isRequired: false },
    ]);
    setError(null);
  };

  const updateColumn = (key: number, changes: Partial<ColumnSchema>) => {
    setColumns((previous) => previous.map((column) => (column.key === key ? { ...column, ...changes } : column)));
    setError(null);
  };

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canManageSchema || saving) return;

    const columnNames = columns.map((column) => column.name);
    if (reservedTables.has(name)) {
      setError(labels.reservedTable);
      return;
    }
    if (new Set(columnNames).size !== columns.length) {
      setError(labels.duplicateColumn);
      return;
    }
    if (columnNames.includes("id")) {
      setError(labels.reservedColumn);
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const response = await fetch(`/api/v1/projects/${encodeURIComponent(project.id)}/tables`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          displayName: displayName.trim() || name,
          description: description.trim(),
          columns: columns.map(({ name, displayName, type, isRequired, isUnique, reference, defaultValue }) => ({
            isUnique,
            reference,
            defaultValue,
            name,
            displayName: displayName?.trim() || name,
            type,
            isRequired,
          })),
        }),
      });
      const result = await response.json();
      if (response.ok && result.success && result.table) {
        onTableCreated(result.table);
        onClose();
      } else {
        if (response.status === 401) setError(t.loginRequired);
        else if (response.status === 403) setError(t.permissionDenied);
        else if (response.status === 409) setError(labels.duplicateTable);
        else setError(labels.saveError);
      }
    } catch {
      setError(labels.saveError);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={t.addTable}
      closeLabel={labels.close}
      onClose={() => {
        if (!saving) onClose();
      }}
      className="max-w-2xl"
      description={project.name}
    >
      <form onSubmit={handleSave}>
        <fieldset disabled={saving || !canManageSchema} className="min-w-0 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="text-sm font-medium text-slate-200">
              {t.tableName}
              <input
                type="text"
                required
                pattern="[a-z0-9_]+"
                dir="ltr"
                autoCapitalize="none"
                spellCheck={false}
                aria-describedby={`${formId}-identifier`}
                value={name}
                onChange={(event) => {
                  setName(event.target.value.toLowerCase());
                  setError(null);
                }}
                className={`${controlClass} font-mono`}
              />
              <span id={`${formId}-identifier`} className="mt-1 block text-xs font-normal text-slate-400">
                {labels.identifier}
              </span>
            </label>
            <label className="text-sm font-medium text-slate-200">
              {t.tableDisplayName}
              <input
                type="text"
                dir="auto"
                value={displayName}
                placeholder={name}
                onChange={(event) => setDisplayName(event.target.value)}
                className={controlClass}
              />
            </label>
          </div>

          <label className="block text-sm font-medium text-slate-200">
            {t.projectDescription}
            <input
              type="text"
              dir="auto"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              className={controlClass}
            />
          </label>

          <section className="space-y-2" aria-labelledby={`${formId}-columns`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 id={`${formId}-columns`} className="text-sm font-semibold text-white">
                {t.columns}
              </h3>
              <button
                type="button"
                onClick={addColumn}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-sky-300 hover:bg-cyber-card"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                {t.addColumn}
              </button>
            </div>

            {columns.map((column, index) => (
              <fieldset
                key={column.key}
                className="grid min-w-0 grid-cols-1 items-end gap-3 rounded-xl border border-cyber-border bg-cyber-darker p-3 sm:grid-cols-2"
              >
                <legend className="px-2 text-xs text-slate-300">
                  {labels.field} {index + 1}
                </legend>
                <label className="min-w-0 text-xs font-medium text-slate-300">
                  {t.columnName}
                  <input
                    type="text"
                    required
                    pattern="[a-z0-9_]+"
                    dir="ltr"
                    autoCapitalize="none"
                    spellCheck={false}
                    aria-describedby={`${formId}-identifier`}
                    value={column.name}
                    onChange={(event) => updateColumn(column.key, { name: event.target.value.toLowerCase() })}
                    className={`${controlClass} font-mono`}
                  />
                </label>
                <label className="min-w-0 text-xs font-medium text-slate-300">
                  {labels.fieldDisplayName}
                  <input
                    type="text"
                    dir="auto"
                    value={column.displayName || ""}
                    placeholder={column.name}
                    onChange={(event) => updateColumn(column.key, { displayName: event.target.value })}
                    className={controlClass}
                  />
                </label>
                <label className="min-w-0 text-xs font-medium text-slate-300">
                  {t.columnType}
                  <select
                    value={column.type}
                    onChange={(event) =>
                      updateColumn(column.key, { type: event.target.value as ColumnSchema["type"], reference: null })
                    }
                    className={controlClass}
                  >
                    {columnTypes.map((type) => (
                      <option key={type} value={type}>
                        {labels.types[type]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-xs">
                  {lang === "ar" ? "قيمة افتراضية" : "Default"}
                  <input
                    className={controlClass}
                    value={column.defaultValue ?? ""}
                    onChange={(e) => updateColumn(column.key, { defaultValue: e.target.value })}
                  />
                </label>
                {column.type === "string" && (
                  <label className="text-xs">
                    {lang === "ar" ? "ارتباط بالسجل" : "Reference"}
                    <select
                      className={controlClass}
                      value={column.reference ?? ""}
                      onChange={(e) => updateColumn(column.key, { reference: e.target.value || null })}
                    >
                      <option value="">—</option>
                      {project.tables?.map((t) => (
                        <option key={t.id} value={t.name}>
                          {t.name}.id
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label className="text-xs">
                  <input
                    type="checkbox"
                    checked={!!column.isUnique}
                    onChange={(e) => updateColumn(column.key, { isUnique: e.target.checked })}
                  />{" "}
                  {lang === "ar" ? "فريد" : "Unique"}
                </label>
                <div className="flex items-center justify-between gap-2">
                  <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm text-slate-300">
                    <input
                      type="checkbox"
                      checked={column.isRequired}
                      onChange={(event) => updateColumn(column.key, { isRequired: event.target.checked })}
                      className="h-4 w-4 rounded accent-sky-600"
                    />
                    {t.required}
                  </label>
                  {columns.length > 1 && (
                    <button
                      type="button"
                      aria-label={`${labels.remove} ${column.displayName || column.name}`}
                      onClick={() => {
                        setColumns((previous) => previous.filter(({ key }) => key !== column.key));
                        setError(null);
                      }}
                      className="inline-grid h-11 w-11 place-items-center rounded-lg text-slate-300 hover:bg-rose-500/10 hover:text-rose-300"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </fieldset>
            ))}
          </section>
        </fieldset>

        {(error || !canManageSchema) && (
          <p
            role="alert"
            className="mt-4 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-200 [overflow-wrap:anywhere]"
          >
            {error || t.permissionDenied}
          </p>
        )}
        <div className="mt-4 flex flex-wrap justify-end gap-2 border-t border-cyber-border pt-4">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="min-h-11 rounded-lg px-4 text-sm font-semibold text-slate-300 hover:bg-cyber-card disabled:opacity-60"
          >
            {t.cancel}
          </button>
          <button
            type="submit"
            disabled={saving || !canManageSchema}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-sky-700 px-4 text-sm font-semibold text-white hover:bg-sky-600 disabled:opacity-60"
          >
            <Save className="h-4 w-4" aria-hidden="true" />
            {saving ? labels.saving : t.saveTable}
          </button>
        </div>
      </form>
    </Modal>
  );
}

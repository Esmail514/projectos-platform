"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Globe, Plus, RefreshCw, SquareTerminal, Trash2 } from "lucide-react";
import { Modal } from "@/components/Modal";
import { ShimmerStatus, ShimmerTableRows } from "@/components/Shimmer";
import { useToast } from "@/components/ToastProvider";
import { type Language } from "@/lib/i18n";
import type { NativeTableColumn, NativeTableInfo, Project, User } from "@/types";

const PAGE_SIZE = 50;

const copy = {
  ar: {
    refresh: "تحديث",
    addRow: "إضافة صف",
    loading: "جارٍ تحميل الصفوف…",
    loadError: "تعذّر تحميل بيانات الجدول.",
    noRows: "لا توجد صفوف في هذا الجدول بعد.",
    records: "صف",
    previous: "السابق",
    next: "التالي",
    openSql: "استعلام في محرّر SQL",
    publishApi: "نشر كـ REST API",
    addTitle: "إضافة صف جديد",
    addDesc: "اترك الحقول الاختيارية أو ذات القيم الافتراضية فارغة لتعبئتها تلقائيًا من PostgreSQL.",
    save: "حفظ الصف",
    saving: "جارٍ الحفظ…",
    close: "إغلاق",
    deleteConfirm: "حذف هذا الصف من الجدول؟",
    deleteError: "تعذّر حذف الصف.",
    createError: "تعذّر إضافة الصف.",
    choose: "تلقائي / فارغ",
    yes: "صحيح (true)",
    no: "خطأ (false)",
    invalidJson: "أدخل قيمة JSON صحيحة.",
    actions: "إجراءات",
    deleteRow: "حذف",
    defaultHint: "افتراضي / تلقائي",
    nullableHint: "اختياري",
  },
  en: {
    refresh: "Refresh",
    addRow: "Add row",
    loading: "Loading rows…",
    loadError: "Could not load table rows.",
    noRows: "This table has no rows yet.",
    records: "rows",
    previous: "Previous",
    next: "Next",
    openSql: "Query in SQL Editor",
    publishApi: "Publish REST API",
    addTitle: "Add new row",
    addDesc: "Leave optional or defaulted fields empty so PostgreSQL applies their defaults.",
    save: "Save row",
    saving: "Saving…",
    close: "Close",
    deleteConfirm: "Delete this row from the table?",
    deleteError: "Could not delete row.",
    createError: "Could not insert row.",
    choose: "Default / empty",
    yes: "True",
    no: "False",
    invalidJson: "Enter valid JSON.",
    actions: "Actions",
    deleteRow: "Delete",
    defaultHint: "auto / default",
    nullableHint: "optional",
  },
};

function displayCell(value: unknown) {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "object") {
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }
  return String(value);
}

function isBooleanType(type: string) {
  return type === "boolean";
}

function isNumericType(type: string) {
  return /^(smallint|integer|bigint|numeric|decimal|real|double precision)/.test(type);
}

function isJsonType(type: string) {
  return type === "json" || type === "jsonb";
}

function parseFieldValue(col: NativeTableColumn, raw: FormDataEntryValue | null) {
  const text = typeof raw === "string" ? raw.trim() : "";
  if (!text) return { skip: true as const };
  if (isBooleanType(col.type)) {
    return { skip: false as const, value: text === "true" };
  }
  if (isNumericType(col.type)) {
    const num = Number(text);
    if (!Number.isFinite(num)) throw new Error(`${col.name}: invalid number`);
    return { skip: false as const, value: num };
  }
  if (isJsonType(col.type)) {
    return { skip: false as const, value: JSON.parse(text) };
  }
  return { skip: false as const, value: typeof raw === "string" ? raw : text };
}

export function NativeTableGrid({
  lang,
  project,
  table,
  currentUser,
  onMutated,
}: {
  lang: Language;
  project: Project;
  table: NativeTableInfo;
  currentUser: User;
  onMutated?: () => void;
}) {
  const labels = copy[lang];
  const ar = lang === "ar";
  const { notify } = useToast();
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [total, setTotal] = useState(table.rowCount);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [showPublish, setShowPublish] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishErr, setPublishErr] = useState<string | null>(null);
  const [publishedUrl, setPublishedUrl] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [mutationError, setMutationError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  const canWrite = currentUser.permissions?.write_records === true;
  const canDelete = currentUser.permissions?.delete_records === true;
  const canPublish = currentUser.permissions?.manage_schema === true && currentUser.permissions?.execute_sql === true;
  const pkCol = table.pk.length === 1 ? table.pk[0] : null;
  const baseUrl = `/api/v1/projects/${encodeURIComponent(project.id)}/native-tables`;

  const fetchRows = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `${baseUrl}?table=${encodeURIComponent(table.name)}&limit=${PAGE_SIZE}&offset=${offset}`,
          { signal },
        );
        const data = (await res.json().catch(() => null)) as {
          data?: Record<string, unknown>[];
          total?: number;
          error?: string;
        } | null;
        if (!res.ok) throw new Error(data?.error || labels.loadError);
        if (!signal?.aborted) {
          setRows(Array.isArray(data?.data) ? data.data : []);
          setTotal(typeof data?.total === "number" ? data.total : 0);
        }
      } catch (err) {
        if (!signal?.aborted) setError(err instanceof Error ? err.message : labels.loadError);
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [baseUrl, table.name, offset, labels.loadError],
  );

  useEffect(() => {
    const controller = new AbortController();
    void fetchRows(controller.signal);
    return () => controller.abort();
  }, [fetchRows, reload]);

  async function handleAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setMutationError(null);
    try {
      const form = new FormData(event.currentTarget);
      const values: Record<string, unknown> = {};
      for (const col of table.columns) {
        const parsed = parseFieldValue(col, form.get(col.name));
        if (!parsed.skip) values[col.name] = parsed.value;
      }
      const res = await fetch(baseUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ table: table.name, values }),
      });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) throw new Error(data?.error || labels.createError);
      setShowAdd(false);
      setReload((n) => n + 1);
      onMutated?.();
    } catch (err) {
      setMutationError(err instanceof SyntaxError ? labels.invalidJson : err instanceof Error ? err.message : labels.createError);
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(rowId: unknown) {
    if (!pkCol || (typeof rowId !== "string" && typeof rowId !== "number")) return;
    if (!window.confirm(labels.deleteConfirm)) return;
    setMutationError(null);
    try {
      const res = await fetch(
        `${baseUrl}?table=${encodeURIComponent(table.name)}&id=${encodeURIComponent(String(rowId))}`,
        { method: "DELETE" },
      );
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) throw new Error(data?.error || labels.deleteError);
      setReload((n) => n + 1);
      onMutated?.();
    } catch (err) {
      setMutationError(err instanceof Error ? err.message : labels.deleteError);
    }
  }

  return (
    <div className="min-w-0 space-y-4 rounded-xl border border-cyber-border bg-cyber-card/70 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 dir="ltr" className="font-mono text-lg font-bold text-emerald-300">
              {table.name}
            </h3>
            <span className="rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">
              POSTGRESQL
            </span>
            <span className="text-xs text-slate-400">
              {total} {labels.records}
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5" dir="ltr">
            {table.columns.map((col) => (
              <span key={col.name} className="rounded bg-cyber-dark px-2 py-0.5 font-mono text-[11px] text-slate-300">
                {col.name}: <span className="text-sky-300">{col.type}</span>
                {col.isPrimary ? " · PK" : ""}
              </span>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setReload((n) => n + 1)}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-cyber-border bg-cyber-dark px-3 text-xs font-medium text-slate-200 hover:bg-cyber-card"
          >
            <RefreshCw className="size-3.5" aria-hidden="true" />
            {labels.refresh}
          </button>
          <a
            href="#sql"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-cyber-border bg-cyber-dark px-3 text-xs font-medium text-slate-200 hover:bg-cyber-card"
          >
            <SquareTerminal className="size-3.5 text-emerald-400" aria-hidden="true" />
            {labels.openSql}
          </a>
          {canPublish && (
            <button
              type="button"
              onClick={() => {
                setPublishErr(null);
                setShowPublish(true);
              }}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-sky-500/35 bg-sky-500/10 px-3 text-xs font-medium text-sky-200 hover:bg-sky-500/20"
            >
              <Globe className="size-3.5" aria-hidden="true" />
              {labels.publishApi}
            </button>
          )}
          {canWrite && (
            <button
              type="button"
              onClick={() => {
                setMutationError(null);
                setShowAdd(true);
              }}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white transition-colors hover:bg-emerald-500"
            >
              <Plus className="size-3.5" aria-hidden="true" />
              {labels.addRow}
            </button>
          )}
        </div>
      </div>

      {publishedUrl && (
        <p className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 font-mono text-xs text-emerald-200" dir="ltr">
          REST API: {publishedUrl}
        </p>
      )}
      {mutationError && (
        <p role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-200">
          {mutationError}
        </p>
      )}

      {loading && rows.length === 0 ? (
        <ShimmerStatus label={labels.loading}>
          <ShimmerTableRows columns={Math.max(3, Math.min(6, table.columns.length))} rows={5} />
        </ShimmerStatus>
      ) : error && rows.length === 0 ? (
        <p role="alert" className="py-6 text-center text-sm text-rose-200">
          {error}
        </p>
      ) : rows.length === 0 ? (
        <p className="rounded-lg border border-dashed border-cyber-border py-8 text-center text-sm text-slate-400">
          {labels.noRows}
        </p>
      ) : (
        <div
          dir="ltr"
          className={`max-h-[32rem] overflow-auto rounded-lg border border-cyber-border transition-opacity duration-150 ${
            loading ? "opacity-65" : "opacity-100"
          }`}
        >
          <table className="w-full text-left font-mono text-xs">
            <thead className="bg-cyber-dark">
              <tr>
                {table.columns.map((col) => (
                  <th key={col.name} scope="col" className="whitespace-nowrap px-3 py-2 font-semibold text-violet-100">
                    {col.name}
                    {col.isPrimary ? <span className="ms-1 text-[10px] text-emerald-300">PK</span> : null}
                  </th>
                ))}
                {pkCol && canDelete && (
                  <th scope="col" className="px-3 py-2 text-right font-semibold text-slate-300">
                    {labels.actions}
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-cyber-border">
              {rows.map((row, idx) => (
                <tr key={pkCol ? String(row[pkCol] ?? idx) : idx} className="hover:bg-cyber-dark/60">
                  {table.columns.map((col) => (
                    <td key={col.name} className="max-w-xs break-all px-3 py-2 text-slate-200">
                      {displayCell(row[col.name])}
                    </td>
                  ))}
                  {pkCol && canDelete && (
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => void handleDelete(row[pkCol])}
                        aria-label={labels.deleteRow}
                        className="inline-flex items-center gap-1 rounded px-2 py-1 text-rose-300 hover:bg-rose-500/10"
                      >
                        <Trash2 className="size-3.5" aria-hidden="true" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {total > PAGE_SIZE && (
        <div className="flex items-center justify-between gap-2 text-xs text-slate-300">
          <button
            type="button"
            disabled={offset === 0 || loading}
            onClick={() => setOffset((o) => Math.max(0, o - PAGE_SIZE))}
            className="rounded-lg border border-cyber-border px-3 py-1.5 disabled:opacity-40"
          >
            {labels.previous}
          </button>
          <span>
            {offset + 1}–{Math.min(offset + PAGE_SIZE, total)} / {total}
          </span>
          <button
            type="button"
            disabled={offset + PAGE_SIZE >= total || loading}
            onClick={() => setOffset((o) => o + PAGE_SIZE)}
            className="rounded-lg border border-cyber-border px-3 py-1.5 disabled:opacity-40"
          >
            {labels.next}
          </button>
        </div>
      )}

      {showPublish && canPublish && (
        <Modal
          title={ar ? `نشر جدول ${table.name} كـ REST API` : `Publish ${table.name} as REST API`}
          description={
            ar
              ? "اختر الأعمدة والعمليات المسموح بها لتوليد نقطة نهاية فورية."
              : "Choose allowed columns and HTTP methods to expose a live REST endpoint."
          }
          closeLabel={labels.close}
          onClose={() => !publishing && setShowPublish(false)}
          className="max-w-lg"
        >
          <form
            className="space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              setPublishing(true);
              setPublishErr(null);
              const fd = new FormData(e.currentTarget);
              const columns = fd.getAll("columns").map(String);
              const methods = fd.getAll("methods").map(String);
              const publicRead = fd.get("publicRead") === "on";
              try {
                const res = await fetch(`/api/v1/workspaces/${encodeURIComponent(project.id)}/schema`, {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    action: "publish",
                    name: table.name,
                    columns,
                    methods,
                    publicRead,
                  }),
                });
                const out = (await res.json().catch(() => null)) as { error?: string } | null;
                if (!res.ok) throw new Error(out?.error ?? "Publish failed");
                const url = `${window.location.origin}/api/v1/native/${project.id}/${table.name}`;
                setPublishedUrl(url);
                setShowPublish(false);
                notify(ar ? `تم نشر ${table.name} كـ REST API.` : `Published ${table.name} REST API.`);
              } catch (err) {
                setPublishErr(err instanceof Error ? err.message : "Failed");
              } finally {
                setPublishing(false);
              }
            }}
          >
            <fieldset className="space-y-2">
              <legend className="text-xs font-semibold text-slate-300">{ar ? "الأعمدة المكشوفة" : "Exposed Columns"}</legend>
              <div className="flex flex-wrap gap-2" dir="ltr">
                {table.columns.map((c) => (
                  <label key={c.name} className="inline-flex items-center gap-1.5 rounded-lg border border-cyber-border bg-cyber-card px-2.5 py-1.5 font-mono text-xs text-slate-200">
                    <input type="checkbox" name="columns" value={c.name} defaultChecked />
                    {c.name}
                  </label>
                ))}
              </div>
            </fieldset>

            <fieldset className="space-y-2">
              <legend className="text-xs font-semibold text-slate-300">{ar ? "العمليات المسموحة" : "Allowed Methods"}</legend>
              <div className="flex flex-wrap gap-2" dir="ltr">
                {(["GET", "POST", ...(pkCol ? ["PATCH", "DELETE"] : [])] as string[]).map((m) => (
                  <label key={m} className="inline-flex items-center gap-1.5 rounded-lg border border-cyber-border bg-cyber-card px-2.5 py-1.5 font-mono text-xs text-slate-200">
                    <input type="checkbox" name="methods" value={m} defaultChecked={m === "GET" || m === "POST"} />
                    {m}
                  </label>
                ))}
              </div>
            </fieldset>

            <label className="flex items-center gap-2 text-xs text-slate-300">
              <input type="checkbox" name="publicRead" />
              {ar ? "السماح بالقراءة عبر Publishable Key" : "Allow read with Publishable API key"}
            </label>

            {publishErr && (
              <p role="alert" className="text-xs text-rose-200">
                {publishErr}
              </p>
            )}

            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowPublish(false)} className="studio-button">
                {labels.close}
              </button>
              <button
                type="submit"
                disabled={publishing}
                className="min-h-10 rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
              >
                {publishing ? labels.saving : labels.publishApi}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {showAdd && (
        <Modal
          title={`${labels.addTitle}: ${table.name}`}
          description={labels.addDesc}
          closeLabel={labels.close}
          onClose={() => setShowAdd(false)}
        >
          <form onSubmit={handleAdd} className="space-y-3">
            {table.columns.map((col) => {
              const optional = col.nullable || col.hasDefault;
              return (
                <label key={col.name} className="block text-sm text-slate-200">
                  <span className="flex items-center justify-between gap-2 font-mono text-xs">
                    <span>
                      {col.name} <span className="text-sky-300">({col.type})</span>
                      {!optional && <span className="ms-1 text-rose-300">*</span>}
                    </span>
                    {optional && (
                      <span className="text-[11px] text-slate-400">
                        {col.hasDefault ? labels.defaultHint : labels.nullableHint}
                      </span>
                    )}
                  </span>
                  {isBooleanType(col.type) ? (
                    <select
                      name={col.name}
                      required={!optional}
                      defaultValue=""
                      className="mt-1 w-full rounded-lg border border-cyber-border bg-cyber-card px-3 py-2 text-sm text-white"
                    >
                      <option value="">{labels.choose}</option>
                      <option value="true">{labels.yes}</option>
                      <option value="false">{labels.no}</option>
                    </select>
                  ) : isJsonType(col.type) ? (
                    <textarea
                      name={col.name}
                      dir="ltr"
                      rows={3}
                      required={!optional}
                      placeholder={optional ? "{}" : '{"key":"value"}'}
                      className="mt-1 w-full rounded-lg border border-cyber-border bg-cyber-card px-3 py-2 font-mono text-sm text-white"
                    />
                  ) : (
                    <input
                      name={col.name}
                      dir="ltr"
                      type={isNumericType(col.type) ? "number" : "text"}
                      step={isNumericType(col.type) ? "any" : undefined}
                      required={!optional}
                      className="mt-1 w-full rounded-lg border border-cyber-border bg-cyber-card px-3 py-2 text-sm text-white"
                    />
                  )}
                </label>
              );
            })}
            {publishedUrl && (
        <p className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 font-mono text-xs text-emerald-200" dir="ltr">
          REST API: {publishedUrl}
        </p>
      )}
      {mutationError && (
              <p role="alert" className="text-sm text-rose-200">
                {mutationError}
              </p>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="min-h-10 rounded-lg border border-cyber-border px-4 text-sm text-slate-200"
              >
                {labels.close}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-10 rounded-lg bg-sky-700 px-4 text-sm font-semibold text-white hover:bg-sky-600 disabled:opacity-50"
              >
                {saving ? labels.saving : labels.save}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

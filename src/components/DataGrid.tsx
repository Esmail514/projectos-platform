"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Check, Copy, Lock, Plus, RefreshCw, Trash2 } from "lucide-react";
import { DataTools } from "./DataTools";
import { Modal } from "@/components/Modal";
import { ShimmerTableRows } from "@/components/Shimmer";
import { type Language, translations } from "@/lib/i18n";
import type { Project, TableSchema, User } from "@/types";

interface Props {
  lang: Language;
  project: Project;
  table: TableSchema;
  currentUser?: User | null;
}

type Row = { id: string } & Record<string, unknown>;

const copy = {
  ar: {
    close: "إغلاق",
    readOnly: "قراءة فقط",
    refresh: "تحديث السجلات",
    loading: "جارٍ تحميل السجلات…",
    loadError: "تعذّر تحميل السجلات.",
    noRows: "لا توجد سجلات في هذا الجدول بعد.",
    createError: "تعذّر إضافة السجل.",
    deleteError: "تعذّر حذف السجل.",
    copyError: "تعذّر نسخ رابط واجهة البرمجة.",
    saving: "جارٍ الحفظ…",
    deleting: "جارٍ الحذف…",
    deleteTitle: "حذف السجل",
    deleteDescription: "سيُحذف هذا السجل من الجدول.",
    choose: "اختر قيمة",
    yes: "صحيح",
    no: "خطأ",
    invalidJson: "أدخل قيمة JSON صحيحة.",
    invalidDate: "أدخل تاريخًا ووقتًا صالحين.",
    previous: "السابق",
    next: "التالي",
    of: "من",
  },
  en: {
    close: "Close",
    readOnly: "Read only",
    refresh: "Refresh records",
    loading: "Loading records…",
    loadError: "Could not load records.",
    noRows: "This table has no records yet.",
    createError: "Could not add the record.",
    deleteError: "Could not delete the record.",
    copyError: "Could not copy the API endpoint.",
    saving: "Saving…",
    deleting: "Deleting…",
    deleteTitle: "Delete record",
    deleteDescription: "This record will be removed from the table.",
    choose: "Choose a value",
    yes: "True",
    no: "False",
    invalidJson: "Enter valid JSON.",
    invalidDate: "Enter a valid date and time.",
    previous: "Previous",
    next: "Next",
    of: "of",
  },
};

const PAGE_SIZE = 50;
const controlClass =
  "mt-1 w-full rounded-lg border border-cyber-border bg-cyber-card px-3 py-2.5 text-base text-white sm:text-sm";
const secondaryButtonClass =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-cyber-border bg-cyber-dark px-3 text-sm font-semibold text-slate-200 hover:border-sky-600 hover:text-white disabled:opacity-50";

function displayValue(value: unknown, lang: Language) {
  if (value == null) return "–";
  if (typeof value === "boolean") return value ? copy[lang].yes : copy[lang].no;
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

export function DataGrid({ lang, project, table, currentUser }: Props) {
  const t = translations[lang];
  const labels = copy[lang];
  const [page, setPage] = useState<{ offset: number; rows: Row[]; total: number } | null>(null);
  const [editing, setEditing] = useState<Row | null>(null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("createdAt");
  const [dir, setDir] = useState("desc");
  const [live, setLive] = useState(false);
  const ar = lang === "ar";
  function initial(c: TableSchema["columns"][number]) {
    const v = editing?.[c.name];
    if (v == null) return editing ? "" : (c.defaultValue ?? "");
    if (c.type === "datetime") {
      const d = new Date(String(v));
      if (!isNaN(d.getTime())) return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 23);
    }
    return c.type === "json" ? JSON.stringify(v) : String(v);
  }
  useEffect(() => {
    if (!live) return;
    const events = new EventSource("/api/v1/workspaces/" + project.id + "/events");
    events.onmessage = () => setRefresh((v) => v + 1);
    return () => events.close();
  }, [project.id, live]);
  const [offset, setOffset] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<number | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [mutationError, setMutationError] = useState<string | null>(null);
  const [copyStatus, setCopyStatus] = useState<"copied" | "error" | null>(null);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const canWrite = currentUser?.permissions?.write_records === true;
  const canDelete = currentUser?.permissions?.delete_records === true;
  const apiEndpoint = `/api/v1/projects/${encodeURIComponent(project.id)}/${encodeURIComponent(table.name)}`;
  const rows = page?.offset === offset ? page.rows : [];
  const total = page?.total ?? 0;
  const hasNextPage = offset + PAGE_SIZE < total;

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError(null);

    const load = async () => {
      try {
        const response = await fetch(
          `${apiEndpoint}?limit=${PAGE_SIZE}&offset=${offset}&q=${encodeURIComponent(query)}&sort=${encodeURIComponent(sort)}&dir=${dir}`,
          {
            signal: controller.signal,
          },
        );
        const result = await response.json();
        if (controller.signal.aborted) return;
        if (!response.ok || !result.success || !Array.isArray(result.data)) {
          setLoadError(response.status);
          return;
        }

        const total = typeof result.total === "number" ? result.total : result.data.length;
        if (offset > 0 && offset >= total) {
          setOffset(Math.max(0, Math.floor((total - 1) / PAGE_SIZE) * PAGE_SIZE));
          return;
        }
        setPage({ offset, rows: result.data, total });
      } catch {
        if (!controller.signal.aborted) setLoadError(0);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };

    const delay = setTimeout(load, query ? 220 : 0);
    return () => {
      clearTimeout(delay);
      controller.abort();
    };
  }, [apiEndpoint, offset, refresh, query, sort, dir]);

  useEffect(
    () => () => {
      if (copyTimer.current) clearTimeout(copyTimer.current);
    },
    [],
  );

  const requestRefresh = () => setRefresh((version) => version + 1);

  const handleCreateRow = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canWrite || saving) return;
    setMutationError(null);
    const form = event.currentTarget;
    const fields = new FormData(form);
    const payload: Record<string, unknown> = Object.create(null);

    const reportInvalidField = (field: string, name: string, message: string) => {
      setMutationError(`${name} · ${message}`);
      const control = form.elements.namedItem(field);
      if (control instanceof HTMLElement) control.focus();
    };

    for (const column of table.columns) {
      const raw = fields.get(column.name);
      if (typeof raw !== "string" || raw === "") {
        if (editing) payload[column.name] = null;
        continue;
      }
      switch (column.type) {
        case "boolean":
          payload[column.name] = raw === "true";
          break;
        case "number":
          payload[column.name] = Number(raw);
          break;
        case "datetime": {
          const date = new Date(raw);
          if (Number.isNaN(date.getTime())) {
            reportInvalidField(column.name, column.displayName || column.name, labels.invalidDate);
            return;
          }
          payload[column.name] = date.toISOString();
          break;
        }
        case "json":
          try {
            payload[column.name] = JSON.parse(raw);
          } catch {
            reportInvalidField(column.name, column.displayName || column.name, labels.invalidJson);
            return;
          }
          break;
        default:
          payload[column.name] = raw;
      }
    }

    setSaving(true);
    try {
      const response = await fetch(editing ? apiEndpoint + "?id=" + encodeURIComponent(editing.id) : apiEndpoint, {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json", ...(editing ? { "If-Match": String(editing.updatedAt) } : {}) },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        if (response.status === 401) setMutationError(t.loginRequired);
        else if (response.status === 403) setMutationError(t.permissionDenied);
        else setMutationError(response.status < 500 && result?.error ? result.error : labels.createError);
        return;
      }
      setShowAddModal(false);
      setOffset(0);
      requestRefresh();
    } catch {
      setMutationError(labels.createError);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteRow = async () => {
    if (!deleteId || !canDelete || saving) return;
    setSaving(true);
    setMutationError(null);
    try {
      const response = await fetch(`${apiEndpoint}?id=${encodeURIComponent(deleteId)}`, { method: "DELETE" });
      if (!response.ok) {
        setMutationError(
          response.status === 401 ? t.loginRequired : response.status === 403 ? t.permissionDenied : labels.deleteError,
        );
        return;
      }
      setDeleteId(null);
      requestRefresh();
    } catch {
      setMutationError(labels.deleteError);
    } finally {
      setSaving(false);
    }
  };

  const copyEndpoint = async () => {
    if (copyTimer.current) clearTimeout(copyTimer.current);
    try {
      await navigator.clipboard.writeText(new URL(apiEndpoint, window.location.origin).href);
      setCopyStatus("copied");
    } catch {
      setCopyStatus("error");
    }
    copyTimer.current = setTimeout(() => setCopyStatus(null), 2500);
  };

  const errorClass =
    "rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-200 [overflow-wrap:anywhere]";

  return (
    <section aria-label={table.displayName || table.name} className="min-w-0 space-y-4">
      <div className="rounded-xl border border-cyber-border bg-cyber-card/50 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-white [overflow-wrap:anywhere]" dir="auto">
              {table.displayName || table.name}
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              {t.recordsCount} <strong className="ps-1 text-slate-200">{page ? total : "–"}</strong>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={requestRefresh}
              aria-label={labels.refresh}
              title={labels.refresh}
              disabled={loading}
              className={`${secondaryButtonClass} min-w-11`}
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "motion-safe:animate-spin" : ""}`} aria-hidden="true" />
            </button>
            {canWrite ? (
              <button
                type="button"
                onClick={() => {
                  setEditing(null);
                  setMutationError(null);
                  setShowAddModal(true);
                }}
                className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-sky-700 px-4 text-sm font-semibold text-white hover:bg-sky-600"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                {t.addRow}
              </button>
            ) : (
              !canDelete && (
                <span className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-cyber-dark px-3 text-sm text-slate-300">
                  <Lock className="h-4 w-4 text-amber-300" aria-hidden="true" />
                  {labels.readOnly}
                </span>
              )
            )}
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-end justify-between gap-2 rounded-lg border border-cyber-border bg-cyber-darker p-3">
          <div className="min-w-0 max-w-full">
            <p className="text-xs font-medium text-slate-400">{t.apiEndpointURL}</p>
            <p className="mt-1 text-xs text-sky-200 [overflow-wrap:anywhere]">
              <code dir="ltr">{apiEndpoint}</code>
            </p>
          </div>
          <button type="button" onClick={copyEndpoint} className={secondaryButtonClass}>
            {copyStatus === "copied" ? (
              <Check className="h-4 w-4 text-emerald-300" aria-hidden="true" />
            ) : (
              <Copy className="h-4 w-4" aria-hidden="true" />
            )}
            {t.copy}
          </button>
          <span role="status" className={copyStatus === "error" ? "basis-full text-sm text-rose-200" : "sr-only"}>
            {copyStatus === "copied" ? t.copied : copyStatus === "error" ? labels.copyError : ""}
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          className="studio-input flex-1"
          type="search"
          aria-label={ar ? "بحث في السجلات" : "Search records"}
          placeholder={ar ? "بحث في السجلات" : "Search records"}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOffset(0);
          }}
        />
        <select
          className="studio-input"
          aria-label={ar ? "ترتيب" : "Sort"}
          value={sort}
          onChange={(e) => {
            setSort(e.target.value);
            setOffset(0);
          }}
        >
          {["createdAt", "updatedAt", ...table.columns.map((c) => c.name)].map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <button
          className="studio-button"
          onClick={() => {
            setDir(dir === "asc" ? "desc" : "asc");
            setOffset(0);
          }}
        >
          {dir === "asc" ? "↑ A–Z" : "↓ Z–A"}
        </button>
        <button className="studio-button" aria-pressed={live} onClick={() => setLive(!live)}>
          {live ? "● " : "○ "}
          {ar ? "متابعة التغييرات" : "Live updates"}
        </button>
        <DataTools ar={ar} table={table} endpoint={apiEndpoint} canWrite={canWrite} refresh={requestRefresh} />
      </div>
      {loadError !== null && (
        <p role="alert" className={errorClass}>
          {loadError === 401 ? t.loginRequired : loadError === 403 ? t.permissionDenied : labels.loadError}
        </p>
      )}
      <div
        role="region"
        aria-label={table.displayName || table.name}
        tabIndex={0}
        className="w-full overflow-x-auto rounded-xl border border-cyber-border bg-cyber-dark/70"
      >
        <table className="w-full text-start text-sm" aria-busy={loading}>
          <caption className="sr-only">{table.displayName || table.name}</caption>
          <thead className="border-b border-cyber-border bg-cyber-card/70 text-slate-300">
            <tr>
              <th scope="col" className="px-4 py-3 font-semibold">
                ID
              </th>
              {table.columns.map((column) => (
                <th key={column.id || column.name} scope="col" className="px-4 py-3 font-semibold">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span dir="auto">{column.displayName || column.name}</span>
                    <code className="text-xs font-normal text-slate-400" dir="ltr">
                      {column.type}
                    </code>
                  </div>
                </th>
              ))}
              {(canWrite || canDelete) && (
                <th scope="col" className="px-4 py-3 text-end font-semibold">
                  {t.actions}
                </th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-cyber-border/50 text-slate-200">
            {rows.length > 0 ? (
              rows.map((row) => (
                <tr key={row.id} className="hover:bg-cyber-card/40">
                  <th scope="row" className="px-4 py-3 text-start text-xs font-normal text-slate-300">
                    <code dir="ltr" title={row.id}>
                      {row.id.length > 12 ? `${row.id.slice(0, 8)}…` : row.id}
                    </code>
                  </th>
                  {table.columns.map((column) => (
                    <td key={column.id || column.name} className="min-w-24 max-w-72 px-4 py-3 [overflow-wrap:anywhere]">
                      <bdi>{displayValue(row[column.name], lang)}</bdi>
                    </td>
                  ))}
                  {(canWrite || canDelete) && (
                    <td className="px-4 py-1 text-end whitespace-nowrap">
                      {canWrite && (
                        <button
                          className="text-emerald-300 px-2 min-h-10"
                          onClick={() => {
                            setEditing(row);
                            setMutationError(null);
                            setShowAddModal(true);
                          }}
                        >
                          {t.edit}
                        </button>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          aria-label={`${labels.deleteTitle} ${row.id}`}
                          title={labels.deleteTitle}
                          onClick={() => {
                            setMutationError(null);
                            setDeleteId(row.id);
                          }}
                          className="inline-grid h-11 w-11 place-items-center rounded-lg text-slate-400 hover:bg-rose-500/10 hover:text-rose-300"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))
            ) : loading ? (
              <>
                <tr className="sr-only">
                  <td colSpan={table.columns.length + (canWrite || canDelete ? 2 : 1)}>
                    <span role="status">{labels.loading}</span>
                  </td>
                </tr>
                <ShimmerTableRows
                  asTableBody
                  columns={table.columns.length + (canWrite || canDelete ? 2 : 1)}
                  rows={5}
                />
              </>
            ) : (
              <tr>
                <td
                  colSpan={table.columns.length + (canWrite || canDelete ? 2 : 1)}
                  className="p-6 text-center text-slate-300"
                >
                  {loadError === null ? labels.noRows : "–"}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {(offset > 0 || hasNextPage) && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-300">
          <span>{rows.length > 0 ? `${offset + 1}–${offset + rows.length} ${labels.of} ${total}` : total}</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setOffset((value) => value - PAGE_SIZE)}
              disabled={offset === 0 || loading}
              className={secondaryButtonClass}
            >
              {labels.previous}
            </button>
            <button
              type="button"
              onClick={() => setOffset((value) => value + PAGE_SIZE)}
              disabled={!hasNextPage || loading}
              className={secondaryButtonClass}
            >
              {labels.next}
            </button>
          </div>
        </div>
      )}

      {showAddModal && canWrite && (
        <Modal
          title={editing ? t.edit : t.addRow}
          closeLabel={labels.close}
          onClose={() => {
            if (!saving) setShowAddModal(false);
          }}
        >
          <form onSubmit={handleCreateRow} className="space-y-4">
            <fieldset disabled={saving} className="min-w-0 space-y-4">
              {table.columns.map((column) => (
                <label key={column.id || column.name} className="block text-sm font-medium text-slate-200">
                  <bdi>{column.displayName || column.name}</bdi>
                  {column.isRequired && <span aria-hidden="true"> *</span>}
                  {column.type === "boolean" ? (
                    <select
                      name={column.name}
                      required={column.isRequired}
                      defaultValue={initial(column)}
                      className={controlClass}
                    >
                      <option value="">{labels.choose}</option>
                      <option value="true">{labels.yes}</option>
                      <option value="false">{labels.no}</option>
                    </select>
                  ) : column.type === "json" ? (
                    <textarea
                      name={column.name}
                      defaultValue={initial(column)}
                      rows={3}
                      dir="ltr"
                      spellCheck={false}
                      required={column.isRequired}
                      className={`${controlClass} font-mono`}
                    />
                  ) : (
                    <input
                      name={column.name}
                      defaultValue={initial(column)}
                      type={
                        column.type === "datetime" ? "datetime-local" : column.type === "number" ? "number" : "text"
                      }
                      step="any"
                      dir={column.type === "string" ? "auto" : "ltr"}
                      required={column.isRequired}
                      className={controlClass}
                    />
                  )}
                </label>
              ))}
            </fieldset>
            {mutationError && (
              <p role="alert" className={errorClass}>
                {mutationError}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2 border-t border-cyber-border pt-4">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                disabled={saving}
                className={secondaryButtonClass}
              >
                {t.cancel}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-11 rounded-lg bg-sky-700 px-4 text-sm font-semibold text-white hover:bg-sky-600 disabled:opacity-60"
              >
                {saving ? labels.saving : t.save}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {deleteId && canDelete && (
        <Modal
          title={labels.deleteTitle}
          closeLabel={labels.close}
          onClose={() => {
            if (!saving) setDeleteId(null);
          }}
          description={labels.deleteDescription}
        >
          <p className="text-sm text-slate-300 [overflow-wrap:anywhere]">
            <code dir="ltr">{deleteId}</code>
          </p>
          {mutationError && (
            <p role="alert" className={`mt-4 ${errorClass}`}>
              {mutationError}
            </p>
          )}
          <div className="mt-4 flex flex-wrap justify-end gap-2 border-t border-cyber-border pt-4">
            <button type="button" onClick={() => setDeleteId(null)} disabled={saving} className={secondaryButtonClass}>
              {t.cancel}
            </button>
            <button
              type="button"
              onClick={handleDeleteRow}
              disabled={saving}
              className="min-h-11 rounded-lg bg-rose-800 px-4 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
            >
              {saving ? labels.deleting : t.delete}
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}

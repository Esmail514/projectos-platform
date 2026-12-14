"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { Language } from "@/lib/i18n";
import type { Project, TableSchema } from "@/types";

const example =
  "CREATE TABLE products (\n  name TEXT NOT NULL,\n  price DECIMAL NOT NULL,\n  active BOOLEAN,\n  attributes JSON\n);";
type StatementResult =
  { changes: number } | { columns: string[]; rows: (string | number | null)[][]; truncated: boolean };

const labels = {
  ar: {
    title: "محرّر SQL",
    description: "أنشئ جداول المشروع أو اقرأ سجلاتها بأمر واحد في كل مرة.",
    syntax:
      "يدعم CREATE TABLE أنواع TEXT وINTEGER وDECIMAL وBOOLEAN وTIMESTAMP وJSON وخيار NOT NULL. يضيف النظام المعرّف والتواريخ تلقائيًا. للقراءة استخدم SELECT * FROM products LIMIT 50.",
    query: "أمر SQL",
    run: "تنفيذ الأمر",
    running: "جارٍ التنفيذ…",
    success: "تم إنشاء الجدول",
    open: "فتح الجدول",
    results: "نتائج الاستعلام",
    empty: "لا توجد سجلات في هذه الصفحة.",
    pages: "صفحات SQL",
    page: "صفحة",
    add: "صفحة جديدة",
    save: "حفظ الصفحة",
    remove: "حذف الصفحة",
    confirm: "هل تريد حذف صفحة SQL هذه؟",
    saved: "تم حفظ الصفحة.",
    native: "قاعدة SQLite للمشروع",
    catalog: "الجداول الافتراضية",
    nativeHelp:
      "نفّذ الاستعلامات والتعديلات والمعاملات على قاعدة SQLite المستقلة لهذا المشروع. الحد المعروض 100 صف لكل نتيجة، وما يصل إلى 20 أمرًا في التشغيل الواحد.",
    changed: "الصفوف المتأثرة",
    truncated: "تُعرض أول 100 نتيجة.",
    failedNative: "رفض محرك SQLite الأمر.",
    unsaved: "تغييرات غير محفوظة",
    loadPages: "جارٍ تحميل الصفحات…",
    pageError: "تعذّر تعديل الصفحات. أعد تحميل القسم وحاول مجددًا.",
    retry: "إعادة التحميل",
    errors: {
      syntax: "تحقّق من الصيغة والأنواع وحد النتائج. استخدم أسماء دون اقتباس وحدًا بين 1 و100.",
      duplicate: "اسم الجدول موجود بالفعل.",
      forbidden: "لا تملك صلاحية التنفيذ.",
      missing: "الجدول غير موجود في هذا المشروع.",
      unsupported: "يدعم المحرّر CREATE TABLE وSELECT * FROM فقط.",
      failed: "تعذّر تنفيذ الأمر. حاول مرة أخرى.",
    },
  },
  en: {
    title: "SQL editor",
    description: "Create project tables or read their records, one statement at a time.",
    syntax:
      "CREATE TABLE supports TEXT, INTEGER, DECIMAL, BOOLEAN, TIMESTAMP, JSON and NOT NULL. IDs and timestamps are automatic. To read records, use SELECT * FROM products LIMIT 50.",
    query: "SQL statement",
    run: "Run statement",
    running: "Running…",
    success: "Table created",
    open: "Open table",
    results: "Query results",
    empty: "There are no records on this page.",
    pages: "SQL pages",
    page: "Page",
    add: "New page",
    save: "Save page",
    remove: "Delete page",
    confirm: "Delete this SQL page?",
    saved: "Page saved.",
    native: "Project SQLite database",
    catalog: "Virtual tables",
    nativeHelp:
      "Run queries, mutations, and transactions against this project's independent SQLite database. Displays up to 100 rows per result and accepts up to 20 statements per run.",
    changed: "Affected rows",
    truncated: "Showing the first 100 results.",
    failedNative: "SQLite could not complete the command.",
    unsaved: "Unsaved changes",
    loadPages: "Loading pages…",
    pageError: "Could not update pages. Reload the section and try again.",
    retry: "Reload",
    errors: {
      syntax: "Check the syntax, types, and result limit. Use unquoted identifiers and a limit from 1 to 100.",
      duplicate: "A table with that name already exists.",
      forbidden: "You do not have permission to run this statement.",
      missing: "The table is missing from this project.",
      unsupported: "The editor supports CREATE TABLE and SELECT * FROM.",
      failed: "Could not run the statement. Try again.",
    },
  },
};

export function ProjectSqlEditor({
  lang,
  project,
  onTableCreated,
  canRunNative,
}: {
  lang: Language;
  project: Project;
  onTableCreated: (table: TableSchema) => void;
  canRunNative: boolean;
}) {
  const copy = labels[lang];
  const [pages, setPages] = useState<{ slot: number; query: string; engine?: "native" | "catalog" }[]>([]);
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [slot, setSlot] = useState(1);
  const [loadingPages, setLoadingPages] = useState(true);
  const [changingPage, setChangingPage] = useState(false);
  const [pageError, setPageError] = useState(false);
  const [reload, setReload] = useState(0);
  const [saved, setSaved] = useState(false);
  const [pending, setPending] = useState(false);
  const [created, setCreated] = useState<string | null>(null);
  const [rows, setRows] = useState<unknown[] | null>(null);
  const [error, setError] = useState<keyof typeof copy.errors | null>(null);
  const [engine, setEngine] = useState<"native" | "catalog">(() => (canRunNative ? "native" : "catalog"));
  const [statements, setStatements] = useState<StatementResult[] | null>(null);
  const [nativeError, setNativeError] = useState<string | null>(null);
  const pagesUrl = `/api/v1/projects/${encodeURIComponent(project.id)}/sql-pages`;
  const page = pages.find((item) => item.slot === slot);
  const query = drafts[slot] ?? page?.query ?? example;
  const pageBusy = loadingPages || changingPage || pending;

  useEffect(() => {
    const controller = new AbortController();
    fetch(pagesUrl, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("SQL pages request failed");
        const { pages: storedPages } = (await response.json()) as { pages: typeof pages };
        if (controller.signal.aborted) return;
        setPages(storedPages);
        if (storedPages.length) setEngine(canRunNative && storedPages[0].engine === "native" ? "native" : "catalog");
        setSlot((selected) =>
          storedPages.some((item) => item.slot === selected) ? selected : (storedPages[0]?.slot ?? 1),
        );
      })
      .catch(() => {
        if (!controller.signal.aborted) setPageError(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingPages(false);
      });
    return () => controller.abort();
  }, [pagesUrl, reload, canRunNative]);

  function selectPage(next: number) {
    setSlot(next);
    if (next !== slot)
      setEngine(canRunNative && pages.find((p) => p.slot === next)?.engine === "native" ? "native" : "catalog");
    setSaved(false);
    setCreated(null);
    setRows(null);
    setError(null);
    setStatements(null);
    setNativeError(null);
  }

  async function changePage(action: "add" | "save" | "delete") {
    if (pageBusy) return;
    if (action === "delete" && (!page || !window.confirm(copy.confirm))) return;
    const target =
      action === "add"
        ? Array.from({ length: 100 }, (_, index) => index + 1).find(
            (index) => !pages.some((item) => item.slot === index),
          )
        : slot;
    if (target === undefined) return;
    const nextPage = { slot: target, engine, query: action === "add" ? "" : query };
    const removing = action === "delete";
    setChangingPage(true);
    setSaved(false);
    setPageError(false);
    try {
      const response = await fetch(removing ? `${pagesUrl}?slot=${target}` : pagesUrl, {
        method: removing ? "DELETE" : action === "save" && page ? "PUT" : "POST",
        headers: removing ? undefined : { "Content-Type": "application/json" },
        body: removing ? undefined : JSON.stringify(nextPage),
      });
      if (!response.ok) throw new Error("SQL page update failed");
      const remaining = pages.filter((item) => item.slot !== target);
      setPages(removing ? remaining : [...remaining, nextPage].sort((a, b) => a.slot - b.slot));
      setDrafts(({ [target]: _cleared, ...rest }) => rest);
      if (removing || action === "add") selectPage(removing ? (remaining[0]?.slot ?? 1) : target);
      else setSaved(true);
    } catch {
      setPageError(true);
    } finally {
      setChangingPage(false);
    }
  }

  async function execute(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pageBusy || !query.trim()) return;
    setPending(true);
    setError(null);
    setCreated(null);
    setRows(null);
    setStatements(null);
    setNativeError(null);
    try {
      const native = engine === "native" && canRunNative;
      const route = native ? "native-sql" : "sql";
      const response = await fetch(`/api/v1/projects/${encodeURIComponent(project.id)}/${route}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sql: query }),
      });
      const result = await response.json();
      if (!response.ok) {
        if (native && typeof result.error === "string") {
          setNativeError(result.error);
          return;
        }
        const errors: Record<number, keyof typeof copy.errors> = {
          400: "syntax",
          403: "forbidden",
          404: "missing",
          409: "duplicate",
          503: "unsupported",
        };
        setError(errors[response.status] ?? "failed");
        return;
      }
      if (native) {
        setStatements(result.results);
      } else if (Array.isArray(result.data)) {
        setRows(result.data);
      } else {
        onTableCreated(result.table);
        setCreated(result.table.name);
      }
    } catch {
      setError("failed");
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="mx-auto max-w-5xl space-y-5">
      <header>
        <p className="mb-2 text-sm text-slate-300">
          <bdi>{project.name}</bdi>
        </p>
        <h1 className="text-2xl font-bold text-white">{copy.title}</h1>
        {!canRunNative && <p className="mt-2 text-sm text-slate-300">{copy.description}</p>}
      </header>
      {canRunNative && (
        <div className="flex flex-wrap gap-2">
          {(["native", "catalog"] as const).map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => {
                setEngine(type);
                selectPage(slot);
              }}
              disabled={pageBusy}
              aria-pressed={engine === type}
              className={`min-h-11 rounded-lg border px-3 text-sm ${engine === type ? "border-violet-400/55 bg-violet-400/15 text-violet-100" : "border-cyber-border text-slate-200"}`}
            >
              {copy[type]}
            </button>
          ))}
        </div>
      )}
      <div className="space-y-3 rounded-xl border border-cyber-border bg-cyber-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold text-white">
            {copy.pages} <span className="ms-1 text-sm font-normal text-slate-300">{pages.length} / 100</span>
          </h2>
          <button
            type="button"
            disabled={pageBusy || pages.length >= 100}
            onClick={() => void changePage("add")}
            className="min-h-11 rounded-lg border border-cyber-border px-3 text-sm hover:bg-cyber-dark disabled:opacity-60"
          >
            {copy.add}
          </button>
        </div>
        {loadingPages && (
          <p role="status" className="text-sm text-slate-300">
            {copy.loadPages}
          </p>
        )}
        {pageError && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <p role="alert" className="text-rose-200">
              {copy.pageError}
            </p>
            <button
              type="button"
              disabled={pageBusy}
              onClick={() => {
                setLoadingPages(true);
                setPageError(false);
                setReload((n) => n + 1);
              }}
              className="min-h-11 underline"
            >
              {copy.retry}
            </button>
          </div>
        )}
        {pages.length > 0 && (
          <nav aria-label={copy.pages} className="flex gap-2 overflow-x-auto pb-1">
            {pages.map((item) => (
              <button
                key={item.slot}
                type="button"
                disabled={pageBusy}
                aria-pressed={slot === item.slot}
                onClick={() => selectPage(item.slot)}
                className={`min-h-11 shrink-0 rounded-lg border px-3 text-sm ${slot === item.slot ? "border-sky-400/40 bg-sky-400/10 text-sky-200" : "border-cyber-border text-slate-200"}`}
              >
                {copy.page} {item.slot}
                {drafts[item.slot] !== undefined && drafts[item.slot] !== item.query ? " •" : ""}
              </button>
            ))}
          </nav>
        )}
      </div>
      <form
        onSubmit={execute}
        aria-busy={pending}
        className="space-y-4 rounded-xl border border-cyber-border bg-cyber-card p-4 sm:p-6"
      >
        <label htmlFor="project-sql-command" className="block text-sm font-medium">
          {copy.query}
        </label>
        <textarea
          id="project-sql-command"
          dir="ltr"
          spellCheck={false}
          rows={12}
          required
          maxLength={12_000}
          aria-describedby="project-sql-help"
          value={query}
          readOnly={pageBusy}
          onChange={(event) => {
            setDrafts({ ...drafts, [slot]: event.target.value });
            setSaved(false);
          }}
          className="block w-full resize-y rounded-lg border border-cyber-border bg-cyber-darker p-4 text-left font-mono text-sm leading-6 text-sky-100"
        />
        <p id="project-sql-help" className="text-sm text-slate-300">
          {engine === "native" && canRunNative ? copy.nativeHelp : copy.syntax}
        </p>
        {error && (
          <p role="alert" className="text-sm text-rose-200">
            {copy.errors[error]}
          </p>
        )}
        {nativeError && (
          <p role="alert" className="text-sm text-rose-200">
            {copy.failedNative} <bdi dir="ltr">{nativeError}</bdi>
          </p>
        )}
        {created && (
          <p role="status" className="text-sm text-emerald-200">
            {copy.success} <bdi>{created}</bdi> ·{" "}
            <a href="#tables" className="underline">
              {copy.open}
            </a>
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="submit"
            disabled={pageBusy || !query.trim()}
            className="min-h-11 rounded-lg bg-sky-700 px-4 text-sm font-semibold text-white hover:bg-sky-600 disabled:opacity-60"
          >
            {pending ? copy.running : copy.run}
          </button>
          <button
            type="button"
            disabled={pageBusy || query === page?.query}
            onClick={() => void changePage("save")}
            className="min-h-11 rounded-lg border border-cyber-border px-3 text-sm hover:bg-cyber-dark disabled:opacity-60"
          >
            {copy.save}
          </button>
          {page && (
            <button
              type="button"
              disabled={pageBusy}
              onClick={() => void changePage("delete")}
              className="min-h-11 rounded-lg px-3 text-sm text-rose-200 hover:bg-rose-500/10 disabled:opacity-60"
            >
              {copy.remove}
            </button>
          )}
          {saved ? (
            <span role="status" className="text-sm text-emerald-200">
              {copy.saved}
            </span>
          ) : (
            drafts[slot] !== undefined &&
            drafts[slot] !== page?.query && <span className="text-sm text-amber-200">{copy.unsaved}</span>
          )}
        </div>
      </form>
      {statements && (
        <section
          className="min-w-0 space-y-4 rounded-xl border border-cyber-border bg-cyber-card p-4"
          aria-live="polite"
        >
          <h2 className="font-semibold text-white">{copy.results}</h2>
          {statements.map((item, index) => (
            <div key={index} className="min-w-0 space-y-2">
              {"changes" in item ? (
                <p className="rounded-lg bg-cyber-dark px-3 py-2 text-sm text-slate-300">
                  {copy.changed} · {item.changes}
                </p>
              ) : (
                <>
                  <div
                    dir="ltr"
                    role="region"
                    aria-label={copy.results}
                    tabIndex={0}
                    className="max-h-96 overflow-auto rounded-lg border border-cyber-border"
                  >
                    <table className="w-full text-left font-mono text-xs">
                      <thead className="bg-cyber-dark">
                        <tr>
                          {item.columns.map((column, i) => (
                            <th key={i} scope="col" className="px-3 py-2 font-semibold text-violet-100">
                              {column}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-cyber-border">
                        {item.rows.map((cells, row) => (
                          <tr key={row}>
                            {cells.map((value, cell) => (
                              <td key={cell} className="max-w-xs break-all px-3 py-2 text-slate-200">
                                {value === null ? "NULL" : value}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {!item.rows.length && <p className="text-sm text-slate-300">{copy.empty}</p>}
                  {item.truncated && <p className="text-sm text-slate-300">{copy.truncated}</p>}
                </>
              )}
            </div>
          ))}
        </section>
      )}
      {rows && (
        <section className="space-y-3 rounded-xl border border-cyber-border bg-cyber-card p-4" aria-live="polite">
          <h2 className="font-semibold text-white">
            {copy.results} · {rows.length}
          </h2>
          {rows.length ? (
            <pre
              dir="ltr"
              tabIndex={0}
              className="max-h-96 overflow-auto rounded-lg bg-cyber-darker p-4 text-left text-sm"
            >
              {JSON.stringify(rows, null, 2)}
            </pre>
          ) : (
            <p className="text-sm text-slate-300">{copy.empty}</p>
          )}
        </section>
      )}
    </section>
  );
}

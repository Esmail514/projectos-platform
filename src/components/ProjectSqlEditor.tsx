"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ShimmerBlock, ShimmerCardGrid, ShimmerStatus, ShimmerTableRows } from "@/components/Shimmer";
import type { Language } from "@/lib/i18n";
import type { NativeTableInfo, Project } from "@/types";

const example =
  "CREATE TABLE products (\n  name TEXT NOT NULL,\n  price DECIMAL NOT NULL,\n  active BOOLEAN,\n  attributes JSON\n);";
type StatementResult =
  | { changes: number; command?: string; statement?: string }
  | { columns: string[]; rows: unknown[][]; truncated: boolean };
const ROW_COMMANDS = new Set(["INSERT", "UPDATE", "DELETE", "MERGE", "COPY"]);

const labels = {
  ar: {
    title: "محرّر SQL",
    description: "نفّذ استعلامات SQL على مخطط PostgreSQL المستقل لهذا المشروع.",
    query: "أمر SQL",
    run: "تنفيذ الأمر",
    running: "جارٍ التنفيذ…",
    results: "نتائج الاستعلام",
    empty: "لا توجد سجلات في هذه الصفحة.",
    pages: "صفحات SQL",
    page: "صفحة",
    add: "صفحة جديدة",
    save: "حفظ الصفحة",
    remove: "حذف الصفحة",
    confirm: "هل تريد حذف صفحة SQL هذه؟",
    saved: "تم حفظ الصفحة.",
    permission: "يتطلب تنفيذ SQL على PostgreSQL صلاحيات تنفيذ SQL وإدارة المخطط والكتابة والحذف.",
    nativeHelp:
      "نفّذ الاستعلامات والتعديلات على مخطط PostgreSQL المستقل لهذا المشروع. يُنفّذ كل تشغيل كوحدة واحدة، والحد المعروض 100 صف لكل نتيجة، وما يصل إلى 20 أمرًا في التشغيل الواحد.",
    changed: "الصفوف المتأثرة",
    executed: "تم التنفيذ",
    tablesTitle: "جداول PostgreSQL الحالية",
    noTables: "لا توجد جداول بعد. أنشئ جدولًا عبر المحرّر أعلاه ليظهر هنا وفي تبويب الجداول.",
    openTables: "فتح في الجداول",
    rowsLabel: "صف",
    previewAction: "عرض البيانات",
    truncated: "تُعرض أول 100 نتيجة.",
    failedNative: "رفض محرك PostgreSQL الأمر.",
    unsaved: "تغييرات غير محفوظة",
    loadPages: "جارٍ تحميل الصفحات…",
    pageError: "تعذّر تعديل الصفحات. أعد تحميل القسم وحاول مجددًا.",
    retry: "إعادة التحميل",
    errors: {
      syntax: "تحقّق من الصيغة والأنواع وحد النتائج. استخدم أسماء دون اقتباس وحدًا بين 1 و100.",
      duplicate: "اسم الجدول موجود بالفعل.",
      forbidden: "لا تملك صلاحية التنفيذ.",
      missing: "الجدول غير موجود في هذا المشروع.",
      unsupported: "قاعدة PostgreSQL للمشروع غير متاحة.",
      failed: "تعذّر تنفيذ الأمر. حاول مرة أخرى.",
    },
  },
  en: {
    title: "SQL editor",
    description: "Run SQL queries against this project's independent PostgreSQL schema.",
    query: "SQL statement",
    run: "Run statement",
    running: "Running…",
    results: "Query results",
    empty: "There are no records on this page.",
    pages: "SQL pages",
    page: "Page",
    add: "New page",
    save: "Save page",
    remove: "Delete page",
    confirm: "Delete this SQL page?",
    saved: "Page saved.",
    permission: "PostgreSQL execution requires SQL, schema, write and delete permissions.",
    nativeHelp:
      "Run queries and mutations against this project's independent PostgreSQL schema. Each run is committed atomically. Displays up to 100 rows per result and accepts up to 20 statements per run.",
    changed: "Affected rows",
    executed: "Executed",
    tablesTitle: "Current PostgreSQL tables",
    noTables: "No tables yet. Create a table above to see it here and in the Tables tab.",
    openTables: "Open in Tables",
    rowsLabel: "rows",
    previewAction: "Preview rows",
    truncated: "Showing the first 100 results.",
    failedNative: "PostgreSQL could not complete the command.",
    unsaved: "Unsaved changes",
    loadPages: "Loading pages…",
    pageError: "Could not update pages. Reload the section and try again.",
    retry: "Reload",
    errors: {
      syntax: "Check the syntax, types, and result limit. Use unquoted identifiers and a limit from 1 to 100.",
      duplicate: "A table with that name already exists.",
      forbidden: "You do not have permission to run this statement.",
      missing: "The table is missing from this project.",
      unsupported: "The project PostgreSQL database is unavailable.",
      failed: "Could not run the statement. Try again.",
    },
  },
};

function displayValue(value: unknown) {
  if (value === null) return "NULL";
  if (typeof value === "object") {
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }
  return String(value);
}

export function ProjectSqlEditor({
  lang,
  project,
  canRunNative,
}: {
  lang: Language;
  project: Project;
  canRunNative: boolean;
}) {
  const copy = labels[lang];
  const [pages, setPages] = useState<{ slot: number; query: string }[]>([]);
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [slot, setSlot] = useState(1);
  const [loadingPages, setLoadingPages] = useState(true);
  const [changingPage, setChangingPage] = useState(false);
  const [pageError, setPageError] = useState(false);
  const [reload, setReload] = useState(0);
  const [saved, setSaved] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<keyof typeof copy.errors | null>(null);
  const [statements, setStatements] = useState<StatementResult[] | null>(null);
  const [nativeError, setNativeError] = useState<string | null>(null);
  const [nativeTables, setNativeTables] = useState<NativeTableInfo[]>([]);
  const [loadingTables, setLoadingTables] = useState(true);
  const pagesUrl = `/api/v1/projects/${encodeURIComponent(project.id)}/sql-pages`;
  const tablesUrl = `/api/v1/projects/${encodeURIComponent(project.id)}/native-tables`;
  const page = pages.find((item) => item.slot === slot);
  const query = drafts[slot] ?? page?.query ?? example;
  const pageBusy = loadingPages || changingPage || pending;

  const loadNativeTables = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetch(tablesUrl, { signal });
      if (!response.ok) return;
      const data = (await response.json()) as { tables?: NativeTableInfo[] };
      if (!signal?.aborted && Array.isArray(data.tables)) {
        setNativeTables(data.tables);
      }
    } catch {
      // Optional table preview
    } finally {
      if (!signal?.aborted) setLoadingTables(false);
    }
  }, [tablesUrl]);

  useEffect(() => {
    const controller = new AbortController();
    void loadNativeTables(controller.signal);
    return () => controller.abort();
  }, [loadNativeTables]);

  useEffect(() => {
    const controller = new AbortController();
    fetch(pagesUrl, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("SQL pages request failed");
        const { pages: storedPages } = (await response.json()) as {
          pages: { slot: number; query: string }[];
        };
        if (controller.signal.aborted) return;
        setPages(storedPages);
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
  }, [pagesUrl, reload]);

  function selectPage(next: number) {
    setSlot(next);
    setSaved(false);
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
    const nextPage = { slot: target, query: action === "add" ? "" : query };
    const removing = action === "delete";
    setChangingPage(true);
    setSaved(false);
    setPageError(false);
    try {
      const response = await fetch(removing ? `${pagesUrl}?slot=${target}` : pagesUrl, {
        method: removing ? "DELETE" : action === "save" && page ? "PUT" : "POST",
        headers: removing ? undefined : { "Content-Type": "application/json" },
        body: removing ? undefined : JSON.stringify({ ...nextPage, engine: "native" }),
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

  async function runSqlText(sqlText: string) {
    if (pageBusy || !canRunNative || !sqlText.trim()) return;
    setPending(true);
    setError(null);
    setStatements(null);
    setNativeError(null);
    try {
      const response = await fetch(
        `/api/v1/projects/${encodeURIComponent(project.id)}/native-sql`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sql: sqlText }),
        },
      );
      const result = (await response.json().catch(() => null)) as {
        error?: unknown;
        results?: unknown;
      } | null;
      if (!response.ok) {
        if (result && typeof result.error === "string") {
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
      if (Array.isArray(result?.results)) {
        setStatements(result.results as StatementResult[]);
        void loadNativeTables();
      } else {
        setError("failed");
      }
    } catch {
      setError("failed");
    } finally {
      setPending(false);
    }
  }

  function execute(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void runSqlText(query);
  }

  return (
    <section className="mx-auto max-w-5xl space-y-5">
      <header>
        <p className="mb-2 text-sm text-slate-300">
          <bdi>{project.name}</bdi>
        </p>
        <h1 className="text-2xl font-bold text-white">{copy.title}</h1>
        <p className="mt-2 text-sm text-slate-300">{copy.description}</p>
      </header>
      {!canRunNative && (
        <p
          role="alert"
          className="rounded-lg border border-amber-400/35 bg-amber-400/10 p-3 text-sm text-amber-100"
        >
          {copy.permission}
        </p>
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
          <ShimmerStatus label={copy.loadPages} className="flex gap-2">
            <ShimmerBlock className="h-10 w-24 rounded-lg" />
            <ShimmerBlock className="h-10 w-24 rounded-lg" />
            <ShimmerBlock className="h-10 w-24 rounded-lg" />
          </ShimmerStatus>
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
          {copy.nativeHelp}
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
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="submit"
            disabled={pageBusy || !canRunNative || !query.trim()}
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
      {pending && (
        <ShimmerStatus
          label={copy.running}
          className="space-y-3 rounded-xl border border-cyber-border bg-cyber-card p-4"
        >
          <ShimmerBlock className="h-5 w-36" />
          <ShimmerTableRows columns={4} rows={3} />
        </ShimmerStatus>
      )}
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
                  {!item.command || ROW_COMMANDS.has(item.command) ? (
                    <>
                      {copy.changed} · {item.changes}
                    </>
                  ) : (
                    <>
                      <span className="font-semibold text-emerald-300">{copy.executed}</span> ·{" "}
                      <code dir="ltr" className="font-mono text-xs text-slate-200">
                        {item.statement || item.command}
                      </code>
                    </>
                  )}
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
                                {displayValue(value)}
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
      <section className="space-y-3 rounded-xl border border-cyber-border bg-cyber-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold text-white">
            {copy.tablesTitle}{" "}
            <span className="ms-1 text-sm font-normal text-slate-300">{nativeTables.length}</span>
          </h2>
          <a
            href="#tables"
            className="inline-flex min-h-9 items-center rounded-lg border border-cyber-border px-3 text-xs font-medium text-sky-300 hover:bg-cyber-dark"
          >
            {copy.openTables}
          </a>
        </div>
        {loadingTables ? (
          <ShimmerCardGrid count={2} label={copy.loadPages} />
        ) : nativeTables.length === 0 ? (
          <p className="rounded-lg border border-dashed border-cyber-border p-3 text-sm text-slate-400">
            {copy.noTables}
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {nativeTables.map((table) => (
              <div
                key={table.name}
                className="flex flex-col justify-between gap-2 rounded-lg border border-cyber-border bg-cyber-dark p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <code dir="ltr" className="font-mono text-sm font-semibold text-emerald-300">
                    {table.name}
                  </code>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-400">
                      {table.rowCount} {copy.rowsLabel}
                    </span>
                    <button
                      type="button"
                      disabled={pageBusy || !canRunNative}
                      onClick={() => {
                        const previewSql = `SELECT * FROM "${table.name.replaceAll('"', '""')}" LIMIT 50;`;
                        setDrafts({ ...drafts, [slot]: previewSql });
                        void runSqlText(previewSql);
                      }}
                      className="rounded border border-cyber-border px-2 py-1 text-xs text-slate-200 hover:bg-cyber-card disabled:opacity-50"
                    >
                      {copy.previewAction}
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5" dir="ltr">
                  {table.columns.map((col) => (
                    <span
                      key={col.name}
                      className="rounded bg-cyber-card px-2 py-0.5 font-mono text-[11px] text-slate-300"
                    >
                      {col.name}: <span className="text-sky-300">{col.type}</span>
                      {col.isPrimary ? " · PK" : ""}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </section>
  );
}

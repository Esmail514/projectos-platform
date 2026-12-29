"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { BarChart3, Clock, Download, Sparkles } from "lucide-react";
import { Modal } from "@/components/Modal";
import { ShimmerBlock, ShimmerCardGrid, ShimmerStatus, ShimmerTableRows } from "@/components/Shimmer";
import { useToast } from "@/components/ToastProvider";
import type { WidgetChartType } from "@/lib/analytics-widgets";
import type { Language } from "@/lib/i18n";
import type { NativeTableInfo, Project } from "@/types";

const SQL_KEYWORDS = new Set([
  "SELECT", "FROM", "WHERE", "INSERT", "INTO", "VALUES", "UPDATE", "SET", "DELETE",
  "CREATE", "TABLE", "ALTER", "DROP", "ADD", "COLUMN", "INDEX", "PRIMARY", "KEY",
  "FOREIGN", "REFERENCES", "NOT", "NULL", "DEFAULT", "UNIQUE", "CHECK", "CONSTRAINT",
  "JOIN", "LEFT", "RIGHT", "INNER", "OUTER", "ON", "AS", "AND", "OR", "IN", "IS",
  "LIKE", "ILIKE", "BETWEEN", "ORDER", "BY", "GROUP", "HAVING", "LIMIT", "OFFSET",
  "ASC", "DESC", "DISTINCT", "COUNT", "SUM", "AVG", "MIN", "MAX", "CASE", "WHEN",
  "THEN", "ELSE", "END", "WITH", "UNION", "ALL", "RETURNING", "IF", "EXISTS",
  "TEXT", "INTEGER", "INT", "BIGINT", "DECIMAL", "NUMERIC", "BOOLEAN", "JSON", "JSONB",
  "TIMESTAMP", "TIMESTAMPTZ", "UUID", "SERIAL", "TRUE", "FALSE",
]);

function highlightSqlTokens(code: string) {
  const parts: { text: string; cls: string }[] = [];
  const regex = /(--[^\n]*|\/\*[\s\S]*?\*\/|'(?:''|[^'])*'|"(?:""|[^"])*"|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(code)) !== null) {
    if (match.index > lastIndex) {
      parts.push({ text: code.slice(lastIndex, match.index), cls: "text-slate-300" });
    }
    const token = match[0];
    let cls = "text-sky-100";
    if (token.startsWith("--") || token.startsWith("/*")) cls = "text-zinc-500 italic";
    else if (token.startsWith("'")) cls = "text-amber-300";
    else if (token.startsWith('"')) cls = "text-emerald-300";
    else if (/^\d/.test(token)) cls = "text-violet-300";
    else if (SQL_KEYWORDS.has(token.toUpperCase())) cls = "text-sky-400 font-semibold";
    parts.push({ text: token, cls });
    lastIndex = match.index + token.length;
  }
  if (lastIndex < code.length) {
    parts.push({ text: code.slice(lastIndex), cls: "text-slate-300" });
  }
  return parts;
}

function downloadResultCsv(columns: string[], rows: unknown[][]) {
  const cell = (v: unknown) => {
    const s = v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
    const safe = /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
    return `"${safe.replaceAll('"', '""')}"`;
  };
  const csv = [columns.map(cell).join(","), ...rows.map((r) => r.map(cell).join(","))].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "sql-result.csv";
  a.click();
  URL.revokeObjectURL(url);
}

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
      "نفّذ الاستعلامات والتعديلات على مخطط PostgreSQL المستقل لهذا المشروع. يُنفّذ كل تشغيل كوحدة واحدة، والحد المعروض 100 صف لكل نتيجة، وما يصل إلى 15 أمرًا في التشغيل الواحد.",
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
      "Run queries and mutations against this project's independent PostgreSQL schema. Each run is committed atomically. Displays up to 100 rows per result and accepts up to 15 statements per run.",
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
  const ar = lang === "ar";
  const { notify } = useToast();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const highlightRef = useRef<HTMLPreElement>(null);
  const [pages, setPages] = useState<{ slot: number; query: string }[]>([]);
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [slot, setSlot] = useState(1);
  const [loadingPages, setLoadingPages] = useState(true);
  const [changingPage, setChangingPage] = useState(false);
  const [pageError, setPageError] = useState(false);
  const [reload, setReload] = useState(0);
  const [saved, setSaved] = useState(false);
  const [pending, setPending] = useState(false);
  const [lastDurationMs, setLastDurationMs] = useState<number | null>(null);
  const [showWidgetModal, setShowWidgetModal] = useState(false);
  const [savingWidget, setSavingWidget] = useState(false);
  const [widgetChartType, setWidgetChartType] = useState<WidgetChartType>("bar");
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
  const highlighted = useMemo(() => highlightSqlTokens(query), [query]);

  const insertTokenAtCursor = (token: string) => {
    const el = textareaRef.current;
    if (!el) {
      setDrafts((prev) => ({ ...prev, [slot]: query + " " + token }));
      return;
    }
    const start = el.selectionStart ?? query.length;
    const end = el.selectionEnd ?? query.length;
    const next = query.slice(0, start) + token + query.slice(end);
    setDrafts((prev) => ({ ...prev, [slot]: next }));
    setSaved(false);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + token.length, start + token.length);
    });
  };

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
    const started = performance.now();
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
      setLastDurationMs(Math.round(performance.now() - started));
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

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      void runSqlText(query);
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
          <h2 className="flex items-center gap-2 font-semibold text-white">
            <span>{copy.pages}</span>
            <span dir="ltr" className="text-sm font-normal tabular-nums text-slate-400">
              {pages.length} / 100
            </span>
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
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="project-sql-command" className="block text-sm font-medium">
            {copy.query}
          </label>
          <span className="inline-flex items-center gap-1.5 text-xs text-slate-400">
            <kbd className="rounded border border-cyber-border bg-cyber-darker px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
              Ctrl+Enter
            </kbd>
            {ar ? "للتنفيذ الفوري" : "to run"}
          </span>
        </div>

        {/* Schema autocomplete chips */}
        {nativeTables.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]" dir="ltr">
            <span className="inline-flex items-center gap-1 text-slate-400">
              <Sparkles className="size-3 text-emerald-400" aria-hidden="true" />
              {ar ? "إدراج سريع:" : "Insert:"}
            </span>
            {nativeTables.slice(0, 8).map((tbl) => (
              <button
                key={tbl.name}
                type="button"
                onClick={() => insertTokenAtCursor(`"${tbl.name}"`)}
                className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-emerald-300 hover:bg-emerald-500/20"
              >
                {tbl.name}
              </button>
            ))}
          </div>
        )}

        {/* Syntax-highlighted SQL editor */}
        <div className="relative overflow-hidden rounded-lg border border-cyber-border bg-cyber-darker font-mono text-sm leading-6 focus-within:border-emerald-500/60 focus-within:ring-2 focus-within:ring-emerald-400/25" dir="ltr">
          <pre
            ref={highlightRef}
            aria-hidden="true"
            className="pointer-events-none m-0 h-72 overflow-y-scroll whitespace-pre-wrap break-words p-4 text-left [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {highlighted.map((part, idx) => (
              <span key={idx} className={part.cls}>
                {part.text}
              </span>
            ))}
            {"\n"}
          </pre>
          <textarea
            ref={textareaRef}
            id="project-sql-command"
            dir="ltr"
            spellCheck={false}
            required
            maxLength={12_000}
            aria-describedby="project-sql-help"
            value={query}
            readOnly={pageBusy}
            onKeyDown={handleKeyDown}
            onScroll={(e) => {
              if (highlightRef.current) {
                highlightRef.current.scrollTop = e.currentTarget.scrollTop;
                highlightRef.current.scrollLeft = e.currentTarget.scrollLeft;
              }
            }}
            onChange={(event) => {
              setDrafts({ ...drafts, [slot]: event.target.value });
              setSaved(false);
            }}
            className="absolute inset-0 h-72 w-full resize-none overflow-y-scroll bg-transparent p-4 text-left text-transparent caret-emerald-400 outline-none selection:bg-sky-500/30"
          />
        </div>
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
            className="min-h-11 rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-emerald-500 disabled:opacity-60"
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
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <h2 className="font-semibold text-white">{copy.results}</h2>
              {lastDurationMs !== null && (
                <span className="inline-flex items-center gap-1 rounded-full bg-cyber-dark px-2.5 py-0.5 font-mono text-[11px] text-emerald-300" dir="ltr">
                  <Clock className="size-3" aria-hidden="true" />
                  {lastDurationMs} ms
                </span>
              )}
            </div>
            {/^\s*(?:--[^\n]*\n|\s)*(?:SELECT|WITH)\b/i.test(query) && (
              <button
                type="button"
                onClick={() => setShowWidgetModal(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-200 hover:bg-emerald-500/20"
              >
                <BarChart3 className="size-3.5" aria-hidden="true" />
                {ar ? "حفظ كـ Widget في اللوحة" : "Save as Dashboard Widget"}
              </button>
            )}
          </div>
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
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                    <span>
                      {item.rows.length} {copy.rowsLabel}
                    </span>
                    {item.rows.length > 0 && (
                      <button
                        type="button"
                        onClick={() => downloadResultCsv(item.columns, item.rows)}
                        className="inline-flex items-center gap-1 rounded border border-cyber-border bg-cyber-dark px-2 py-1 text-[11px] text-slate-200 hover:border-emerald-500/50"
                      >
                        <Download className="size-3 text-emerald-400" aria-hidden="true" />
                        CSV
                      </button>
                    )}
                  </div>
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
      {showWidgetModal && (
        <Modal
          title={ar ? "حفظ الاستعلام كـ Widget في لوحة البيانات" : "Save SQL as Dashboard Widget"}
          closeLabel={ar ? "إغلاق" : "Close"}
          onClose={() => !savingWidget && setShowWidgetModal(false)}
          className="max-w-md"
        >
          <form
            className="space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              setSavingWidget(true);
              const fd = new FormData(e.currentTarget);
              try {
                const res = await fetch(`/api/v1/projects/${encodeURIComponent(project.id)}/analytics`, {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    action: "save-widget",
                    title: String(fd.get("title") ?? "").trim(),
                    chartType: widgetChartType,
                    source: "postgresql",
                    sql: query.trim().replace(/;+\s*$/, ""),
                  }),
                });
                const out = (await res.json().catch(() => null)) as { error?: string } | null;
                if (!res.ok) throw new Error(out?.error ?? "Failed");
                setShowWidgetModal(false);
                notify(ar ? "تم حفظ الـ Widget! افتح تبويب «لوحة البيانات → لوحتي المخصّصة»." : "Saved! Open Dashboards → Custom Widgets.");
              } catch (err) {
                notify(err instanceof Error ? err.message : "Failed", "error");
              } finally {
                setSavingWidget(false);
              }
            }}
          >
            <label className="block text-xs text-slate-300">
              {ar ? "عنوان الـ Widget" : "Widget Title"}
              <input name="title" required maxLength={120} className="studio-input mt-1 w-full" />
            </label>
            <label className="block text-xs text-slate-300">
              {ar ? "نوع الرسم" : "Chart Type"}
              <select
                value={widgetChartType}
                onChange={(e) => setWidgetChartType(e.target.value as WidgetChartType)}
                className="studio-input mt-1 w-full"
              >
                <option value="bar">Bar Chart</option>
                <option value="kpi">KPI Card</option>
                <option value="line">Line Sparkline</option>
                <option value="donut">Donut Chart</option>
                <option value="table">Compact Table</option>
              </select>
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowWidgetModal(false)} className="studio-button">
                {ar ? "إلغاء" : "Cancel"}
              </button>
              <button
                type="submit"
                disabled={savingWidget}
                className="min-h-10 rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
              >
                {savingWidget ? (ar ? "جارٍ الحفظ…" : "Saving…") : ar ? "حفظ" : "Save"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  );
}

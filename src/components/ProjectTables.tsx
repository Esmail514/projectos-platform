"use client";

import { useCallback, useEffect, useState } from "react";
import { Database, Plus, Search, SquareTerminal } from "lucide-react";
import { DataGrid } from "@/components/DataGrid";
import { NativeTableGrid } from "@/components/NativeTableGrid";
import { ShimmerBlock, ShimmerStatus, ShimmerTableRows } from "@/components/Shimmer";
import { translations, type Language } from "@/lib/i18n";
import type { NativeTableInfo, Project, TableSchema, User } from "@/types";

export function ProjectTables({
  lang,
  project,
  selected,
  selectTable,
  user,
  createTable,
}: {
  lang: Language;
  project: Project;
  selected?: TableSchema;
  selectTable: (id: string) => void;
  user: User;
  createTable?: () => void;
}) {
  const t = translations[lang];
  const ar = lang === "ar";
  const [search, setSearch] = useState("");
  const [nativeTables, setNativeTables] = useState<NativeTableInfo[]>([]);
  const [loadingNative, setLoadingNative] = useState(true);
  const [selectedNative, setSelectedNative] = useState<string | null>(null);
  const [mode, setMode] = useState<"catalog" | "native">("catalog");

  const searchLabel = ar ? "البحث في جداول المشروع" : "Search project tables";
  const tables = project.tables ?? [];
  const term = search.trim().toLowerCase();
  const visibleCatalog = tables.filter((table) =>
    (table.name + " " + (table.displayName ?? "")).toLowerCase().includes(term),
  );
  const visibleNative = nativeTables.filter((table) => table.name.toLowerCase().includes(term));

  const loadNative = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const res = await fetch(`/api/v1/projects/${encodeURIComponent(project.id)}/native-tables`, { signal });
        if (!res.ok) return;
        const data = (await res.json()) as { tables?: NativeTableInfo[] };
        if (!signal?.aborted && Array.isArray(data.tables)) {
          setNativeTables(data.tables);
        }
      } catch {
        // Optional native table listing
      } finally {
        if (!signal?.aborted) setLoadingNative(false);
      }
    },
    [project.id],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadNative(controller.signal);
    return () => controller.abort();
  }, [loadNative]);

  const activeNative =
    nativeTables.find((item) => item.name === selectedNative) ?? nativeTables[0];
  const showingNative =
    (mode === "native" && activeNative) || (!tables.length && activeNative);

  return (
    <section aria-labelledby="project-tables-heading" className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="project-tables-heading" className="text-lg font-semibold text-white">
          {t.tables}
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href="#sql"
            className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-cyber-border bg-cyber-dark px-3 text-sm font-medium text-slate-200 hover:bg-cyber-card"
          >
            <SquareTerminal className="size-4 text-emerald-400" aria-hidden="true" />
            {ar ? "محرّر SQL" : "SQL Editor"}
          </a>
          {createTable && (
            <button
              type="button"
              onClick={createTable}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-sky-700 px-3 text-sm font-semibold text-white hover:bg-sky-600"
            >
              <Plus className="size-4" aria-hidden="true" />
              {t.addTable}
            </button>
          )}
        </div>
      </div>

      {tables.length > 0 || nativeTables.length > 0 ? (
        <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(13rem,1fr)_minmax(0,3fr)]">
          <div className="min-w-0 space-y-3 rounded-xl border border-cyber-border bg-cyber-card/60 p-3">
            <label className="relative block">
              <span className="sr-only">{searchLabel}</span>
              <Search className="absolute start-3 top-3.5 size-4 text-slate-400" aria-hidden="true" />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={searchLabel}
                className="min-h-11 w-full rounded-lg border border-cyber-border bg-cyber-dark py-2 pe-3 ps-9 text-sm text-white"
              />
            </label>

            {nativeTables.length > 0 && (
              <div className="space-y-1.5">
                <p className="px-1 text-[11px] font-semibold uppercase tracking-wide text-emerald-300">
                  {ar ? "جداول PostgreSQL" : "PostgreSQL Tables"} ({nativeTables.length})
                </p>
                <div
                  role="group"
                  aria-label={ar ? "جداول PostgreSQL" : "PostgreSQL Tables"}
                  className="flex gap-1.5 overflow-x-auto xl:max-h-72 xl:flex-col xl:overflow-y-auto"
                >
                  {visibleNative.map((table) => {
                    const isActive = Boolean(showingNative && activeNative?.name === table.name);
                    return (
                      <button
                        type="button"
                        key={`pg:${table.name}`}
                        aria-pressed={isActive}
                        onClick={() => {
                          setSelectedNative(table.name);
                          setMode("native");
                        }}
                        className={`flex min-h-11 max-w-full shrink-0 items-center justify-between gap-2 rounded-lg border px-3 text-start text-sm ${
                          isActive
                            ? "border-emerald-400/40 bg-emerald-400/10 text-emerald-200"
                            : "border-transparent text-slate-200 hover:bg-cyber-dark"
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <Database className="size-4 shrink-0 text-emerald-400" aria-hidden="true" />
                          <bdi className="truncate font-mono text-xs">{table.name}</bdi>
                        </span>
                        <span className="shrink-0 text-[11px] text-slate-400">{table.rowCount}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {tables.length > 0 && (
              <div className="space-y-1.5">
                <p className="px-1 text-[11px] font-semibold uppercase tracking-wide text-sky-300">
                  {ar ? "الجداول الافتراضية" : "Catalog Tables"} ({tables.length})
                </p>
                <div
                  role="group"
                  aria-label={t.tables}
                  className="flex gap-1.5 overflow-x-auto xl:max-h-72 xl:flex-col xl:overflow-y-auto"
                >
                  {visibleCatalog.map((table) => {
                    const isActive = !showingNative && table.id === selected?.id;
                    return (
                      <button
                        type="button"
                        key={table.id}
                        aria-pressed={isActive}
                        onClick={() => {
                          setMode("catalog");
                          selectTable(table.id);
                        }}
                        className={`flex min-h-11 max-w-full shrink-0 items-center gap-2 rounded-lg border px-3 text-start text-sm ${
                          isActive
                            ? "border-sky-400/40 bg-sky-400/10 text-sky-200"
                            : "border-transparent text-slate-200 hover:bg-cyber-dark"
                        }`}
                      >
                        <Database className="size-4 shrink-0" aria-hidden="true" />
                        <bdi className="truncate">{table.displayName || table.name}</bdi>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {!visibleCatalog.length && !visibleNative.length && (
              <p className="p-2 text-sm text-slate-300">
                {ar ? "لا توجد جداول مطابقة." : "No matching tables."}
              </p>
            )}
          </div>

          {showingNative && activeNative ? (
            <NativeTableGrid
              key={activeNative.name}
              lang={lang}
              project={project}
              table={activeNative}
              currentUser={user}
              onMutated={() => void loadNative()}
            />
          ) : (
            selected && <DataGrid key={selected.id} lang={lang} project={project} table={selected} currentUser={user} />
          )}
        </div>
      ) : loadingNative ? (
        <ShimmerStatus
          label={ar ? "جارٍ تحميل الجداول…" : "Loading tables…"}
          className="grid min-w-0 gap-4 xl:grid-cols-[minmax(13rem,1fr)_minmax(0,3fr)]"
        >
          <div className="space-y-2 rounded-xl border border-cyber-border bg-cyber-card/60 p-3">
            <ShimmerBlock className="h-10 w-full rounded-lg" />
            <ShimmerBlock className="h-9 w-full rounded-lg" />
            <ShimmerBlock className="h-9 w-full rounded-lg" />
            <ShimmerBlock className="h-9 w-full rounded-lg" />
          </div>
          <div className="rounded-xl border border-cyber-border bg-cyber-card/60 p-4">
            <ShimmerTableRows columns={4} rows={5} />
          </div>
        </ShimmerStatus>
      ) : (
        <p className="rounded-xl border border-dashed border-cyber-border p-6 text-center text-slate-300">
          {t.noTablesFound}
        </p>
      )}
    </section>
  );
}

"use client";

import { useState } from "react";
import { Database, Plus, Search } from "lucide-react";
import { DataGrid } from "@/components/DataGrid";
import { translations, type Language } from "@/lib/i18n";
import type { Project, TableSchema, User } from "@/types";

export function ProjectTables({ lang, project, selected, selectTable, user, createTable }: {
  lang: Language; project: Project; selected?: TableSchema;
  selectTable: (id: string) => void; user: User; createTable?: () => void;
}) {
  const t = translations[lang];
  const [search, setSearch] = useState("");
  const searchLabel = lang === "ar" ? "البحث في جداول المشروع" : "Search project tables";
  const tables = project.tables ?? [];
  const visible = tables.filter((table) => (table.name + " " + (table.displayName ?? "")).toLowerCase().includes(search.trim().toLowerCase()));

  return (
    <section aria-labelledby="project-tables-heading" className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="project-tables-heading" className="text-lg font-semibold text-white">{t.tables}</h2>
        {createTable && <button type="button" onClick={createTable} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-sky-700 px-3 text-sm font-semibold text-white hover:bg-sky-600">
          <Plus className="size-4" aria-hidden="true" />{t.addTable}
        </button>}
      </div>
      {tables.length ? (
        <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(12rem,1fr)_minmax(0,3fr)]">
          <div className="min-w-0 rounded-xl border border-cyber-border bg-cyber-card/60 p-3">
            <label className="relative block">
              <span className="sr-only">{searchLabel}</span>
              <Search className="absolute start-3 top-3.5 size-4 text-slate-400" aria-hidden="true" />
              <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={searchLabel}
                className="min-h-11 w-full rounded-lg border border-cyber-border bg-cyber-dark py-2 pe-3 ps-9 text-sm text-white" />
            </label>
            <div role="group" aria-label={t.tables} className="mt-3 flex gap-2 overflow-x-auto xl:max-h-96 xl:flex-col xl:overflow-y-auto">
              {visible.map((table) => (
                <button type="button" key={table.id} aria-pressed={table.id === selected?.id} onClick={() => selectTable(table.id)}
                  className={`flex min-h-11 max-w-full shrink-0 items-center gap-2 rounded-lg border px-3 text-start text-sm ${table.id === selected?.id ? "border-sky-400/40 bg-sky-400/10 text-sky-200" : "border-transparent text-slate-200 hover:bg-cyber-dark"}`}>
                  <Database className="size-4 shrink-0" aria-hidden="true" /><bdi className="truncate">{table.displayName || table.name}</bdi>
                </button>
              ))}
              {!visible.length && <p className="p-2 text-sm text-slate-300">{lang === "ar" ? "لا توجد جداول مطابقة." : "No matching tables."}</p>}
            </div>
          </div>
          {selected && <DataGrid key={selected.id} lang={lang} project={project} table={selected} currentUser={user} />}
        </div>
      ) : <p className="rounded-xl border border-dashed border-cyber-border p-6 text-center text-slate-300">{t.noTablesFound}</p>}
    </section>
  );
}

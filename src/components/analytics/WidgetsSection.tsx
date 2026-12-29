"use client";

import { memo, useCallback, useEffect, useState, type FormEvent } from "react";
import { BarChart3, Plus, RotateCw, Trash2 } from "lucide-react";
import { Modal } from "@/components/Modal";
import { ShimmerCardGrid, ShimmerStatus } from "@/components/Shimmer";
import { useToast } from "@/components/ToastProvider";
import { DonutChart, Sparkline } from "@/components/analytics/Charts";
import type {
  CustomWidgetWithResult,
  WidgetAggregation,
  WidgetChartType,
  WidgetSourceType,
} from "@/lib/analytics-widgets";
import type { Project } from "@/types";

const fmt = (n: number) => n.toLocaleString("en-US");

const WidgetCard = memo(function WidgetCard({
  item,
  ar,
  canEdit,
  refreshing,
  onRefresh,
  onDelete,
}: {
  item: CustomWidgetWithResult;
  ar: boolean;
  canEdit: boolean;
  refreshing: boolean;
  onRefresh: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  const { config, result } = item;
  const items = result.items ?? [];
  const maxVal = Math.max(1, ...items.map((i) => i.value));

  return (
    <div className="flex min-w-0 flex-col justify-between rounded-xl border border-cyber-border bg-cyber-dark p-4">
      <div className="mb-3 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h4 className="truncate text-sm font-semibold text-white" dir="auto">
            {config.title}
          </h4>
          <p className="mt-0.5 truncate font-mono text-[10px] text-slate-400" dir="ltr">
            {config.source === "postgresql" ? "PostgreSQL SQL" : `table: ${config.tableName}`} · {result.durationMs}ms
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => onRefresh(config.id)}
            disabled={refreshing}
            title={ar ? "تحديث هذا الـ Widget فقط" : "Refresh this widget only"}
            aria-label={ar ? "تحديث" : "Refresh"}
            className="grid size-7 place-items-center rounded-md text-slate-400 hover:bg-cyber-card hover:text-white disabled:opacity-50"
          >
            <RotateCw className={`size-3.5 ${refreshing ? "animate-spin" : ""}`} aria-hidden="true" />
          </button>
          {canEdit && (
            <button
              type="button"
              onClick={() => onDelete(config.id)}
              title={ar ? "حذف" : "Delete"}
              aria-label={ar ? "حذف" : "Delete"}
              className="grid size-7 place-items-center rounded-md text-slate-400 hover:bg-rose-500/10 hover:text-rose-300"
            >
              <Trash2 className="size-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {!result.ok ? (
        <p role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs text-rose-200">
          {result.error || (ar ? "تعذّر تشغيل الاستعلام." : "Query failed.")}
        </p>
      ) : config.chartType === "kpi" ? (
        <div className="py-3">
          <p className="text-3xl font-bold tabular-nums text-emerald-300">{fmt(result.kpiValue ?? 0)}</p>
          {result.kpiLabel && (
            <p className="mt-1 font-mono text-xs text-slate-400" dir="ltr">
              {result.kpiLabel}
            </p>
          )}
          {config.description && <p className="mt-2 text-xs text-slate-400">{config.description}</p>}
        </div>
      ) : config.chartType === "line" ? (
        <div className="space-y-2">
          <div className="flex items-baseline justify-between">
            <span className="text-xl font-bold tabular-nums text-white">{fmt(result.kpiValue ?? 0)}</span>
            <span className="text-[11px] text-slate-400">{items.length} {ar ? "نقطة" : "pts"}</span>
          </div>
          <Sparkline values={items.map((i) => i.value)} height={84} color="#3ECF8E" />
          {items.length > 0 && (
            <div className="flex justify-between font-mono text-[10px] text-slate-400" dir="ltr">
              <span>{items[0].label}</span>
              <span>{items[items.length - 1].label}</span>
            </div>
          )}
        </div>
      ) : config.chartType === "donut" ? (
        <DonutChart
          title=""
          embedded
          items={items.map((i) => ({ label: i.label, count: i.value }))}
          ar={ar}
        />
      ) : config.chartType === "bar" ? (
        !items.length ? (
          <p className="py-4 text-xs text-slate-400">{ar ? "لا توجد نتائج." : "No results."}</p>
        ) : (
          <ul className="space-y-2">
            {items.slice(0, 8).map((row) => (
              <li key={row.label} className="space-y-1 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-mono text-slate-200" dir="ltr">
                    {row.label}
                  </span>
                  <strong className="shrink-0 tabular-nums text-white">{fmt(row.value)}</strong>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                  <div
                    className="h-full rounded-full bg-sky-400"
                    style={{ width: `${Math.max(3, (row.value / maxVal) * 100)}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        )
      ) : (
        <div className="max-h-56 overflow-auto rounded-lg border border-cyber-border" dir="ltr">
          <table className="w-full text-left font-mono text-[11px]">
            <thead className="bg-cyber-darker text-slate-400">
              <tr>
                {(result.columns ?? []).map((col) => (
                  <th key={col} className="whitespace-nowrap px-2.5 py-1.5 font-semibold">
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-cyber-border/50">
              {(result.rows ?? []).slice(0, 15).map((r, idx) => (
                <tr key={idx}>
                  {r.map((cell, cIdx) => (
                    <td key={cIdx} className="max-w-44 truncate px-2.5 py-1.5 text-slate-200">
                      {cell == null ? "—" : typeof cell === "object" ? JSON.stringify(cell) : String(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
});

export function WidgetsSection({
  project,
  ar,
  canEdit,
}: {
  project: Project;
  ar: boolean;
  canEdit: boolean;
}) {
  const { notify } = useToast();
  const [widgets, setWidgets] = useState<CustomWidgetWithResult[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshingId, setRefreshingId] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const tables = project.tables ?? [];
  const [source, setSource] = useState<WidgetSourceType>(tables.length ? "catalog" : "postgresql");
  const [chartType, setChartType] = useState<WidgetChartType>("bar");
  const [tableName, setTableName] = useState(tables[0]?.name ?? "");
  const [aggregation, setAggregation] = useState<WidgetAggregation>("count");
  const [valueColumn, setValueColumn] = useState("");
  const [groupByColumn, setGroupByColumn] = useState("__day__");
  const [sql, setSql] = useState("SELECT 'Total' AS label, count(*) AS value FROM pg_tables WHERE schemaname = current_schema()");

  const selectedTable = tables.find((t) => t.name === tableName) ?? tables[0];
  const numericCols = (selectedTable?.columns ?? []).filter((c) => c.type === "number");

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/v1/projects/${encodeURIComponent(project.id)}/analytics?section=widgets`, {
        cache: "no-store",
      });
      const out = (await res.json().catch(() => null)) as { data?: { widgets?: CustomWidgetWithResult[] } } | null;
      if (res.ok && Array.isArray(out?.data?.widgets)) {
        setWidgets(out.data.widgets);
      } else {
        setWidgets([]);
      }
    } catch {
      setWidgets([]);
    } finally {
      setLoading(false);
    }
  }, [project.id]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const refreshOne = useCallback(
    async (id: string) => {
      setRefreshingId(id);
      try {
        const res = await fetch(
          `/api/v1/projects/${encodeURIComponent(project.id)}/analytics?section=widgets&widgetId=${encodeURIComponent(id)}`,
          { cache: "no-store" },
        );
        const out = (await res.json().catch(() => null)) as { data?: { widgets?: CustomWidgetWithResult[] } } | null;
        const updated = out?.data?.widgets?.[0];
        if (res.ok && updated) {
          setWidgets((prev) => (prev ?? []).map((w) => (w.config.id === id ? updated : w)));
        }
      } finally {
        setRefreshingId(null);
      }
    },
    [project.id],
  );

  const handleDelete = useCallback(
    async (id: string) => {
      if (!window.confirm(ar ? "حذف هذا الـ Widget من اللوحة؟" : "Delete this custom widget?")) return;
      const res = await fetch(`/api/v1/projects/${encodeURIComponent(project.id)}/analytics`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete-widget", id }),
      });
      if (res.ok) {
        setWidgets((prev) => (prev ?? []).filter((w) => w.config.id !== id));
        notify(ar ? "تم حذف الـ Widget." : "Widget deleted.");
      }
    },
    [project.id, ar, notify],
  );

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setFormError(null);
    const form = new FormData(event.currentTarget);
    const title = String(form.get("title") ?? "").trim();
    const description = String(form.get("description") ?? "").trim();
    try {
      const res = await fetch(`/api/v1/projects/${encodeURIComponent(project.id)}/analytics`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save-widget",
          title,
          description: description || undefined,
          chartType,
          source,
          ...(source === "catalog"
            ? {
                tableName: selectedTable?.name ?? tableName,
                aggregation,
                valueColumn: aggregation === "count" ? undefined : valueColumn || numericCols[0]?.name,
                groupByColumn: chartType === "kpi" || chartType === "table" ? undefined : groupByColumn || undefined,
              }
            : { sql }),
        }),
      });
      const out = (await res.json().catch(() => null)) as { widget?: CustomWidgetWithResult; error?: string } | null;
      if (!res.ok || !out?.widget) throw new Error(out?.error ?? "Could not save widget");
      setWidgets((prev) => [out.widget!, ...(prev ?? [])]);
      setShowCreate(false);
      notify(ar ? "تمت إضافة الـ Widget إلى لوحة البيانات." : "Custom widget added to dashboard.");
    } catch (e) {
      setFormError(e instanceof Error ? e.message : "Failed");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-white">
            <BarChart3 className="size-4 text-emerald-400" aria-hidden="true" />
            {ar ? "اللوحة المخصّصة (Custom Widgets)" : "Custom Dashboard Widgets"}
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            {ar
              ? "ابنِ رسوماً بيانية ومؤشرات مباشرة من أي جدول في المشروع أو من استعلام PostgreSQL."
              : "Build live charts and KPIs from any catalog table or read-only PostgreSQL query."}
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={() => {
              setFormError(null);
              if (!tableName && tables[0]) setTableName(tables[0].name);
              setShowCreate(true);
            }}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-500"
          >
            <Plus className="size-3.5" aria-hidden="true" />
            {ar ? "إضافة Widget" : "New Widget"}
          </button>
        )}
      </div>

      {loading && widgets === null ? (
        <ShimmerStatus label={ar ? "جارٍ تحميل الـ Widgets…" : "Loading widgets…"}>
          <ShimmerCardGrid count={2} />
        </ShimmerStatus>
      ) : !widgets?.length ? (
        <div className="rounded-xl border border-dashed border-cyber-border bg-cyber-dark/60 p-8 text-center">
          <p className="text-sm text-slate-300">
            {ar
              ? "لم تُضف أي Widgets مخصّصة بعد. يمكنك إنشاء مؤشر أو رسم بياني لأي جدول خلال ثوانٍ."
              : "No custom widgets yet. Create a KPI, bar, line, donut, or SQL table widget in seconds."}
          </p>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {widgets.map((item) => (
            <WidgetCard
              key={item.config.id}
              item={item}
              ar={ar}
              canEdit={canEdit}
              refreshing={refreshingId === item.config.id}
              onRefresh={(id) => void refreshOne(id)}
              onDelete={(id) => void handleDelete(id)}
            />
          ))}
        </div>
      )}

      {showCreate && (
        <Modal
          title={ar ? "إنشاء Widget مخصّص جديد" : "Create Custom Widget"}
          closeLabel={ar ? "إغلاق" : "Close"}
          onClose={() => !saving && setShowCreate(false)}
          className="max-w-xl"
        >
          <form onSubmit={handleSave} className="space-y-4">
            <label className="block text-xs text-slate-300">
              {ar ? "عنوان الـ Widget" : "Widget Title"}
              <input name="title" required maxLength={120} placeholder={ar ? "مثال: الطلبات اليومية" : "e.g. Daily Orders"} className="studio-input mt-1 w-full" />
            </label>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs text-slate-300">
                {ar ? "نوع العرض" : "Chart Type"}
                <select
                  value={chartType}
                  onChange={(e) => setChartType(e.target.value as WidgetChartType)}
                  className="studio-input mt-1 w-full"
                >
                  <option value="kpi">{ar ? "بطاقة رقمية (KPI)" : "KPI Card"}</option>
                  <option value="bar">{ar ? "أعمدة (Bar Chart)" : "Bar Chart"}</option>
                  <option value="line">{ar ? "منحنى زمني (Line / Sparkline)" : "Line Trend"}</option>
                  <option value="donut">{ar ? "دائري (Donut Chart)" : "Donut Chart"}</option>
                  <option value="table">{ar ? "جدول مضغوط (Table)" : "Compact Table"}</option>
                </select>
              </label>

              <label className="block text-xs text-slate-300">
                {ar ? "مصدر البيانات" : "Data Source"}
                <select
                  value={source}
                  onChange={(e) => setSource(e.target.value as WidgetSourceType)}
                  className="studio-input mt-1 w-full"
                >
                  {tables.length > 0 && <option value="catalog">{ar ? "جداول المشروع (Catalog)" : "Catalog Table"}</option>}
                  <option value="postgresql">{ar ? "استعلام PostgreSQL SQL" : "PostgreSQL SELECT SQL"}</option>
                </select>
              </label>
            </div>

            {source === "catalog" && tables.length > 0 ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-xs text-slate-300">
                  {ar ? "الجدول" : "Table"}
                  <select
                    value={selectedTable?.name ?? ""}
                    onChange={(e) => setTableName(e.target.value)}
                    className="studio-input mt-1 w-full"
                  >
                    {tables.map((t) => (
                      <option key={t.id} value={t.name}>
                        {t.displayName || t.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block text-xs text-slate-300">
                  {ar ? "العملية الحسابية" : "Aggregation"}
                  <select
                    value={aggregation}
                    onChange={(e) => setAggregation(e.target.value as WidgetAggregation)}
                    className="studio-input mt-1 w-full"
                  >
                    <option value="count">COUNT (*)</option>
                    {numericCols.length > 0 && <option value="sum">SUM</option>}
                    {numericCols.length > 0 && <option value="avg">AVG</option>}
                  </select>
                </label>

                {aggregation !== "count" && numericCols.length > 0 && (
                  <label className="block text-xs text-slate-300">
                    {ar ? "العمود الرقمي" : "Numeric Column"}
                    <select
                      value={valueColumn || numericCols[0]?.name || ""}
                      onChange={(e) => setValueColumn(e.target.value)}
                      className="studio-input mt-1 w-full"
                    >
                      {numericCols.map((c) => (
                        <option key={c.name} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                {chartType !== "kpi" && chartType !== "table" && (
                  <label className="block text-xs text-slate-300">
                    {ar ? "تجميع حسب" : "Group By"}
                    <select
                      value={groupByColumn}
                      onChange={(e) => setGroupByColumn(e.target.value)}
                      className="studio-input mt-1 w-full"
                    >
                      <option value="__day__">{ar ? "اليوم (تاريخ الإنشاء)" : "Day (createdAt)"}</option>
                      {(selectedTable?.columns ?? []).map((c) => (
                        <option key={c.name} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
            ) : (
              <label className="block text-xs text-slate-300">
                {ar ? "استعلام SELECT (أول عمود للتسمية، الثاني للقيمة)" : "Read-only SELECT SQL (col 1 = label, col 2 = value)"}
                <textarea
                  value={sql}
                  onChange={(e) => setSql(e.target.value)}
                  rows={5}
                  dir="ltr"
                  spellCheck={false}
                  required
                  className="studio-input mt-1 w-full font-mono text-xs"
                />
              </label>
            )}

            <label className="block text-xs text-slate-300">
              {ar ? "وصف مختصر (اختياري)" : "Description (optional)"}
              <input name="description" maxLength={240} className="studio-input mt-1 w-full" />
            </label>

            {formError && (
              <p role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs text-rose-200">
                {formError}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowCreate(false)} className="studio-button">
                {ar ? "إلغاء" : "Cancel"}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex min-h-10 items-center rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
              >
                {saving ? (ar ? "جارٍ الحفظ…" : "Saving…") : ar ? "حفظ وتشغيل" : "Save & Run"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

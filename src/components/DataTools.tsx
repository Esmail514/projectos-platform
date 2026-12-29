"use client";
import { useState } from "react";
import type { TableSchema } from "@/types";
import { Modal } from "./Modal";
export function DataTools({
  table,
  endpoint,
  ar,
  canWrite,
  refresh,
}: {
  table: TableSchema;
  endpoint: string;
  ar: boolean;
  canWrite: boolean;
  refresh: () => void;
}) {
  const [rows, setRows] = useState<unknown[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [format, setFormat] = useState("csv");
  async function run(task: () => Promise<void>) {
    setError("");
    setBusy(true);
    try {
      await task();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setBusy(false);
    }
  }
  async function upload(data: unknown[], preview: boolean) {
    const res = await fetch(endpoint + "?preview=" + preview, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    const out = await res.json();
    if (!res.ok) throw Error(out.error);
    if (preview) setRows(data);
    else {
      setRows([]);
      refresh();
    }
  }
  async function download() {
    const firstRes = await fetch(endpoint + "?limit=100&offset=0");
    const first = await firstRes.json();
    if (!firstRes.ok || !Array.isArray(first.data) || !first.data.length) {
      throw Error(first.error ?? (ar ? "لا توجد سجلات" : "No records"));
    }
    const total = Number(first.total ?? first.data.length);
    if (total > 50000) throw Error("50,000 rows maximum");
    const data: Record<string, unknown>[] = [...first.data];
    const offsets: number[] = [];
    for (let next = data.length; next < total; next += 100) offsets.push(next);
    // Fetch remaining pages in small parallel batches of 4 for fast export.
    for (let i = 0; i < offsets.length; i += 4) {
      const batch = offsets.slice(i, i + 4);
      const pages = await Promise.all(
        batch.map(async (off) => {
          const res = await fetch(endpoint + "?limit=100&offset=" + off);
          const out = await res.json();
          if (!res.ok || !Array.isArray(out.data)) throw Error(out.error ?? "Export failed");
          return out.data as Record<string, unknown>[];
        }),
      );
      for (const pageRows of pages) data.push(...pageRows);
    }
    await (await import("@/lib/sheets")).exportSheet(table.name, data, format);
  }
  return (
    <div className="flex flex-wrap gap-2 items-center text-sm">
      <select className="studio-input" aria-label="Format" value={format} onChange={(e) => setFormat(e.target.value)}>
        {["csv", "xlsx", "json"].map((f) => (
          <option key={f}>{f}</option>
        ))}
      </select>
      <button className="studio-button" disabled={busy} onClick={() => run(download)}>
        {ar ? "تصدير الجدول" : "Export table"}
      </button>
      {canWrite && (
        <label className="studio-button cursor-pointer focus-within:ring">
          {ar ? "استيراد ملف" : "Import file"}
          <input
            type="file"
            className="sr-only"
            accept=".xlsx,.json,.csv"
            disabled={busy}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file)
                void run(async () => upload(await (await import("@/lib/sheets")).readSheet(file, table.columns), true));
            }}
          />
        </label>
      )}
      {busy && <span role="status">…</span>}
      {error && !rows.length && (
        <p role="alert" className="text-rose-300">
          {error}
        </p>
      )}
      {rows.length > 0 && (
        <Modal
          title={(ar ? "معاينة الاستيراد" : "Import preview") + " · " + rows.length}
          closeLabel={ar ? "إغلاق" : "Close"}
          onClose={() => setRows([])}
        >
          <pre dir="ltr" className="overflow-auto max-h-80 my-4 text-xs">
            {JSON.stringify(rows.slice(0, 5), null, 2)}
          </pre>
          {error && <p role="alert">{error}</p>}
          <button disabled={busy} className="studio-button" onClick={() => run(() => upload(rows, false))}>
            {ar ? "حفظ كل السجلات" : "Import all rows"}
          </button>
        </Modal>
      )}
    </div>
  );
}

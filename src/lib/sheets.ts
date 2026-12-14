import type { ColumnSchema } from "@/types";
import Papa from "papaparse";

type Row = Record<string, unknown>;
export async function readSheet(file: File, columns?: ColumnSchema[]): Promise<Row[]> {
  if (file.size > 5 * 1024 * 1024) throw Error("5 MB maximum");
  let rows: Row[];
  if (/\.json$/i.test(file.name)) rows = JSON.parse(await file.text());
  else if (/\.xlsx$/i.test(file.name)) {
    const { Workbook } = (await import("exceljs")).default;
    const book = new Workbook();
    await book.xlsx.load(await file.arrayBuffer());
    const sheet = book.worksheets[0];
    if (!sheet || sheet.rowCount > 1001 || sheet.columnCount > 100) throw Error("Invalid worksheet size");
    const keys = (sheet.getRow(1).values as unknown[]).slice(1).map(String);
    rows = [];
    sheet.eachRow((row, index) => {
      if (index > 1) rows.push(Object.fromEntries(keys.map((k, i) => [k, row.getCell(i + 1).text])));
    });
  } else {
    const result = Papa.parse<Row>(await file.text(), {
      header: true,
      skipEmptyLines: "greedy",
      transformHeader: (s) => s.trim(),
    });
    if (result.errors.length) throw Error(result.errors[0].message);
    rows = result.data;
  }
  if (!Array.isArray(rows) || !rows.length || rows.length > 1000) throw Error("1–1000 rows");
  if (!columns) return rows;
  return rows.map((row) =>
    Object.fromEntries(
      Object.entries(row)
        .filter(([k, v]) => !["id", "createdAt", "updatedAt"].includes(k) && v !== "")
        .map(([key, v]) => {
          const type = columns.find((c) => c.name === key)?.type;
          if (typeof v === "string") {
            if (type === "number" && v.trim() && Number.isFinite(Number(v))) v = Number(v);
            else if (type === "boolean" && /^(true|false)$/i.test(v)) v = v.toLowerCase() === "true";
            else if (type === "json" && !/\.json$/i.test(file.name)) v = JSON.parse(v);
          }
          return [key, v];
        }),
    ),
  );
}
export async function exportSheet(name: string, rows: Row[], format: string) {
  const flat = rows.map((row) =>
    Object.fromEntries(
      Object.entries(row).map(([k, v]) => [k, v !== null && typeof v === "object" ? JSON.stringify(v) : v]),
    ),
  );
  let blob: Blob;
  if (format === "xlsx") {
    const { Workbook } = (await import("exceljs")).default;
    const book = new Workbook(),
      sheet = book.addWorksheet("Data");
    const keys = Array.from(new Set(flat.flatMap((row) => Object.keys(row))));
    sheet.columns = keys.map((key) => ({ key, header: key, width: 22 }));
    sheet.addRows(flat);
    blob = new Blob([await book.xlsx.writeBuffer()]);
  } else if (format === "csv") {
    const fields = Array.from(new Set(flat.flatMap((row) => Object.keys(row))));
    blob = new Blob(["\uFEFF", Papa.unparse({ fields, data: flat }, { escapeFormulae: true })], {
      type: "text/csv;charset=utf-8",
    });
  } else blob = new Blob([JSON.stringify(rows, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.download = name + "." + format;
  a.href = URL.createObjectURL(blob);
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

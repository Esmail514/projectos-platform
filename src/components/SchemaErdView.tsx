"use client";

import { memo, useMemo, useState } from "react";
import { Database, KeyRound, Link2 } from "lucide-react";
import type { NativeTableInfo, TableSchema } from "@/types";

interface ErdNode {
  id: string;
  name: string;
  kind: "catalog" | "postgresql";
  x: number;
  y: number;
  width: number;
  height: number;
  columns: { name: string; type: string; pk?: boolean; required?: boolean; reference?: string | null }[];
}

export const SchemaErdView = memo(function SchemaErdView({
  catalogTables,
  nativeTables,
  ar,
  onSelectCatalog,
  onSelectNative,
}: {
  catalogTables: TableSchema[];
  nativeTables: NativeTableInfo[];
  ar: boolean;
  onSelectCatalog: (id: string) => void;
  onSelectNative: (name: string) => void;
}) {
  const [hoveredTable, setHoveredTable] = useState<string | null>(null);

  const { nodes, edges, canvasW, canvasH } = useMemo(() => {
    const raw: Omit<ErdNode, "x" | "y" | "width" | "height">[] = [
      ...catalogTables.map((t) => ({
        id: `cat:${t.id}`,
        name: t.name,
        kind: "catalog" as const,
        columns: [
          { name: "id", type: "uuid", pk: true, required: true },
          ...t.columns.map((c) => ({
            name: c.name,
            type: c.type,
            required: c.isRequired,
            reference: c.reference,
          })),
        ],
      })),
      ...nativeTables.map((t) => ({
        id: `pg:${t.name}`,
        name: t.name,
        kind: "postgresql" as const,
        columns: t.columns.map((c) => ({
          name: c.name,
          type: c.type,
          pk: c.isPrimary,
          required: !c.nullable,
        })),
      })),
    ];

    const colW = 248;
    const gapX = 64;
    const gapY = 36;
    const colsPerRow = Math.max(1, Math.min(3, raw.length));
    const colHeights = Array(colsPerRow).fill(28);
    const placed: ErdNode[] = raw.map((item, idx) => {
      const col = idx % colsPerRow;
      const shownCols = Math.min(item.columns.length, 12);
      const height = 42 + shownCols * 24 + (item.columns.length > 12 ? 22 : 8);
      const x = 28 + col * (colW + gapX);
      const y = colHeights[col];
      colHeights[col] += height + gapY;
      return { ...item, x, y, width: colW, height };
    });

    const byName = new Map(placed.filter((n) => n.kind === "catalog").map((n) => [n.name, n]));
    const links: { from: ErdNode; to: ErdNode; field: string; fromY: number; toY: number; inferred?: boolean }[] = [];
    const seenEdge = new Set<string>();

    // 1. Explicit foreign-key references
    for (const node of placed) {
      if (node.kind !== "catalog") continue;
      node.columns.slice(0, 12).forEach((col, colIdx) => {
        if (!col.reference) return;
        const target = byName.get(col.reference);
        if (!target || target.id === node.id) return;
        const edgeKey = `${node.id}->${target.id}:${col.name}`;
        seenEdge.add(edgeKey);
        links.push({
          from: node,
          to: target,
          field: col.name,
          fromY: node.y + 42 + colIdx * 24 + 10,
          toY: target.y + 22,
        });
      });
    }

    // 2. Subtle inferred key relationships (e.g. session_id -> visitor_sessions, visitor_id -> visitors)
    const keyOwners: [string, string[]][] = [
      ["session_id", ["visitor_sessions", "sessions"]],
      ["visitor_id", ["visitors"]],
    ];
    for (const node of placed) {
      node.columns.slice(0, 12).forEach((col, colIdx) => {
        for (const [keyCol, targetNames] of keyOwners) {
          if (col.name !== keyCol) continue;
          const target = targetNames.map((n) => byName.get(n)).find((t) => t && t.id !== node.id);
          if (!target) continue;
          const edgeKey = `${node.id}->${target.id}:${col.name}`;
          if (seenEdge.has(edgeKey)) continue;
          seenEdge.add(edgeKey);
          links.push({
            from: node,
            to: target,
            field: col.name,
            fromY: node.y + 42 + colIdx * 24 + 10,
            toY: target.y + 22,
            inferred: true,
          });
        }
      });
    }

    return {
      nodes: placed,
      edges: links,
      canvasW: Math.max(620, colsPerRow * colW + (colsPerRow - 1) * gapX + 56),
      canvasH: Math.max(320, ...colHeights) + 24,
    };
  }, [catalogTables, nativeTables]);

  if (!nodes.length) {
    return (
      <div className="rounded-xl border border-dashed border-cyber-border bg-cyber-dark p-8 text-center text-sm text-slate-400">
        {ar ? "أنشئ جدولاً واحداً على الأقل لعرض مخطط العلاقات ERD." : "Create at least one table to visualize its schema ERD."}
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-xl border border-cyber-border bg-cyber-dark p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5 text-sky-300">
            <span className="size-2.5 rounded-sm bg-sky-400" />
            {ar ? "جداول Catalog" : "Catalog Tables"} ({catalogTables.length})
          </span>
          <span className="inline-flex items-center gap-1.5 text-emerald-300">
            <span className="size-2.5 rounded-sm bg-emerald-400" />
            {ar ? "جداول PostgreSQL" : "PostgreSQL Tables"} ({nativeTables.length})
          </span>
          <span className="inline-flex items-center gap-1.5 text-amber-300">
            <Link2 className="size-3" aria-hidden="true" />
            {edges.length} {ar ? "علاقة" : "relations"}
          </span>
        </div>
        <span className="text-slate-400">
          {ar ? "اضغط على أي جدول لفتح بياناته." : "Click any table card to open its rows."}
        </span>
      </div>

      <div className="bg-studio-dots relative overflow-auto rounded-xl border border-white/[0.08]" dir="ltr">
        <div className="relative" style={{ width: canvasW, height: canvasH }}>
          <svg width={canvasW} height={canvasH} className="pointer-events-none absolute inset-0">
            <defs>
              <marker id="erd-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
                <path d="M 0 0 L 10 5 L 0 10 z" fill="#3ECF8E" />
              </marker>
              <marker id="erd-arrow-sky" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
                <path d="M 0 0 L 10 5 L 0 10 z" fill="#38BDF8" />
              </marker>
            </defs>
            {edges.map((edge, idx) => {
              const fromRight = edge.from.x <= edge.to.x;
              const x1 = fromRight ? edge.from.x + edge.from.width : edge.from.x;
              const x2 = fromRight ? edge.to.x : edge.to.x + edge.to.width;
              const mx = (x1 + x2) / 2;
              const highlighted = hoveredTable === edge.from.name || hoveredTable === edge.to.name;
              const strokeColor = edge.inferred
                ? highlighted
                  ? "#38BDF8"
                  : "rgba(56,189,248,0.4)"
                : highlighted
                  ? "#3ECF8E"
                  : "rgba(62,207,142,0.5)";
              return (
                <path
                  key={`${edge.from.id}-${edge.to.id}-${edge.field}-${idx}`}
                  d={`M ${x1} ${edge.fromY} C ${mx} ${edge.fromY}, ${mx} ${edge.toY}, ${x2} ${edge.toY}`}
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth={highlighted ? 2.4 : 1.5}
                  strokeDasharray={edge.inferred ? "5 4" : undefined}
                  markerEnd={edge.inferred ? "url(#erd-arrow-sky)" : "url(#erd-arrow)"}
                />
              );
            })}
          </svg>

          {nodes.map((node) => {
            const isPg = node.kind === "postgresql";
            const active = hoveredTable === node.name;
            return (
              <button
                key={node.id}
                type="button"
                onMouseEnter={() => setHoveredTable(node.name)}
                onMouseLeave={() => setHoveredTable(null)}
                onClick={() =>
                  isPg ? onSelectNative(node.name) : onSelectCatalog(node.id.replace(/^cat:/, ""))
                }
                style={{ left: node.x, top: node.y, width: node.width }}
                className={`absolute overflow-hidden rounded-xl border text-left shadow-xl transition-colors ${
                  active
                    ? isPg
                      ? "border-emerald-400 bg-[#1a221f]"
                      : "border-sky-400 bg-[#182028]"
                    : "border-cyber-border bg-cyber-dark/95 hover:border-slate-500"
                }`}
              >
                <div
                  className={`flex items-center justify-between gap-2 border-b border-cyber-border px-3 py-2 ${
                    isPg ? "bg-emerald-500/10" : "bg-sky-500/10"
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-1.5 font-mono text-xs font-bold text-white">
                    <Database className={`size-3.5 shrink-0 ${isPg ? "text-emerald-400" : "text-sky-400"}`} aria-hidden="true" />
                    <span className="truncate">{node.name}</span>
                  </span>
                  <span className="shrink-0 rounded bg-black/30 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-slate-300">
                    {isPg ? "PG" : "API"}
                  </span>
                </div>
                <ul className="divide-y divide-white/[0.04] px-3 py-1 font-mono text-[11px]">
                  {node.columns.slice(0, 12).map((col) => (
                    <li key={col.name} className="flex items-center justify-between gap-2 py-1">
                      <span className="flex min-w-0 items-center gap-1 text-slate-200">
                        {col.pk && <KeyRound className="size-3 shrink-0 text-amber-400" aria-hidden="true" />}
                        {col.reference && <Link2 className="size-3 shrink-0 text-emerald-400" aria-hidden="true" />}
                        <span className="truncate">{col.name}</span>
                      </span>
                      <span className="shrink-0 text-[10px] text-slate-400">{col.type}</span>
                    </li>
                  ))}
                  {node.columns.length > 12 && (
                    <li className="py-1 text-center text-[10px] text-slate-500">
                      +{node.columns.length - 12} more columns
                    </li>
                  )}
                </ul>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
});

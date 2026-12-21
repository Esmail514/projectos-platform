"use client";

import type { ReactNode } from "react";

export function ShimmerBlock({ className = "" }: { className?: string }) {
  return <div aria-hidden="true" className={`skeleton-shimmer rounded-md ${className}`} />;
}

export function ShimmerStatus({
  label,
  className = "",
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div role="status" aria-busy="true" aria-label={label} className={className}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

export function ShimmerLines({ count = 3, label = "Loading…" }: { count?: number; label?: string }) {
  const widths = ["w-3/4", "w-full", "w-5/6", "w-2/3", "w-4/5"];
  return (
    <ShimmerStatus label={label} className="space-y-3">
      {Array.from({ length: count }, (_, idx) => (
        <ShimmerBlock key={idx} className={`h-4 ${widths[idx % widths.length]}`} />
      ))}
    </ShimmerStatus>
  );
}

export function ShimmerProjectRows({ count = 4, label = "Loading projects…" }: { count?: number; label?: string }) {
  return (
    <ShimmerStatus label={label} className="space-y-2">
      {Array.from({ length: count }, (_, idx) => (
        <div
          key={idx}
          className="flex items-center gap-3 rounded-xl border border-white/[0.06] bg-[#141414] px-4 py-3"
        >
          <ShimmerBlock className="size-8 shrink-0 rounded-lg" />
          <div className="min-w-0 flex-1 space-y-2">
            <ShimmerBlock className="h-4 w-44 max-w-[70%]" />
            <ShimmerBlock className="h-3 w-28 max-w-[50%]" />
          </div>
          <ShimmerBlock className="h-6 w-14 shrink-0 rounded-full" />
        </div>
      ))}
    </ShimmerStatus>
  );
}

export function ShimmerTableRows({
  columns = 5,
  rows = 5,
  asTableBody = false,
}: {
  columns?: number;
  rows?: number;
  asTableBody?: boolean;
}) {
  const cellWidths = ["w-16", "w-28", "w-36", "w-20", "w-24"];
  const trs = Array.from({ length: rows }, (_, rowIdx) => (
    <tr key={rowIdx} aria-hidden="true">
      {Array.from({ length: columns }, (_, colIdx) => (
        <td key={colIdx} className="px-3 py-3">
          <ShimmerBlock className={`h-3.5 ${cellWidths[(rowIdx + colIdx) % cellWidths.length]}`} />
        </td>
      ))}
    </tr>
  ));
  if (asTableBody) return <>{trs}</>;
  return (
    <div className="overflow-hidden rounded-xl border border-cyber-border bg-cyber-dark/70">
      <table className="w-full text-start text-sm">
        <thead className="border-b border-cyber-border bg-cyber-card/70">
          <tr aria-hidden="true">
            {Array.from({ length: columns }, (_, colIdx) => (
              <th key={colIdx} className="px-3 py-3">
                <ShimmerBlock className="h-3.5 w-20" />
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-cyber-border/60">{trs}</tbody>
      </table>
    </div>
  );
}

export function ShimmerCardGrid({
  count = 4,
  columnsClass = "sm:grid-cols-2",
  label = "Loading…",
}: {
  count?: number;
  columnsClass?: string;
  label?: string;
}) {
  return (
    <ShimmerStatus label={label} className={`grid gap-3 ${columnsClass}`}>
      {Array.from({ length: count }, (_, idx) => (
        <div
          key={idx}
          className="space-y-3 rounded-xl border border-cyber-border bg-cyber-card/70 p-4"
        >
          <div className="flex items-center justify-between gap-2">
            <ShimmerBlock className="h-4 w-32" />
            <ShimmerBlock className="h-5 w-16 rounded-full" />
          </div>
          <div className="flex flex-wrap gap-1.5">
            <ShimmerBlock className="h-5 w-20" />
            <ShimmerBlock className="h-5 w-24" />
            <ShimmerBlock className="h-5 w-16" />
          </div>
        </div>
      ))}
    </ShimmerStatus>
  );
}

export function ShimmerWorkspace({ label = "Loading workspace…" }: { label?: string }) {
  return (
    <ShimmerStatus label={label} className="mx-auto max-w-6xl space-y-6 py-2">
      <div className="space-y-2">
        <ShimmerBlock className="h-7 w-56" />
        <ShimmerBlock className="h-4 w-80 max-w-full" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, idx) => (
          <div key={idx} className="space-y-3 rounded-xl border border-cyber-border bg-cyber-dark p-4">
            <ShimmerBlock className="h-3.5 w-24" />
            <ShimmerBlock className="h-7 w-20" />
            <ShimmerBlock className="h-3 w-32" />
          </div>
        ))}
      </div>
      <div className="rounded-xl border border-cyber-border bg-cyber-dark p-5">
        <ShimmerTableRows columns={4} rows={4} />
      </div>
    </ShimmerStatus>
  );
}

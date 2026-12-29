"use client";

import { memo, useId, useState } from "react";
import type { FunnelStep, NamedCount } from "@/lib/analytics-queries";

const fmt = (n: number) => n.toLocaleString("en-US");
const fmtCompact = (n: number) => {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(n >= 10_000 ? 0 : 1)}k`;
  return String(Math.round(n));
};

export const Sparkline = memo(function Sparkline({
  values,
  color = "#3ECF8E",
  height = 28,
  className = "w-full",
}: {
  values: number[];
  color?: string;
  height?: number;
  className?: string;
}) {
  const gradId = useId();
  if (values.length < 2) return null;
  const w = 120;
  const h = height;
  const max = Math.max(1, ...values);
  const min = Math.min(0, ...values);
  const span = Math.max(1, max - min);
  const points = values.map((v, idx) => {
    const x = (idx / (values.length - 1)) * w;
    const y = h - 3 - ((v - min) / span) * (h - 6);
    return [Math.round(x * 10) / 10, Math.round(y * 10) / 10] as const;
  });
  const linePath = points.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x} ${y}`).join(" ");
  const areaPath = `${linePath} L${w} ${h} L0 ${h} Z`;

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      className={className}
      style={{ height }}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.32" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#${gradId})`} />
      <path d={linePath} fill="none" stroke={color} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
});

export interface AreaPoint {
  day: string;
  humanRequests: number;
  noiseRequests: number;
  sessions: number;
  events: number;
}

function buildSpline(coords: readonly (readonly [number, number])[]): string {
  if (!coords.length) return "";
  if (coords.length === 1) return `M${coords[0][0]} ${coords[0][1]}`;
  let d = `M${coords[0][0]} ${coords[0][1]}`;
  for (let i = 0; i < coords.length - 1; i++) {
    const [x0, y0] = coords[i];
    const [x1, y1] = coords[i + 1];
    const mx = Math.round(((x0 + x1) / 2) * 10) / 10;
    d += ` C${mx} ${y0}, ${mx} ${y1}, ${x1} ${y1}`;
  }
  return d;
}

export const SmoothAreaChart = memo(function SmoothAreaChart({
  data,
  ar,
}: {
  data: AreaPoint[];
  ar: boolean;
}) {
  const [hovered, setHovered] = useState<number | null>(null);
  const [series, setSeries] = useState<"traffic" | "engagement">("traffic");
  const [showPrimary, setShowPrimary] = useState(true);
  const [showSecondary, setShowSecondary] = useState(true);
  const cleanGradId = useId();
  const noiseGradId = useId();

  if (!data.length) {
    return (
      <div className="rounded-xl border border-cyber-border bg-cyber-dark p-5 text-sm text-slate-400">
        {ar ? "لا توجد سلسلة زمنية كافية بعد." : "No daily trend data yet."}
      </div>
    );
  }

  const w = 1000;
  const h = 264;
  const padLeft = 46;
  const padRight = 18;
  const padTop = 18;
  const padBottom = 32;
  const plotW = w - padLeft - padRight;
  const plotH = h - padTop - padBottom;
  const baselineY = padTop + plotH;

  const primaryVals = data.map((d) => (series === "traffic" ? d.humanRequests : d.sessions));
  const secondaryVals = data.map((d) => (series === "traffic" ? d.noiseRequests : d.events));

  const visibleVals: number[] = [];
  if (showPrimary) visibleVals.push(...primaryVals);
  if (showSecondary) visibleVals.push(...secondaryVals);
  const rawMax = Math.max(1, ...visibleVals);
  // Nice rounded ceiling for clean Y-axis ticks
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawMax)));
  const niceMax = Math.ceil(rawMax / (magnitude / 2 || 1)) * (magnitude / 2 || 1);

  const toCoords = (vals: number[]) =>
    vals.map((v, i) => {
      const x = vals.length === 1 ? padLeft + plotW / 2 : padLeft + (i / (vals.length - 1)) * plotW;
      const y = padTop + plotH - (v / niceMax) * plotH;
      return [Math.round(x * 10) / 10, Math.round(y * 10) / 10] as const;
    });

  const primaryCoords = toCoords(primaryVals);
  const secondaryCoords = toCoords(secondaryVals);
  const primaryLine = buildSpline(primaryCoords);
  const secondaryLine = buildSpline(secondaryCoords);
  const primaryArea = `${primaryLine} L${primaryCoords[primaryCoords.length - 1][0]} ${baselineY} L${primaryCoords[0][0]} ${baselineY} Z`;
  const secondaryArea = `${secondaryLine} L${secondaryCoords[secondaryCoords.length - 1][0]} ${baselineY} L${secondaryCoords[0][0]} ${baselineY} Z`;

  const primaryColor = series === "traffic" ? "#3ECF8E" : "#38BDF8";
  const secondaryColor = series === "traffic" ? "#F43F5E" : "#A78BFA";
  const primaryLabel = series === "traffic" ? (ar ? "نظيف" : "Clean") : ar ? "جلسات" : "Sessions";
  const secondaryLabel = series === "traffic" ? (ar ? "ضوضاء/هجمات" : "Noise") : ar ? "أحداث" : "Events";

  const active = hovered !== null ? data[hovered] : null;
  const activeX = hovered !== null ? primaryCoords[hovered]?.[0] : null;

  const labelStep = data.length <= 10 ? 1 : Math.ceil(data.length / 8);
  const togglePrimary = () => {
    if (showPrimary && !showSecondary) return;
    setShowPrimary((v) => !v);
  };
  const toggleSecondary = () => {
    if (showSecondary && !showPrimary) return;
    setShowSecondary((v) => !v);
  };

  // Tooltip geometry inside SVG
  const tooltipW = 188;
  const tooltipH = 66;
  const tooltipX =
    activeX !== null
      ? activeX + tooltipW + 18 > w - padRight
        ? Math.max(padLeft, activeX - tooltipW - 14)
        : activeX + 14
      : 0;

  return (
    <div className="rounded-xl border border-cyber-border bg-cyber-dark p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-white">
            {series === "traffic"
              ? ar
                ? "الزيارات النظيفة مقابل البوتات والهجمات يومياً"
                : "Daily Clean Traffic vs Noise & Attacks"
              : ar
                ? "الجلسات والأحداث التفاعلية يومياً"
                : "Daily Sessions & Tracked Events"}
          </h3>
          <p className="mt-0.5 text-xs text-slate-400">
            {ar
              ? "اضغط على أي مؤشر في المفتاح لعزل السلسلة وإعادة ضبط المقياس، أو مرّر المؤشر للتفاصيل."
              : "Click a legend series to isolate & rescale the axis, or hover any day for exact numbers."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 text-[11px]">
            <button
              type="button"
              onClick={togglePrimary}
              aria-pressed={showPrimary}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 transition-colors ${
                showPrimary
                  ? "border-white/15 bg-white/[0.06] text-slate-100"
                  : "border-transparent bg-transparent text-slate-500 line-through hover:text-slate-300"
              }`}
            >
              <span className="size-2 rounded-full" style={{ background: primaryColor }} />
              {primaryLabel}
            </button>
            <button
              type="button"
              onClick={toggleSecondary}
              aria-pressed={showSecondary}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 transition-colors ${
                showSecondary
                  ? "border-white/15 bg-white/[0.06] text-slate-100"
                  : "border-transparent bg-transparent text-slate-500 line-through hover:text-slate-300"
              }`}
            >
              <span className="size-2 rounded-full" style={{ background: secondaryColor }} />
              {secondaryLabel}
            </button>
          </div>
          <div className="flex rounded-lg border border-cyber-border bg-cyber-darker p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setSeries("traffic")}
              className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                series === "traffic" ? "bg-[#262626] text-white" : "text-slate-400 hover:text-white"
              }`}
            >
              {ar ? "حركة المرور" : "Traffic"}
            </button>
            <button
              type="button"
              onClick={() => setSeries("engagement")}
              className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                series === "engagement" ? "bg-[#262626] text-white" : "text-slate-400 hover:text-white"
              }`}
            >
              {ar ? "التفاعل" : "Engagement"}
            </button>
          </div>
        </div>
      </div>

      <div className="relative" dir="ltr">
        <svg viewBox={`0 0 ${w} ${h}`} className="h-auto w-full select-none" role="img" aria-label={ar ? "مخطط السلسلة الزمنية اليومية" : "Daily time-series chart"}>
          <defs>
            <linearGradient id={cleanGradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={primaryColor} stopOpacity="0.32" />
              <stop offset="100%" stopColor={primaryColor} stopOpacity="0.01" />
            </linearGradient>
            <linearGradient id={noiseGradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={secondaryColor} stopOpacity="0.22" />
              <stop offset="100%" stopColor={secondaryColor} stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {/* Horizontal grid lines + Y-axis scale labels */}
          {[0, 0.25, 0.5, 0.75, 1].map((t) => {
            const y = Math.round((padTop + plotH * t) * 10) / 10;
            const tickVal = niceMax * (1 - t);
            return (
              <g key={t}>
                <line
                  x1={padLeft}
                  x2={w - padRight}
                  y1={y}
                  y2={y}
                  stroke={t === 1 ? "rgba(255,255,255,0.1)" : "rgba(255,255,255,0.05)"}
                  strokeDasharray={t === 1 ? undefined : "3 4"}
                />
                {(t === 0 || t === 0.5 || t === 1) && (
                  <text
                    x={padLeft - 8}
                    y={y + 3.5}
                    textAnchor="end"
                    fill="#71717a"
                    fontSize="11"
                    fontFamily="var(--font-mono), monospace"
                  >
                    {fmtCompact(tickVal)}
                  </text>
                )}
              </g>
            );
          })}

          {showSecondary && (
            <>
              <path d={secondaryArea} fill={`url(#${noiseGradId})`} />
              <path d={secondaryLine} fill="none" stroke={secondaryColor} strokeWidth="2" strokeOpacity="0.88" />
            </>
          )}
          {showPrimary && (
            <>
              <path d={primaryArea} fill={`url(#${cleanGradId})`} />
              <path d={primaryLine} fill="none" stroke={primaryColor} strokeWidth="2.4" />
            </>
          )}

          {/* X-axis date ticks aligned exactly under data coordinates */}
          {data.map((d, idx) => {
            const showTick = idx === 0 || idx === data.length - 1 || idx % labelStep === 0;
            if (!showTick) return null;
            const x = primaryCoords[idx][0];
            const anchor = idx === 0 ? "start" : idx === data.length - 1 ? "end" : "middle";
            return (
              <text
                key={d.day}
                x={x}
                y={baselineY + 20}
                textAnchor={anchor}
                fill={hovered === idx ? "#F4F4F5" : "#71717a"}
                fontSize="11"
                fontWeight={hovered === idx ? "600" : "400"}
                fontFamily="var(--font-mono), monospace"
              >
                {d.day.slice(5)}
              </text>
            );
          })}

          {/* Crosshair guide, active dots, and floating glass tooltip */}
          {activeX !== null && hovered !== null && active && (
            <g className="pointer-events-none">
              <line
                x1={activeX}
                x2={activeX}
                y1={padTop}
                y2={baselineY}
                stroke="rgba(255,255,255,0.22)"
                strokeDasharray="3 3"
              />
              {showPrimary && (
                <circle
                  cx={primaryCoords[hovered][0]}
                  cy={primaryCoords[hovered][1]}
                  r="5"
                  fill={primaryColor}
                  stroke="#121212"
                  strokeWidth="2.5"
                />
              )}
              {showSecondary && (
                <circle
                  cx={secondaryCoords[hovered][0]}
                  cy={secondaryCoords[hovered][1]}
                  r="4.5"
                  fill={secondaryColor}
                  stroke="#121212"
                  strokeWidth="2.5"
                />
              )}

              <g transform={`translate(${tooltipX}, ${padTop + 4})`}>
                <rect
                  width={tooltipW}
                  height={tooltipH}
                  rx="8"
                  fill="rgba(18,19,22,0.95)"
                  stroke="rgba(255,255,255,0.14)"
                />
                <text
                  x="12"
                  y="19"
                  fill="#a1a1aa"
                  fontSize="11"
                  fontWeight="600"
                  fontFamily="var(--font-mono), monospace"
                >
                  {active.day}
                </text>
                <circle cx="15" cy="36" r="3.5" fill={primaryColor} />
                <text x="25" y="40" fill="#e4e4e7" fontSize="11.5">
                  {series === "traffic" ? "Clean" : "Sessions"}:
                </text>
                <text
                  x={tooltipW - 12}
                  y="40"
                  textAnchor="end"
                  fill="#ffffff"
                  fontSize="11.5"
                  fontWeight="700"
                  fontFamily="var(--font-mono), monospace"
                >
                  {fmt(primaryVals[hovered])}
                </text>
                <circle cx="15" cy="54" r="3.5" fill={secondaryColor} />
                <text x="25" y="58" fill="#e4e4e7" fontSize="11.5">
                  {series === "traffic" ? "Noise" : "Events"}:
                </text>
                <text
                  x={tooltipW - 12}
                  y="58"
                  textAnchor="end"
                  fill="#ffffff"
                  fontSize="11.5"
                  fontWeight="700"
                  fontFamily="var(--font-mono), monospace"
                >
                  {fmt(secondaryVals[hovered])}
                </text>
              </g>
            </g>
          )}

          {/* Invisible interactive hover/tap columns */}
          {data.map((d, i) => {
            const colW = data.length === 1 ? plotW : plotW / (data.length - 1);
            const x = primaryCoords[i][0] - colW / 2;
            return (
              <rect
                key={d.day}
                x={Math.max(padLeft, x)}
                y={padTop}
                width={Math.max(8, colW)}
                height={plotH}
                fill="transparent"
                className="cursor-crosshair"
                onMouseEnter={() => setHovered(i)}
                onMouseLeave={() => setHovered(null)}
                onClick={() => setHovered((curr) => (curr === i ? null : i))}
              />
            );
          })}
        </svg>
      </div>
    </div>
  );
});

const DONUT_PALETTE = ["#3ECF8E", "#38BDF8", "#F59E0B", "#A78BFA", "#F43F5E", "#22D3EE", "#FB923C", "#94A3B8"];

export const DonutChart = memo(function DonutChart({
  title,
  items,
  ar,
  palette = DONUT_PALETTE,
  embedded = false,
}: {
  title: string;
  items: NamedCount[];
  ar: boolean;
  palette?: string[];
  embedded?: boolean;
}) {
  const [hovered, setHovered] = useState<number | null>(null);
  const top = items.slice(0, 6);
  const total = top.reduce((s, i) => s + i.count, 0);

  const wrapperClass = embedded ? "" : "rounded-xl border border-cyber-border bg-cyber-dark p-4";

  if (!top.length || total === 0) {
    return (
      <div className={wrapperClass}>
        {title && <h3 className="mb-2 text-sm font-semibold text-white">{title}</h3>}
        <p className="py-6 text-center text-xs text-slate-400">
          {ar ? "لا توجد بيانات في هذا النطاق." : "No data in this range."}
        </p>
      </div>
    );
  }

  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  const active = hovered !== null ? top[hovered] : null;

  return (
    <div className={wrapperClass}>
      {title && <h3 className="mb-3 text-sm font-semibold text-white">{title}</h3>}
      <div className="flex flex-col items-center gap-4 sm:flex-row">
        <div className="relative size-36 shrink-0">
          <svg viewBox="0 0 140 140" className="size-full -rotate-90" aria-hidden="true">
            <circle cx="70" cy="70" r={radius} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="14" />
            {top.map((item, idx) => {
              const frac = item.count / total;
              const segLen = Math.max(2, frac * circumference - 2);
              const currentOffset = offset;
              offset += frac * circumference;
              const isHovered = hovered === idx;
              return (
                <circle
                  key={item.label}
                  cx="70"
                  cy="70"
                  r={radius}
                  fill="none"
                  stroke={palette[idx % palette.length]}
                  strokeWidth={isHovered ? 17 : 14}
                  strokeDasharray={`${segLen} ${circumference}`}
                  strokeDashoffset={-currentOffset}
                  className="cursor-pointer transition-[stroke-width,opacity] duration-150"
                  opacity={hovered !== null && !isHovered ? 0.45 : 1}
                  onMouseEnter={() => setHovered(idx)}
                  onMouseLeave={() => setHovered(null)}
                />
              );
            })}
          </svg>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-lg font-bold tabular-nums text-white" dir="ltr">
              {active ? `${Math.round((active.count / total) * 100)}%` : fmt(total)}
            </span>
            <span className="max-w-20 truncate text-[10px] text-slate-400">
              {active ? active.label : ar ? "الإجمالي" : "Total"}
            </span>
          </div>
        </div>

        <ul className="w-full min-w-0 flex-1 space-y-1 text-xs">
          {top.map((item, idx) => {
            const pct = Math.round((item.count / total) * 1000) / 10;
            return (
              <li key={item.label}>
                <button
                  type="button"
                  onMouseEnter={() => setHovered(idx)}
                  onMouseLeave={() => setHovered(null)}
                  onFocus={() => setHovered(idx)}
                  onBlur={() => setHovered(null)}
                  className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1 text-start transition-colors ${
                    hovered === idx ? "bg-white/[0.06]" : "hover:bg-white/[0.04]"
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span
                      className="size-2.5 shrink-0 rounded-full"
                      style={{ background: palette[idx % palette.length] }}
                    />
                    <span className="truncate text-slate-200">{item.label}</span>
                  </span>
                  <span className="shrink-0 tabular-nums text-slate-400" dir="ltr">
                    <strong className="text-white">{fmt(item.count)}</strong> ({pct}%)
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
});

const FUNNEL_LABELS: Record<string, { ar: string; en: string }> = {
  visited: { ar: "زيارة الموقع (الجلسات)", en: "Visited Site (Sessions)" },
  scrolled_50: { ar: "تمرير 50% فأكثر", en: "Scrolled 50%+" },
  viewed_sections: { ar: "تصفح الأقسام الداخلية", en: "Viewed Page Sections" },
  opened_project: { ar: "فتح أحد المشاريع", en: "Opened a Project" },
  engaged_reader: { ar: "قارئ متفاعل", en: "Engaged Reader" },
  contact_lead: { ar: "إرسال رسالة تواصل", en: "Submitted Contact Lead" },
};

export const FunnelChart = memo(function FunnelChart({
  steps,
  ar,
}: {
  steps: FunnelStep[];
  ar: boolean;
}) {
  if (!steps.length) return null;
  const max = Math.max(1, steps[0]?.count ?? 1);
  return (
    <div className="rounded-xl border border-cyber-border bg-cyber-dark p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-white">
            {ar ? "قمع التحويل ورحلة التفاعل" : "Conversion & Engagement Funnel"}
          </h3>
          <p className="mt-0.5 text-xs text-slate-400">
            {ar
              ? "يتتبع انتقال الزوار من الدخول حتى القراءة العميقة وإرسال رسالة تواصل."
              : "Tracks visitor progression from arrival through deep engagement to contact."}
          </p>
        </div>
      </div>

      <div className="space-y-3">
        {steps.map((step, idx) => {
          const width = step.count === 0 ? 0 : Math.max(3, (step.count / max) * 100);
          const label = FUNNEL_LABELS[step.id] ? (ar ? FUNNEL_LABELS[step.id].ar : FUNNEL_LABELS[step.id].en) : step.id;
          return (
            <div key={step.id} className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="flex items-center gap-2 font-medium text-slate-200">
                  <span className="grid size-5 place-items-center rounded-full bg-emerald-500/15 font-mono text-[10px] font-bold text-emerald-300">
                    {idx + 1}
                  </span>
                  {label}
                </span>
                <span className="flex items-center gap-2 tabular-nums">
                  <strong className="text-white">{fmt(step.count)}</strong>
                  <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300" dir="ltr">
                    {step.conversionPct}%
                  </span>
                  {idx > 0 && step.dropoffPct > 0 && (
                    <span className="font-mono text-[10px] text-rose-300/85" dir="ltr">
                      -{step.dropoffPct}%
                    </span>
                  )}
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/[0.05]">
                {width > 0 && (
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-sky-400 transition-[width] duration-300"
                    style={{ width: `${width}%` }}
                  />
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
});

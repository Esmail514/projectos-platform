"use client";

import { memo, useMemo, useState } from "react";
import { Globe2 } from "lucide-react";
import type { NamedCount } from "@/lib/analytics-queries";

const fmt = (n: number) => n.toLocaleString("en-US");

// Geographic centroids (lat, lon) keyed by ISO-2 code & common English country names.
const COUNTRY_COORDS: Record<string, [number, number]> = {
  YE: [15.55, 48.52],
  SA: [23.88, 45.08],
  AE: [23.42, 53.85],
  EG: [26.82, 30.8],
  JO: [30.59, 36.24],
  KW: [29.31, 47.48],
  QA: [25.35, 51.18],
  BH: [26.07, 50.56],
  OM: [21.47, 55.97],
  IQ: [33.22, 43.68],
  SY: [34.8, 38.99],
  LB: [33.85, 35.86],
  PS: [31.95, 35.23],
  MA: [31.79, -7.09],
  DZ: [28.03, 1.66],
  TN: [33.89, 9.54],
  LY: [26.34, 17.23],
  SD: [12.86, 30.22],
  TR: [38.96, 35.24],
  US: [39.83, -98.58],
  CA: [56.13, -106.35],
  MX: [23.63, -102.55],
  BR: [-14.24, -51.93],
  AR: [-38.42, -63.62],
  CL: [-35.68, -71.54],
  CO: [4.57, -74.3],
  PE: [-9.19, -75.02],
  GB: [55.38, -3.44],
  IE: [53.14, -7.69],
  FR: [46.23, 2.21],
  DE: [51.17, 10.45],
  NL: [52.13, 5.29],
  BE: [50.5, 4.47],
  ES: [40.46, -3.75],
  PT: [39.4, -8.22],
  IT: [41.87, 12.57],
  CH: [46.82, 8.23],
  AT: [47.52, 14.55],
  PL: [51.92, 19.15],
  SE: [60.13, 18.64],
  NO: [60.47, 8.47],
  FI: [61.92, 25.75],
  DK: [56.26, 9.5],
  CZ: [49.82, 15.47],
  RO: [45.94, 24.97],
  GR: [39.07, 21.82],
  UA: [48.38, 31.17],
  RU: [61.52, 105.32],
  LT: [55.17, 23.88],
  LV: [56.88, 24.6],
  EE: [58.6, 25.01],
  BG: [42.73, 25.49],
  HU: [47.16, 19.5],
  RS: [44.02, 21.01],
  MT: [35.9, 14.51],
  IN: [20.59, 78.96],
  PK: [30.38, 69.35],
  BD: [23.68, 90.36],
  CN: [35.86, 104.2],
  JP: [36.2, 138.25],
  KR: [35.91, 127.77],
  TW: [23.7, 120.96],
  HK: [22.32, 114.17],
  SG: [1.35, 103.82],
  MY: [4.21, 101.98],
  ID: [-0.79, 113.92],
  TH: [15.87, 100.99],
  VN: [14.06, 108.28],
  PH: [12.88, 121.77],
  AU: [-25.27, 133.78],
  NZ: [-40.9, 174.89],
  ZA: [-30.56, 22.94],
  NG: [9.08, 8.68],
  KE: [-0.02, 37.91],
  ET: [9.15, 40.49],
  IR: [32.43, 53.69],
  IL: [31.05, 34.85],
  KZ: [48.02, 66.92],
  UZ: [41.38, 64.59],
};

const NAME_TO_CODE: Record<string, string> = {
  yemen: "YE",
  "saudi arabia": "SA",
  "united arab emirates": "AE",
  uae: "AE",
  egypt: "EG",
  jordan: "JO",
  kuwait: "KW",
  qatar: "QA",
  bahrain: "BH",
  oman: "OM",
  iraq: "IQ",
  syria: "SY",
  lebanon: "LB",
  palestine: "PS",
  morocco: "MA",
  algeria: "DZ",
  tunisia: "TN",
  libya: "LY",
  sudan: "SD",
  turkey: "TR",
  türkiye: "TR",
  "united states": "US",
  usa: "US",
  canada: "CA",
  mexico: "MX",
  brazil: "BR",
  argentina: "AR",
  chile: "CL",
  colombia: "CO",
  peru: "PE",
  "united kingdom": "GB",
  uk: "GB",
  ireland: "IE",
  france: "FR",
  germany: "DE",
  netherlands: "NL",
  "the netherlands": "NL",
  belgium: "BE",
  spain: "ES",
  portugal: "PT",
  italy: "IT",
  switzerland: "CH",
  austria: "AT",
  poland: "PL",
  sweden: "SE",
  norway: "NO",
  finland: "FI",
  denmark: "DK",
  czechia: "CZ",
  "czech republic": "CZ",
  romania: "RO",
  greece: "GR",
  ukraine: "UA",
  russia: "RU",
  lithuania: "LT",
  latvia: "LV",
  estonia: "EE",
  bulgaria: "BG",
  hungary: "HU",
  serbia: "RS",
  malta: "MT",
  india: "IN",
  pakistan: "PK",
  bangladesh: "BD",
  china: "CN",
  japan: "JP",
  "south korea": "KR",
  "korea, republic of": "KR",
  taiwan: "TW",
  "hong kong": "HK",
  singapore: "SG",
  malaysia: "MY",
  indonesia: "ID",
  thailand: "TH",
  vietnam: "VN",
  philippines: "PH",
  australia: "AU",
  "new zealand": "NZ",
  "south africa": "ZA",
  nigeria: "NG",
  kenya: "KE",
  ethiopia: "ET",
  iran: "IR",
  israel: "IL",
  kazakhstan: "KZ",
  uzbekistan: "UZ",
};

// Equirectangular projection cropped to lat [82N .. -58S] inside 1000x460 viewBox
function project(lat: number, lon: number): [number, number] {
  const x = ((lon + 180) / 360) * 1000;
  const y = ((82 - lat) / 140) * 460;
  return [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
}

// Accurate continental outlines derived from lat/lon coastlines (lon, lat pairs)
const LAND_POLYGONS: [number, number][][] = [
  // North America & Central America
  [
    [-168, 66], [-162, 71], [-140, 70], [-125, 70], [-95, 72], [-80, 64], [-64, 60], [-55, 52],
    [-64, 44], [-70, 42], [-75, 36], [-80, 26], [-82, 30], [-90, 29], [-97, 26], [-96, 19],
    [-87, 21], [-83, 10], [-78, 8], [-82, 8], [-88, 13], [-95, 16], [-105, 20], [-112, 27],
    [-117, 32], [-124, 40], [-124, 49], [-136, 58], [-152, 60], [-162, 55], [-166, 61],
  ],
  // Greenland
  [[-52, 60], [-42, 60], [-22, 70], [-18, 81], [-50, 82], [-70, 76], [-56, 68]],
  // Cuba / Hispaniola
  [[-84, 22], [-74, 20], [-75, 19], [-83, 21]],
  // South America
  [
    [-78, 9], [-72, 12], [-62, 10], [-50, 2], [-35, -6], [-38, -14], [-41, -23], [-52, -33],
    [-62, -39], [-66, -48], [-68, -55], [-74, -52], [-74, -40], [-71, -18], [-81, -5], [-79, 2],
  ],
  // UK & Ireland
  [[-6, 50], [2, 51], [-2, 58], [-6, 57], [-10, 52]],
  // Iceland
  [[-24, 64], [-14, 65], [-16, 66], [-23, 66]],
  // Continental Europe + Scandinavia
  [
    [-9, 37], [-9, 43], [-2, 43], [-4, 48], [2, 51], [8, 54], [10, 57], [5, 61], [12, 66],
    [20, 70], [30, 70], [28, 60], [21, 59], [14, 54], [24, 55], [32, 60], [42, 66], [56, 68],
    [60, 55], [48, 46], [39, 45], [30, 46], [28, 41], [23, 38], [19, 40], [14, 45], [16, 40],
    [12, 42], [7, 44], [3, 42], [-5, 36],
  ],
  // Africa
  [
    [-17, 15], [-13, 28], [-6, 36], [10, 37], [15, 32], [25, 32], [33, 31], [40, 18], [43, 12],
    [51, 12], [41, -2], [40, -15], [33, -26], [26, -34], [18, -34], [14, -22], [12, -6],
    [9, 4], [-8, 5], [-16, 11],
  ],
  // Madagascar
  [[44, -25], [47, -25], [50, -13], [46, -15]],
  // Asia + Arabian Peninsula + India + SE Asia
  [
    [27, 40], [36, 37], [35, 31], [35, 28], [43, 13], [52, 16], [59, 22], [56, 26], [49, 29],
    [56, 27], [66, 25], [72, 22], [77, 8], [80, 14], [88, 22], [93, 21], [98, 16], [102, 4],
    [104, 1], [104, 10], [109, 13], [108, 21], [116, 23], [122, 31], [120, 38], [127, 36],
    [130, 42], [138, 46], [142, 54], [158, 55], [168, 65], [176, 66], [150, 71], [118, 73],
    [85, 73], [60, 69], [58, 55], [48, 46], [40, 42], [35, 41],
  ],
  // Japan
  [[130, 32], [136, 34], [141, 38], [145, 44], [140, 43], [136, 37], [130, 34]],
  // Taiwan & Philippines
  [[120, 22], [122, 25], [121, 25], [120, 23]],
  [[120, 14], [122, 18], [126, 8], [123, 7], [120, 12]],
  // Sumatra / Java / Borneo
  [[95, 5], [105, -6], [114, -8], [104, -7], [96, 2]],
  [[109, 1], [118, 6], [118, -3], [111, -3]],
  // Australia
  [[114, -22], [122, -18], [131, -12], [137, -15], [142, -11], [150, -21], [153, -28], [148, -38], [137, -35], [129, -32], [115, -34]],
  // New Zealand
  [[167, -46], [173, -41], [178, -37], [174, -35], [171, -43]],
];

const LAND_PATHS = LAND_POLYGONS.map(
  (poly) =>
    poly
      .map(([lon, lat], i) => {
        const [x, y] = project(lat, lon);
        return `${i === 0 ? "M" : "L"}${x},${y}`;
      })
      .join(" ") + " Z",
);

export const WorldMap = memo(function WorldMap({
  title,
  subtitle,
  items,
  tone = "emerald",
  ar,
}: {
  title: string;
  subtitle?: string;
  items: NamedCount[];
  tone?: "emerald" | "rose";
  ar: boolean;
}) {
  const [hovered, setHovered] = useState<string | null>(null);

  const pins = useMemo(() => {
    const max = Math.max(1, ...items.map((i) => i.count));
    const total = items.reduce((s, i) => s + i.count, 0);
    return items
      .map((item) => {
        const code =
          (item.code && COUNTRY_COORDS[item.code] ? item.code : undefined) ??
          NAME_TO_CODE[item.label.trim().toLowerCase()];
        const coords = code ? COUNTRY_COORDS[code] : undefined;
        if (!coords) return null;
        const [x, y] = project(coords[0], coords[1]);
        const weight = item.count / max;
        const share = total > 0 ? Math.round((item.count / total) * 1000) / 10 : 0;
        return { ...item, code, x, y, weight, share };
      })
      .filter((p): p is NonNullable<typeof p> => p !== null);
  }, [items]);

  const active = hovered ? pins.find((p) => p.label === hovered) : pins[0];
  const color = tone === "rose" ? "#F43F5E" : "#3ECF8E";
  const glow = tone === "rose" ? "rgba(244,63,94,0.28)" : "rgba(62,207,142,0.28)";

  // Smart pill placement for active pin so it never clips or obscures neighbors
  const activeBadge = active
    ? (() => {
        const text = `${active.label} · ${fmt(active.count)}`;
        const boxW = Math.max(96, text.length * 6.8 + 20);
        const boxH = 24;
        const r = 4.5 + active.weight * 9.5;
        const placeBelow = active.y < 52;
        const bx = Math.max(10, Math.min(1000 - boxW - 10, active.x - boxW / 2));
        const by = placeBelow ? active.y + r + 8 : active.y - r - boxH - 8;
        return { text, boxW, boxH, bx, by };
      })()
    : null;

  return (
    <div className="rounded-xl border border-cyber-border bg-cyber-dark p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
            <Globe2 className={`size-4 ${tone === "rose" ? "text-rose-400" : "text-emerald-400"}`} aria-hidden="true" />
            {title}
          </h3>
          {subtitle && <p className="mt-0.5 text-xs text-slate-400">{subtitle}</p>}
        </div>
        {active && (
          <div className="inline-flex flex-wrap items-center gap-2 rounded-lg border border-cyber-border bg-cyber-darker px-3 py-1.5 text-xs">
            <span className="font-mono text-[10px] font-semibold text-slate-400">{active.code}</span>
            <bdi className="font-semibold text-white">{active.label}</bdi>
            <span className="text-slate-600">·</span>
            <span
              dir="ltr"
              className={`font-bold tabular-nums ${tone === "rose" ? "text-rose-300" : "text-emerald-300"}`}
            >
              {fmt(active.count)} ({active.share}%)
            </span>
            {active.extra ? (
              <>
                <span className="text-slate-600">·</span>
                <span className="tabular-nums text-slate-300">
                  {fmt(active.extra)} {ar ? "IP فريد" : "unique IPs"}
                </span>
              </>
            ) : null}
          </div>
        )}
      </div>

      <div className="relative overflow-hidden rounded-xl border border-white/[0.07] bg-[#0c0e11]" dir="ltr">
        <svg viewBox="0 0 1000 460" className="aspect-[2.17/1] max-h-80 w-full select-none">
          {/* Subtle graticule grid */}
          {[115, 230, 345].map((y) => (
            <line key={`lat-${y}`} x1={0} x2={1000} y1={y} y2={y} stroke="rgba(255,255,255,0.035)" strokeDasharray="3 5" />
          ))}
          {[200, 400, 600, 800].map((x) => (
            <line key={`lon-${x}`} x1={x} x2={x} y1={0} y2={460} stroke="rgba(255,255,255,0.035)" strokeDasharray="3 5" />
          ))}

          {/* Sculpted world landmasses */}
          {LAND_PATHS.map((d, idx) => (
            <path
              key={idx}
              d={d}
              fill="#1b2026"
              stroke="rgba(255,255,255,0.09)"
              strokeWidth="1"
              strokeLinejoin="round"
            />
          ))}

          {/* Country signal pins */}
          {pins.map((pin) => {
            const isSelected = active?.label === pin.label;
            const r = 4 + pin.weight * 9;
            return (
              <g
                key={pin.label}
                className="cursor-pointer"
                onMouseEnter={() => setHovered(pin.label)}
                onClick={() => setHovered(pin.label)}
              >
                <circle cx={pin.x} cy={pin.y} r={r * 2.2} fill={glow} opacity={isSelected ? 0.95 : 0.48} />
                <circle
                  cx={pin.x}
                  cy={pin.y}
                  r={r}
                  fill={color}
                  stroke="#0c0e11"
                  strokeWidth="1.5"
                  opacity={hovered && !isSelected ? 0.55 : 0.95}
                />
              </g>
            );
          })}

          {/* Crisp floating label pill on top of all pins */}
          {activeBadge && (
            <g className="pointer-events-none">
              <rect
                x={activeBadge.bx}
                y={activeBadge.by}
                width={activeBadge.boxW}
                height={activeBadge.boxH}
                rx="6"
                fill="rgba(14,16,19,0.94)"
                stroke={tone === "rose" ? "rgba(244,63,94,0.5)" : "rgba(62,207,142,0.5)"}
                strokeWidth="1"
              />
              <text
                x={activeBadge.bx + activeBadge.boxW / 2}
                y={activeBadge.by + 15.5}
                textAnchor="middle"
                fill="#F4F4F5"
                fontSize="11.5"
                fontWeight="600"
                fontFamily="var(--font-mono), monospace"
              >
                {activeBadge.text}
              </text>
            </g>
          )}
        </svg>

        {pins.length === 0 && (
          <div className="absolute inset-0 grid place-items-center text-xs text-slate-400">
            {ar ? "لا توجد إحداثيات جغرافية مسجلة في هذا النطاق." : "No geographic data in this range."}
          </div>
        )}
      </div>

      {pins.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {pins.slice(0, 10).map((pin) => (
            <button
              key={pin.label}
              type="button"
              onMouseEnter={() => setHovered(pin.label)}
              onClick={() => setHovered(pin.label)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] transition-colors ${
                active?.label === pin.label
                  ? tone === "rose"
                    ? "border-rose-400/50 bg-rose-500/15 text-rose-200"
                    : "border-emerald-400/50 bg-emerald-500/15 text-emerald-200"
                  : "border-cyber-border bg-cyber-darker text-slate-300 hover:border-slate-500"
              }`}
            >
              <span className="font-mono text-[10px] opacity-75">{pin.code}</span>
              <bdi>{pin.label}</bdi>
              <strong className="tabular-nums text-white">{fmt(pin.count)}</strong>
            </button>
          ))}
        </div>
      )}
    </div>
  );
});

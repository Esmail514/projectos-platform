"use client";

import {
  Activity,
  Check,
  Copy,
  Cpu,
  Database,
  FolderClosed,
  GitBranch,
  KeyRound,
  Layers,
  Network,
  Server,
} from "lucide-react";
import { useEffect, useState } from "react";
import { ShimmerBlock } from "@/components/Shimmer";
import { type Language } from "@/lib/i18n";
import { useMonitoringPoll } from "@/lib/use-monitoring-poll";
import type { Project, ProjectApiKeyItem, SystemVitals, TelemetryStats } from "@/types";

interface Props {
  lang: Language;
  project: Project;
}

interface VitalsResponse {
  success: boolean;
  vitals: SystemVitals;
  stats: TelemetryStats;
  period: string;
  points: { at: number; requests: number; errors: number }[];
}

function RequestHistory({ points, ar }: { points: VitalsResponse["points"]; ar: boolean }) {
  const max = Math.max(1, ...points.map((p) => p.requests));
  return (
    <figure className="space-y-3">
      <figcaption className="text-sm text-slate-400">
        {ar ? "الطلبات خلال الفترة المحددة · الأخطاء بالبرتقالي" : "Requests over time · errors in amber"}
      </figcaption>
      <div dir="ltr" className="flex items-end gap-1 h-24 border-b border-zinc-700">
        {points.map((p) => (
          <div
            key={p.at}
            title={new Date(p.at).toLocaleString() + " · " + p.requests + " / " + p.errors}
            className="flex-1 rounded-t-sm bg-emerald-500/60 flex items-end"
            style={{ height: (100 * p.requests) / max + "%" }}
          >
            <div className="w-full bg-amber-400" style={{ height: (100 * p.errors) / (p.requests || 1) + "%" }} />
          </div>
        ))}
      </div>
      <div dir="ltr" className="flex justify-between text-xs text-zinc-400">
        <span>{points[0] && new Date(points[0].at).toLocaleString()}</span>
        <span>{ar ? "الآن" : "Now"}</span>
      </div>
    </figure>
  );
}

export function ProjectOverview({ lang, project }: Props) {
  const ar = lang === "ar";
  const [copied, setCopied] = useState(false);
  const [diagramTab, setDiagramTab] = useState<"diagram" | "details">("diagram");
  const [timeframe, setTimeframe] = useState<string>("5m");
  const [keysCount, setKeysCount] = useState<number | null>(null);
  const [imagesCount, setImagesCount] = useState<number | null>(null);
  const [smtpConfigured, setSmtpConfigured] = useState<boolean | null>(null);
  const [nativeTablesSummary, setNativeTablesSummary] = useState<{
    count: number;
    rows: number;
  } | null>(null);
  const [origin, setOrigin] = useState("");

  const vitalsUrl = `/api/v1/monitoring/vitals?projectId=${encodeURIComponent(project.id)}&period=${timeframe}`;
  const { data: vitalsData, errorStatus } = useMonitoringPoll<VitalsResponse>(vitalsUrl, 5_000);
  useEffect(() => {
    setOrigin(window.location.origin);
    const controller = new AbortController();
    Promise.allSettled([
      fetch(`/api/v1/projects/${encodeURIComponent(project.id)}/api-keys`, {
        signal: controller.signal,
      }).then((r) => (r.ok ? r.json() : null)),
      fetch(`/api/v1/projects/${encodeURIComponent(project.id)}/db-images`, {
        signal: controller.signal,
      }).then((r) => (r.ok ? r.json() : null)),
      fetch(`/api/v1/projects/${encodeURIComponent(project.id)}/email-send`, {
        signal: controller.signal,
      }).then((r) => (r.ok ? r.json() : null)),
      fetch(`/api/v1/projects/${encodeURIComponent(project.id)}/native-tables`, { signal: controller.signal }).then(
        (r) => (r.ok ? r.json() : null),
      ),
    ]).then(([keysRes, imagesRes, emailRes, nativeRes]) => {
      if (controller.signal.aborted) return;
      if (keysRes.status === "fulfilled" && keysRes.value?.keys) {
        setKeysCount((keysRes.value.keys as ProjectApiKeyItem[]).length);
      }
      if (imagesRes.status === "fulfilled" && Array.isArray(imagesRes.value?.images)) {
        setImagesCount(imagesRes.value.total ?? imagesRes.value.images.length);
      }
      if (emailRes.status === "fulfilled" && typeof emailRes.value?.configured === "boolean") {
        setSmtpConfigured(emailRes.value.configured);
      }
      if (nativeRes.status === "fulfilled" && Array.isArray(nativeRes.value?.tables)) {
        const list = nativeRes.value.tables as { rowCount?: number }[];
        setNativeTablesSummary({
          count: list.length,
          rows: list.reduce((sum, item) => sum + (item.rowCount ?? 0), 0),
        });
      }
    });
    return () => controller.abort();
  }, [project.id]);

  const baseApiPath = `/api/v1/projects/${project.id}`;
  const fullBaseUrl = origin ? `${origin}${baseApiPath}` : baseApiPath;

  const copyBaseUrl = async () => {
    try {
      await navigator.clipboard.writeText(fullBaseUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard optional
    }
  };

  const tablesCount = (project.tables?.length ?? 0) + (nativeTablesSummary?.count ?? 0);
  const totalRecords =
    (project.tables ?? []).reduce(
      (sum, table) => sum + ((table as { _count?: { records?: number } })._count?.records ?? 0),
      0,
    ) + (nativeTablesSummary?.rows ?? 0);
  const vitals = vitalsData?.vitals;
  const stats = vitalsData?.period === timeframe && errorStatus === null ? vitalsData.stats : undefined;
  const totalRequests = stats?.totalRequests ?? "—";
  const successRate = stats?.totalRequests ? ((stats.status2xx / stats.totalRequests) * 100).toFixed(1) + "%" : "—";
  const tiles = [
    {
      label: ar ? "الحالة" : "STATUS",
      value: project.status === "active" ? (ar ? "نشط" : "Active") : project.status,
      icon: Activity,
      iconClass: "border-emerald-500/25 bg-emerald-500/10 text-emerald-400",
    },
    {
      label: ar ? "محرك البيانات" : "DATABASE",
      value: "PostgreSQL",
      badge: ar ? "معزول" : "ISOLATED",
      icon: Cpu,
      iconClass: "border-white/[0.08] bg-[#1A1A1A] text-zinc-400",
    },
    {
      label: ar ? "الجداول" : "TABLES",
      value:
        nativeTablesSummary === null ? (
          <ShimmerBlock className="mt-0.5 inline-block h-4 w-24" />
        ) : ar ? (
          `${tablesCount} جدول · ${totalRecords} سجل`
        ) : (
          `${tablesCount} tables · ${totalRecords} rows`
        ),
      icon: Database,
      iconClass: "border-white/[0.08] bg-[#1A1A1A] text-zinc-400",
      href: "#tables",
    },
    {
      label: ar ? "مفاتيح API" : "API KEYS",
      value:
        keysCount === null ? (
          <ShimmerBlock className="mt-0.5 inline-block h-4 w-24" />
        ) : keysCount > 0 ? (
          ar ? (
            `${keysCount} مفاتيح نشطة`
          ) : (
            `${keysCount} active keys`
          )
        ) : ar ? (
          "غير مُنشأة"
        ) : (
          "Not generated"
        ),
      icon: KeyRound,
      iconClass: "border-white/[0.08] bg-[#1A1A1A] text-zinc-400",
      href: "#settings",
    },
    {
      label: ar ? "التخزين" : "STORAGE",
      value:
        imagesCount === null ? (
          <ShimmerBlock className="mt-0.5 inline-block h-4 w-20" />
        ) : ar ? (
          `${imagesCount} ملفات`
        ) : (
          `${imagesCount} stored files`
        ),
      icon: FolderClosed,
      iconClass: "border-white/[0.08] bg-[#1A1A1A] text-zinc-400",
      href: "#storage",
    },
    {
      label: ar ? "المعرّف" : "RECENT SLUG",
      value: project.slug,
      icon: GitBranch,
      iconClass: "border-white/[0.08] bg-[#1A1A1A] text-zinc-400",
      mono: true,
    },
  ];

  const serviceCards = [
    {
      name: ar ? "قاعدة البيانات" : "Catalog",
      href: "#database",
      active: tablesCount > 0,
      hasErrors: false,
      stats: [
        {
          label: ar ? "الجداول" : "TABLES",
          value: tablesCount,
          dot: "bg-emerald-400",
        },
        {
          label: ar ? "السجلات" : "ROWS",
          value: totalRecords,
          dot: "bg-zinc-500",
        },
      ],
    },
    {
      name: ar ? "واجهات REST" : "REST API",
      href: "#functions",
      active: (stats?.totalRequests ?? 0) > 0,
      hasErrors: (stats?.status4xx ?? 0) + (stats?.status5xx ?? 0) > 0,
      stats: [
        { label: "4xx", value: stats?.status4xx ?? "—", dot: "bg-amber-400" },
        { label: "5xx", value: stats?.status5xx ?? "—", dot: "bg-rose-400" },
      ],
    },
    {
      name: ar ? "الوصول إلى API" : "API access",
      href: "#settings",
      active: (keysCount ?? 0) > 0,
      hasErrors: false,
      stats: [
        {
          label: ar ? "مفاتيح" : "KEYS",
          value: keysCount ?? "—",
          dot: "bg-amber-400",
        },
        {
          label: ar ? "الدور" : "Role",
          value: project.projectRole ?? "—",
          dot: "bg-rose-400",
        },
      ],
    },
    {
      name: ar ? "التخزين" : "STORAGE",
      href: "#storage",
      active: (imagesCount ?? 0) > 0 || smtpConfigured === true,
      hasErrors: false,
      stats: [
        {
          label: ar ? "ملفات" : "FILES",
          value: imagesCount ?? "—",
          dot: "bg-amber-400",
        },
        {
          label: "SMTP",
          value: smtpConfigured == null ? "—" : smtpConfigured ? 1 : 0,
          dot: smtpConfigured ? "bg-emerald-400" : "bg-rose-400",
        },
      ],
    },
  ];

  return (
    <section className="mx-auto max-w-6xl space-y-8 py-2">
      {/* Top 2-column Studio Hero (Supabase style) */}
      <div className="grid items-start gap-8 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        <div className="min-w-0 space-y-8">
          <div className="space-y-3">
            <h1 className="text-balance break-words text-3xl font-semibold tracking-tight text-white" dir="auto">
              {project.name}
            </h1>
            <div className="mt-3 flex flex-wrap gap-2">
              {[
                ["schema", ar ? "المخطط وواجهات REST" : "Schema & REST"],
                ["backup", ar ? "النسخ" : "Backups"],
                ["report", ar ? "التقارير" : "Reports"],
                ["posts", ar ? "المحتوى" : "Content"],
              ]
                .filter(([id]) =>
                  id === "report"
                    ? project.projectPermissions?.view_monitoring
                    : id === "posts"
                      ? project.projectPermissions?.write_records
                      : id === "backup"
                        ? project.projectRole === "OWNER"
                        : ["OWNER", "ADMIN"].includes(project.projectRole ?? ""),
                )
                .map(([id, label]) => (
                  <a key={id} href={"?project=" + project.id + "&tool=" + id + "#operations"} className="studio-button">
                    {label}
                  </a>
                ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span dir="ltr" className="truncate font-mono text-xs text-zinc-400">
                {fullBaseUrl}
              </span>
              <button
                type="button"
                onClick={copyBaseUrl}
                className="inline-flex h-7 items-center gap-1.5 rounded-md border border-white/[0.1] bg-[#1C1C1C] px-2.5 text-xs font-medium text-zinc-200 transition-colors hover:border-white/20 hover:text-white"
              >
                {copied ? (
                  <Check className="size-3 text-emerald-400" aria-hidden="true" />
                ) : (
                  <Copy className="size-3" aria-hidden="true" />
                )}
                <span>{copied ? (ar ? "تم النسخ" : "Copied") : ar ? "نسخ" : "Copy"}</span>
              </button>
            </div>
          </div>

          <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
            {tiles.map(({ label, value, badge, icon: Icon, iconClass, href, mono }) => {
              const inner = (
                <div className="flex items-center gap-3.5">
                  <span className={`grid size-10 shrink-0 place-items-center rounded-lg border ${iconClass}`}>
                    <Icon className="size-[18px]" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">{label}</p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2">
                      {badge ? (
                        <span className="rounded border border-white/[0.1] bg-[#1C1C1C] px-2 py-0.5 font-mono text-[11px] font-medium text-zinc-200">
                          {value}
                        </span>
                      ) : (
                        <span
                          className={`truncate text-sm font-medium text-zinc-100 ${mono ? "font-mono text-xs text-zinc-300" : ""}`}
                        >
                          {value}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
              return href ? (
                <a key={label} href={href} className="block rounded-lg p-1 transition-colors hover:bg-white/[0.03]">
                  {inner}
                </a>
              ) : (
                <div key={label} className="p-1">
                  {inner}
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: Dotted Architecture Diagram Canvas (Supabase style) */}
        <div className="bg-studio-dots relative flex min-h-[19rem] flex-col rounded-xl border border-white/[0.08] p-4">
          <div className="flex justify-end">
            <div className="inline-flex rounded-lg border border-white/[0.08] bg-[#181818] p-0.5">
              <button
                type="button"
                onClick={() => setDiagramTab("diagram")}
                aria-label={ar ? "عرض البنية" : "Architecture view"}
                className={`grid size-7 place-items-center rounded-md transition-colors ${
                  diagramTab === "diagram" ? "bg-[#262626] text-white" : "text-zinc-400 hover:text-white"
                }`}
              >
                <Network className="size-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setDiagramTab("details")}
                aria-label={ar ? "عرض الموارد" : "Resources view"}
                className={`grid size-7 place-items-center rounded-md transition-colors ${
                  diagramTab === "details" ? "bg-[#262626] text-white" : "text-zinc-400 hover:text-white"
                }`}
              >
                <Layers className="size-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="my-auto flex items-center justify-center py-4">
            {diagramTab === "diagram" ? (
              <a
                href="#database"
                className="w-full max-w-[19rem] rounded-xl border border-white/[0.1] bg-[#181818] p-4 shadow-2xl transition-colors duration-150 hover:border-emerald-400/40"
              >
                <div className="flex items-start gap-3">
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-emerald-500/30 bg-emerald-500/15 text-emerald-400">
                    <Database className="size-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-white">
                      {ar ? "قاعدة البيانات الأساسية" : "Primary Database"}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-zinc-400">
                      {ar ? "مخطط PostgreSQL معزول لكل مشروع" : "Isolated Per-Project PostgreSQL Schema"}
                    </p>
                    <p className="truncate font-mono text-[11px] text-zinc-500" dir="ltr">
                      {project.environment} · {project.slug}
                    </p>
                  </div>
                </div>
                <div
                  className="mt-3.5 flex flex-wrap items-center gap-2 border-t border-white/[0.06] pt-2.5 font-mono text-[11px] tabular-nums text-zinc-400"
                  dir="ltr"
                >
                  <span>CPU {vitals?.cpuUsage != null ? `${vitals.cpuUsage}%` : "—"}</span>
                  <span>·</span>
                  <span>RAM {vitals ? `${vitals.memoryUsagePercent}%` : "—"}</span>
                  <span>·</span>
                  <span>{tablesCount} tbls</span>
                  <span>·</span>
                  <span>{stats?.avgLatencyMs ?? 0}ms</span>
                </div>
              </a>
            ) : (
              <div className="w-full max-w-sm space-y-2.5 rounded-xl border border-white/[0.1] bg-[#181818] p-4 text-xs shadow-2xl">
                <div className="flex items-center justify-between text-zinc-300">
                  <span className="flex items-center gap-2">
                    <Server className="size-3.5 text-emerald-400" aria-hidden="true" />
                    {ar ? "ذاكرة الخادم" : "Host RAM"}
                  </span>
                  <span className="font-mono tabular-nums text-white">
                    {vitals ? `${vitals.usedMemoryMb} / ${vitals.totalMemoryMb} MB` : "—"}
                  </span>
                </div>
                <div className="flex items-center justify-between text-zinc-300">
                  <span>{ar ? "أنوية المعالج" : "CPU Cores"}</span>
                  <span className="font-mono tabular-nums text-white">
                    {vitals ? `${vitals.cpuCores} (${vitals.arch})` : "—"}
                  </span>
                </div>
                <div className="flex items-center justify-between text-zinc-300">
                  <span>{ar ? "بيئة التشغيل" : "Runtime"}</span>
                  <span className="font-mono text-white">{vitals?.nodeVersion ?? "—"}</span>
                </div>
                <div className="flex items-center justify-between text-zinc-300">
                  <span>{ar ? "حدود SQL" : "SQL Sandbox"}</span>
                  <span className="font-mono text-emerald-400">6s · 100 rows · 64MB</span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Statistics Strip (Supabase style) */}
      <div className="space-y-4 border-t border-white/[0.08] pt-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-baseline gap-6">
            <div className="flex items-baseline gap-2">
              <span className="text-lg font-semibold tabular-nums text-white">{totalRequests}</span>
              <span className="text-sm text-zinc-400">{ar ? "إجمالي الطلبات" : "Total Requests"}</span>
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-lg font-semibold tabular-nums text-white">{successRate}</span>
              <span className="text-sm text-zinc-400">{ar ? "نسبة النجاح" : "Success Rate"}</span>
            </div>
          </div>
          <div className="inline-flex rounded-lg border border-white/[0.08] bg-[#181818] p-0.5 text-xs">
            {(["5m", "1h", "24h", "7d", "30d"] as const).map((period) => (
              <button
                key={period}
                type="button"
                onClick={() => setTimeframe(period)}
                className={`rounded-md px-3 py-1.5 font-medium transition-colors ${
                  timeframe === period ? "bg-[#262626] text-white" : "text-zinc-400 hover:text-white"
                }`}
              >
                {ar
                  ? (
                      {
                        "5m": "٥ د",
                        "1h": "ساعة",
                        "24h": "يوم",
                        "7d": "أسبوع",
                        "30d": "٣٠ يومًا",
                      } as const
                    )[period]
                  : period}
              </button>
            ))}
          </div>
        </div>

        {stats && vitalsData && stats.totalRequests > 0 ? (
          <RequestHistory points={vitalsData.points} ar={ar} />
        ) : errorStatus === null && !stats ? (
          <div role="status" aria-busy="true" aria-label={ar ? "جارٍ تحميل القياسات…" : "Loading metrics…"} className="space-y-2">
            <span className="sr-only">{ar ? "جارٍ تحميل القياسات…" : "Loading metrics…"}</span>
            <ShimmerBlock className="h-24 w-full rounded-lg" />
          </div>
        ) : (
          <p role="status" className="text-sm text-zinc-400">
            {errorStatus !== null
              ? ar
                ? "القياسات غير متاحة"
                : "Metrics unavailable"
              : ar
                ? "لا توجد طلبات مسجّلة"
                : "No requests recorded"}
          </p>
        )}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {serviceCards.map((card) => (
            <a
              key={card.name}
              href={card.href}
              className="group flex flex-col justify-between rounded-xl border border-white/[0.08] bg-[#171717] p-4 transition-colors duration-150 hover:border-white/[0.16] hover:bg-[#1D1D1D]"
            >
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-200">{card.name}</h2>
                  <div className="flex items-center gap-3 text-[10px] font-medium uppercase tracking-wider text-zinc-400">
                    {card.stats.map((stat) => (
                      <span key={stat.label} className="inline-flex items-center gap-1">
                        <span className={`size-1.5 rounded-full ${stat.dot}`} aria-hidden="true" />
                        {stat.label}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="flex items-center gap-6">
                  {card.stats.map((stat) => (
                    <span key={stat.label} className="text-xl font-semibold tabular-nums text-white">
                      {stat.value}
                    </span>
                  ))}
                </div>
              </div>
              <div className="mt-4"></div>
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}

import os from "os";
import { prisma } from "./db";
import { cacheKey, cacheRemember } from "./cache";
import { SystemVitals, TelemetryStats } from "../types";

function getCpuTimes(cpus: ReturnType<typeof os.cpus>) {
  let total = 0;
  let idle = 0;
  for (const { times } of cpus) {
    total += times.user + times.nice + times.sys + times.idle + times.irq;
    idle += times.idle;
  }
  return { total, idle, sampledAt: performance.now() };
}

let lastCpuTimes = getCpuTimes(os.cpus());
let cpuPercent: number | null = null;

export function getSystemVitals(): SystemVitals {
  const cpus = os.cpus();
  const sample = getCpuTimes(cpus);
  if (sample.sampledAt - lastCpuTimes.sampledAt >= 1_000) {
    const totalDelta = sample.total - lastCpuTimes.total;
    const idleDelta = sample.idle - lastCpuTimes.idle;
    cpuPercent = totalDelta > 0 ? Math.min(100, Math.max(0, Math.round((1 - idleDelta / totalDelta) * 100))) : null;
    lastCpuTimes = sample;
  }

  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const usedMem = totalMem - freeMem;

  return {
    cpuUsage: cpuPercent,
    cpuModel: cpus[0]?.model ?? "Unknown",
    cpuCores: cpus.length,
    totalMemoryMb: Math.round(totalMem / (1024 * 1024)),
    usedMemoryMb: Math.round(usedMem / (1024 * 1024)),
    freeMemoryMb: Math.round(freeMem / (1024 * 1024)),
    memoryUsagePercent: Math.round((usedMem / totalMem) * 100),
    uptimeSeconds: Math.round(os.uptime()),
    platform: os.platform(),
    arch: os.arch(),
    nodeVersion: process.version,
    timestamp: new Date().toISOString(),
  };
}

const telemetryWindowSeconds = 5 * 60;
const telemetryCacheDurationMs = 3_000;
const trendCacheDurationMs = 10_000;

async function queryTelemetryStats(
  now: number,
  projectId?: string,
  seconds = telemetryWindowSeconds,
): Promise<TelemetryStats> {
  const groups = await prisma.telemetryEvent.groupBy({
    by: ["statusCode"],
    where: {
      createdAt: { gte: new Date(now - seconds * 1000) },
      path: projectId ? { startsWith: "/api/v1/projects/" + projectId + "/" } : undefined,
    },
    _count: { _all: true },
    _sum: { durationMs: true },
  });
  let totalRequests = 0;
  let totalLatency = 0;
  let status2xx = 0;
  let status4xx = 0;
  let status5xx = 0;
  for (const group of groups) {
    const count = group._count._all;
    totalRequests += count;
    totalLatency += group._sum.durationMs ?? 0;
    if (group.statusCode >= 200 && group.statusCode < 300) status2xx += count;
    if (group.statusCode >= 400 && group.statusCode < 500) status4xx += count;
    if (group.statusCode >= 500 && group.statusCode < 600) status5xx += count;
  }

  return {
    totalRequests,
    avgLatencyMs: totalRequests ? Math.round((totalLatency / totalRequests) * 10) / 10 : 0,
    requestsPerSecond: Math.round((totalRequests / seconds) * 100) / 100,
    successRate: totalRequests ? Math.round((status2xx / totalRequests) * 100) : 0,
    status2xx,
    status4xx,
    status5xx,
  };
}

export function getTelemetryStats(projectId?: string, seconds = telemetryWindowSeconds): Promise<TelemetryStats> {
  return cacheRemember(
    cacheKey("telemetry", "stats", projectId ?? "platform", seconds),
    telemetryCacheDurationMs,
    () => queryTelemetryStats(Date.now(), projectId, seconds),
  );
}

export const windows = { "5m": 300, "1h": 3600, "24h": 86400, "7d": 604800, "30d": 2592000 };
export function trend(projectId: string, period: keyof typeof windows) {
  return cacheRemember(cacheKey("telemetry", "trend", projectId, period), trendCacheDurationMs, () =>
    queryTrend(projectId, period),
  );
}

async function queryTrend(projectId: string, period: keyof typeof windows) {
  const seconds = windows[period],
    end = Date.now(),
    start = end - seconds * 1000;
  const width = (seconds * 1000) / 20;
  const rows = await prisma.$queryRaw<{ bucket: number; requests: number; errors: number }[]>`
 SELECT FLOOR((EXTRACT(EPOCH FROM "createdAt") * 1000 - ${start}) / ${width})::int AS bucket,
 COUNT(*)::int AS requests,
 SUM(CASE WHEN "statusCode">=400 THEN 1 ELSE 0 END)::int AS errors
 FROM "TelemetryEvent" WHERE "createdAt">=${new Date(start)} AND "createdAt"<${new Date(end)} AND "path" LIKE ${"/api/v1/projects/" + projectId + "/%"}
 GROUP BY bucket ORDER BY bucket`;
  return Array.from({ length: 20 }, (_, i) => {
    const row = rows.find((r) => Number(r.bucket) === i);
    return { at: start + width * i, requests: Number(row?.requests ?? 0), errors: Number(row?.errors ?? 0) };
  });
}

export interface PlatformTelemetrySummary {
  stats: TelemetryStats & { p95LatencyMs: number };
  points: { at: number; requests: number; errors4xx: number; errors5xx: number; avgLatencyMs: number }[];
  topEndpoints: { method: string; path: string; count: number; errors: number; avgLatencyMs: number }[];
  recentFailures: {
    id: string;
    method: string;
    path: string;
    statusCode: number;
    durationMs: number;
    createdAt: string;
  }[];
}

export function getPlatformTelemetrySummary(period: keyof typeof windows): Promise<PlatformTelemetrySummary> {
  return cacheRemember(cacheKey("monitoring", "platform-summary", period), 5_000, async () => {
    const seconds = windows[period];
    const end = Date.now();
    const start = end - seconds * 1000;
    const startDate = new Date(start);
    const endDate = new Date(end);
    const buckets = 24;
    const width = (seconds * 1000) / buckets;

    const [stats, p95Rows, bucketRows, endpointRows, failureRows] = await Promise.all([
      getTelemetryStats(undefined, seconds),
      prisma.$queryRaw<{ p95: number }[]>`
        SELECT COALESCE(PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY "durationMs"), 0)::float8 AS p95
        FROM "TelemetryEvent"
        WHERE "createdAt" >= ${startDate} AND "createdAt" < ${endDate}
      `,
      prisma.$queryRaw<{ bucket: number; requests: number; errors4xx: number; errors5xx: number; avg_latency_ms: number }[]>`
        SELECT FLOOR((EXTRACT(EPOCH FROM "createdAt") * 1000 - ${start}) / ${width})::int AS bucket,
          COUNT(*)::int AS requests,
          SUM(CASE WHEN "statusCode" >= 400 AND "statusCode" < 500 THEN 1 ELSE 0 END)::int AS errors4xx,
          SUM(CASE WHEN "statusCode" >= 500 THEN 1 ELSE 0 END)::int AS errors5xx,
          COALESCE(AVG("durationMs"), 0)::float8 AS avg_latency_ms
        FROM "TelemetryEvent"
        WHERE "createdAt" >= ${startDate} AND "createdAt" < ${endDate}
        GROUP BY bucket
        ORDER BY bucket
      `,
      prisma.$queryRaw<{ method: string; path: string; count: number; errors: number; avg_latency_ms: number }[]>`
        SELECT "method", "path",
          COUNT(*)::int AS count,
          SUM(CASE WHEN "statusCode" >= 400 THEN 1 ELSE 0 END)::int AS errors,
          COALESCE(AVG("durationMs"), 0)::float8 AS avg_latency_ms
        FROM "TelemetryEvent"
        WHERE "createdAt" >= ${startDate} AND "createdAt" < ${endDate}
        GROUP BY "method", "path"
        ORDER BY count DESC
        LIMIT 10
      `,
      prisma.telemetryEvent.findMany({
        where: { createdAt: { gte: startDate, lt: endDate }, statusCode: { gte: 400 } },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 25,
        select: { id: true, method: true, path: true, statusCode: true, durationMs: true, createdAt: true },
      }),
    ]);

    const bucketMap = new Map(bucketRows.map((row) => [Number(row.bucket), row]));
    const points = Array.from({ length: buckets }, (_, i) => {
      const row = bucketMap.get(i);
      return {
        at: start + width * i,
        requests: Number(row?.requests ?? 0),
        errors4xx: Number(row?.errors4xx ?? 0),
        errors5xx: Number(row?.errors5xx ?? 0),
        avgLatencyMs: Math.round(Number(row?.avg_latency_ms ?? 0) * 10) / 10,
      };
    });

    return {
      stats: {
        ...stats,
        p95LatencyMs: Math.round(Number(p95Rows[0]?.p95 ?? 0) * 10) / 10,
      },
      points,
      topEndpoints: endpointRows.map((row) => ({
        method: row.method,
        path: row.path,
        count: Number(row.count ?? 0),
        errors: Number(row.errors ?? 0),
        avgLatencyMs: Math.round(Number(row.avg_latency_ms ?? 0) * 10) / 10,
      })),
      recentFailures: failureRows.map((row) => ({
        ...row,
        durationMs: Math.round(row.durationMs * 10) / 10,
        createdAt: row.createdAt.toISOString(),
      })),
    };
  });
}

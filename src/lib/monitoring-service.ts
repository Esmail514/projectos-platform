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

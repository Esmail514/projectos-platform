import os from "os";
import { prisma } from "./db";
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
let telemetryCache: { until: number; stats: Promise<TelemetryStats> } | undefined;

async function queryTelemetryStats(now: number, projectId?: string): Promise<TelemetryStats> {
  const groups = await prisma.telemetryEvent.groupBy({
    by: ["statusCode"],
    where: {
      createdAt: { gte: new Date(now - telemetryWindowSeconds * 1000) },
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
    requestsPerSecond: Math.round(totalRequests / telemetryWindowSeconds * 100) / 100,
    successRate: totalRequests ? Math.round(status2xx / totalRequests * 100) : 0,
    status2xx,
    status4xx,
    status5xx,
  };
}

export function getTelemetryStats(projectId?: string): Promise<TelemetryStats> {
  const now = Date.now();
  if (projectId) return queryTelemetryStats(now, projectId);
  if (telemetryCache && telemetryCache.until > now) return telemetryCache.stats;

  const stats = queryTelemetryStats(now).catch((error: unknown) => {
    if (telemetryCache?.stats === stats) telemetryCache = undefined;
    throw error;
  });
  telemetryCache = { until: now + telemetryCacheDurationMs, stats };
  return stats;
}

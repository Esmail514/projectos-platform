import { CronExpressionParser } from "cron-parser";
import { randomUUID } from "node:crypto";
import { prisma } from "./db";
import { backup, removeBackup } from "./backups";
import { syncSource, webhook, available } from "./connectors";
import { getSystemVitals, getTelemetryStats, trend } from "./monitoring-service";
import { savedSecret } from "./vault";
import { sendTelegramAlert, sendDiscordAlert } from "./notifier";
import { audit, check, InputError, putResource } from "./service";
import { runFunction } from "./functions";
import { syncAllActiveProjects } from "./analytics-sync";
export function nextRun(cron: string) {
  try {
    if (cron.trim().split(/\s+/).length !== 5) throw Error();
    return CronExpressionParser.parse(cron, { tz: "UTC" }).next().toDate();
  } catch {
    throw new InputError("Expected a five-field UTC cron schedule");
  }
}
export async function report(projectId: string) {
  const [stats, points, errors, backups] = await Promise.all([
    getTelemetryStats(projectId, 604800),
    trend(projectId, "7d"),
    prisma.telemetryEvent.groupBy({
      by: ["path"],
      where: {
        path: { startsWith: "/api/v1/projects/" + projectId + "/" },
        statusCode: { gte: 400 },
        createdAt: { gte: new Date(Date.now() - 604800000) },
      },
      _count: true,
      orderBy: { _count: { path: "desc" } },
      take: 10,
    }),
    prisma.backup.count({ where: { projectId, createdAt: { gte: new Date(Date.now() - 604800000) } } }),
  ]);
  return { stats, points, errors, backups };
}
async function notify(projectId: string, message: string) {
  const config = await prisma.alertConfig.findUnique({ where: { id: "default" } });
  const results: Promise<boolean>[] = [];
  if (config?.isTelegramEnabled && config.telegramBotToken && config.telegramChatId)
    results.push(sendTelegramAlert(savedSecret(config.telegramBotToken, "telegram")!, config.telegramChatId, message));
  if (config?.isDiscordEnabled && config.discordWebhook)
    results.push(sendDiscordAlert(savedSecret(config.discordWebhook, "discord")!, "ProjectOS", message));
  for (const s of available(projectId).filter((x) => x.type === "webhook" && x.name === "alerts"))
    results.push(
      webhook(projectId, s.name, { message }, randomUUID())
        .then(() => true)
        .catch(() => false),
    );
  return results.length === 0 || (await Promise.all(results)).some(Boolean);
}
export async function evaluateAlerts(projectId: string, cpu: number | null) {
  const [stats, config, settings, last] = await Promise.all([
    getTelemetryStats(projectId),
    prisma.alertConfig.findUnique({ where: { id: "default" } }),
    prisma.resource.findUnique({ where: { projectId_kind_name: { projectId, kind: "policy", name: "monitor" } } }),
    prisma.resource.findUnique({ where: { projectId_kind_name: { projectId, kind: "state", name: "health" } } }),
  ]);
  const { latency = 1000, errors = 5, processor = config?.cpuThreshold ?? 85 } = JSON.parse(settings?.value ?? "{}");
  const reasons = [
    ...(cpu !== null && cpu >= processor ? ["host CPU"] : []),
    ...(stats.status5xx >= errors ? ["HTTP 5xx"] : []),
    ...(stats.avgLatencyMs >= latency ? ["API latency"] : []),
  ];
  const previous = JSON.parse(last?.value ?? "[]") as string[];
  if (cpu === null && previous.includes("host CPU")) reasons.push("host CPU");
  if (!!previous.length === !!reasons.length) return;
  const action = reasons.length ? "ALERT_OPEN" : "ALERT_RESOLVED";
  const message = projectId + " · " + action + " · " + (reasons.length ? reasons : previous).join(", ");
  if (await notify(projectId, message)) {
    await putResource(projectId, "state", "health", reasons);
    await audit(projectId, "worker", action, message);
  }
}
export async function processJobs() {
  const now = new Date();
  const due = await prisma.job.findMany({
    where: {
      project: { status: "active" },
      nextRun: { lte: now },
      OR: [{ leaseUntil: null }, { leaseUntil: { lt: now } }],
    },
    orderBy: { nextRun: "asc" },
    take: 25,
  });
  for (const job of due) {
    const leaseId = randomUUID(),
      { id, projectId, kind } = job;
    const eventId = job.runKey ?? id + "-" + job.nextRun!.getTime();
    const claimed = await prisma.job.updateMany({
      where: { id, nextRun: job.nextRun, OR: [{ leaseUntil: null }, { leaseUntil: { lt: now } }] },
      data: { runKey: eventId, leaseUntil: new Date(Date.now() + 180000), leaseId },
    });
    if (!claimed.count) continue;
    let result: string,
      attempts = 0,
      next = job.cron ? nextRun(job.cron) : null;
    try {
      const { name, input } = JSON.parse(job.payload);

      let output: unknown;
      if (kind === "backup") {
        const rec =
          (await prisma.backup.findUnique({ where: { id: eventId } })) ?? (await backup(projectId, "worker", eventId));
        output = { id: rec.id };
        const expired = await prisma.backup.findMany({
          where: { projectId, id: { startsWith: id + "-" } },
          orderBy: { createdAt: "desc" },
          skip: 14,
        });
        for (const item of expired) await removeBackup(projectId, item.id);
      } else if (kind === "report") {
        const data = await report(projectId);
        await putResource(projectId, "report", eventId, data);
        output = data.stats;
        await notify(
          projectId,
          projectId + " · 7d · " + data.stats.totalRequests + " requests · " + data.stats.status5xx + " server errors",
        );
      } else if (kind === "sync") {
        await syncSource(projectId, name);
        output = { synced: name };
      } else if (kind === "function") output = await runFunction(projectId, name, input);
      else if (kind === "webhook") output = await webhook(projectId, name, input, eventId);
      else throw Error();
      result = JSON.stringify({ ok: true, output: JSON.stringify(output).slice(0, 2000) });
      await audit(projectId, "worker", "JOB_COMPLETE", job.name);
    } catch {
      attempts = job.attempts + 1;
      result = JSON.stringify({ ok: false, attempts });
      if (attempts < 3) next = new Date(Date.now() + 60000 * attempts);
      else {
        attempts = 0;
        await notify(projectId, projectId + " · Failed task · " + job.name).catch(() => false);
      }
      await audit(projectId, "worker", "JOB_FAILED", job.name);
    }
    await prisma.job.updateMany({
      where: { id, leaseId },
      data: {
        runKey: attempts ? eventId : null,
        leaseUntil: null,
        leaseId: null,
        nextRun: next,
        result,
        lastRun: new Date(),
        attempts,
      },
    });
  }
}
export function validateJob(projectId: string, kind: string, name: string) {
  check(["report", "sync", "backup", "function", "webhook"].includes(kind));
  if (kind === "sync" || kind === "webhook")
    check(
      available(projectId).some((s) => s.name === name && (kind === "webhook") === (s.type === "webhook")),
      "Configure a connection first",
    );
}
const syncState = globalThis as typeof globalThis & {
  __projectosLastClickHouseSync?: number;
  __projectosLastCleanup?: number;
};
export async function tick() {
  await processJobs();
  const now = Date.now();
  if (now - (syncState.__projectosLastClickHouseSync ?? 0) > 120_000) {
    syncState.__projectosLastClickHouseSync = now;
    await syncAllActiveProjects().catch(() => console.error("ClickHouse periodic sync failed"));
  }
  const cpu = getSystemVitals().cpuUsage;
  for (const { id } of await prisma.project.findMany({ where: { status: "active" }, select: { id: true } })) {
    try {
      await evaluateAlerts(id, cpu);
    } catch {
      console.error("Alert evaluation failed", id);
    }
  }
  if (now - (syncState.__projectosLastCleanup ?? 0) > 300_000) {
    syncState.__projectosLastCleanup = now;
    const expired = new Date(now);
    const telemetryCutoff = new Date(now - 35 * 86400000);
    await Promise.all([
      prisma.session.deleteMany({ where: { expiresAt: { lt: expired } } }),
      prisma.appSession.deleteMany({ where: { expiresAt: { lt: expired } } }),
      prisma.invitation.deleteMany({ where: { expiresAt: { lt: expired } } }),
      prisma.telemetryEvent.deleteMany({ where: { createdAt: { lt: telemetryCutoff } } }),
    ]);
  }
}

import test from "node:test";
import assert from "node:assert/strict";
import { closeCache, cacheDiagnostics } from "../src/lib/cache.ts";
import { prisma } from "../src/lib/db.ts";
import { getServerMonitorSnapshot } from "../src/lib/server-monitor.ts";

test.after(async () => {
  await closeCache();
  await prisma.$disconnect().catch(() => {});
});

test("server-monitor collects host, cpu, memory, storage, network, and process metrics", async () => {
  const first = await getServerMonitorSnapshot();
  assert.ok(first.host.hostname);
  assert.ok(first.host.nodeVersion.startsWith("v"));
  assert.ok(first.cpu.cores >= 1);
  assert.ok(first.cpu.breakdown.totalPct >= 0 && first.cpu.breakdown.totalPct <= 100);
  assert.ok(first.memory.totalBytes > 0);
  assert.ok(first.memory.usagePct >= 0 && first.memory.usagePct <= 100);
  assert.ok(first.storage.filesystems.length >= 1);
  assert.ok(Array.isArray(first.network.interfaces));
  assert.ok(Array.isArray(first.processes));
  assert.ok(first.history.length >= 1);

  if (process.platform === "linux") {
    assert.ok(first.cpu.perCore.length === first.cpu.cores);
    assert.ok(first.processes.length >= 1);
    assert.ok(first.processes.some((p) => p.pid > 0 && p.rssBytes > 0));
  }

  // Subsequent cached read returns cleanly
  const cached = await getServerMonitorSnapshot();
  assert.equal(cached.sampledAt, first.sampledAt);
});

test("cacheDiagnostics returns safe status without leaking connection strings", async () => {
  const diag = await cacheDiagnostics();
  assert.ok(diag.driver === "memory" || diag.driver === "redis");
  assert.equal(typeof diag.connected, "boolean");
  assert.equal(typeof diag.memoryEntries, "number");
  assert.equal("redisUrl" in diag, false);
});

import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import { promisify } from "node:util";
import { cacheDiagnostics, type CacheDiagnostics } from "./cache";
import { clickhouseDiagnostics, type ClickHouseDiagnostics } from "./clickhouse";
import { prisma } from "./db";

const execFileAsync = promisify(execFile);

export interface CpuBreakdown {
  totalPct: number;
  userPct: number;
  nicePct: number;
  systemPct: number;
  iowaitPct: number;
  irqPct: number;
  softirqPct: number;
  stealPct: number;
  idlePct: number;
}

export interface CoreStat {
  core: string;
  totalPct: number;
  userPct: number;
  systemPct: number;
  iowaitPct: number;
}

export interface PressureMetric {
  someAvg10: number;
  someAvg60: number;
  someAvg300: number;
  fullAvg10: number | null;
  fullAvg60: number | null;
  fullAvg300: number | null;
}

export interface FilesystemStat {
  device: string;
  mountPoint: string;
  fsType: string;
  totalBytes: number;
  usedBytes: number;
  availableBytes: number;
  usagePct: number;
  inodesTotal: number;
  inodesUsed: number;
  inodesPct: number;
}

export interface DiskIoStat {
  device: string;
  readBytesPerSec: number;
  writeBytesPerSec: number;
  readIops: number;
  writeIops: number;
  ioUtilPct: number;
  totalReadBytes: number;
  totalWriteBytes: number;
}

export interface NetworkInterfaceStat {
  name: string;
  kind: "physical" | "tunnel" | "bridge" | "loopback";
  addresses: string[];
  rxBytesPerSec: number;
  txBytesPerSec: number;
  rxPacketsPerSec: number;
  txPacketsPerSec: number;
  totalRxBytes: number;
  totalTxBytes: number;
  rxErrors: number;
  txErrors: number;
  rxDrops: number;
  txDrops: number;
}

export interface ProcessStat {
  pid: number;
  ppid: number;
  user: string;
  name: string;
  serviceUnit: string | null;
  state: string;
  threads: number;
  cpuPct: number;
  rssBytes: number;
  memPct: number;
}

export interface SystemdServiceStat {
  unit: string;
  scope: "user" | "system";
  description: string;
  loadState: string;
  activeState: string;
  subState: string;
  mainPid: number;
  memoryBytes: number | null;
  cpuSeconds: number | null;
  restarts: number | null;
  activeSince: string | null;
}

export interface PostgresDiagnostics {
  connected: boolean;
  latencyMs: number;
  version: string;
  database: string;
  databaseSizeBytes: number;
  maxConnections: number;
  connections: {
    total: number;
    active: number;
    idle: number;
    idleInTransaction: number;
    waiting: number;
  };
  cacheHitRatioPct: number | null;
  xactCommit: number;
  xactRollback: number;
  deadlocks: number;
  catalog: {
    usersTotal: number;
    usersActive: number;
    activeSessions: number;
    projectsTotal: number;
    projectsActive: number;
    tablesTotal: number;
    recordsTotal: number;
    jobsTotal: number;
    jobsPending: number;
    jobsFailed: number;
    backupsTotal: number;
    backupsTotalBytes: number;
    telemetry24h: number;
    auditLogsTotal: number;
  };
}

export interface ServerHistoryPoint {
  timestamp: string;
  cpuPct: number;
  iowaitPct: number;
  memPct: number;
  swapPct: number;
  load1: number;
  rxBytesPerSec: number;
  txBytesPerSec: number;
  diskReadBytesPerSec: number;
  diskWriteBytesPerSec: number;
}

export interface ServerMonitorSnapshot {
  sampledAt: string;
  host: {
    hostname: string;
    osName: string;
    platform: string;
    kernel: string;
    arch: string;
    nodeVersion: string;
    release: string;
    timezone: string;
    uptimeSeconds: number;
    processUptimeSeconds: number;
    pid: number;
    visibleProcesses: number;
  };
  cpu: {
    model: string;
    cores: number;
    speedMhz: number;
    loadAvg: [number, number, number];
    tasksRunning: number;
    tasksTotal: number;
    breakdown: CpuBreakdown;
    perCore: CoreStat[];
    pressure: {
      cpu: PressureMetric | null;
      memory: PressureMetric | null;
      io: PressureMetric | null;
    };
  };
  memory: {
    totalBytes: number;
    usedBytes: number;
    availableBytes: number;
    freeBytes: number;
    activeBytes: number;
    cachedBytes: number;
    buffersBytes: number;
    usagePct: number;
    swapTotalBytes: number;
    swapUsedBytes: number;
    swapFreeBytes: number;
    swapPct: number;
    nodeProcess: {
      rssBytes: number;
      heapUsedBytes: number;
      heapTotalBytes: number;
      externalBytes: number;
    };
  };
  storage: {
    filesystems: FilesystemStat[];
    diskIo: DiskIoStat[];
    totalReadBytesPerSec: number;
    totalWriteBytesPerSec: number;
  };
  network: {
    interfaces: NetworkInterfaceStat[];
    totalRxBytesPerSec: number;
    totalTxBytesPerSec: number;
    totalRxBytes: number;
    totalTxBytes: number;
  };
  processes: ProcessStat[];
  services: SystemdServiceStat[];
  engines: {
    postgres: PostgresDiagnostics;
    redis: CacheDiagnostics;
    clickhouse: ClickHouseDiagnostics;
  };
  operations: {
    alerts: {
      isTelegramEnabled: boolean;
      telegramBotTokenConfigured: boolean;
      isDiscordEnabled: boolean;
      discordWebhookConfigured: boolean;
      cpuThreshold: number;
      updatedAt: string | null;
    };
    activeIncidents: {
      projectId: string;
      projectName: string;
      reasons: string[];
      updatedAt: string;
    }[];
    recentJobs: {
      id: string;
      projectId: string;
      projectName: string;
      name: string;
      kind: string;
      cron: string | null;
      attempts: number;
      lastRun: string | null;
      nextRun: string | null;
      ok: boolean | null;
    }[];
    recentAuditLogs: {
      id: string;
      projectId: string | null;
      projectName: string | null;
      action: string;
      target: string;
      ipAddress: string | null;
      actorId: string | null;
      createdAt: string;
    }[];
  };
  history: ServerHistoryPoint[];
}

interface CpuRaw {
  user: number;
  nice: number;
  sys: number;
  idle: number;
  iowait: number;
  irq: number;
  softirq: number;
  steal: number;
  total: number;
}

interface NetRaw {
  rxBytes: number;
  rxPackets: number;
  rxErrs: number;
  rxDrop: number;
  txBytes: number;
  txPackets: number;
  txErrs: number;
  txDrop: number;
}

interface DiskRaw {
  readIos: number;
  readSectors: number;
  writeIos: number;
  writeSectors: number;
  ioMs: number;
}

interface MonitorRuntime {
  lastCpu?: { at: number; agg: CpuRaw; cores: Map<string, CpuRaw> };
  lastNet?: { at: number; ifaces: Map<string, NetRaw> };
  lastDisk?: { at: number; devices: Map<string, DiskRaw> };
  lastProcs?: { at: number; totalCpuTicks: number; pids: Map<number, number> };
  lastHistoryAt: number;
  history: ServerHistoryPoint[];
  cached?: { at: number; snapshot: ServerMonitorSnapshot };
  inFlight?: Promise<ServerMonitorSnapshot>;
  uidMap?: Map<number, string>;
  osName?: string;
}

const globalScope = globalThis as typeof globalThis & { __projectosServerMonitor?: MonitorRuntime };
const monitor: MonitorRuntime = (globalScope.__projectosServerMonitor ??= {
  lastHistoryAt: 0,
  history: [],
});

const CACHE_TTL_MS = 1_500;
const HISTORY_LIMIT = 60;
const HISTORY_MIN_INTERVAL_MS = 1_800;

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function parseCpuLine(parts: string[]): CpuRaw {
  const nums = parts.slice(1, 9).map((val) => Number(val) || 0);
  const [user = 0, nice = 0, sys = 0, idle = 0, iowait = 0, irq = 0, softirq = 0, steal = 0] = nums;
  return {
    user,
    nice,
    sys,
    idle,
    iowait,
    irq,
    softirq,
    steal,
    total: user + nice + sys + idle + iowait + irq + softirq + steal,
  };
}

function diffCpu(prev: CpuRaw, next: CpuRaw): CpuBreakdown {
  const totalDelta = next.total - prev.total;
  if (totalDelta <= 0) {
    return {
      totalPct: 0,
      userPct: 0,
      nicePct: 0,
      systemPct: 0,
      iowaitPct: 0,
      irqPct: 0,
      softirqPct: 0,
      stealPct: 0,
      idlePct: 100,
    };
  }
  const pct = (field: keyof CpuRaw) => Math.min(100, Math.max(0, round1(((next[field] - prev[field]) / totalDelta) * 100)));
  const idlePct = pct("idle");
  return {
    totalPct: Math.min(100, Math.max(0, round1((1 - (next.idle - prev.idle) / totalDelta) * 100))),
    userPct: pct("user"),
    nicePct: pct("nice"),
    systemPct: pct("sys"),
    iowaitPct: pct("iowait"),
    irqPct: pct("irq"),
    softirqPct: pct("softirq"),
    stealPct: pct("steal"),
    idlePct,
  };
}

async function readProcStatRaw(): Promise<{ agg: CpuRaw; cores: Map<string, CpuRaw> } | null> {
  try {
    const raw = await fs.readFile("/proc/stat", "utf8");
    let agg: CpuRaw | null = null;
    const cores = new Map<string, CpuRaw>();
    for (const line of raw.split("\n")) {
      if (!line.startsWith("cpu")) continue;
      const parts = line.trim().split(/\s+/);
      const name = parts[0];
      if (name === "cpu") agg = parseCpuLine(parts);
      else if (/^cpu\d+$/.test(name)) cores.set(name, parseCpuLine(parts));
    }
    return agg ? { agg, cores } : null;
  } catch {
    return null;
  }
}

async function readPressureFile(kind: "cpu" | "memory" | "io"): Promise<PressureMetric | null> {
  try {
    const raw = await fs.readFile(`/proc/pressure/${kind}`, "utf8");
    const parseLine = (prefix: string) => {
      const line = raw.split("\n").find((l) => l.startsWith(prefix));
      if (!line) return null;
      const getVal = (key: string) => {
        const m = line.match(new RegExp(`${key}=([0-9.]+)`));
        return m ? Number(m[1]) : 0;
      };
      return {
        avg10: getVal("avg10"),
        avg60: getVal("avg60"),
        avg300: getVal("avg300"),
      };
    };
    const some = parseLine("some");
    if (!some) return null;
    const full = parseLine("full");
    return {
      someAvg10: some.avg10,
      someAvg60: some.avg60,
      someAvg300: some.avg300,
      fullAvg10: full ? full.avg10 : null,
      fullAvg60: full ? full.avg60 : null,
      fullAvg300: full ? full.avg300 : null,
    };
  } catch {
    return null;
  }
}

async function readOsName(): Promise<string> {
  if (monitor.osName) return monitor.osName;
  try {
    const raw = await fs.readFile("/etc/os-release", "utf8");
    const match = raw.match(/^PRETTY_NAME=(?:"([^"]+)"|(.+))$/m);
    const name = (match?.[1] ?? match?.[2] ?? "").trim();
    if (name) {
      monitor.osName = name;
      return name;
    }
  } catch {
    // Fallback below
  }
  const fallback = `${os.type()} ${os.release()}`;
  monitor.osName = fallback;
  return fallback;
}

async function readUidMap(): Promise<Map<number, string>> {
  if (monitor.uidMap) return monitor.uidMap;
  const map = new Map<number, string>();
  try {
    const raw = await fs.readFile("/etc/passwd", "utf8");
    for (const line of raw.split("\n")) {
      if (!line || line.startsWith("#")) continue;
      const parts = line.split(":");
      const user = parts[0];
      const uid = Number(parts[2]);
      if (user && Number.isInteger(uid)) map.set(uid, user);
    }
  } catch {
    // Ignore on non-POSIX systems
  }
  monitor.uidMap = map;
  return map;
}

async function readMemoryStats() {
  const procMem = process.memoryUsage();
  const nodeProcess = {
    rssBytes: procMem.rss,
    heapUsedBytes: procMem.heapUsed,
    heapTotalBytes: procMem.heapTotal,
    externalBytes: procMem.external,
  };
  try {
    const raw = await fs.readFile("/proc/meminfo", "utf8");
    const kb = (key: string) => {
      const m = raw.match(new RegExp(`^${key}:\\s+(\\d+)\\s+kB`, "m"));
      return m ? Number(m[1]) * 1024 : 0;
    };
    const totalBytes = kb("MemTotal") || os.totalmem();
    const freeBytes = kb("MemFree");
    const availableBytes = kb("MemAvailable") || freeBytes;
    const buffersBytes = kb("Buffers");
    const cachedBytes = kb("Cached") + kb("SReclaimable");
    const activeBytes = kb("Active");
    const usedBytes = Math.max(0, totalBytes - availableBytes);
    const swapTotalBytes = kb("SwapTotal");
    const swapFreeBytes = kb("SwapFree");
    const swapUsedBytes = Math.max(0, swapTotalBytes - swapFreeBytes);

    return {
      totalBytes,
      usedBytes,
      availableBytes,
      freeBytes,
      activeBytes,
      cachedBytes,
      buffersBytes,
      usagePct: totalBytes > 0 ? round1((usedBytes / totalBytes) * 100) : 0,
      swapTotalBytes,
      swapUsedBytes,
      swapFreeBytes,
      swapPct: swapTotalBytes > 0 ? round1((swapUsedBytes / swapTotalBytes) * 100) : 0,
      nodeProcess,
    };
  } catch {
    const totalBytes = os.totalmem();
    const freeBytes = os.freemem();
    const usedBytes = Math.max(0, totalBytes - freeBytes);
    return {
      totalBytes,
      usedBytes,
      availableBytes: freeBytes,
      freeBytes,
      activeBytes: usedBytes,
      cachedBytes: 0,
      buffersBytes: 0,
      usagePct: totalBytes > 0 ? round1((usedBytes / totalBytes) * 100) : 0,
      swapTotalBytes: 0,
      swapUsedBytes: 0,
      swapFreeBytes: 0,
      swapPct: 0,
      nodeProcess,
    };
  }
}

async function readFilesystems(): Promise<FilesystemStat[]> {
  const candidates: { device: string; mountPoint: string; fsType: string }[] = [];
  const seenMounts = new Set<string>();
  const seenDevices = new Set<string>();
  try {
    const raw = await fs.readFile("/proc/mounts", "utf8");
    for (const line of raw.split("\n")) {
      if (!line) continue;
      const [device, mountPoint, fsType] = line.split(/\s+/);
      if (!device || !mountPoint || !fsType) continue;
      if (fsType === "squashfs" || fsType === "iso9660" || fsType === "autofs") continue;
      if (mountPoint.includes("/var/lib/docker/") || mountPoint.startsWith("/snap/")) continue;
      const isRealBlock = device.startsWith("/dev/") && !device.startsWith("/dev/loop");
      const isRoot = mountPoint === "/";
      if (!isRealBlock && !isRoot) continue;
      if (seenMounts.has(mountPoint) || (isRealBlock && seenDevices.has(device) && !isRoot)) continue;
      seenMounts.add(mountPoint);
      seenDevices.add(device);
      candidates.push({ device, mountPoint, fsType });
    }
  } catch {
    candidates.push({ device: "root", mountPoint: "/", fsType: "unknown" });
  }
  if (!candidates.length) candidates.push({ device: "root", mountPoint: "/", fsType: "unknown" });

  const results = await Promise.allSettled(
    candidates.map(async (item) => {
      const stat = await fs.statfs(item.mountPoint);
      const bsize = Number(stat.bsize) || 4096;
      const totalBytes = Number(stat.blocks) * bsize;
      const freeBytes = Number(stat.bfree) * bsize;
      const availableBytes = Number(stat.bavail) * bsize;
      const usedBytes = Math.max(0, totalBytes - freeBytes);
      const nonRootTotal = usedBytes + availableBytes;
      const usagePct = nonRootTotal > 0 ? round1((usedBytes / nonRootTotal) * 100) : 0;
      const inodesTotal = Number(stat.files) || 0;
      const inodesFree = Number(stat.ffree) || 0;
      const inodesUsed = Math.max(0, inodesTotal - inodesFree);
      const inodesPct = inodesTotal > 0 ? round1((inodesUsed / inodesTotal) * 100) : 0;
      return {
        ...item,
        totalBytes,
        usedBytes,
        availableBytes,
        usagePct,
        inodesTotal,
        inodesUsed,
        inodesPct,
      };
    }),
  );

  return results
    .filter((res): res is PromiseFulfilledResult<FilesystemStat> => res.status === "fulfilled" && res.value.totalBytes > 0)
    .map((res) => res.value)
    .sort((a, b) => (a.mountPoint === "/" ? -1 : b.mountPoint === "/" ? 1 : b.totalBytes - a.totalBytes));
}

async function readProcNetRaw(): Promise<Map<string, NetRaw>> {
  const map = new Map<string, NetRaw>();
  try {
    const raw = await fs.readFile("/proc/net/dev", "utf8");
    for (const line of raw.split("\n").slice(2)) {
      if (!line.includes(":")) continue;
      const [ifacePart, statsPart] = line.split(":");
      const name = ifacePart.trim();
      const cols = statsPart.trim().split(/\s+/).map((n) => Number(n) || 0);
      if (cols.length < 12) continue;
      map.set(name, {
        rxBytes: cols[0],
        rxPackets: cols[1],
        rxErrs: cols[2],
        rxDrop: cols[3],
        txBytes: cols[8],
        txPackets: cols[9],
        txErrs: cols[10],
        txDrop: cols[11],
      });
    }
  } catch {
    // Non-Linux fallback
  }
  return map;
}

function classifyInterface(name: string): NetworkInterfaceStat["kind"] {
  if (name === "lo") return "loopback";
  if (/^(veth|br-|docker|virbr|cni)/.test(name)) return "bridge";
  if (/^(tun|tap|wg|tailscale|ppp)/.test(name)) return "tunnel";
  return "physical";
}

async function readProcDiskRaw(): Promise<Map<string, DiskRaw>> {
  const map = new Map<string, DiskRaw>();
  let wholeDevices: Set<string> | null = null;
  try {
    const entries = await fs.readdir("/sys/block");
    wholeDevices = new Set(entries.filter((d) => !/^(loop|ram|sr|fd)/.test(d)));
  } catch {
    wholeDevices = null;
  }
  try {
    const raw = await fs.readFile("/proc/diskstats", "utf8");
    for (const line of raw.split("\n")) {
      const cols = line.trim().split(/\s+/);
      if (cols.length < 14) continue;
      const dev = cols[2];
      if (/^(loop|ram|sr)/.test(dev)) continue;
      if (wholeDevices && !wholeDevices.has(dev)) continue;
      map.set(dev, {
        readIos: Number(cols[3]) || 0,
        readSectors: Number(cols[5]) || 0,
        writeIos: Number(cols[7]) || 0,
        writeSectors: Number(cols[9]) || 0,
        ioMs: Number(cols[12]) || 0,
      });
    }
  } catch {
    // Non-Linux fallback
  }
  return map;
}

async function readSystemdServices(): Promise<SystemdServiceStat[]> {
  const services: SystemdServiceStat[] = [];

  async function inspectScope(scope: "user" | "system", units: string[]) {
    if (!units.length) return;
    const args = [
      ...(scope === "user" ? ["--user"] : []),
      "show",
      ...units,
      "--property=Id,Description,LoadState,ActiveState,SubState,MainPID,MemoryCurrent,CPUUsageNSec,ActiveEnterTimestamp,NRestarts",
    ];
    try {
      const { stdout } = await execFileAsync("systemctl", args, { timeout: 1500, maxBuffer: 256 * 1024 });
      for (const block of stdout.trim().split(/\n\n+/)) {
        const kv: Record<string, string> = {};
        for (const line of block.split("\n")) {
          const eq = line.indexOf("=");
          if (eq > 0) kv[line.slice(0, eq)] = line.slice(eq + 1);
        }
        if (!kv.Id || kv.LoadState === "not-found") continue;
        const memRaw = Number(kv.MemoryCurrent);
        const cpuNs = Number(kv.CPUUsageNSec);
        const restarts = Number(kv.NRestarts);
        services.push({
          unit: kv.Id,
          scope,
          description: kv.Description || kv.Id,
          loadState: kv.LoadState || "unknown",
          activeState: kv.ActiveState || "unknown",
          subState: kv.SubState || "unknown",
          mainPid: Number(kv.MainPID) || 0,
          memoryBytes: Number.isFinite(memRaw) && memRaw > 0 && memRaw < 1e15 ? memRaw : null,
          cpuSeconds: Number.isFinite(cpuNs) && cpuNs >= 0 && cpuNs < 1e18 ? round1(cpuNs / 1e9) : null,
          restarts: Number.isFinite(restarts) ? restarts : null,
          activeSince: kv.ActiveEnterTimestamp || null,
        });
      }
    } catch {
      // systemctl may not be present in CI / containers
    }
  }

  let userUnits: string[] = [];
  try {
    const { stdout } = await execFileAsync(
      "systemctl",
      ["--user", "list-units", "projectos*", "--all", "--no-pager", "--plain", "--output=json"],
      { timeout: 1500, maxBuffer: 256 * 1024 },
    );
    const parsed = JSON.parse(stdout) as { unit?: string }[];
    userUnits = parsed.map((u) => u.unit).filter((u): u is string => Boolean(u));
  } catch {
    userUnits = [];
  }

  await Promise.all([
    inspectScope("user", userUnits),
    inspectScope("system", ["postgresql.service", "docker.service", "tailscaled.service"]),
  ]);

  return services.sort((a, b) => a.scope.localeCompare(b.scope) || a.unit.localeCompare(b.unit));
}

async function readProcesses(
  totalMemoryBytes: number,
  totalCpuTicks: number,
  prevProcs: MonitorRuntime["lastProcs"],
  serviceByPid: Map<number, string>,
): Promise<{ list: ProcessStat[]; visibleCount: number; nextSample: NonNullable<MonitorRuntime["lastProcs"]> }> {
  const uidMap = await readUidMap();
  const nextPids = new Map<number, number>();
  const now = Date.now();
  const totalCpuDelta = prevProcs ? Math.max(0, totalCpuTicks - prevProcs.totalCpuTicks) : 0;

  let pidDirs: string[] = [];
  try {
    pidDirs = (await fs.readdir("/proc")).filter((entry) => /^\d+$/.test(entry));
  } catch {
    return {
      list: [],
      visibleCount: 0,
      nextSample: { at: now, totalCpuTicks, pids: nextPids },
    };
  }

  const parsed: ProcessStat[] = [];
  const CHUNK_SIZE = 64;

  for (let i = 0; i < pidDirs.length; i += CHUNK_SIZE) {
    const chunk = pidDirs.slice(i, i + CHUNK_SIZE);
    const items = await Promise.all(
      chunk.map(async (pidStr): Promise<ProcessStat | null> => {
        const pid = Number(pidStr);
        try {
          const [statRaw, statusRaw] = await Promise.all([
            fs.readFile(`/proc/${pid}/stat`, "utf8"),
            fs.readFile(`/proc/${pid}/status`, "utf8"),
          ]);
          const lp = statRaw.indexOf("(");
          const rp = statRaw.lastIndexOf(")");
          if (lp < 0 || rp <= lp) return null;
          const name = statRaw.slice(lp + 1, rp);
          const rest = statRaw.slice(rp + 2).trim().split(/\s+/);
          if (rest.length < 18) return null;
          const state = rest[0] || "?";
          const ppid = Number(rest[1]) || 0;
          const utime = Number(rest[11]) || 0;
          const stime = Number(rest[12]) || 0;
          const threads = Number(rest[17]) || 1;
          const ticks = utime + stime;
          nextPids.set(pid, ticks);

          const prevTicks = prevProcs?.pids.get(pid);
          const cpuPct =
            totalCpuDelta > 0 && prevTicks !== undefined && ticks >= prevTicks
              ? Math.min(100, round1(((ticks - prevTicks) / totalCpuDelta) * 100))
              : 0;

          const rssMatch = statusRaw.match(/^VmRSS:\s+(\d+)\s+kB/m);
          const rssBytes = rssMatch ? Number(rssMatch[1]) * 1024 : 0;
          const uidMatch = statusRaw.match(/^Uid:\s+(\d+)/m);
          const uid = uidMatch ? Number(uidMatch[1]) : -1;
          const user = uidMap.get(uid) ?? (uid >= 0 ? String(uid) : "unknown");
          const memPct = totalMemoryBytes > 0 ? round1((rssBytes / totalMemoryBytes) * 100) : 0;

          return {
            pid,
            ppid,
            user,
            name,
            serviceUnit: serviceByPid.get(pid) ?? null,
            state,
            threads,
            cpuPct,
            rssBytes,
            memPct,
          };
        } catch {
          return null;
        }
      }),
    );
    for (const item of items) {
      if (item) parsed.push(item);
    }
  }

  const byCpu = [...parsed].sort((a, b) => b.cpuPct - a.cpuPct || b.rssBytes - a.rssBytes).slice(0, 30);
  const byMem = [...parsed].sort((a, b) => b.rssBytes - a.rssBytes || b.cpuPct - a.cpuPct).slice(0, 30);
  const merged = new Map<number, ProcessStat>();
  for (const proc of [...byCpu, ...byMem]) merged.set(proc.pid, proc);

  const list = [...merged.values()]
    .sort((a, b) => b.cpuPct - a.cpuPct || b.rssBytes - a.rssBytes)
    .slice(0, 50);

  return {
    list,
    visibleCount: pidDirs.length,
    nextSample: { at: now, totalCpuTicks, pids: nextPids },
  };
}

async function readPostgresDiagnostics(): Promise<PostgresDiagnostics> {
  const started = performance.now();
  const offline: PostgresDiagnostics = {
    connected: false,
    latencyMs: 0,
    version: "PostgreSQL",
    database: "unavailable",
    databaseSizeBytes: 0,
    maxConnections: 0,
    connections: { total: 0, active: 0, idle: 0, idleInTransaction: 0, waiting: 0 },
    cacheHitRatioPct: null,
    xactCommit: 0,
    xactRollback: 0,
    deadlocks: 0,
    catalog: {
      usersTotal: 0,
      usersActive: 0,
      activeSessions: 0,
      projectsTotal: 0,
      projectsActive: 0,
      tablesTotal: 0,
      recordsTotal: 0,
      jobsTotal: 0,
      jobsPending: 0,
      jobsFailed: 0,
      backupsTotal: 0,
      backupsTotalBytes: 0,
      telemetry24h: 0,
      auditLogsTotal: 0,
    },
  };
  if (!process.env.DATABASE_URL) return offline;
  try {
    const [
      metaRows,
      maxConnRows,
      activityRows,
      dbStatRows,
      usersTotal,
      usersActive,
      activeSessions,
      projectsTotal,
      projectsActive,
      tablesTotal,
      recordsTotal,
      jobsTotal,
      jobsPending,
      jobsFailed,
      backupAgg,
      telemetry24h,
      auditLogsTotal,
    ] = await Promise.all([
      prisma.$queryRaw<{ version: string; db: string; size_bytes: bigint | number }[]>`
        SELECT version() AS version, current_database() AS db, pg_database_size(current_database()) AS size_bytes
      `,
      prisma.$queryRaw<{ max_connections: string }[]>`SHOW max_connections`,
      prisma.$queryRaw<{ state: string; cnt: number }[]>`
        SELECT COALESCE(state, 'background') AS state, COUNT(*)::int AS cnt
        FROM pg_stat_activity
        GROUP BY state
      `,
      prisma.$queryRaw<{
        xact_commit: bigint | number;
        xact_rollback: bigint | number;
        blks_read: bigint | number;
        blks_hit: bigint | number;
        deadlocks: bigint | number;
      }[]>`
        SELECT xact_commit, xact_rollback, blks_read, blks_hit, deadlocks
        FROM pg_stat_database
        WHERE datname = current_database()
      `,
      prisma.user.count(),
      prisma.user.count({ where: { isActive: true } }),
      prisma.session.count({ where: { expiresAt: { gt: new Date() } } }),
      prisma.project.count(),
      prisma.project.count({ where: { status: "active" } }),
      prisma.tableSchema.count(),
      prisma.recordRow.count(),
      prisma.job.count(),
      prisma.job.count({ where: { nextRun: { lte: new Date() } } }),
      prisma.job.count({ where: { attempts: { gt: 0 } } }),
      prisma.backup.aggregate({ _count: { _all: true }, _sum: { bytes: true } }),
      prisma.telemetryEvent.count({ where: { createdAt: { gte: new Date(Date.now() - 86_400_000) } } }),
      prisma.auditLog.count(),
    ]);

    const latencyMs = round1(performance.now() - started);
    const meta = metaRows[0];
    const connCounts = { total: 0, active: 0, idle: 0, idleInTransaction: 0, waiting: 0 };
    for (const row of activityRows) {
      const cnt = Number(row.cnt) || 0;
      connCounts.total += cnt;
      if (row.state === "active") connCounts.active += cnt;
      else if (row.state === "idle") connCounts.idle += cnt;
      else if (row.state.startsWith("idle in transaction")) connCounts.idleInTransaction += cnt;
      else connCounts.waiting += cnt;
    }

    const dbStat = dbStatRows[0];
    const blksHit = Number(dbStat?.blks_hit ?? 0);
    const blksRead = Number(dbStat?.blks_read ?? 0);
    const cacheHitRatioPct = blksHit + blksRead > 0 ? round1((blksHit / (blksHit + blksRead)) * 100) : null;

    return {
      connected: true,
      latencyMs,
      version: (meta?.version ?? "PostgreSQL").split(" ").slice(0, 2).join(" "),
      database: meta?.db ?? "projectos",
      databaseSizeBytes: Number(meta?.size_bytes ?? 0),
      maxConnections: Number(maxConnRows[0]?.max_connections ?? 100),
      connections: connCounts,
      cacheHitRatioPct,
      xactCommit: Number(dbStat?.xact_commit ?? 0),
      xactRollback: Number(dbStat?.xact_rollback ?? 0),
      deadlocks: Number(dbStat?.deadlocks ?? 0),
      catalog: {
        usersTotal,
        usersActive,
        activeSessions,
        projectsTotal,
        projectsActive,
        tablesTotal,
        recordsTotal,
        jobsTotal,
        jobsPending,
        jobsFailed,
        backupsTotal: backupAgg._count._all,
        backupsTotalBytes: Number(backupAgg._sum.bytes ?? 0),
        telemetry24h,
        auditLogsTotal,
      },
    };
  } catch {
    return {
      ...offline,
      latencyMs: round1(performance.now() - started),
    };
  }
}

async function readOperationsState() {
  const empty = {
    alerts: {
      isTelegramEnabled: false,
      telegramBotTokenConfigured: false,
      isDiscordEnabled: false,
      discordWebhookConfigured: false,
      cpuThreshold: 85,
      updatedAt: null,
    },
    activeIncidents: [],
    recentJobs: [],
    recentAuditLogs: [],
  };
  if (!process.env.DATABASE_URL) return empty;
  try {
    const [alertConfig, incidentRows, jobRows, auditRows] = await Promise.all([
      prisma.alertConfig.findUnique({ where: { id: "default" } }),
      prisma.resource.findMany({
        where: { kind: "state", name: "health" },
        include: { project: { select: { name: true } } },
      }),
      prisma.job.findMany({
        take: 20,
        orderBy: [{ lastRun: "desc" }, { nextRun: "asc" }],
        include: { project: { select: { name: true } } },
      }),
      prisma.auditLog.findMany({
        take: 30,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        select: {
          id: true,
          projectId: true,
          action: true,
          target: true,
          ipAddress: true,
          actorId: true,
          createdAt: true,
          project: { select: { name: true } },
        },
      }),
    ]);

    const activeIncidents = incidentRows
      .map((row) => {
        let reasons: string[] = [];
        try {
          const parsed = JSON.parse(row.value);
          if (Array.isArray(parsed)) reasons = parsed.filter((r): r is string => typeof r === "string");
        } catch {
          reasons = [];
        }
        return {
          projectId: row.projectId,
          projectName: row.project.name,
          reasons,
          updatedAt: row.updatedAt.toISOString(),
        };
      })
      .filter((item) => item.reasons.length > 0);

    return {
      alerts: {
        isTelegramEnabled: alertConfig?.isTelegramEnabled ?? false,
        telegramBotTokenConfigured: Boolean(alertConfig?.telegramBotToken),
        isDiscordEnabled: alertConfig?.isDiscordEnabled ?? false,
        discordWebhookConfigured: Boolean(alertConfig?.discordWebhook),
        cpuThreshold: alertConfig?.cpuThreshold ?? 85,
        updatedAt: alertConfig?.updatedAt ? alertConfig.updatedAt.toISOString() : null,
      },
      activeIncidents,
      recentJobs: jobRows.map((job) => {
        let ok: boolean | null = null;
        if (job.result) {
          try {
            ok = Boolean(JSON.parse(job.result)?.ok);
          } catch {
            ok = null;
          }
        }
        return {
          id: job.id,
          projectId: job.projectId,
          projectName: job.project.name,
          name: job.name,
          kind: job.kind,
          cron: job.cron,
          attempts: job.attempts,
          lastRun: job.lastRun ? job.lastRun.toISOString() : null,
          nextRun: job.nextRun ? job.nextRun.toISOString() : null,
          ok,
        };
      }),
      recentAuditLogs: auditRows.map((row) => ({
        id: row.id,
        projectId: row.projectId,
        projectName: row.project?.name ?? null,
        action: row.action,
        target: row.target,
        ipAddress: row.ipAddress,
        actorId: row.actorId,
        createdAt: row.createdAt.toISOString(),
      })),
    };
  } catch {
    return empty;
  }
}

async function readTasksSummary(): Promise<{ running: number; total: number }> {
  try {
    const raw = await fs.readFile("/proc/loadavg", "utf8");
    const match = raw.trim().split(/\s+/)[3]?.match(/^(\d+)\/(\d+)$/);
    if (match) return { running: Number(match[1]) || 0, total: Number(match[2]) || 0 };
  } catch {
    // Non-Linux fallback
  }
  return { running: 0, total: 0 };
}

async function readProcTicksBaseline(): Promise<Map<number, number>> {
  const pids = new Map<number, number>();
  try {
    const dirs = (await fs.readdir("/proc")).filter((entry) => /^\d+$/.test(entry));
    const CHUNK = 64;
    for (let i = 0; i < dirs.length; i += CHUNK) {
      await Promise.all(
        dirs.slice(i, i + CHUNK).map(async (pidStr) => {
          const pid = Number(pidStr);
          try {
            const raw = await fs.readFile(`/proc/${pid}/stat`, "utf8");
            const rp = raw.lastIndexOf(")");
            if (rp < 0) return;
            const rest = raw.slice(rp + 2).trim().split(/\s+/);
            if (rest.length < 13) return;
            pids.set(pid, (Number(rest[11]) || 0) + (Number(rest[12]) || 0));
          } catch {
            // Process exited
          }
        }),
      );
    }
  } catch {
    // Non-Linux
  }
  return pids;
}

async function collectSnapshot(): Promise<ServerMonitorSnapshot> {
  // On a cold process with no baseline yet, capture baseline counters first,
  // then run a 150ms delay concurrently with slow non-delta queries so the very
  // first snapshot already has live CPU, process, disk, and network rates.
  const isCold = !monitor.lastCpu;
  let warmTimer: Promise<void> = Promise.resolve();
  if (isCold) {
    const [cpuInit, netInit, diskInit, procTicks] = await Promise.all([
      readProcStatRaw(),
      readProcNetRaw(),
      readProcDiskRaw(),
      readProcTicksBaseline(),
    ]);
    const nowInit = Date.now();
    if (cpuInit) monitor.lastCpu = { at: nowInit, ...cpuInit };
    monitor.lastNet = { at: nowInit, ifaces: netInit };
    monitor.lastDisk = { at: nowInit, devices: diskInit };
    if (cpuInit) monitor.lastProcs = { at: nowInit, totalCpuTicks: cpuInit.agg.total, pids: procTicks };
    warmTimer = new Promise((resolve) => setTimeout(resolve, 150));
  }

  const [
    osName,
    tasks,
    cpuPressure,
    memPressure,
    ioPressure,
    memory,
    filesystems,
    services,
    postgres,
    redis,
    clickhouse,
    operations,
  ] = await Promise.all([
    readOsName(),
    readTasksSummary(),
    readPressureFile("cpu"),
    readPressureFile("memory"),
    readPressureFile("io"),
    readMemoryStats(),
    readFilesystems(),
    readSystemdServices(),
    readPostgresDiagnostics(),
    cacheDiagnostics(),
    clickhouseDiagnostics(),
    readOperationsState(),
    warmTimer,
  ]);

  const [cpuNow, netNow, diskNow] = await Promise.all([readProcStatRaw(), readProcNetRaw(), readProcDiskRaw()]);

  const now = Date.now();
  const cpus = os.cpus();
  const load = os.loadavg();
  const loadAvg: [number, number, number] = [
    Math.round((load[0] ?? 0) * 100) / 100,
    Math.round((load[1] ?? 0) * 100) / 100,
    Math.round((load[2] ?? 0) * 100) / 100,
  ];

  // CPU breakdown & per-core stats
  let breakdown: CpuBreakdown = {
    totalPct: 0,
    userPct: 0,
    nicePct: 0,
    systemPct: 0,
    iowaitPct: 0,
    irqPct: 0,
    softirqPct: 0,
    stealPct: 0,
    idlePct: 100,
  };
  const perCore: CoreStat[] = [];
  if (cpuNow) {
    if (monitor.lastCpu) {
      breakdown = diffCpu(monitor.lastCpu.agg, cpuNow.agg);
      for (const [core, current] of cpuNow.cores.entries()) {
        const prev = monitor.lastCpu.cores.get(core);
        const diff = prev ? diffCpu(prev, current) : breakdown;
        perCore.push({
          core,
          totalPct: diff.totalPct,
          userPct: diff.userPct,
          systemPct: diff.systemPct,
          iowaitPct: diff.iowaitPct,
        });
      }
    }
    monitor.lastCpu = { at: now, ...cpuNow };
  }

  // Network rates
  const netElapsedSec = monitor.lastNet ? Math.max(0.05, (now - monitor.lastNet.at) / 1000) : 1;
  const osIfaces = os.networkInterfaces();
  const interfaces: NetworkInterfaceStat[] = [];
  let totalRxBytesPerSec = 0;
  let totalTxBytesPerSec = 0;
  let totalRxBytes = 0;
  let totalTxBytes = 0;

  for (const [name, current] of netNow.entries()) {
    const prev = monitor.lastNet?.ifaces.get(name);
    const kind = classifyInterface(name);
    const rxRate = prev && current.rxBytes >= prev.rxBytes ? Math.round((current.rxBytes - prev.rxBytes) / netElapsedSec) : 0;
    const txRate = prev && current.txBytes >= prev.txBytes ? Math.round((current.txBytes - prev.txBytes) / netElapsedSec) : 0;
    const rxPktRate =
      prev && current.rxPackets >= prev.rxPackets ? Math.round((current.rxPackets - prev.rxPackets) / netElapsedSec) : 0;
    const txPktRate =
      prev && current.txPackets >= prev.txPackets ? Math.round((current.txPackets - prev.txPackets) / netElapsedSec) : 0;

    const addrs = (osIfaces[name] ?? [])
      .filter((entry) => !entry.address.startsWith("fe80::"))
      .map((entry) => `${entry.address}/${entry.cidr?.split("/")[1] ?? (entry.family === "IPv4" ? "32" : "128")}`);

    interfaces.push({
      name,
      kind,
      addresses: addrs,
      rxBytesPerSec: rxRate,
      txBytesPerSec: txRate,
      rxPacketsPerSec: rxPktRate,
      txPacketsPerSec: txPktRate,
      totalRxBytes: current.rxBytes,
      totalTxBytes: current.txBytes,
      rxErrors: current.rxErrs,
      txErrors: current.txErrs,
      rxDrops: current.rxDrop,
      txDrops: current.txDrop,
    });

    if (kind === "physical") {
      totalRxBytesPerSec += rxRate;
      totalTxBytesPerSec += txRate;
      totalRxBytes += current.rxBytes;
      totalTxBytes += current.txBytes;
    }
  }
  if (totalRxBytes === 0 && totalTxBytes === 0) {
    for (const iface of interfaces) {
      if (iface.kind === "tunnel") {
        totalRxBytesPerSec += iface.rxBytesPerSec;
        totalTxBytesPerSec += iface.txBytesPerSec;
        totalRxBytes += iface.totalRxBytes;
        totalTxBytes += iface.totalTxBytes;
      }
    }
  }
  monitor.lastNet = { at: now, ifaces: netNow };

  const kindOrder: Record<NetworkInterfaceStat["kind"], number> = { physical: 0, tunnel: 1, bridge: 2, loopback: 3 };
  interfaces.sort((a, b) => kindOrder[a.kind] - kindOrder[b.kind] || b.totalRxBytes + b.totalTxBytes - (a.totalRxBytes + a.totalTxBytes));

  // Disk I/O rates
  const diskElapsedSec = monitor.lastDisk ? Math.max(0.05, (now - monitor.lastDisk.at) / 1000) : 1;
  const diskIo: DiskIoStat[] = [];
  let totalReadBytesPerSec = 0;
  let totalWriteBytesPerSec = 0;
  for (const [device, current] of diskNow.entries()) {
    const prev = monitor.lastDisk?.devices.get(device);
    const readBytesPerSec =
      prev && current.readSectors >= prev.readSectors
        ? Math.round(((current.readSectors - prev.readSectors) * 512) / diskElapsedSec)
        : 0;
    const writeBytesPerSec =
      prev && current.writeSectors >= prev.writeSectors
        ? Math.round(((current.writeSectors - prev.writeSectors) * 512) / diskElapsedSec)
        : 0;
    const readIops = prev && current.readIos >= prev.readIos ? round1((current.readIos - prev.readIos) / diskElapsedSec) : 0;
    const writeIops =
      prev && current.writeIos >= prev.writeIos ? round1((current.writeIos - prev.writeIos) / diskElapsedSec) : 0;
    const ioUtilPct =
      prev && current.ioMs >= prev.ioMs
        ? Math.min(100, round1(((current.ioMs - prev.ioMs) / (diskElapsedSec * 1000)) * 100))
        : 0;

    diskIo.push({
      device,
      readBytesPerSec,
      writeBytesPerSec,
      readIops,
      writeIops,
      ioUtilPct,
      totalReadBytes: current.readSectors * 512,
      totalWriteBytes: current.writeSectors * 512,
    });
    totalReadBytesPerSec += readBytesPerSec;
    totalWriteBytesPerSec += writeBytesPerSec;
  }
  monitor.lastDisk = { at: now, devices: diskNow };

  // Processes annotated with systemd units
  const serviceByPid = new Map<number, string>();
  for (const svc of services) {
    if (svc.mainPid > 0) serviceByPid.set(svc.mainPid, svc.unit);
  }
  const procResult = await readProcesses(memory.totalBytes, cpuNow?.agg.total ?? 0, monitor.lastProcs, serviceByPid);
  monitor.lastProcs = procResult.nextSample;

  const sampledAt = new Date(now).toISOString();
  if (now - monitor.lastHistoryAt >= HISTORY_MIN_INTERVAL_MS) {
    monitor.lastHistoryAt = now;
    monitor.history.push({
      timestamp: sampledAt,
      cpuPct: breakdown.totalPct,
      iowaitPct: breakdown.iowaitPct,
      memPct: memory.usagePct,
      swapPct: memory.swapPct,
      load1: loadAvg[0],
      rxBytesPerSec: totalRxBytesPerSec,
      txBytesPerSec: totalTxBytesPerSec,
      diskReadBytesPerSec: totalReadBytesPerSec,
      diskWriteBytesPerSec: totalWriteBytesPerSec,
    });
    if (monitor.history.length > HISTORY_LIMIT) {
      monitor.history.splice(0, monitor.history.length - HISTORY_LIMIT);
    }
  }

  return {
    sampledAt,
    host: {
      hostname: os.hostname(),
      osName,
      platform: os.platform(),
      kernel: os.release(),
      arch: os.arch(),
      nodeVersion: process.version,
      release: process.env.PROJECTOS_RELEASE ?? "development",
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
      uptimeSeconds: Math.round(os.uptime()),
      processUptimeSeconds: Math.round(process.uptime()),
      pid: process.pid,
      visibleProcesses: procResult.visibleCount,
    },
    cpu: {
      model: cpus[0]?.model ?? "Unknown",
      cores: cpus.length,
      speedMhz: cpus[0]?.speed ?? 0,
      loadAvg,
      tasksRunning: tasks.running,
      tasksTotal: tasks.total,
      breakdown,
      perCore,
      pressure: {
        cpu: cpuPressure,
        memory: memPressure,
        io: ioPressure,
      },
    },
    memory,
    storage: {
      filesystems,
      diskIo,
      totalReadBytesPerSec,
      totalWriteBytesPerSec,
    },
    network: {
      interfaces,
      totalRxBytesPerSec,
      totalTxBytesPerSec,
      totalRxBytes,
      totalTxBytes,
    },
    processes: procResult.list,
    services,
    engines: {
      postgres,
      redis,
      clickhouse,
    },
    operations,
    history: [...monitor.history],
  };
}

export async function getServerMonitorSnapshot(): Promise<ServerMonitorSnapshot> {
  const now = Date.now();
  if (monitor.cached && now - monitor.cached.at < CACHE_TTL_MS) {
    return monitor.cached.snapshot;
  }
  if (monitor.inFlight) return monitor.inFlight;
  monitor.inFlight = collectSnapshot()
    .then((snapshot) => {
      monitor.cached = { at: Date.now(), snapshot };
      return snapshot;
    })
    .finally(() => {
      monitor.inFlight = undefined;
    });
  return monitor.inFlight;
}

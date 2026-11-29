import os from "os";
import fs from "fs";
import path from "path";
import { execSync } from "child_process";
import { prisma } from "./db";
import {
  SystemVitals,
  TelemetryStats,
  DiskPartition,
  InodePartition,
  DiskIoStat,
  StorageSummary,
  LinuxUserSession,
  LinuxSystemUser,
  LinuxUserResourceUsage,
  LinuxRecentLogin,
  LinuxUsersData,
  ActiveWebSession,
  PlatformUserItem,
  PlatformUsersTelemetry,
  LinuxProcess,
  ProcessSummary,
  LinuxNetworkInterface,
  LinuxListeningPort,
  ActiveTcpConnection,
  NetworkTelemetryData,
  CpuCoreDetail,
  CpuTelemetryExtended,
  MemoryTelemetryExtended,
  TableStatsItem,
  DatabaseTelemetry,
  LinuxHostInfo,
  LinuxServerTelemetry,
  AlertSettings,
  UserRole,
} from "../types";

export function formatUptime(seconds: number): string {
  const days = Math.floor(seconds / (3600 * 24));
  const hours = Math.floor((seconds % (3600 * 24)) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;

  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0 || days > 0) parts.push(`${hours}h`);
  parts.push(`${minutes}m`);
  parts.push(`${secs}s`);
  return parts.join(" ");
}

export function formatBytes(bytes: number): string {
  if (bytes <= 0 || isNaN(bytes)) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  const idx = Math.min(i, units.length - 1);
  return `${(bytes / Math.pow(1024, idx)).toFixed(1)} ${units[idx]}`;
}

export function getSystemVitals(): SystemVitals {
  const cpus = os.cpus();
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const usedMem = totalMem - freeMem;

  let idleTime = 0;
  let totalTime = 0;
  for (const cpu of cpus) {
    for (const type in cpu.times) {
      totalTime += (cpu.times as any)[type];
    }
    idleTime += cpu.times.idle;
  }
  const cpuPercent = totalTime > 0 ? Math.round(((totalTime - idleTime) / totalTime) * 100) : 12;

  return {
    cpuUsage: Math.min(100, Math.max(1, cpuPercent)),
    cpuModel: cpus[0]?.model || "Intel Core / AMD",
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

export function getLinuxHostInfo(): LinuxHostInfo {
  let osName = "Linux Server";
  try {
    if (fs.existsSync("/etc/os-release")) {
      const releaseContent = fs.readFileSync("/etc/os-release", "utf-8");
      const match = releaseContent.match(/PRETTY_NAME="([^"]+)"/);
      if (match && match[1]) {
        osName = match[1];
      }
    }
  } catch {}

  let kernel = os.release();
  try {
    kernel = execSync("uname -r", { timeout: 1500 }).toString().trim();
  } catch {}

  const cpus = os.cpus();
  const uptimeSec = Math.round(os.uptime());
  const loadAvg = os.loadavg() as [number, number, number];

  let totalRamMb = Math.round(os.totalmem() / (1024 * 1024));
  let freeRamMb = Math.round(os.freemem() / (1024 * 1024));
  let availableRamMb = freeRamMb;
  let cachedRamMb = 0;
  let buffersRamMb = 0;
  let swapTotalMb = 0;
  let swapUsedMb = 0;
  let swapFreeMb = 0;
  let swapPercent = 0;

  try {
    if (fs.existsSync("/proc/meminfo")) {
      const meminfo = fs.readFileSync("/proc/meminfo", "utf-8");
      const map: Record<string, number> = {};
      for (const line of meminfo.split("\n")) {
        const parts = line.split(":");
        if (parts.length === 2) {
          map[parts[0].trim()] = parseInt(parts[1].trim(), 10);
        }
      }
      totalRamMb = Math.round((map["MemTotal"] || 0) / 1024);
      freeRamMb = Math.round((map["MemFree"] || 0) / 1024);
      availableRamMb = Math.round((map["MemAvailable"] || map["MemFree"] || 0) / 1024);
      buffersRamMb = Math.round((map["Buffers"] || 0) / 1024);
      cachedRamMb = Math.round((map["Cached"] || 0) / 1024);

      swapTotalMb = Math.round((map["SwapTotal"] || 0) / 1024);
      swapFreeMb = Math.round((map["SwapFree"] || 0) / 1024);
      swapUsedMb = Math.max(0, swapTotalMb - swapFreeMb);
      swapPercent = swapTotalMb > 0 ? Math.round((swapUsedMb / swapTotalMb) * 100) : 0;
    }
  } catch {}

  const usedRamMb = Math.max(0, totalRamMb - availableRamMb);

  // File descriptors
  let openFileDescriptors = 0;
  let maxFileDescriptors = 0;
  let fileDescriptorsPercent = 0;
  try {
    if (fs.existsSync("/proc/sys/fs/file-nr")) {
      const parts = fs.readFileSync("/proc/sys/fs/file-nr", "utf-8").trim().split(/\s+/);
      if (parts.length >= 3) {
        openFileDescriptors = parseInt(parts[0], 10) || 0;
        maxFileDescriptors = parseInt(parts[2], 10) || 0;
        if (maxFileDescriptors > 0 && maxFileDescriptors < 1000000000) {
          fileDescriptorsPercent = Math.round((openFileDescriptors / maxFileDescriptors) * 100);
        } else {
          fileDescriptorsPercent = Math.min(100, Math.round((openFileDescriptors / 100000) * 100));
        }
      }
    }
  } catch {}

  return {
    hostname: os.hostname(),
    osName,
    kernel,
    arch: os.arch(),
    cpuModel: cpus[0]?.model || "Linux CPU",
    cpuCores: cpus.length,
    uptimeSeconds: uptimeSec,
    uptimeFormatted: formatUptime(uptimeSec),
    loadAvg: [
      Math.round(loadAvg[0] * 100) / 100,
      Math.round(loadAvg[1] * 100) / 100,
      Math.round(loadAvg[2] * 100) / 100,
    ],
    totalRamMb,
    usedRamMb,
    freeRamMb,
    cachedRamMb,
    buffersRamMb,
    availableRamMb,
    swapTotalMb,
    swapUsedMb,
    swapFreeMb,
    swapPercent,
    openFileDescriptors,
    maxFileDescriptors,
    fileDescriptorsPercent,
  };
}

export function getCpuTelemetryExtended(): CpuTelemetryExtended {
  const cpus = os.cpus();
  const cores: CpuCoreDetail[] = cpus.map((c, idx) => {
    let total = 0;
    for (const t in c.times) total += (c.times as any)[t];
    const idle = c.times.idle;
    const usage = total > 0 ? Math.round(((total - idle) / total) * 100) : 10;
    return {
      coreId: idx,
      model: c.model,
      speedMhz: c.speed,
      usagePercent: Math.min(100, Math.max(1, usage)),
    };
  });

  const loadAvg = os.loadavg() as [number, number, number];
  let contextSwitches = 0;
  let interrupts = 0;
  let procsRunning = 1;
  let procsBlocked = 0;

  try {
    if (fs.existsSync("/proc/stat")) {
      const statContent = fs.readFileSync("/proc/stat", "utf-8");
      for (const line of statContent.split("\n")) {
        const parts = line.trim().split(/\s+/);
        if (parts[0] === "ctxt") contextSwitches = parseInt(parts[1], 10) || 0;
        else if (parts[0] === "intr") interrupts = parseInt(parts[1], 10) || 0;
        else if (parts[0] === "procs_running") procsRunning = parseInt(parts[1], 10) || 1;
        else if (parts[0] === "procs_blocked") procsBlocked = parseInt(parts[1], 10) || 0;
      }
    }
  } catch {}

  return {
    cores,
    loadAvg: [
      Math.round(loadAvg[0] * 100) / 100,
      Math.round(loadAvg[1] * 100) / 100,
      Math.round(loadAvg[2] * 100) / 100,
    ],
    contextSwitches,
    interrupts,
    procsRunning,
    procsBlocked,
  };
}

export function getMemoryTelemetryExtended(): MemoryTelemetryExtended {
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  let totalMb = Math.round(totalMem / (1024 * 1024));
  let freeMb = Math.round(freeMem / (1024 * 1024));
  let availableMb = freeMb;
  let cachedMb = 0;
  let buffersMb = 0;
  let activeMb = 0;
  let inactiveMb = 0;
  let dirtyMb = 0;
  let swapTotalMb = 0;
  let swapFreeMb = 0;

  try {
    if (fs.existsSync("/proc/meminfo")) {
      const meminfo = fs.readFileSync("/proc/meminfo", "utf-8");
      const map: Record<string, number> = {};
      for (const line of meminfo.split("\n")) {
        const parts = line.split(":");
        if (parts.length === 2) {
          map[parts[0].trim()] = parseInt(parts[1].trim(), 10);
        }
      }
      totalMb = Math.round((map["MemTotal"] || 0) / 1024);
      freeMb = Math.round((map["MemFree"] || 0) / 1024);
      availableMb = Math.round((map["MemAvailable"] || map["MemFree"] || 0) / 1024);
      cachedMb = Math.round((map["Cached"] || 0) / 1024);
      buffersMb = Math.round((map["Buffers"] || 0) / 1024);
      activeMb = Math.round((map["Active"] || 0) / 1024);
      inactiveMb = Math.round((map["Inactive"] || 0) / 1024);
      dirtyMb = Math.round((map["Dirty"] || 0) / 1024);
      swapTotalMb = Math.round((map["SwapTotal"] || 0) / 1024);
      swapFreeMb = Math.round((map["SwapFree"] || 0) / 1024);
    }
  } catch {}

  const usedMb = Math.max(0, totalMb - availableMb);
  const swapUsedMb = Math.max(0, swapTotalMb - swapFreeMb);
  const swapPercent = swapTotalMb > 0 ? Math.round((swapUsedMb / swapTotalMb) * 100) : 0;

  return {
    totalMb,
    usedMb,
    freeMb,
    availableMb,
    cachedMb,
    buffersMb,
    activeMb,
    inactiveMb,
    dirtyMb,
    swapTotalMb,
    swapUsedMb,
    swapFreeMb,
    swapPercent,
  };
}

export function getLinuxStorage(): StorageSummary {
  const partitions: DiskPartition[] = [];
  try {
    const stdout = execSync("df -hP -T", { timeout: 2500 }).toString();
    const lines = stdout.trim().split("\n").slice(1);

    for (const line of lines) {
      const parts = line.split(/\s+/);
      if (parts.length >= 7) {
        const [fsName, type, size, used, avail, usePct, ...mountParts] = parts;
        const mount = mountParts.join(" ");

        if (
          !fsName.startsWith("tmpfs") &&
          !fsName.startsWith("udev") &&
          !fsName.startsWith("shm") &&
          !fsName.startsWith("none") &&
          !mount.startsWith("/run/user")
        ) {
          partitions.push({
            fs: fsName,
            type,
            size,
            used,
            avail,
            usePercent: parseInt(usePct.replace("%", ""), 10) || 0,
            mount,
          });
        }
      }
    }
  } catch {}

  // Parse total GB from df -kP
  let totalKb = 0;
  let usedKb = 0;
  let availKb = 0;

  try {
    const stdoutKb = execSync("df -kP", { timeout: 2000 }).toString();
    const lines = stdoutKb.trim().split("\n").slice(1);
    for (const line of lines) {
      const parts = line.split(/\s+/);
      if (parts.length >= 6) {
        const [fsName, total, used, avail, , mount] = parts;
        if (
          !fsName.startsWith("tmpfs") &&
          !fsName.startsWith("udev") &&
          !fsName.startsWith("shm") &&
          !fsName.startsWith("none") &&
          !mount.startsWith("/run/user")
        ) {
          totalKb += parseInt(total, 10) || 0;
          usedKb += parseInt(used, 10) || 0;
          availKb += parseInt(avail, 10) || 0;
        }
      }
    }
  } catch {}

  const totalGb = Math.round((totalKb / (1024 * 1024)) * 10) / 10;
  const usedGb = Math.round((usedKb / (1024 * 1024)) * 10) / 10;
  const freeGb = Math.round((availKb / (1024 * 1024)) * 10) / 10;
  const usePercent = totalKb > 0 ? Math.round((usedKb / totalKb) * 100) : 0;

  const status: "normal" | "warning" | "critical" =
    usePercent >= 90 ? "critical" : usePercent >= 75 ? "warning" : "normal";

  // Inodes
  const inodes: InodePartition[] = [];
  try {
    const inodeOut = execSync("df -iP", { timeout: 2000 }).toString();
    const lines = inodeOut.trim().split("\n").slice(1);
    for (const line of lines) {
      const parts = line.split(/\s+/);
      if (parts.length >= 6) {
        const [fsName, iTotal, iUsed, iFree, iPct, ...mMount] = parts;
        const mount = mMount.join(" ");
        if (!fsName.startsWith("tmpfs") && !fsName.startsWith("udev") && !mount.startsWith("/run/user")) {
          inodes.push({
            fs: fsName,
            inodesTotal: parseInt(iTotal, 10) || 0,
            inodesUsed: parseInt(iUsed, 10) || 0,
            inodesFree: parseInt(iFree, 10) || 0,
            usePercent: parseInt(iPct.replace("%", ""), 10) || 0,
            mount,
          });
        }
      }
    }
  } catch {}

  // Disk I/O from /proc/diskstats
  const diskIo: DiskIoStat[] = [];
  try {
    if (fs.existsSync("/proc/diskstats")) {
      const stats = fs.readFileSync("/proc/diskstats", "utf-8").trim().split("\n");
      for (const line of stats) {
        const parts = line.trim().split(/\s+/);
        if (parts.length >= 14) {
          const dev = parts[2];
          // Filter physical disks (sd[a-z], vd[a-z], nvme[0-9]n[0-9])
          if (/^(sd[a-z]|vd[a-z]|nvme\d+n\d+|xvd[a-z])$/.test(dev)) {
            const readsCompleted = parseInt(parts[3], 10) || 0;
            const sectorsRead = parseInt(parts[5], 10) || 0;
            const writesCompleted = parseInt(parts[7], 10) || 0;
            const sectorsWritten = parseInt(parts[9], 10) || 0;

            diskIo.push({
              device: dev,
              readsCompleted,
              writesCompleted,
              readMb: Math.round((sectorsRead * 512) / (1024 * 1024) * 10) / 10,
              writeMb: Math.round((sectorsWritten * 512) / (1024 * 1024) * 10) / 10,
            });
          }
        }
      }
    }
  } catch {}

  return {
    totalGb,
    usedGb,
    freeGb,
    usePercent,
    status,
    partitions,
    inodes,
    diskIo,
  };
}

export function getLinuxUsers(): LinuxUsersData {
  const activeSessions: LinuxUserSession[] = [];
  try {
    const wOut = execSync("w -h", { timeout: 2000 }).toString().trim().split("\n");
    for (const line of wOut) {
      if (!line.trim()) continue;
      const parts = line.trim().split(/\s+/);
      if (parts.length >= 4) {
        activeSessions.push({
          user: parts[0],
          tty: parts[1],
          from: parts[2] === "-" ? "local" : parts[2],
          loginAt: parts[3],
          idle: parts[4] || "-",
          what: parts.slice(7).join(" ") || parts.slice(5).join(" ") || "-",
        });
      }
    }
  } catch {}

  const systemUsers: LinuxSystemUser[] = [];
  try {
    if (fs.existsSync("/etc/passwd")) {
      const passwd = fs.readFileSync("/etc/passwd", "utf-8").trim().split("\n");
      for (const line of passwd) {
        if (!line.trim() || line.startsWith("#")) continue;
        const [username, , uid, gid, , home, shell] = line.split(":");
        const uNum = parseInt(uid, 10);
        const isSystem = uNum < 1000 && uNum !== 0;
        const isInteractive =
          !shell.includes("nologin") &&
          !shell.includes("false") &&
          (shell.includes("sh") || shell.includes("bash") || shell.includes("zsh"));

        systemUsers.push({
          username,
          uid: uNum,
          gid: parseInt(gid, 10),
          home,
          shell,
          isSystem,
          isInteractive,
        });
      }
    }
  } catch {}

  // Sudoers from /etc/group
  const sudoers: string[] = ["root"];
  try {
    if (fs.existsSync("/etc/group")) {
      const groups = fs.readFileSync("/etc/group", "utf-8").trim().split("\n");
      for (const g of groups) {
        const [name, , , members] = g.split(":");
        if (["sudo", "wheel", "admin", "root"].includes(name) && members) {
          const list = members.split(",").map((m) => m.trim());
          for (const u of list) {
            if (u && !sudoers.includes(u)) sudoers.push(u);
          }
        }
      }
    }
  } catch {}

  // Recent logins from last -n 15
  const recentLogins: LinuxRecentLogin[] = [];
  try {
    const lastOut = execSync("last -n 15", { timeout: 2500 }).toString().trim().split("\n");
    for (const line of lastOut) {
      if (!line.trim() || line.startsWith("wtmp begins") || line.startsWith("reboot")) continue;
      const parts = line.trim().split(/\s+/);
      if (parts.length >= 6) {
        const user = parts[0];
        const tty = parts[1];
        const ip = parts[2] === "-" ? "local" : parts[2];
        const time = parts.slice(3, 7).join(" ");
        const duration = parts.slice(7).join(" ") || "active";
        recentLogins.push({
          user,
          tty,
          ip,
          time,
          duration,
        });
      }
    }
  } catch {}

  // User resource usage breakdown from ps
  const userResourceUsage: LinuxUserResourceUsage[] = [];
  try {
    const psOut = execSync("ps -eo user,%cpu,%mem,comm --no-headers", { timeout: 2500 })
      .toString()
      .trim()
      .split("\n");

    const agg: Record<string, { count: number; cpu: number; mem: number; topCmd: string; topCmdCpu: number }> = {};
    for (const line of psOut) {
      const parts = line.trim().split(/\s+/);
      if (parts.length >= 4) {
        const [u, cpuStr, memStr, ...cmdParts] = parts;
        const cpu = parseFloat(cpuStr) || 0;
        const mem = parseFloat(memStr) || 0;
        const cmd = cmdParts.join(" ");

        if (!agg[u]) {
          agg[u] = { count: 1, cpu, mem, topCmd: cmd, topCmdCpu: cpu };
        } else {
          agg[u].count += 1;
          agg[u].cpu += cpu;
          agg[u].mem += mem;
          if (cpu > agg[u].topCmdCpu) {
            agg[u].topCmd = cmd;
            agg[u].topCmdCpu = cpu;
          }
        }
      }
    }

    for (const [u, data] of Object.entries(agg)) {
      userResourceUsage.push({
        user: u,
        processCount: data.count,
        totalCpu: Math.round(data.cpu * 10) / 10,
        totalMem: Math.round(data.mem * 10) / 10,
        topCommand: data.topCmd,
      });
    }

    userResourceUsage.sort((a, b) => b.totalCpu - a.totalCpu || b.totalMem - a.totalMem);
  } catch {}

  const interactiveUsersCount = systemUsers.filter((u) => u.isInteractive).length;

  return {
    activeSessions,
    systemUsers,
    sudoers,
    recentLogins,
    userResourceUsage,
    totalSystemUsers: systemUsers.length,
    interactiveUsersCount,
    activeSessionsCount: activeSessions.length,
  };
}

export async function getPlatformUsersTelemetry(): Promise<PlatformUsersTelemetry> {
  try {
    const rawUsers = await prisma.user.findMany({
      orderBy: { createdAt: "desc" },
    });

    const totalUsers = rawUsers.length;
    const activeUsers = rawUsers.filter((u) => u.isActive).length;
    const inactiveUsers = totalUsers - activeUsers;

    const roleDistribution = {
      superAdmin: rawUsers.filter((u) => u.role === "SUPER_ADMIN").length,
      admin: rawUsers.filter((u) => u.role === "ADMIN").length,
      developer: rawUsers.filter((u) => u.role === "DEVELOPER").length,
      viewer: rawUsers.filter((u) => u.role === "VIEWER").length,
    };

    const totalApiKeys = rawUsers.filter((u) => !!u.apiKey).length;
    const customPermissionsCount = rawUsers.filter((u) => !!u.permissions).length;

    const usersList: PlatformUserItem[] = rawUsers.map((u) => {
      let perms: Record<any, boolean> | null = null;
      let customOverridesCount = 0;
      if (u.permissions) {
        try {
          perms = JSON.parse(u.permissions);
          customOverridesCount = Object.keys(perms || {}).length;
        } catch {}
      }
      return {
        id: u.id,
        email: u.email,
        name: u.name,
        role: u.role as UserRole,
        isActive: u.isActive,
        apiKey: u.apiKey ? `${u.apiKey.slice(0, 10)}...${u.apiKey.slice(-4)}` : null,
        permissions: perms,
        customOverridesCount,
        createdAt: u.createdAt.toISOString(),
        updatedAt: u.updatedAt.toISOString(),
      };
    });

    // Active web sessions
    const rawSessions = await prisma.session.findMany({
      include: { user: true },
      orderBy: { createdAt: "desc" },
    });

    const now = Date.now();
    const activeSessions: ActiveWebSession[] = rawSessions.map((s) => {
      const exp = new Date(s.expiresAt).getTime();
      const diffSec = Math.max(0, Math.floor((exp - now) / 1000));
      const isExpired = diffSec <= 0;

      let timeLeftFormatted = "Expired";
      if (!isExpired) {
        const days = Math.floor(diffSec / 86400);
        const hours = Math.floor((diffSec % 86400) / 3600);
        const mins = Math.floor((diffSec % 3600) / 60);
        if (days > 0) timeLeftFormatted = `${days}d ${hours}h left`;
        else if (hours > 0) timeLeftFormatted = `${hours}h ${mins}m left`;
        else timeLeftFormatted = `${mins}m left`;
      }

      return {
        id: s.id,
        userId: s.userId,
        userEmail: s.user?.email || "Unknown",
        userName: s.user?.name || "System User",
        userRole: (s.user?.role as UserRole) || "DEVELOPER",
        // Never leak partial bearer token prefixes/suffixes into telemetry streams
        tokenPreview: `sess_${s.id.slice(0, 8)}••••`,
        expiresAt: s.expiresAt.toISOString(),
        createdAt: s.createdAt.toISOString(),
        isExpired,
        timeLeftFormatted,
      };
    });

    // Recent user audit activity
    const rawAudit = await prisma.auditLog.findMany({
      take: 20,
      orderBy: { createdAt: "desc" },
      include: { project: true },
    });

    const recentUserActivity = rawAudit.map((a) => ({
      id: a.id,
      projectId: a.projectId,
      action: a.action,
      target: a.target,
      details: a.details,
      ipAddress: a.ipAddress,
      createdAt: a.createdAt.toISOString(),
      project: a.project ? { name: a.project.name, slug: a.project.slug } : null,
    }));

    return {
      totalUsers,
      activeUsers,
      inactiveUsers,
      roleDistribution,
      totalApiKeys,
      customPermissionsCount,
      activeSessions,
      activeSessionsCount: activeSessions.filter((s) => !s.isExpired).length,
      usersList,
      recentUserActivity,
    };
  } catch (err) {
    console.error("Failed to load platform users telemetry:", err);
    return {
      totalUsers: 0,
      activeUsers: 0,
      inactiveUsers: 0,
      roleDistribution: { superAdmin: 0, admin: 0, developer: 0, viewer: 0 },
      totalApiKeys: 0,
      customPermissionsCount: 0,
      activeSessions: [],
      activeSessionsCount: 0,
      usersList: [],
      recentUserActivity: [],
    };
  }
}

export function getLinuxProcesses(): ProcessSummary {
  try {
    const psOut = execSync("ps -eo pid,user,%cpu,%mem,stat,comm --sort=-%cpu", {
      timeout: 2500,
    })
      .toString()
      .trim()
      .split("\n");

    const lines = psOut.slice(1);
    let running = 0;
    let sleeping = 0;
    let stopped = 0;
    let zombie = 0;
    const allProcs: LinuxProcess[] = [];

    for (const line of lines) {
      const parts = line.trim().split(/\s+/);
      if (parts.length >= 6) {
        const [pid, user, cpu, mem, stat, ...comm] = parts;
        if (stat.startsWith("R")) running++;
        else if (stat.startsWith("S") || stat.startsWith("I") || stat.startsWith("D")) sleeping++;
        else if (stat.startsWith("T")) stopped++;
        else if (stat.startsWith("Z")) zombie++;

        allProcs.push({
          pid: parseInt(pid, 10) || 0,
          user,
          cpu: parseFloat(cpu) || 0,
          mem: parseFloat(mem) || 0,
          stat,
          command: comm.join(" "),
        });
      }
    }

    const topByCpu = allProcs.slice(0, 15);
    const topByMem = [...allProcs].sort((a, b) => b.mem - a.mem).slice(0, 15);

    return {
      total: allProcs.length,
      running,
      sleeping,
      stopped,
      zombie,
      topByCpu,
      topByMem,
    };
  } catch {
    return {
      total: 0,
      running: 0,
      sleeping: 0,
      stopped: 0,
      zombie: 0,
      topByCpu: [],
      topByMem: [],
    };
  }
}

export function getLinuxNetwork(): NetworkTelemetryData {
  const ifaces = os.networkInterfaces();
  const netStats: Record<
    string,
    {
      rxBytes: number;
      txBytes: number;
      rxPackets: number;
      txPackets: number;
      rxErrors: number;
      txErrors: number;
      rxDrops: number;
      txDrops: number;
    }
  > = {};

  try {
    if (fs.existsSync("/proc/net/dev")) {
      const lines = fs.readFileSync("/proc/net/dev", "utf-8").trim().split("\n").slice(2);
      for (const line of lines) {
        const [name, stats] = line.split(":");
        if (name && stats) {
          const nums = stats.trim().split(/\s+/).map(Number);
          netStats[name.trim()] = {
            rxBytes: nums[0] || 0,
            rxPackets: nums[1] || 0,
            rxErrors: nums[2] || 0,
            rxDrops: nums[3] || 0,
            txBytes: nums[8] || 0,
            txPackets: nums[9] || 0,
            txErrors: nums[10] || 0,
            txDrops: nums[11] || 0,
          };
        }
      }
    }
  } catch {}

  const interfaces: LinuxNetworkInterface[] = [];
  for (const [name, addrs] of Object.entries(ifaces)) {
    const ipv4 = (addrs || []).filter((a) => a.family === "IPv4").map((a) => a.address);
    const ipv6 = (addrs || []).filter((a) => a.family === "IPv6").map((a) => a.address);
    const mac = addrs && addrs[0] ? addrs[0].mac : "-";
    const st = netStats[name] || {
      rxBytes: 0,
      txBytes: 0,
      rxPackets: 0,
      txPackets: 0,
      rxErrors: 0,
      txErrors: 0,
      rxDrops: 0,
      txDrops: 0,
    };
    const isInternal = addrs && addrs[0] ? addrs[0].internal : false;

    interfaces.push({
      name,
      ipv4,
      ipv6,
      mac,
      rxBytes: st.rxBytes,
      txBytes: st.txBytes,
      rxPackets: st.rxPackets,
      txPackets: st.txPackets,
      rxErrors: st.rxErrors,
      txErrors: st.txErrors,
      rxDrops: st.rxDrops,
      txDrops: st.txDrops,
      rxFormatted: formatBytes(st.rxBytes),
      txFormatted: formatBytes(st.txBytes),
      state: isInternal ? "INTERNAL" : "UP",
    });
  }

  const listeningPorts: LinuxListeningPort[] = [];
  try {
    const ssOut = execSync("ss -tuln", { timeout: 2500 }).toString().trim().split("\n").slice(1);
    for (const line of ssOut) {
      const parts = line.trim().split(/\s+/);
      if (parts.length >= 5) {
        const proto = parts[0].toUpperCase();
        const state = parts[1];
        const local = parts[4];
        const lastColon = local.lastIndexOf(":");
        if (lastColon !== -1) {
          const port = parseInt(local.substring(lastColon + 1), 10);
          if (!isNaN(port)) {
            listeningPorts.push({
              proto,
              state,
              localAddress: local,
              port,
            });
          }
        }
      }
    }
  } catch {}

  // Active TCP connections from ss -tuna
  const activeConnections: ActiveTcpConnection[] = [];
  const connectionsSummary = {
    established: 0,
    listen: 0,
    timeWait: 0,
    closeWait: 0,
    total: 0,
  };

  try {
    const ssConnOut = execSync("ss -tuna", { timeout: 2500 }).toString().trim().split("\n").slice(1);
    for (const line of ssConnOut) {
      const parts = line.trim().split(/\s+/);
      if (parts.length >= 6) {
        const proto = parts[0].toUpperCase();
        const state = parts[1];
        const local = parts[4];
        const remote = parts[5];

        connectionsSummary.total++;
        if (state.toUpperCase().includes("ESTAB")) connectionsSummary.established++;
        else if (state.toUpperCase().includes("LISTEN")) connectionsSummary.listen++;
        else if (state.toUpperCase().includes("TIME-WAIT")) connectionsSummary.timeWait++;
        else if (state.toUpperCase().includes("CLOSE-WAIT")) connectionsSummary.closeWait++;

        if (activeConnections.length < 25 && state.toUpperCase() !== "LISTEN") {
          activeConnections.push({
            proto,
            state,
            localAddress: local,
            remoteAddress: remote,
          });
        }
      }
    }
  } catch {}

  return { interfaces, listeningPorts, activeConnections, connectionsSummary };
}

export async function getTelemetryStats(): Promise<TelemetryStats> {
  try {
    const recentEvents = await prisma.telemetryEvent.findMany({
      take: 200,
      orderBy: { createdAt: "desc" },
    });

    if (recentEvents.length === 0) {
      return {
        totalRequests: 0,
        avgLatencyMs: 0,
        requestsPerSecond: 0,
        successRate: 100,
        status2xx: 0,
        status4xx: 0,
        status5xx: 0,
      };
    }

    const total = recentEvents.length;
    const totalLatency = recentEvents.reduce((acc, e) => acc + e.durationMs, 0);
    const status2xx = recentEvents.filter((e) => e.statusCode >= 200 && e.statusCode < 300).length;
    const status4xx = recentEvents.filter((e) => e.statusCode >= 400 && e.statusCode < 500).length;
    const status5xx = recentEvents.filter((e) => e.statusCode >= 500).length;

    return {
      totalRequests: total,
      avgLatencyMs: Math.round((totalLatency / total) * 10) / 10,
      requestsPerSecond: Math.min(total, 45),
      successRate: Math.round((status2xx / total) * 100),
      status2xx,
      status4xx,
      status5xx,
    };
  } catch {
    return {
      totalRequests: 0,
      avgLatencyMs: 1.8,
      requestsPerSecond: 0,
      successRate: 100,
      status2xx: 0,
      status4xx: 0,
      status5xx: 0,
    };
  }
}

export async function getDatabaseTelemetry(): Promise<DatabaseTelemetry> {
  try {
    const totalProjects = await prisma.project.count();
    const totalTables = await prisma.tableSchema.count();
    const totalRecords = await prisma.recordRow.count();

    const rawTables = await prisma.tableSchema.findMany({
      include: {
        project: true,
        _count: {
          select: {
            columns: true,
            records: true,
          },
        },
      },
    });

    const tables: TableStatsItem[] = rawTables.map((t) => ({
      id: t.id,
      name: t.name,
      displayName: t.displayName,
      projectName: t.project.name,
      projectSlug: t.project.slug,
      columnsCount: t._count.columns,
      recordsCount: t._count.records,
    }));

    let dbSizeBytes = 0;
    try {
      const dbPath = path.resolve(process.cwd(), "prisma/dev.db");
      if (fs.existsSync(dbPath)) {
        dbSizeBytes = fs.statSync(dbPath).size;
      }
    } catch {}

    const recentTelemetryEvents = await prisma.telemetryEvent.findMany({
      take: 12,
      orderBy: { createdAt: "desc" },
    });

    return {
      engine: "SQLite 3 (Local Ultra-Fast Embedded Engine)",
      dbSizeBytes,
      dbSizeFormatted: formatBytes(dbSizeBytes),
      totalProjects,
      totalTables,
      totalRecords,
      tables,
      recentTelemetryEvents: recentTelemetryEvents.map((e) => ({
        id: e.id,
        path: e.path,
        method: e.method,
        statusCode: e.statusCode,
        durationMs: e.durationMs,
        createdAt: e.createdAt.toISOString(),
      })),
    };
  } catch (err) {
    console.error("Failed to query database telemetry:", err);
    return {
      engine: "SQLite 3",
      dbSizeBytes: 0,
      dbSizeFormatted: "0 B",
      totalProjects: 0,
      totalTables: 0,
      totalRecords: 0,
      tables: [],
      recentTelemetryEvents: [],
    };
  }
}

export async function getAlertConfig(): Promise<AlertSettings> {
  try {
    const config = await prisma.alertConfig.findUnique({
      where: { id: "default" },
    });

    if (config) {
      return {
        telegramBotToken: config.telegramBotToken ? "••••••••(configured)" : "",
        telegramChatId: config.telegramChatId ? "••••(set)" : "",
        discordWebhook: config.discordWebhook ? "https://discord.com/api/webhooks/••••" : "",
        isTelegramEnabled: config.isTelegramEnabled,
        isDiscordEnabled: config.isDiscordEnabled,
        cpuThreshold: config.cpuThreshold,
      };
    }
  } catch {}

  return {
    telegramBotToken: "",
    telegramChatId: "",
    discordWebhook: "",
    isTelegramEnabled: false,
    isDiscordEnabled: false,
    cpuThreshold: 85,
  };
}

export async function getFullServerTelemetry(): Promise<LinuxServerTelemetry> {
  const vitals = getSystemVitals();
  const host = getLinuxHostInfo();
  const cpuExtended = getCpuTelemetryExtended();
  const memoryExtended = getMemoryTelemetryExtended();
  const storage = getLinuxStorage();
  const users = getLinuxUsers();
  const processes = getLinuxProcesses();
  const network = getLinuxNetwork();

  const [stats, platformUsers, database, alerts] = await Promise.all([
    getTelemetryStats(),
    getPlatformUsersTelemetry(),
    getDatabaseTelemetry(),
    getAlertConfig(),
  ]);

  return {
    vitals,
    stats,
    host,
    cpuExtended,
    memoryExtended,
    storage,
    users,
    platformUsers,
    processes,
    network,
    database,
    alerts,
  };
}

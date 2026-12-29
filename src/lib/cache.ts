import { createHash } from "node:crypto";
import { Redis } from "ioredis";

/**
 * Optional shared cache. Redis is used when REDIS_URL is set; otherwise (or
 * whenever Redis is unavailable) the same API transparently falls back to a
 * bounded in-process cache. Cache failures never propagate to callers.
 */

const VERSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MEMORY_MAX_ENTRIES = 2_000;
const MAX_VALUE_BYTES = 2 * 1024 * 1024;
const REDIS_TIMEOUT_MS = 750;
const REDIS_RETRY_COOLDOWN_MS = 10_000;
const WARN_INTERVAL_MS = 5 * 60_000;
const DATE_MARKER = "$projectos:date";

type MemoryEntry = { data: string; expiresAt: number };

type CacheRuntime = {
  memory: Map<string, MemoryEntry>;
  inFlight: Map<string, Promise<unknown>>;
  versions: Map<string, { value: number; until: number }>;
  redis: Redis | null;
  redisUrl: string | null;
  connecting: Promise<void> | null;
  redisDownUntil: number;
  lastWarnAt: number;
};

const scope = globalThis as typeof globalThis & { __projectosCacheRuntime?: CacheRuntime };
const runtime: CacheRuntime = (scope.__projectosCacheRuntime ??= {
  memory: new Map(),
  inFlight: new Map(),
  versions: new Map(),
  redis: null,
  redisUrl: null,
  connecting: null,
  redisDownUntil: 0,
  lastWarnAt: 0,
});

function cachePrefix() {
  const configured = process.env.PROJECTOS_CACHE_PREFIX?.trim();
  return (configured || "projectos") + ":cache:";
}

function redisUrl(): string | null {
  const raw = process.env.REDIS_URL?.trim();
  if (!raw) return null;
  if (!/^rediss?:\/\//i.test(raw)) {
    warnOnce(new Error("REDIS_URL must start with redis:// or rediss://"));
    return null;
  }
  return raw;
}

function warnOnce(error: unknown) {
  const now = Date.now();
  if (now - runtime.lastWarnAt < WARN_INTERVAL_MS) return;
  runtime.lastWarnAt = now;
  const message = error instanceof Error ? error.message : "unknown error";
  console.warn("Redis cache unavailable, using in-memory fallback:", message.slice(0, 200));
}

function redisClient(): Redis | null {
  const url = redisUrl();
  if (!url) return null;
  if (runtime.redis && runtime.redisUrl === url) return runtime.redis;

  runtime.redis?.disconnect();
  const client = new Redis(url, {
    lazyConnect: true,
    enableOfflineQueue: false,
    enableAutoPipelining: true,
    maxRetriesPerRequest: 1,
    connectTimeout: REDIS_TIMEOUT_MS,
    commandTimeout: REDIS_TIMEOUT_MS,
    retryStrategy: (attempt) => Math.min(250 * 2 ** Math.min(attempt, 6), 15_000),
  });
  client.on("error", (error) => warnOnce(error));
  runtime.redis = client;
  runtime.redisUrl = url;
  runtime.connecting = null;
  runtime.redisDownUntil = 0;
  return client;
}

async function ensureConnected(client: Redis) {
  const status = () => client.status as string;
  if (status() === "ready") return;
  if (!runtime.connecting) {
    runtime.connecting = (async () => {
      if (status() === "wait") await client.connect();
    })().finally(() => {
      runtime.connecting = null;
    });
  }
  await runtime.connecting;
  if (status() !== "ready") throw new Error("Redis is not ready");
}

type RedisResult<T> = { ok: true; value: T } | { ok: false };

async function redisOp<T>(command: (client: Redis) => Promise<T>, force = false): Promise<RedisResult<T>> {
  const client = redisClient();
  if (!client) return { ok: false };
  if (!force && Date.now() < runtime.redisDownUntil) return { ok: false };
  try {
    await ensureConnected(client);
    const value = await command(client);
    runtime.redisDownUntil = 0;
    return { ok: true, value };
  } catch (error) {
    runtime.redisDownUntil = Date.now() + REDIS_RETRY_COOLDOWN_MS;
    if (!force) warnOnce(error);
    return { ok: false };
  }
}

function serialize(value: unknown): string | undefined {
  // JSON.stringify calls toJSON before the replacer, so inspect the original
  // value through the holder to keep Date objects distinguishable.
  return JSON.stringify(value, function (this: unknown, key, item) {
    const original = (this as Record<string, unknown> | null)?.[key];
    if (original instanceof Date) return { [DATE_MARKER]: original.toISOString() };
    if (typeof item === "bigint") return item.toString();
    return item;
  });
}

function deserialize<T>(data: string): T {
  return JSON.parse(data, (_key, item) => {
    if (item && typeof item === "object" && typeof item[DATE_MARKER] === "string") {
      return new Date(item[DATE_MARKER]);
    }
    return item;
  }) as T;
}

function memoryGet(key: string): string | undefined {
  const entry = runtime.memory.get(key);
  if (!entry) return undefined;
  if (entry.expiresAt <= Date.now()) {
    runtime.memory.delete(key);
    return undefined;
  }
  runtime.memory.delete(key);
  runtime.memory.set(key, entry);
  return entry.data;
}

function memorySet(key: string, data: string, ttlMs: number) {
  if (ttlMs <= 0 || data.length > MAX_VALUE_BYTES) return;
  runtime.memory.delete(key);
  runtime.memory.set(key, { data, expiresAt: Date.now() + ttlMs });
  while (runtime.memory.size > MEMORY_MAX_ENTRIES) {
    const oldest = runtime.memory.keys().next().value;
    if (oldest === undefined) break;
    runtime.memory.delete(oldest);
  }
}

function memoryDelete(key: string) {
  runtime.memory.delete(key);
}

export type CachePart = string | number | boolean | null | undefined;

/** Namespaced, collision-safe cache key. */
export function cacheKey(...parts: CachePart[]): string {
  return (
    cachePrefix() +
    parts
      .filter((part) => part !== null && part !== undefined && part !== "")
      .map((part) => encodeURIComponent(String(part)))
      .join(":")
  );
}

/** Short stable hash for values that are too long to be readable in a key. */
export function cacheHash(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 16);
}

export async function cacheGet<T>(key: string): Promise<T | undefined> {
  const result = await redisOp((client) => client.get(key));
  if (result.ok) {
    const data = result.value;
    if (data == null) return undefined;
    try {
      return deserialize<T>(data);
    } catch {
      return undefined;
    }
  }
  const fallback = memoryGet(key);
  if (fallback === undefined) return undefined;
  try {
    return deserialize<T>(fallback);
  } catch {
    return undefined;
  }
}

export async function cacheSet(key: string, value: unknown, ttlMs: number): Promise<void> {
  if (!Number.isFinite(ttlMs) || ttlMs <= 0) return;
  const data = serialize(value);
  if (data === undefined || data.length > MAX_VALUE_BYTES) return;
  memorySet(key, data, ttlMs);
  await redisOp((client) => client.set(key, data, "PX", Math.max(1, Math.round(ttlMs))));
}

/** Cache-aside helper with in-process stampede protection. */
export function cacheRemember<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const cached = cacheGet<T>(key).then((value) => (value === undefined ? null : { value }));
  return cached.then(async (hit) => {
    if (hit) return hit.value;
    const pending = runtime.inFlight.get(key);
    if (pending) return pending as Promise<T>;
    const promise = (async () => {
      const value = await load();
      if (value !== undefined) await cacheSet(key, value, ttlMs);
      return value;
    })().finally(() => runtime.inFlight.delete(key));
    runtime.inFlight.set(key, promise);
    return promise;
  });
}

/**
 * Stores a value only when the key is absent. Used to throttle "last used"
 * writes; returns true when this caller acquired the slot.
 */
export async function cacheSetIfAbsent(key: string, value: unknown, ttlMs: number): Promise<boolean> {
  const data = serialize(value);
  if (data === undefined) return false;
  const result = await redisOp((client) => client.set(key, data, "PX", Math.max(1, Math.round(ttlMs)), "NX"));
  if (result.ok) {
    const acquired = result.value === "OK";
    if (acquired) memorySet(key, data, ttlMs);
    return acquired;
  }
  if (memoryGet(key) !== undefined) return false;
  memorySet(key, data, ttlMs);
  return true;
}

/**
 * Atomic fixed-window counter backed by Redis when available, falling back to
 * bounded in-process memory. Returns the current hit count and remaining TTL.
 */
export async function cacheIncrementWindow(
  key: string,
  windowMs: number,
): Promise<{ count: number; resetMs: number }> {
  const safeWindow = Math.max(1_000, Math.round(windowMs));
  const result = await redisOp(async (client) => {
    const count = await client.incr(key);
    let ttl = await client.pttl(key);
    if (count === 1 || ttl < 0) {
      await client.pexpire(key, safeWindow);
      ttl = safeWindow;
    }
    return { count: Number(count) || 1, resetMs: ttl > 0 ? ttl : safeWindow };
  });
  if (result.ok) return result.value;

  const now = Date.now();
  const entry = runtime.memory.get(key);
  if (!entry || entry.expiresAt <= now) {
    memorySet(key, "1", safeWindow);
    return { count: 1, resetMs: safeWindow };
  }
  const next = (Number(entry.data) || 0) + 1;
  const resetMs = Math.max(1, entry.expiresAt - now);
  runtime.memory.delete(key);
  runtime.memory.set(key, { data: String(next), expiresAt: entry.expiresAt });
  return { count: next, resetMs };
}

export async function cacheDelete(...keys: string[]): Promise<void> {
  if (!keys.length) return;
  for (const key of keys) memoryDelete(key);
  await redisOp((client) => client.del(...keys));
}

/** Deletes every key with the given prefix. Intended for rare admin changes. */
export async function cacheDeletePrefix(prefix: string): Promise<void> {
  for (const key of [...runtime.memory.keys()]) {
    if (key.startsWith(prefix)) memoryDelete(key);
  }
  await redisOp(async (client) => {
    let cursor = "0";
    do {
      const [next, keys] = await client.scan(cursor, "MATCH", prefix + "*", "COUNT", 250);
      cursor = next;
      if (keys.length) await client.unlink(...keys);
    } while (cursor !== "0");
    return true;
  });
}

/**
 * Monotonic per-topic version. Keys built from a version are invalidated by a
 * single increment, without scanning the keyspace. Reads are memoized for a
 * second so hot paths pay at most one Redis round trip per second.
 */
export async function cacheVersion(name: string): Promise<number> {
  const now = Date.now();
  const memo = runtime.versions.get(name);
  if (memo && memo.until > now) return memo.value;

  const key = cachePrefix() + "version:" + name;
  let value: number;
  const result = await redisOp((client) => client.get(key));
  if (result.ok) value = Number(result.value ?? 0) || 0;
  else {
    const fallback = memoryGet(key);
    value = Number(fallback ?? 0) || 0;
  }
  runtime.versions.set(name, { value, until: now + 1_000 });
  return value;
}

export async function bumpCacheVersion(name: string): Promise<number> {
  const key = cachePrefix() + "version:" + name;
  const result = await redisOp(async (client) => {
    const next = await client.incr(key);
    await client.pexpire(key, VERSION_TTL_MS);
    return next;
  });

  let value: number;
  if (result.ok) value = Number(result.value) || 0;
  else value = (Number(memoryGet(key) ?? 0) || 0) + 1;
  memorySet(key, String(value), VERSION_TTL_MS);
  runtime.versions.set(name, { value, until: Date.now() + 1_000 });
  return value;
}

export const userCacheVersion = (userId: string) => "user:" + userId;
export const projectCacheVersion = (projectId: string) => "project:" + projectId;
export const schemaCacheVersion = (projectId: string) => "schema:" + projectId;
export const nativeCacheVersion = (projectId: string) => "native:" + projectId;
export const analyticsCacheVersion = (projectId: string) => "analytics:" + projectId;
export const API_KEYS_CACHE_VERSION = "api-keys";
export const APP_SESSIONS_CACHE_VERSION = "app-sessions";

/** Invalidate every cached permission/session artifact for a user. */
export async function invalidateUserCache(userId: string): Promise<void> {
  await bumpCacheVersion(userCacheVersion(userId));
  await cacheDeletePrefix(cacheKey("projects", userId) + ":");
}

export type CacheStatus = {
  driver: "redis" | "memory";
  connected: boolean;
  memoryEntries: number;
};

export async function cacheStatus(): Promise<CacheStatus> {
  const base = { memoryEntries: runtime.memory.size };
  if (!redisUrl()) return { ...base, driver: "memory", connected: true };
  const result = await redisOp((client) => client.ping());
  return { ...base, driver: "redis", connected: result.ok && result.value === "PONG" };
}

export type CacheDiagnostics = CacheStatus & {
  version?: string;
  uptimeSeconds?: number;
  connectedClients?: number;
  blockedClients?: number;
  usedMemoryBytes?: number;
  usedMemoryPeakBytes?: number;
  maxMemoryBytes?: number;
  totalCommandsProcessed?: number;
  instantaneousOpsPerSec?: number;
  keyspaceHits?: number;
  keyspaceMisses?: number;
  hitRatePct?: number | null;
  evictedKeys?: number;
  keysCount?: number;
};

function parseRedisInfo(sections: string[]): Record<string, string> {
  const map: Record<string, string> = {};
  for (const section of sections) {
    for (const line of section.split(/\r?\n/)) {
      if (!line || line.startsWith("#")) continue;
      const idx = line.indexOf(":");
      if (idx > 0) map[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
    }
  }
  return map;
}

export async function cacheDiagnostics(): Promise<CacheDiagnostics> {
  const base = { memoryEntries: runtime.memory.size };
  if (!redisUrl()) {
    return {
      ...base,
      driver: "memory",
      connected: true,
      uptimeSeconds: Math.round(process.uptime()),
      keysCount: runtime.memory.size,
    };
  }
  const result = await redisOp(async (client) => {
    const [server, memory, stats, clients, dbsize] = await Promise.all([
      client.info("server"),
      client.info("memory"),
      client.info("stats"),
      client.info("clients"),
      client.dbsize(),
    ]);
    return { info: parseRedisInfo([server, memory, stats, clients]), dbsize };
  });
  if (!result.ok) {
    return { ...base, driver: "redis", connected: false };
  }
  const { info, dbsize } = result.value;
  const num = (key: string) => {
    const val = Number(info[key]);
    return Number.isFinite(val) ? val : undefined;
  };
  const hits = num("keyspace_hits") ?? 0;
  const misses = num("keyspace_misses") ?? 0;
  const hitRatePct = hits + misses > 0 ? Math.round((hits / (hits + misses)) * 1000) / 10 : null;
  return {
    ...base,
    driver: "redis",
    connected: true,
    version: info.redis_version,
    uptimeSeconds: num("uptime_in_seconds"),
    connectedClients: num("connected_clients"),
    blockedClients: num("blocked_clients"),
    usedMemoryBytes: num("used_memory"),
    usedMemoryPeakBytes: num("used_memory_peak"),
    maxMemoryBytes: num("maxmemory"),
    totalCommandsProcessed: num("total_commands_processed"),
    instantaneousOpsPerSec: num("instantaneous_ops_per_sec"),
    keyspaceHits: hits,
    keyspaceMisses: misses,
    hitRatePct,
    evictedKeys: num("evicted_keys"),
    keysCount: dbsize,
  };
}

/** Disconnects the Redis client. Used by tests and graceful shutdown. */
export async function closeCache(): Promise<void> {
  const client = runtime.redis;
  runtime.redis = null;
  runtime.redisUrl = null;
  runtime.connecting = null;
  runtime.redisDownUntil = 0;
  if (client) {
    client.removeAllListeners();
    client.disconnect();
  }
}

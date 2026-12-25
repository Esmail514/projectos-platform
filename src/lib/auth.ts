import { digest, keyedDigest, seal } from "./vault";
import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "./db";
import { safeEqual } from "./security";
import {
  API_KEYS_CACHE_VERSION,
  cacheDelete,
  cacheGet,
  cacheKey,
  cacheSet,
  cacheSetIfAbsent,
  cacheVersion,
  projectCacheVersion,
  userCacheVersion,
} from "./cache";
import { Permission, User, UserRole } from "@/types";

// Role-based Default Permissions Matrix
export const ROLE_DEFAULT_PERMISSIONS: Record<UserRole, Record<Permission, boolean>> = {
  SUPER_ADMIN: {
    manage_users: true,
    create_project: true,
    delete_project: true,
    manage_schema: true,
    write_records: true,
    delete_records: true,
    execute_sql: true,
    manage_alerts: true,
    view_monitoring: true,
  },
  ADMIN: {
    manage_users: true,
    create_project: true,
    delete_project: true,
    manage_schema: true,
    write_records: true,
    delete_records: true,
    execute_sql: true,
    manage_alerts: true,
    view_monitoring: true,
  },
  DEVELOPER: {
    manage_users: false,
    create_project: true,
    delete_project: false,
    manage_schema: true,
    write_records: true,
    delete_records: true,
    execute_sql: true,
    manage_alerts: false,
    view_monitoring: true,
  },
  VIEWER: {
    manage_users: false,
    create_project: false,
    delete_project: false,
    manage_schema: false,
    write_records: false,
    delete_records: false,
    execute_sql: false,
    manage_alerts: false,
    view_monitoring: true,
  },
};

const SCRYPT_N = 32_768;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;
const SCRYPT_MAXMEM = 64 * 1024 * 1024;
const DUMMY_SALT = "00000000000000000000000000000000";

function scryptAsync(
  password: string,
  salt: string,
  keylen: number,
  options?: crypto.ScryptOptions,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const callback = (err: Error | null, derived: Buffer) => (err ? reject(err) : resolve(derived));
    if (options) crypto.scrypt(password, salt, keylen, options, callback);
    else crypto.scrypt(password, salt, keylen, callback);
  });
}

export function isUserRole(role: unknown): role is UserRole {
  return typeof role === "string" && Object.hasOwn(ROLE_DEFAULT_PERMISSIONS, role);
}

export function isPermissionOverrides(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return Object.entries(value).every(
    ([permission, enabled]) =>
      Object.hasOwn(ROLE_DEFAULT_PERMISSIONS.VIEWER, permission) && typeof enabled === "boolean",
  );
}

export function isSelfSignupEnabled() {
  return process.env.PROJECTOS_ALLOW_SELF_SIGNUP === "true";
}

// Hardened Password Hashing via Node.js crypto scrypt (N=32768, r=8, p=1)
export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString("hex");
  const derivedKey = await scryptAsync(password, salt, SCRYPT_KEYLEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
    maxmem: SCRYPT_MAXMEM,
  });
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt}$${derivedKey.toString("hex")}`;
}

export async function verifyPasswordDetailed(
  password: string,
  combinedHash: string,
): Promise<{ valid: boolean; needsUpgrade: boolean }> {
  try {
    if (combinedHash.startsWith("scrypt$")) {
      const parts = combinedHash.split("$");
      if (parts.length !== 6) return { valid: false, needsUpgrade: false };
      const [, rawN, rawR, rawP, salt, key] = parts;
      const N = Number(rawN);
      const r = Number(rawR);
      const p = Number(rawP);
      if (!salt || !key || !Number.isInteger(N) || !Number.isInteger(r) || !Number.isInteger(p) || N < 16384 || N > 131072) {
        return { valid: false, needsUpgrade: false };
      }
      const keyBuffer = Buffer.from(key, "hex");
      const derivedKey = await scryptAsync(password, salt, keyBuffer.length, { N, r, p, maxmem: SCRYPT_MAXMEM });
      const valid = keyBuffer.length === derivedKey.length && crypto.timingSafeEqual(keyBuffer, derivedKey);
      return { valid, needsUpgrade: valid && (N < SCRYPT_N || r < SCRYPT_R || p < SCRYPT_P) };
    }

    // Legacy salt:hex format (auto-upgraded on successful login)
    const [salt, key] = combinedHash.split(":");
    if (!salt || !key) return { valid: false, needsUpgrade: false };
    const keyBuffer = Buffer.from(key, "hex");
    const derivedKey = await scryptAsync(password, salt, keyBuffer.length);
    const valid = keyBuffer.length === derivedKey.length && crypto.timingSafeEqual(keyBuffer, derivedKey);
    return { valid, needsUpgrade: valid };
  } catch {
    return { valid: false, needsUpgrade: false };
  }
}

export async function verifyPassword(password: string, combinedHash: string): Promise<boolean> {
  return (await verifyPasswordDetailed(password, combinedHash)).valid;
}

/** Constant-time dummy work when an account is missing/inactive to thwart user enumeration. */
export async function verifyDummyPassword(password: string): Promise<void> {
  await scryptAsync(password, DUMMY_SALT, SCRYPT_KEYLEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
    maxmem: SCRYPT_MAXMEM,
  }).catch(() => {});
}

// Generate Fortress 256-bit CSPRNG API Key
export function generateApiKey(): string {
  return `pos_${crypto.randomBytes(32).toString("base64url")}`;
}

export function hashUserApiKey(rawKey: string): string {
  return keyedDigest(rawKey, "user-api-key");
}

export type ProjectApiKeyType = "publishable" | "secret";

/** Keyed HMAC-SHA256 hash protects stored API key hashes even if the database leaks. */
export function hashProjectApiKey(rawKey: string): string {
  return keyedDigest(rawKey, "project-api-key");
}

/** Legacy plain SHA-256 hash retained only to keep pre-existing production keys working seamlessly. */
export function hashLegacyProjectApiKey(rawKey: string): string {
  return crypto.createHash("sha256").update(rawKey).digest("hex");
}

export function createProjectApiKeyMaterial(keyType: ProjectApiKeyType) {
  const keyPrefix = keyType === "publishable" ? "pos_pk_" : "pos_sk_";
  const rawKey = `${keyPrefix}${crypto.randomBytes(32).toString("base64url")}`;
  const keyHash = hashProjectApiKey(rawKey);
  return {
    rawKey,
    keyHash,
    keyPrefix,
    keyPreview: `${rawKey.slice(0, 12)}••••${rawKey.slice(-4)}`,
    publicKey: keyType === "publishable" ? rawKey : null,
    encryptedSecret: keyType === "secret" ? seal(rawKey, "project-api-key:" + keyHash) : null,
  };
}

function isProjectApiKeyToken(token: string) {
  return token.startsWith("pos_pk_") || token.startsWith("pos_sk_");
}

function getProjectKeyPermissions(keyType: string): Record<Permission, boolean> {
  if (keyType === "secret") {
    return {
      manage_users: false,
      create_project: false,
      delete_project: false,
      manage_schema: true,
      write_records: true,
      delete_records: true,
      execute_sql: true,
      manage_alerts: false,
      view_monitoring: true,
    };
  }
  return {
    manage_users: false,
    create_project: false,
    delete_project: false,
    manage_schema: false,
    write_records: false,
    delete_records: false,
    execute_sql: false,
    manage_alerts: false,
    view_monitoring: false,
  };
}

// Session Cookie & Bounded Lifetimes (Idle Timeout + Hard Absolute Cap + Max Concurrent Sessions)
export const SESSION_COOKIE_NAME = "projectos_session";
const configuredMaxHours = Number(process.env.PROJECTOS_SESSION_MAX_HOURS ?? "168");
export const SESSION_MAX_AGE_SECONDS =
  Math.max(1, Math.min(720, Number.isFinite(configuredMaxHours) ? configuredMaxHours : 168)) * 60 * 60; // default 7 days
const configuredIdleMinutes = Number(process.env.PROJECTOS_SESSION_IDLE_MINUTES ?? "720");
export const SESSION_IDLE_TIMEOUT_MS =
  Math.max(15, Math.min(10_080, Number.isFinite(configuredIdleMinutes) ? configuredIdleMinutes : 720)) * 60 * 1000; // default 12 hours
const MAX_ACTIVE_SESSIONS_PER_USER = 10;
const SESSION_TOUCH_TTL_MS = 5 * 60_000;
const SESSION_REVOKED_TTL_MS = 15_000;

export function sessionCookieOptions(maxAge = SESSION_MAX_AGE_SECONDS) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production" && process.env.PROJECTOS_COOKIE_SECURE !== "false",
    sameSite: "lax" as const,
    path: "/",
    maxAge,
  };
}

const sessionCacheId = (hash: string) => cacheKey("auth", "session", hash);
const sessionRevokedCacheId = (hash: string) => cacheKey("auth", "session-revoked", hash);

export async function revokeCachedSessions(tokenHashes: string[]): Promise<void> {
  const unique = [...new Set(tokenHashes.filter(Boolean))];
  if (!unique.length) return;
  await Promise.all(unique.map((hash) => cacheSet(sessionRevokedCacheId(hash), "1", SESSION_REVOKED_TTL_MS)));
  await cacheDelete(...unique.map(sessionCacheId));
}

export async function createSession(userId: string, device?: string) {
  const token = crypto.randomBytes(32).toString("base64url"); // 256-bit CSPRNG
  const now = Date.now();
  const expiresAt = new Date(now + Math.min(SESSION_IDLE_TIMEOUT_MS, SESSION_MAX_AGE_SECONDS * 1000));
  const normalizedDevice = device?.trim().slice(0, 240) || null;

  const evictedHashes = await prisma.$transaction(async (tx) => {
    await tx.session.create({
      data: {
        userId,
        token: digest(token),
        device: normalizedDevice,
        expiresAt,
      },
      select: { token: true },
    });
    const active = await tx.session.findMany({
      where: { userId, expiresAt: { gt: new Date(now) } },
      orderBy: { createdAt: "desc" },
      select: { id: true, token: true },
    });
    if (active.length <= MAX_ACTIVE_SESSIONS_PER_USER) return [] as string[];
    const overflow = active.slice(MAX_ACTIVE_SESSIONS_PER_USER);
    await tx.session.deleteMany({ where: { id: { in: overflow.map((s) => s.id) } } });
    return overflow.map((s) => s.token);
  });

  if (evictedHashes.length) {
    await revokeCachedSessions(evictedHashes);
  }

  return { token, expiresAt };
}

// Get User Permissions (combines role defaults + custom overrides)
export function getPermissionOverrides(raw: string | Partial<Record<Permission, boolean>> | null | undefined) {
  const permissions: Partial<Record<Permission, boolean>> = {};
  try {
    const overrides = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (overrides && typeof overrides === "object") {
      for (const permission of Object.keys(ROLE_DEFAULT_PERMISSIONS.VIEWER) as Permission[]) {
        if (Object.hasOwn(overrides, permission) && typeof overrides[permission] === "boolean") {
          permissions[permission] = overrides[permission];
        }
      }
    }
  } catch {
    // Invalid legacy values are ignored.
  }
  return permissions;
}

export function getUserPermissions(user: {
  role: string;
  permissions?: string | Partial<Record<Permission, boolean>> | null;
}): Record<Permission, boolean> {
  const role = isUserRole(user.role) ? user.role : "VIEWER";
  const defaults = ROLE_DEFAULT_PERMISSIONS[role];
  return role === "SUPER_ADMIN" ? defaults : { ...defaults, ...getPermissionOverrides(user.permissions) };
}

// Check Permission
export function hasPermission(user: Parameters<typeof getUserPermissions>[0], permission: Permission): boolean {
  if (user.role === "SUPER_ADMIN") return true;
  const perms = getUserPermissions(user);
  return !!perms[permission];
}

export function canManageUser(actor: Parameters<typeof hasPermission>[0], target: Parameters<typeof hasPermission>[0]) {
  if (actor.role === "SUPER_ADMIN") return true;
  if (target.role === "SUPER_ADMIN" || target.role === "ADMIN") return false;
  const actorPermissions = getUserPermissions(actor);
  return (Object.keys(actorPermissions) as Permission[]).every(
    (permission) => actorPermissions[permission] || !hasPermission(target, permission),
  );
}

export function getBearerToken(req: NextRequest) {
  return req.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
}

const SESSION_CACHE_TTL_MS = 5 * 60_000;
const PROJECT_MEMBERSHIP_CACHE_TTL_MS = 60_000;
const PROJECT_API_KEY_CACHE_TTL_MS = 30_000;
const PROJECT_API_KEY_MISS_TTL_MS = 10_000;
const API_KEY_TOUCH_TTL_MS = 5 * 60_000;

type CachedAuthUser = { user: User; version: number; expiresAt?: Date };

const publicUserSelect = {
  id: true,
  email: true,
  name: true,
  role: true,
  isActive: true,
  permissions: true,
  createdAt: true,
  updatedAt: true,
} as const;

type AuthResult = { user: User | null; permissions: Record<Permission, boolean> };

function anonymous(): AuthResult {
  return { user: null, permissions: ROLE_DEFAULT_PERMISSIONS.VIEWER };
}

function cachedSessionHit(cached: CachedAuthUser, version: number): AuthResult | null {
  if (cached.version !== version) return null;
  if (cached.expiresAt && new Date(cached.expiresAt) <= new Date()) return null;
  return { user: cached.user, permissions: getUserPermissions(cached.user) };
}

async function resolveProjectApiKey(rawKey: string, projectId?: string): Promise<AuthResult> {
  if (!projectId || rawKey.length > 200) return anonymous();
  const keyHash = hashProjectApiKey(rawKey);
  const legacyHash = hashLegacyProjectApiKey(rawKey);
  const version = await cacheVersion(API_KEYS_CACHE_VERSION);
  const cacheId = cacheKey("auth", "project-key", version, keyHash);
  type ProjectKeyRecord = {
    id: string;
    projectId: string;
    name: string;
    keyHash: string;
    keyType: string;
    allowedTables: string | null;
    isActive: boolean;
    expiresAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
    project: { id: string; status: string };
  };

  let record = await cacheGet<ProjectKeyRecord | null>(cacheId);
  if (record === undefined) {
    record =
      (await prisma.projectApiKey.findUnique({
        where: { keyHash },
        include: { project: { select: { id: true, status: true } } },
      })) ??
      (await prisma.projectApiKey.findUnique({
        where: { keyHash: legacyHash },
        include: { project: { select: { id: true, status: true } } },
      }));
    await cacheSet(cacheId, record, record ? PROJECT_API_KEY_CACHE_TTL_MS : PROJECT_API_KEY_MISS_TTL_MS);
  }
  if (
    !record ||
    (!safeEqual(record.keyHash, keyHash) && !safeEqual(record.keyHash, legacyHash)) ||
    !record.isActive ||
    record.projectId !== projectId ||
    record.project.status !== "active" ||
    (record.expiresAt && record.expiresAt <= new Date())
  ) {
    return anonymous();
  }
  // Throttle the "last used" write: at most once every five minutes per key.
  if (await cacheSetIfAbsent(cacheKey("auth", "project-key-touch", record.id), "1", API_KEY_TOUCH_TTL_MS)) {
    void prisma.projectApiKey.update({ where: { id: record.id }, data: { lastUsedAt: new Date() } }).catch(() => {});
  }

  const permissions = getProjectKeyPermissions(record.keyType);
  if (record.allowedTables) {
    permissions.execute_sql = false;
    permissions.manage_schema = false;
    permissions.view_monitoring = false;
  }
  return {
    user: {
      projectId,
      keyType: record.keyType,
      allowedTables: record.allowedTables ? JSON.parse(record.allowedTables) : undefined,
      id: `project-key:${record.id}`,
      email: `${record.keyType}@project.local`,
      name: record.name,
      role: record.keyType === "secret" ? "DEVELOPER" : "VIEWER",
      isActive: true,
      permissions,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    },
    permissions,
  };
}

async function resolveUserApiKey(rawKey: string): Promise<AuthResult> {
  if (rawKey.length > 200) return anonymous();
  const hmacHash = hashUserApiKey(rawKey);
  const legacyHash = digest(rawKey);
  const cacheId = cacheKey("auth", "user-key", hmacHash);
  const cached = await cacheGet<CachedAuthUser>(cacheId);
  if (cached) {
    const hit = cachedSessionHit(cached, await cacheVersion(userCacheVersion(cached.user.id)));
    if (hit) return hit;
  }
  const user =
    (await prisma.user.findUnique({ where: { apiKey: hmacHash, isActive: true }, select: publicUserSelect })) ??
    (await prisma.user.findUnique({ where: { apiKey: legacyHash, isActive: true }, select: publicUserSelect }));
  if (!user) {
    await cacheDelete(cacheId);
    return anonymous();
  }
  const version = await cacheVersion(userCacheVersion(user.id));
  await cacheSet(cacheId, { user, version }, SESSION_CACHE_TTL_MS);
  return { user: user as unknown as User, permissions: getUserPermissions(user) };
}

async function touchSessionSlidingExpiry(hash: string, createdAt: Date, currentExpiresAt: Date) {
  const now = Date.now();
  const absoluteMax = createdAt.getTime() + SESSION_MAX_AGE_SECONDS * 1000;
  const nextExpiry = new Date(Math.min(now + SESSION_IDLE_TIMEOUT_MS, absoluteMax));
  if (nextExpiry.getTime() <= currentExpiresAt.getTime() + 60_000) return;
  if (await cacheSetIfAbsent(cacheKey("auth", "session-touch", hash), "1", SESSION_TOUCH_TTL_MS)) {
    void prisma.session
      .updateMany({ where: { token: hash, expiresAt: { gt: new Date(now) } }, data: { expiresAt: nextExpiry } })
      .catch(() => {});
  }
}

async function resolveSession(token: string): Promise<AuthResult> {
  if (token.length > 256) return anonymous();
  const hash = digest(token);
  const cacheId = sessionCacheId(hash);
  const cached = await cacheGet<CachedAuthUser>(cacheId);
  if (cached) {
    const hit = cachedSessionHit(cached, await cacheVersion(userCacheVersion(cached.user.id)));
    if (hit) return hit;
  }
  const session = await prisma.session.findUnique({
    where: { token: hash },
    include: { user: { select: publicUserSelect } },
  });
  const now = Date.now();
  const absoluteMax = session ? session.createdAt.getTime() + SESSION_MAX_AGE_SECONDS * 1000 : 0;
  if (!session || session.expiresAt.getTime() <= now || absoluteMax <= now || !session.user.isActive) {
    await cacheDelete(cacheId);
    return anonymous();
  }
  await touchSessionSlidingExpiry(hash, session.createdAt, session.expiresAt);
  const effectiveExpiry = new Date(Math.min(now + SESSION_IDLE_TIMEOUT_MS, absoluteMax));
  const version = await cacheVersion(userCacheVersion(session.user.id));
  const ttl = Math.min(SESSION_CACHE_TTL_MS, effectiveExpiry.getTime() - now);
  if (ttl > 0 && !(await cacheGet<string>(sessionRevokedCacheId(hash)))) {
    await cacheSet(cacheId, { user: session.user, expiresAt: effectiveExpiry, version }, ttl);
  }
  return { user: session.user as unknown as User, permissions: getUserPermissions(session.user) };
}

// Get Current User from NextRequest (via Cookie, Authorization Bearer, or X-API-Key / apikey)
export async function getCurrentUser(
  req: NextRequest,
  options?: { projectId?: string },
): Promise<{
  user: User | null;
  permissions: Record<Permission, boolean>;
}> {
  try {
    // 1. Check API Key header (x-api-key or apikey)
    const apiKey = req.headers.get("x-api-key") ?? req.headers.get("apikey");
    if (apiKey) {
      if (isProjectApiKeyToken(apiKey)) {
        return await resolveProjectApiKey(apiKey, options?.projectId);
      }
      return await resolveUserApiKey(apiKey);
    }

    const bearerToken = getBearerToken(req);
    if (bearerToken && isProjectApiKeyToken(bearerToken)) {
      return await resolveProjectApiKey(bearerToken, options?.projectId);
    }

    const token = bearerToken ?? req.cookies.get(SESSION_COOKIE_NAME)?.value;
    if (!token) return anonymous();
    return await resolveSession(token);
  } catch {
    return anonymous();
  }
}

export function scopeUser(user: User, projectRole: string, tableScope?: string | null): User {
  if (user.role === "SUPER_ADMIN") return { ...user, projectRole: "OWNER", permissions: getUserPermissions(user) };
  const permissions = getUserPermissions(user);
  const scope =
    ROLE_DEFAULT_PERMISSIONS[
      projectRole === "OWNER" || projectRole === "ADMIN" ? "ADMIN" : projectRole === "EDITOR" ? "DEVELOPER" : "VIEWER"
    ];
  for (const key of Object.keys(permissions) as Permission[]) permissions[key] = permissions[key] && scope[key];
  if (tableScope) {
    permissions.execute_sql = false;
    permissions.manage_schema = false;
    permissions.view_monitoring = false;
    permissions.manage_alerts = false;
  }
  return { ...user, projectRole, permissions, allowedTables: tableScope ? JSON.parse(tableScope) : undefined };
}
export async function requireUser(
  req: NextRequest,
  permission?: Permission,
  options?: { projectId?: string; human?: boolean; admin?: boolean; inactive?: boolean },
): Promise<{ user: User; error?: never } | { error: NextResponse; user?: never }> {
  let { user } = await getCurrentUser(req, options);
  if (!user) {
    return { error: NextResponse.json({ success: false, error: "Authentication required" }, { status: 401 }) };
  }
  const deny = { error: NextResponse.json({ error: "Access denied" }, { status: 403 }) };
  if (user.keyType && (options?.human || options?.admin)) return deny;
  if (options?.projectId && !user.keyType) {
    type MembershipScope = {
      status: string;
      memberships: { role: string; allowedTables: string | null }[];
    } | null;
    const membershipKey = cacheKey(
      "auth",
      "membership",
      await cacheVersion(projectCacheVersion(options.projectId)),
      options.projectId,
      user.id,
    );
    let project = await cacheGet<MembershipScope>(membershipKey);
    if (project === undefined) {
      project = await prisma.project.findUnique({
        where: { id: options.projectId },
        select: {
          status: true,
          memberships: { where: { userId: user.id }, select: { role: true, allowedTables: true } },
        },
      });
      await cacheSet(membershipKey, project, PROJECT_MEMBERSHIP_CACHE_TTL_MS);
    }
    const role = user.role === "SUPER_ADMIN" ? "OWNER" : project?.memberships[0]?.role;
    if (!project || !role || (!options.inactive && project.status !== "active")) return deny;
    user = scopeUser(user, role, project.memberships[0]?.allowedTables);
    if (options.admin && (!["OWNER", "ADMIN"].includes(role) || !hasPermission(user, "manage_schema"))) return deny;
  }
  if (permission && !hasPermission(user, permission)) {
    return {
      error: NextResponse.json(
        { success: false, error: `Access denied: ${permission} permission required` },
        { status: 403 },
      ),
    };
  }
  return { user };
}

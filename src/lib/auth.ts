import { digest } from "./vault";
import crypto from "crypto";
import { promisify } from "node:util";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "./db";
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

const scrypt = promisify(crypto.scrypt);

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

// Password Hashing via Node.js crypto scrypt
export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString("hex");
  const derivedKey = (await scrypt(password, salt, 64)) as Buffer;
  return `${salt}:${derivedKey.toString("hex")}`;
}

export async function verifyPassword(password: string, combinedHash: string): Promise<boolean> {
  try {
    const [salt, key] = combinedHash.split(":");
    if (!salt || !key) return false;
    const keyBuffer = Buffer.from(key, "hex");
    const derivedKey = (await scrypt(password, salt, 64)) as Buffer;
    return crypto.timingSafeEqual(keyBuffer, derivedKey);
  } catch {
    return false;
  }
}

// Generate Secure API Key
export function generateApiKey(): string {
  return `pos_${crypto.randomBytes(24).toString("hex")}`;
}

export type ProjectApiKeyType = "publishable" | "secret";

export function hashProjectApiKey(rawKey: string): string {
  return crypto.createHash("sha256").update(rawKey).digest("hex");
}

export function createProjectApiKeyMaterial(keyType: ProjectApiKeyType) {
  const keyPrefix = keyType === "publishable" ? "pos_pk_" : "pos_sk_";
  const rawKey = `${keyPrefix}${crypto.randomBytes(24).toString("hex")}`;
  return {
    rawKey,
    keyHash: hashProjectApiKey(rawKey),
    keyPrefix,
    keyPreview: `${rawKey.slice(0, 12)}••••${rawKey.slice(-4)}`,
    publicKey: keyType === "publishable" ? rawKey : null,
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

// Session Creation
export async function createSession(userId: string, device?: string) {
  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000); // 30 days

  await prisma.session.create({
    data: {
      userId,
      token: digest(token),
      device: device?.slice(0, 240),
      expiresAt,
    },
    select: { token: true },
  });

  return { token };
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

async function resolveProjectApiKey(
  rawKey: string,
  projectId?: string,
): Promise<{
  user: User | null;
  permissions: Record<Permission, boolean>;
}> {
  if (!projectId) {
    return { user: null, permissions: ROLE_DEFAULT_PERMISSIONS.VIEWER };
  }
  const record = await prisma.projectApiKey.findUnique({
    where: { keyHash: hashProjectApiKey(rawKey) },
    include: { project: { select: { id: true, status: true } } },
  });
  if (
    !record ||
    !record.isActive ||
    record.projectId !== projectId ||
    record.project.status !== "active" ||
    (record.expiresAt && record.expiresAt <= new Date())
  ) {
    return { user: null, permissions: ROLE_DEFAULT_PERMISSIONS.VIEWER };
  }
  void prisma.projectApiKey.update({ where: { id: record.id }, data: { lastUsedAt: new Date() } }).catch(() => {});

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
      const user = await prisma.user.findUnique({
        where: { apiKey: digest(apiKey), isActive: true },
      });
      if (user) {
        return {
          user: user as unknown as User,
          permissions: getUserPermissions(user),
        };
      }
      return { user: null, permissions: ROLE_DEFAULT_PERMISSIONS.VIEWER };
    }

    const bearerToken = getBearerToken(req);
    if (bearerToken && isProjectApiKeyToken(bearerToken)) {
      return await resolveProjectApiKey(bearerToken, options?.projectId);
    }

    const token = bearerToken ?? req.cookies.get("projectos_session")?.value;

    if (!token) {
      return { user: null, permissions: ROLE_DEFAULT_PERMISSIONS.VIEWER };
    }

    const session = await prisma.session.findUnique({
      where: { token: digest(token) },
      include: { user: true },
    });

    if (!session || session.expiresAt < new Date() || !session.user.isActive) {
      return { user: null, permissions: ROLE_DEFAULT_PERMISSIONS.VIEWER };
    }

    return {
      user: session.user as unknown as User,
      permissions: getUserPermissions(session.user),
    };
  } catch {
    return { user: null, permissions: ROLE_DEFAULT_PERMISSIONS.VIEWER };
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
    const project = await prisma.project.findUnique({
      where: { id: options.projectId },
      select: {
        status: true,
        memberships: { where: { userId: user.id }, select: { role: true, allowedTables: true } },
      },
    });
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

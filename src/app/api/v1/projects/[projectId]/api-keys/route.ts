import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { createProjectApiKeyMaterial, requireUser, type ProjectApiKeyType } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { API_KEYS_CACHE_VERSION, bumpCacheVersion } from "@/lib/cache";
import { unseal } from "@/lib/vault";
import { enforceBodySize, enforceRateLimit, getClientIp } from "@/lib/security";

const noStore = { "Cache-Control": "private, no-store" };

type Context = { params: Promise<{ projectId: string }> };

const keySelect = {
  id: true,
  projectId: true,
  name: true,
  keyType: true,
  expiresAt: true,
  allowedTables: true,
  keyPrefix: true,
  keyPreview: true,
  publicKey: true,
  isActive: true,
  lastUsedAt: true,
  createdAt: true,
} as const;

function isKeyType(value: unknown): value is ProjectApiKeyType {
  return value === "publishable" || value === "secret";
}

function activeKeys(projectId: string) {
  return { projectId, isActive: true, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] };
}

export async function GET(req: NextRequest, { params }: Context) {
  try {
    const { projectId } = await params;
    const auth = await requireUser(req, undefined, { projectId, human: true });
    if (auth.error) return auth.error;

    const project = await prisma.project.findUnique({ where: { id: projectId }, select: { id: true } });
    if (!project) return NextResponse.json({ success: false, error: "Project not found" }, { status: 404 });

    if (auth.user.allowedTables) return NextResponse.json({ success: true, keys: [] });
    const keys = await prisma.projectApiKey.findMany({
      where: activeKeys(projectId),
      select: keySelect,
      orderBy: [{ keyType: "asc" }, { createdAt: "desc" }],
    });
    return NextResponse.json({ success: true, keys }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ success: false, error: "Could not load project API keys" }, { status: 500 });
  }
}

export async function POST(req: NextRequest, { params }: Context) {
  const sizeError = enforceBodySize(req, 16 * 1024);
  if (sizeError) return sizeError;
  try {
    const { projectId } = await params;
    const auth = await requireUser(req, "manage_schema", { projectId, human: true, admin: true });
    if (auth.error) return auth.error;
    const ip = getClientIp(req);

    const project = await prisma.project.findUnique({ where: { id: projectId }, select: { id: true, name: true } });
    if (!project) return NextResponse.json({ success: false, error: "Project not found" }, { status: 404, headers: noStore });

    const body = await req.json().catch(() => ({}));
    const action = typeof body?.action === "string" ? body.action : "create";

    if (action === "reveal") {
      const limited = await enforceRateLimit(`key-reveal:${auth.user.id}:${projectId}`, 5, 60_000);
      if (limited) return limited;
      const keyId = typeof body.keyId === "string" ? body.keyId : "";
      const key = await prisma.projectApiKey.findFirst({ where: { id: keyId, keyType: "secret", ...activeKeys(projectId) } });
      if (!key) return NextResponse.json({ error: "API key not found" }, { status: 404, headers: noStore });
      if (!key.encryptedSecret) return NextResponse.json({ error: "This legacy key cannot be recovered. Rotate it to enable future reveals." }, { status: 409, headers: noStore });
      const rawKey = unseal(key.encryptedSecret, "project-api-key:" + key.keyHash);
      await prisma.auditLog.create({
        data: { projectId, actorId: auth.user.id, action: "PROJECT_KEY_REVEAL", target: key.id, ipAddress: ip },
      });
      return NextResponse.json({ success: true, rawKey }, { headers: noStore });
    }

    const writeLimited = await enforceRateLimit(`key-write:${auth.user.id}:${projectId}`, 15, 60_000);
    if (writeLimited) return writeLimited;

    if (action === "ensure-pair") {
      const issuedKeys: Partial<Record<ProjectApiKeyType, string>> = {};
      const keys = await prisma.$transaction(async (tx) => {
        const existing = await tx.projectApiKey.findMany({
          where: activeKeys(projectId),
          select: { keyType: true },
        });
        const typesToCreate: ProjectApiKeyType[] = [];
        if (!existing.some((item) => item.keyType === "publishable")) typesToCreate.push("publishable");
        if (!existing.some((item) => item.keyType === "secret")) typesToCreate.push("secret");

        for (const keyType of typesToCreate) {
          const material = createProjectApiKeyMaterial(keyType);
          issuedKeys[keyType] = material.rawKey;
          await tx.projectApiKey.create({
            data: {
              projectId,
              name: keyType === "publishable" ? "Default Publishable Key" : "Default Secret Key",
              keyType,
              keyHash: material.keyHash,
              keyPrefix: material.keyPrefix,
              keyPreview: material.keyPreview,
              publicKey: material.publicKey,
              encryptedSecret: material.encryptedSecret,
            },
          });
        }
        if (typesToCreate.length > 0) {
          await tx.auditLog.create({
            data: {
              projectId,
              action: "PROJECT_KEYS_PROVISION",
              target: project.name,
              details: JSON.stringify({ actorId: auth.user.id, types: typesToCreate }),
            },
          });
        }
        return tx.projectApiKey.findMany({
          where: activeKeys(projectId),
          select: keySelect,
          orderBy: [{ keyType: "asc" }, { createdAt: "desc" }],
        });
      });

      await bumpCacheVersion(API_KEYS_CACHE_VERSION);
      return NextResponse.json(
        { success: true, keys, issuedKeys },
        { status: Object.keys(issuedKeys).length ? 201 : 200 },
      );
    }

    if (action === "rotate") {
      const keyType = body?.keyType;
      const keyId = typeof body?.keyId === "string" ? body.keyId : undefined;
      if (!isKeyType(keyType)) {
        return NextResponse.json(
          { success: false, error: "Valid keyType ('publishable' or 'secret') is required" },
          { status: 400 },
        );
      }
      const material = createProjectApiKeyMaterial(keyType);
      const result = await prisma.$transaction(async (tx) => {
        if (keyId) {
          const target = await tx.projectApiKey.findFirst({ where: { id: keyId, ...activeKeys(projectId) } });
          if (!target || target.keyType !== keyType) return null;
          await tx.projectApiKey.update({
            where: { id: target.id },
            data: {
              keyHash: material.keyHash,
              keyPrefix: material.keyPrefix,
              keyPreview: material.keyPreview,
              publicKey: target.keyType === "publishable" ? material.rawKey : null,
              encryptedSecret: material.encryptedSecret,
            },
          });
        } else {
          return null;
        }
        await tx.auditLog.create({
          data: {
            projectId,
            action: "PROJECT_KEY_ROTATE",
            target: `${project.name}:${keyType}`,
            details: JSON.stringify({ actorId: auth.user.id, keyId }),
          },
        });
        const keys = await tx.projectApiKey.findMany({
          where: activeKeys(projectId),
          select: keySelect,
          orderBy: [{ keyType: "asc" }, { createdAt: "desc" }],
        });
        return { keys };
      });
      if (!result) return NextResponse.json({ success: false, error: "API key not found" }, { status: 404 });
      await bumpCacheVersion(API_KEYS_CACHE_VERSION);
      return NextResponse.json({
        success: true,
        keys: result.keys,
        issuedKey: { keyType, rawKey: material.rawKey },
      });
    }

    const keyType = body?.keyType;
    const rawName = typeof body?.name === "string" ? body.name.trim() : "";
    if (!isKeyType(keyType) || !rawName || rawName.length > 80) {
      return NextResponse.json(
        { success: false, error: "Provide a valid keyType and name (1-80 chars)" },
        { status: 400 },
      );
    }
    const expiresAt = body.expiresAt ? new Date(body.expiresAt) : null;
    const maxExpiryMs = Date.now() + 366 * 24 * 60 * 60 * 1000;
    const allowedTables = body.allowedTables;
    if (
      (expiresAt && (!(expiresAt > new Date()) || expiresAt.getTime() > maxExpiryMs)) ||
      (allowedTables != null &&
        (!Array.isArray(allowedTables) ||
          !allowedTables.length ||
          allowedTables.length > 100 ||
          allowedTables.some((t: unknown) => typeof t !== "string" || !/^[a-z0-9_]{1,63}$/.test(t))))
    )
      return NextResponse.json({ error: "Invalid key scope" }, { status: 400 });
    const existingCount = await prisma.projectApiKey.count({ where: activeKeys(projectId) });
    if (existingCount >= 20) {
      return NextResponse.json({ success: false, error: "Maximum 20 active API keys per project" }, { status: 400 });
    }

    const material = createProjectApiKeyMaterial(keyType);
    const created = await prisma.$transaction(async (tx) => {
      const key = await tx.projectApiKey.create({
        data: {
          projectId,
          name: rawName,
          expiresAt,
          allowedTables: allowedTables ? JSON.stringify(allowedTables) : null,
          keyType,
          keyHash: material.keyHash,
          keyPrefix: material.keyPrefix,
          keyPreview: material.keyPreview,
          publicKey: material.publicKey,
          encryptedSecret: material.encryptedSecret,
        },
        select: keySelect,
      });
      await tx.auditLog.create({
        data: {
          projectId,
          action: "PROJECT_KEY_CREATE",
          target: `${project.name}:${rawName}`,
          details: JSON.stringify({ actorId: auth.user.id, keyType }),
        },
      });
      const keys = await tx.projectApiKey.findMany({
        where: activeKeys(projectId),
        select: keySelect,
        orderBy: [{ keyType: "asc" }, { createdAt: "desc" }],
      });
      return { key, keys };
    });

    await bumpCacheVersion(API_KEYS_CACHE_VERSION);
    return NextResponse.json(
      {
        success: true,
        key: created.key,
        keys: created.keys,
        issuedKey: { id: created.key.id, keyType, rawKey: material.rawKey },
      },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof SyntaxError)
      return NextResponse.json({ success: false, error: "Invalid JSON" }, { status: 400 });
    return NextResponse.json({ success: false, error: "Could not manage project API keys" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: Context) {
  try {
    const { projectId } = await params;
    const auth = await requireUser(req, "manage_schema", { projectId, human: true, admin: true });
    if (auth.error) return auth.error;

    const keyId = req.nextUrl.searchParams.get("id");
    if (!keyId) return NextResponse.json({ success: false, error: "Key ID is required" }, { status: 400 });

    const keys = await prisma.$transaction(async (tx) => {
      const deleted = await tx.projectApiKey.delete({
        where: { id: keyId, projectId },
        select: { name: true, keyType: true },
      });
      await tx.auditLog.create({
        data: {
          projectId,
          action: "PROJECT_KEY_REVOKE",
          target: deleted.name,
          details: JSON.stringify({ actorId: auth.user.id, keyType: deleted.keyType }),
        },
      });
      return tx.projectApiKey.findMany({
        where: activeKeys(projectId),
        select: keySelect,
        orderBy: [{ keyType: "asc" }, { createdAt: "desc" }],
      });
    });

    await bumpCacheVersion(API_KEYS_CACHE_VERSION);
    return NextResponse.json({ success: true, keys });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      return NextResponse.json({ success: false, error: "API key not found" }, { status: 404 });
    }
    return NextResponse.json({ success: false, error: "Could not revoke API key" }, { status: 500 });
  }
}

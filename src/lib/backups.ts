import { randomUUID } from "node:crypto";
import { join, resolve } from "node:path";
import { mkdir, readFile, writeFile, rm, chmod } from "node:fs/promises";
import { gzipSync, gunzipSync } from "node:zlib";
import type { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { seal, unseal, digest } from "./vault";
import { databasePath, sqliteTool } from "./project-files";
import { createProjectApiKeyMaterial } from "./auth";

const directory = () => resolve(process.env.PROJECTOS_BACKUP_DIR || ".project-backups");
const include = {
  tables: { include: { records: true, columns: true } },
  sqlPages: true,
  posts: { include: { metrics: true } },
  resources: { where: { kind: { in: ["file", "incident", "draft", "feedback", "native", "function"] } } },
  appUsers: true,
} satisfies Prisma.ProjectInclude;
type Snapshot = { version: 1; project: Prisma.ProjectGetPayload<{ include: typeof include }>; native: string };
export async function backup(projectId: string, actorId: string, id: string = randomUUID()) {
  await mkdir(directory(), { recursive: true, mode: 0o700 });
  const tmp = join(directory(), randomUUID() + ".tmp"),
    file = join(directory(), id + ".enc");
  try {
    const project = await prisma.$transaction(
      async (tx) => {
        const data = await tx.project.findUniqueOrThrow({ where: { id: projectId }, include });
        await sqliteTool(projectId, { action: "backup", path: tmp });
        return data;
      },
      { timeout: 45000 },
    );
    const snapshot: Snapshot = { version: 1, project, native: await readFile(tmp, "base64") };
    const body = seal(gzipSync(JSON.stringify(snapshot)).toString("base64"), projectId + ":" + id);
    await writeFile(file, body, { mode: 0o600, flag: "wx" });
    try {
      const [record] = await prisma.$transaction([
        prisma.backup.create({ data: { id, projectId, digest: digest(body), bytes: Buffer.byteLength(body) } }),
        prisma.auditLog.create({ data: { projectId, actorId, action: "BACKUP_CREATE", target: id } }),
      ]);
      return record;
    } catch (e) {
      await rm(file, { force: true });
      throw e;
    }
  } finally {
    await rm(tmp, { force: true });
  }
}
export async function readBackup(projectId: string, id: string) {
  const meta = await prisma.backup.findUniqueOrThrow({ where: { id, projectId } });
  const body = await readFile(join(directory(), meta.id + ".enc"), "utf8");
  if (digest(body) !== meta.digest) throw Error("Checksum mismatch");
  const data: Snapshot = JSON.parse(gunzipSync(Buffer.from(unseal(body, projectId + ":" + id), "base64")).toString());
  if (data.version !== 1 || data.project.id !== projectId) throw Error("Invalid archive");
  return data;
}
export async function restore(
  projectId: string,
  id: string,
  actorId: string,
  slug: string,
  environment = "development",
) {
  const { project, native } = await readBackup(projectId, id);
  const newId = randomUUID(),
    file = await databasePath(newId);
  const pub = createProjectApiKeyMaterial("publishable"),
    priv = createProjectApiKeyMaterial("secret");
  await writeFile(file, Buffer.from(native, "base64"), { flag: "wx", mode: 0o600 });
  try {
    await chmod(file, 0o600);
    if (!(await sqliteTool(newId, { action: "check" }))) throw Error("Integrity check failed");
    const created = await prisma.$transaction(
      async (tx) => {
        const copy = await tx.project.create({
          data: {
            id: newId,
            slug,
            name: project.name.slice(0, 140) + " · " + environment,
            description: project.description,
            environment,
            dbType: project.dbType,
            memberships: { create: { userId: actorId, role: "OWNER" } },
            apiKeys: {
              create: [pub, priv].map(({ keyHash, keyPrefix, keyPreview, publicKey }) => ({
                keyHash,
                keyPrefix,
                keyPreview,
                publicKey,
                keyType: publicKey ? "publishable" : "secret",
                name: "Restored " + (publicKey ? "public" : "secret"),
              })),
            },
          },
        });
        const ids = new Map(project.tables.flatMap((t) => t.records.map((r) => [r.id, randomUUID()] as const)));
        for (const t of project.tables) {
          const table = await tx.tableSchema.create({
            data: {
              name: t.name,
              description: t.description,
              displayName: t.displayName,
              projectId: newId,
              publicRead: false,
              columns: { create: t.columns.map(({ id: _id, tableId: _table, ...c }) => c) },
            },
          });
          for (let i = 0; i < t.records.length; i += 100) {
            await tx.recordRow.createMany({
              data: t.records.slice(i, i + 100).map((row) => {
                const data = JSON.parse(row.data);
                for (const c of t.columns)
                  if (c.reference && ids.has(data[c.name])) data[c.name] = ids.get(data[c.name]);
                return {
                  id: ids.get(row.id),
                  tableId: table.id,
                  data: JSON.stringify(data),
                  createdAt: row.createdAt,
                  updatedAt: row.updatedAt,
                };
              }),
            });
          }
        }
        for (const page of project.sqlPages) {
          if (await tx.user.findUnique({ where: { id: page.userId }, select: { id: true } }))
            await tx.projectSqlPage.create({ data: { ...page, projectId: newId } });
        }
        for (const { id: _id, projectId: _old, metrics, ...post } of project.posts)
          await tx.post.create({
            data: { ...post, projectId: newId, metrics: { create: metrics.map(({ postId: _post, ...m }) => m) } },
          });
        for (const { kind, name, value, secret } of project.resources) {
          const nextSecret = secret
            ? seal(unseal(secret, projectId + ":" + kind + ":" + name), newId + ":" + kind + ":" + name)
            : null;
          await tx.resource.create({
            data: {
              kind,
              name,
              value: kind === "native" ? JSON.stringify({ ...JSON.parse(value), publicRead: false }) : value,
              secret: nextSecret,
              projectId: newId,
            },
          });
        }
        for (const user of project.appUsers)
          await tx.appUser.create({
            data: { email: user.email, projectId: newId, passwordHash: user.passwordHash, active: false },
          });
        await tx.auditLog.create({ data: { projectId: newId, actorId, action: "BACKUP_RESTORE", target: id } });
        return copy;
      },
      { timeout: 60000 },
    );
    return { project: created, issuedKeys: { publishable: pub.rawKey, secret: priv.rawKey } };
  } catch (e) {
    await rm(file, { force: true });
    throw e;
  }
}
export async function removeBackup(projectId: string, id: string) {
  const meta = await prisma.backup.findUniqueOrThrow({ where: { projectId, id } });
  await rm(join(directory(), meta.id + ".enc"), { force: true });
  await prisma.backup.delete({ where: { projectId, id } });
}

import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { join, resolve } from "node:path";
import { mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { gzipSync, gunzipSync } from "node:zlib";
import type { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { cacheDeletePrefix, cacheKey } from "./cache";
import { seal, unseal, digest } from "./vault";
import {
  adoptProjectSchema,
  dropProjectDatabase,
  ensureProjectDatabase,
  projectSchemaNames,
} from "./project-database";
import { createProjectApiKeyMaterial } from "./auth";

const directory = () => resolve(process.env.PROJECTOS_BACKUP_DIR || ".project-backups");
const include = {
  tables: { include: { records: true, columns: true } },
  sqlPages: true,
  posts: { include: { metrics: true } },
  resources: { where: { kind: { in: ["file", "incident", "draft", "feedback", "native", "function"] } } },
  appUsers: true,
} satisfies Prisma.ProjectInclude;
type Snapshot = { version: 2; project: Prisma.ProjectGetPayload<{ include: typeof include }>; native: string };

function toolConnection() {
  const url = process.env.PROJECTOS_DATA_DATABASE_URL || process.env.DATABASE_URL;
  if (!url || /^(file|sqlite):/i.test(url)) throw Error("PostgreSQL is not configured for project backups.");
  const parsed = new URL(url);
  const password = parsed.password ? decodeURIComponent(parsed.password) : "";
  parsed.password = "";
  parsed.searchParams.delete("schema");
  return {
    url: parsed.toString(),
    env: { ...process.env, ...(password ? { PGPASSWORD: password } : {}) },
  };
}

function runTool(command: string, args: string[], input?: string) {
  return new Promise<{ stdout: string; stderr: string }>((resolveResult, reject) => {
    const child = spawn(command, args, {
      env: toolConnection().env,
      stdio: ["pipe", "pipe", "pipe"],
      timeout: 60000,
      windowsHide: true,
    });
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    let bytes = 0;
    let exceeded = false;
    child.on("error", (error: NodeJS.ErrnoException) => {
      reject(
        error.code === "ENOENT"
          ? Error(`${command} is required for PostgreSQL backups. Install the PostgreSQL client tools.`)
          : error,
      );
    });
    child.stdout.on("data", (chunk: Buffer) => {
      bytes += chunk.length;
      if (bytes > 128 * 1024 * 1024) {
        exceeded = true;
        child.kill();
      } else stdout.push(chunk);
    });
    child.stderr.on("data", (chunk: Buffer) => {
      if (stderr.reduce((sum, part) => sum + part.length, 0) < 64 * 1024) stderr.push(chunk);
    });
    child.on("close", (code) => {
      if (exceeded) return reject(Error("Backup exceeds the 128 MB limit."));
      if (code !== 0)
        return reject(Error(Buffer.concat(stderr).toString("utf8").trim() || `${command} failed.`));
      resolveResult({ stdout: Buffer.concat(stdout).toString("utf8"), stderr: Buffer.concat(stderr).toString("utf8") });
    });
    child.stdin.on("error", () => {});
    child.stdin.end(input ?? "");
  });
}

async function dumpProject(projectId: string) {
  await ensureProjectDatabase(projectId);
  const { schema } = projectSchemaNames(projectId);
  const { url } = toolConnection();
  const { stdout } = await runTool(
    process.env.PROJECTOS_PG_DUMP || "pg_dump",
    [
      "--schema=" + schema,
      "--no-owner",
      "--no-privileges",
      "--no-acl",
      "--format=plain",
      "--encoding=UTF8",
      url,
    ],
  );
  if (!stdout.includes("PostgreSQL database dump")) throw Error("pg_dump returned an invalid archive.");
  return stdout;
}

async function restoreProject(projectId: string, sourceSchema: string, dump: string) {
  const { schema } = projectSchemaNames(projectId);
  const { url } = toolConnection();
  const transformed = dump
    .replaceAll(sourceSchema, schema)
    .replace(/^CREATE SCHEMA .*;\s*$/gm, "")
    .replace(/^ALTER SCHEMA .*;\s*$/gm, "")
    .replace(/^COMMENT ON SCHEMA .*;\s*$/gm, "")
    .replace(/^SET SESSION AUTHORIZATION .*;\s*$/gm, "")
    .replace(/^SET ROLE .*;\s*$/gm, "")
    .replace(/^RESET ROLE;\s*$/gm, "")
    .replace(/^\\(?:un)?restrict .*\s*$/gm, "")
    .replace(/^(BEGIN|COMMIT|ROLLBACK);\s*$/gm, "");
  const script = [
    `DROP TABLE IF EXISTS ${quote(schema)}.${quote("__projectos_images")};`,
    `SET search_path TO ${quote(schema)}, pg_catalog;`,
    transformed,
  ].join("\n");
  await runTool(
    process.env.PROJECTOS_PSQL || "psql",
    ["--no-psqlrc", "--single-transaction", "--set", "ON_ERROR_STOP=1", "--dbname", url],
    script,
  );
  await adoptProjectSchema(projectId);
}

function quote(value: string) {
  return '"' + value.replaceAll('"', '""') + '"';
}

export async function backup(projectId: string, actorId: string, id: string = randomUUID()) {
  await mkdir(directory(), { recursive: true, mode: 0o700 });
  const file = join(directory(), id + ".enc");
  const project = await prisma.$transaction(
    (tx) => tx.project.findUniqueOrThrow({ where: { id: projectId }, include }),
    { timeout: 45000 },
  );
  const native = await dumpProject(projectId);
  const snapshot: Snapshot = { version: 2, project, native };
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
}

export async function readBackup(projectId: string, id: string) {
  const meta = await prisma.backup.findUniqueOrThrow({ where: { id, projectId } });
  const body = await readFile(join(directory(), meta.id + ".enc"), "utf8");
  if (digest(body) !== meta.digest) throw Error("Checksum mismatch");
  const data: Snapshot = JSON.parse(gunzipSync(Buffer.from(unseal(body, projectId + ":" + id), "base64")).toString());
  if (data.version !== 2 || data.project.id !== projectId)
    throw Error("This backup uses the retired SQLite format and cannot be restored after the PostgreSQL migration.");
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
  const newId = randomUUID();
  const pub = createProjectApiKeyMaterial("publishable"),
    priv = createProjectApiKeyMaterial("secret");
  await ensureProjectDatabase(newId);
  try {
    await restoreProject(newId, projectSchemaNames(projectId).schema, native);
    const created = await prisma.$transaction(
      async (tx) => {
        const copy = await tx.project.create({
          data: {
            id: newId,
            slug,
            name: project.name.slice(0, 140) + " · " + environment,
            description: project.description,
            environment,
            dbType: "postgresql",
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
    await cacheDeletePrefix(cacheKey("projects", actorId) + ":");
    return { project: created, issuedKeys: { publishable: pub.rawKey, secret: priv.rawKey } };
  } catch (e) {
    await dropProjectDatabase(newId).catch(() => {});
    throw e;
  }
}

export async function removeBackup(projectId: string, id: string) {
  const meta = await prisma.backup.findUniqueOrThrow({ where: { projectId, id } });
  await rm(join(directory(), meta.id + ".enc"), { force: true });
  await prisma.backup.delete({ where: { projectId, id } });
}

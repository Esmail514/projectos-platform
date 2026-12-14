import { Client } from "pg";
import { createConnection } from "mysql2/promise";
import { check, identifier, putResource } from "./service";
import { prisma } from "./db";
import { unseal } from "./vault";
type Source = {
  projectId: string;
  name: string;
  type: "postgresql" | "mysql" | "github" | "firebase" | "supabase" | "coolify" | "docker" | "vps" | "webhook";
  url: string;
  token?: string;
  secretName?: string;
};
function sources(projectId: string): Source[] {
  const all: Source[] = JSON.parse(process.env.PROJECTOS_CONNECTIONS || "[]");
  return all.filter((s) => s.projectId === projectId);
}
export const available = (projectId: string) => sources(projectId).map(({ name, type }) => ({ name, type }));
async function source(projectId: string, name: string) {
  const s = sources(projectId).find((x) => x.name === name);
  check(s, "Connection not configured", 404);
  if (s.secretName) {
    const row = await prisma.resource.findUnique({
      where: { projectId_kind_name: { projectId, kind: "secret", name: s.secretName } },
    });
    check(row?.secret, "Missing credential");
    s.token = unseal(row.secret, projectId + ":secret:" + s.secretName);
  }
  return s;
}
function urlFor(source: Source) {
  const url = new URL(source.url);
  check(
    url.protocol === "https:" ||
      (url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)),
    "HTTPS required",
  );
  return url;
}
export async function webhook(projectId: string, name: string, data: unknown, id: string) {
  const s = await source(projectId, name);
  check(s.type === "webhook");
  const response = await fetch(urlFor(s), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": id,
      ...(s.token ? { Authorization: "Bearer " + s.token } : {}),
    },
    body: JSON.stringify(data),
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  });
  await response.body?.cancel();
  check(response.ok, "Webhook failed", 502);
  return { status: response.status };
}
async function inspect(s: Source, table?: string) {
  if (table) identifier(table);
  if (s.type === "postgresql") {
    const client = new Client({
      connectionString: s.url,
      connectionTimeoutMillis: 5000,
      statement_timeout: 8000,
      query_timeout: 10000,
    });
    try {
      await client.connect();
      await client.query("BEGIN READ ONLY");
      const { rows } = await client.query(
        table
          ? 'SELECT * FROM public."' + table + '" LIMIT 50'
          : "SELECT table_name AS name,table_type AS type FROM information_schema.tables WHERE table_schema='public' ORDER BY table_name LIMIT 500",
      );
      return rows;
    } finally {
      await client.end();
    }
  }
  if (s.type === "mysql") {
    const client = await createConnection({ uri: s.url, connectTimeout: 5000, multipleStatements: false });
    try {
      await client.query("START TRANSACTION READ ONLY");
      return (
        await client.query({
          sql: table
            ? "SELECT * FROM `" + table + "` LIMIT 50"
            : "SELECT TABLE_NAME AS name,TABLE_TYPE AS type FROM information_schema.tables WHERE TABLE_SCHEMA=DATABASE() ORDER BY TABLE_NAME LIMIT 500",
          timeout: 10000,
        })
      )[0];
    } finally {
      await client.end();
    }
  }
  check(!table && s.type !== "webhook");
  const response = await fetch(urlFor(s), {
    headers: { Accept: "application/json", ...(s.token ? { Authorization: "Bearer " + s.token } : {}) },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  });
  check(response.ok, "Connection failed", 502);
  const reader = response.body?.getReader();
  check(reader);
  const chunks: Buffer[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 4 * 1024 * 1024) {
      await reader.cancel();
      throw Error("Response too large");
    }
    chunks.push(Buffer.from(value));
  }
  const raw = JSON.parse(Buffer.concat(chunks).toString());
  const list = Array.isArray(raw) ? raw : (raw.projects ?? raw.results ?? raw.data ?? [raw]);
  return (Array.isArray(list) ? list : [list]).slice(0, 500).map((item) => ({
    id: item.id ?? item.Id ?? item.uuid ?? item.projectId ?? item.ref,
    name: item.full_name ?? item.name ?? item.displayName ?? item.Names?.[0] ?? item.hostname,
    state: item.status ?? item.state ?? item.State ?? item.private ?? item.health,
    region: item.region ?? item.locationId,
    updated: item.updated_at ?? item.updatedAt ?? item.pushed_at,
    cpu: item.cpuUsage,
    memory: item.memoryUsagePercent,
    uptime: item.uptimeSeconds,
  }));
}
export async function syncSource(projectId: string, name: string, table?: string) {
  const s = await source(projectId, name);
  try {
    const rows = await inspect(s, table);
    check(Buffer.byteLength(JSON.stringify(rows)) < 2 * 1024 * 1024, "Result too large");
    if (!table) await putResource(projectId, "sync", name, { type: s.type, rows, ok: true });
    return rows;
  } catch {
    if (!table) await putResource(projectId, "sync", name, { type: s.type, ok: false });
    check(false, "Could not read the configured source", 502);
  }
}

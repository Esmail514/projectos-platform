import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID, randomBytes, createHash } from "node:crypto";
import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import { createServer } from "node:http";
import assert from "node:assert/strict";
import { TOTP } from "otpauth";
import { Client } from "pg";
import next from "next";
const dir = mkdtempSync(join(tmpdir(), "projectos-integration-"));
const password = `Aa1!${randomUUID()}`,
  email = "admin@example.test";
const adminDatabaseUrl =
  process.env.PROJECTOS_TEST_ADMIN_DATABASE_URL ||
  "postgresql://projectos:projectos_local_dev@127.0.0.1:5432/postgres";
const databaseName = "projectos_test_" + randomUUID().replace(/-/g, "").slice(0, 16);
const catalogUrl = new URL(adminDatabaseUrl);
catalogUrl.pathname = "/" + databaseName;
catalogUrl.searchParams.set("schema", "public");
const dataUrl = new URL(adminDatabaseUrl);
dataUrl.pathname = "/" + databaseName;
dataUrl.searchParams.delete("schema");
Object.assign(process.env, {
  DATABASE_URL: catalogUrl.toString(),
  PROJECTOS_DATA_DATABASE_URL: dataUrl.toString(),
  PROJECTOS_DATA_DIR: join(dir, "data"),
  PROJECTOS_BACKUP_DIR: join(dir, "snapshots"),
  PROJECTOS_MASTER_KEY: randomBytes(32).toString("hex"),
  PROJECTOS_CACHE_PREFIX: databaseName,
  PROJECTOS_ALLOW_SELF_SIGNUP: "false",
  PROJECTOS_SMTP_URL: "",
  PROJECTOS_SMTP_FROM: "",
  PROJECTOS_PUBLIC_URL: "",
  PROJECTOS_ADMIN_EMAIL: email,
  PROJECTOS_ADMIN_PASSWORD: password,
  PROJECTOS_TEST_ADMIN_EMAIL: email,
  PROJECTOS_TEST_ADMIN_PASSWORD: password,
  PROJECTOS_CONNECTIONS: "[]",
  PROJECTOS_AI_URL: "",
  NODE_ENV: "production",
  NEXT_TELEMETRY_DISABLED: "1",
});
const projectIds = [];
async function createTestDatabase() {
  const client = new Client({ connectionString: adminDatabaseUrl });
  await client.connect();
  try {
    await client.query(`CREATE DATABASE "${databaseName}"`);
  } finally {
    await client.end();
  }
}
async function dropTestDatabase() {
  const client = new Client({ connectionString: adminDatabaseUrl });
  await client.connect();
  try {
    await client.query(`DROP DATABASE IF EXISTS "${databaseName}" WITH (FORCE)`);
    for (const id of projectIds) {
      const token = createHash("sha256").update(id).digest("hex").slice(0, 24);
      await client.query(`DROP ROLE IF EXISTS "r_${token}"`).catch(() => {});
    }
  } finally {
    await client.end();
  }
}
async function closeConnections() {
  const pool = globalThis.projectosDataPool?.pool;
  if (pool) {
    globalThis.projectosDataPool = undefined;
    await pool.end().catch(() => {});
  }
  const prisma = globalThis.prismaGlobal;
  if (prisma) await prisma.$disconnect().catch(() => {});
}
const run = (file, ...args) => execFileSync(process.execPath, [file, ...args], { stdio: "inherit" });
const app = next({ dev: false, hostname: "127.0.0.1" });
const server = createServer(app.getRequestHandler());
const mock = createServer((req, res) => {
  res.setHeader("Content-Type", "application/json");
  if (req.url === "/model")
    return res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(["Draft one", "Draft two"]) } }] }));
  res.end(JSON.stringify([{ id: 1, name: "Only test", token: "not-returned" }]));
});
const listen = async (s) => {
  await new Promise((resolve) => s.listen(0, "127.0.0.1", resolve));
  return "http://127.0.0.1:" + s.address().port;
};
let base,
  access = {},
  requests = 0;
async function call(path, body, expected = 200, headers = access, method = body === undefined ? "GET" : "POST") {
  const file = body instanceof FormData;
  const res = await fetch(base + "/api/v1" + path, {
    method,
    headers: { ...headers, ...(file ? {} : { "Content-Type": "application/json" }) },
    body: file ? body : JSON.stringify(body),
    signal: AbortSignal.timeout(60000),
  });
  const result = res.headers.get("content-type")?.includes("application/json")
    ? await res.json()
    : Buffer.from(await res.arrayBuffer());
  assert.equal(
    res.status,
    expected,
    method + " " + path + " returned " + res.status + " expected " + expected + " " + (result?.error ?? ""),
  );
  requests++;
  return result;
}
async function test() {
  run("node_modules/prisma/build/index.js", "db", "push", "--skip-generate");
  run("prisma/seed.js");
  run("seed-users.js");
  await app.prepare();
  base = await listen(server);
  process.env.PROJECTOS_TEST_BASE_URL = base;
  const { stdout } = await promisify(execFile)(process.execPath, ["test-auth-rbac.js"], { timeout: 100000 });
  console.log(stdout);
  const login = await call("/auth/login", { email, password });
  access = { authorization: "Bearer " + login.token };
  const create = (slug) => call("/projects", { name: slug, slug, template: "store" }, 201);
  const a = await create("sample"),
    b = await create("other");
  projectIds.push(a.project.id, b.project.id);
  const id = a.project.id,
    root = "/projects/" + id,
    ws = "/workspaces/" + id,
    items = root + "/products";
  const pub = { "x-api-key": a.issuedKeys.publishable };
  const priv = { "x-api-key": a.issuedKeys.secret };
  const source = { projectId: id, name: "test", type: "github", url: await listen(mock) };
  process.env.PROJECTOS_CONNECTIONS = JSON.stringify([source, { ...source, name: "hook", type: "webhook" }]);
  assert.equal((await call(root + "/tables")).tables.length, 2);
  await call(items, undefined, 404, pub);
  await call(ws + "/schema", { action: "visibility", table: "products", publicRead: true });
  await call(items, undefined, 200, pub);
  await call("/projects/" + b.project.id + "/tables", undefined, 401, pub);
  const keys = root + "/api-keys";
  const policy = { name: "Products", keyType: "secret", allowedTables: ["products"] };
  await call(keys, { ...policy, expiresAt: "2001-01-01" }, 400);
  const issued = await call(keys, { ...policy, expiresAt: new Date(Date.now() + 3600000).toISOString() }, 201);
  const scoped = { "x-api-key": issued.issuedKey.rawKey };
  await call(items, undefined, 200, scoped);
  await call(root + "/orders", undefined, 404, scoped);
  const rotated = await call(keys, { action: "rotate", keyId: issued.key.id, keyType: "secret" });
  const replacement = { "x-api-key": rotated.issuedKey.rawKey };
  await call(items, undefined, 401, scoped);
  await call(items, undefined, 200, replacement);
  await call(root + "/orders", undefined, 404, replacement);
  await call(keys + "?id=" + issued.key.id, undefined, 200, access, "DELETE");
  await call(items, undefined, 401, replacement);
  await call(items, { title: "Test", price: "wrong" }, 400);
  await call(items, { title: "Test", price: 2, other: true }, 400);
  const row = (await call(items, { title: "A", price: 10 }, 201, priv)).data;
  assert.equal(row.stock, 0);
  const updated = await call(
    items + "?id=" + row.id,
    { price: 22 },
    200,
    { ...access, "If-Match": row.updatedAt },
    "PATCH",
  );
  assert.equal(updated.data.price, 22);
  await call(items + "?id=" + row.id, { price: 1 }, 409, { ...access, "If-Match": row.updatedAt }, "PATCH");
  await call(ws + "/schema", {
    action: "column",
    table: "products",
    name: "title",
    type: "string",
    required: true,
    unique: true,
  });
  await call(items, { price: 3, title: "A" }, 409);
  await call(
    items,
    [
      { price: 2, title: "B" },
      { price: 4, title: "A" },
    ],
    409,
  );
  assert.equal((await call(items)).total, 1);
  await call(items + "?preview=true", [{ price: 2, title: "B" }]);
  await call(items, [{ price: 2, title: "B" }], 201);
  assert.equal((await call(items + "?sort=price&dir=asc")).data[0].title, "B");
  assert.equal((await call(items + "?filter=title&value=A")).total, 1);
  await call(root + "/orders", { quantity: 1, product_id: row.id }, 201);
  await call(items + "?id=" + row.id, undefined, 409, access, "DELETE");
  const ddl = await call(root + "/native-sql", {
    sql: "CREATE TABLE notes (id INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY, title TEXT, hidden TEXT); INSERT INTO notes (title, hidden) VALUES('sample','private');",
  });
  assert.equal(ddl.results[0].command, "CREATE");
  assert.match(ddl.results[0].statement, /^CREATE TABLE notes/);
  assert.equal(ddl.results[1].command, "INSERT");
  assert.equal(ddl.results[1].changes, 1);
  const nativeList = await call(root + "/native-tables");
  assert.equal(nativeList.tables.length, 1);
  assert.equal(nativeList.tables[0].name, "notes");
  assert.equal(nativeList.tables[0].rowCount, 1);
  const nativeDetail = await call(root + "/native-tables?table=notes");
  assert.equal(nativeDetail.total, 1);
  assert.equal(nativeDetail.data[0].title, "sample");
  await call(root + "/native-tables", undefined, 403, pub);
  const editorSql = await call(root + "/sql", {
    sql: "SELECT title, true AS visible FROM notes ORDER BY id",
  });
  assert.deepEqual(editorSql.results[0].columns, ["title", "visible"]);
  assert.deepEqual(editorSql.results[0].rows, [["sample", true]]);
  await call(root + "/sql-pages", { slot: 1, engine: "native", query: "SELECT * FROM notes" }, 201);
  const native = "/native/" + id + "/notes";
  await call(ws + "/schema", {
    action: "publish",
    name: "notes",
    columns: ["id", "title"],
    methods: ["GET", "POST", "DELETE", "PATCH"],
    publicRead: true,
  });
  const notes = await call(native, undefined, 200, pub);
  assert.deepEqual(notes.data, [{ id: 1, title: "sample" }]);
  await call(native, { title: "Test" }, 201);
  await call(native + "?id=2", { title: "Changed" }, 200, access, "PATCH");
  await call(native + "?id=2", undefined, 200, access, "DELETE");
  await call(root + "/native-tables", { table: "notes", values: { title: "via-ui", hidden: "x" } }, 201);
  await call(root + "/native-tables?table=notes&id=3", undefined, 200, access, "DELETE");
  assert.ok((await call("/docs?projectId=" + id)).paths["/api/v1" + native]);
  const image = new FormData();
  const bytes = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    "base64",
  );
  image.append("image", new Blob([bytes], { type: "image/png" }), "pixel.png");
  const photo = await call(root + "/db-images", image, 201);
  assert.equal((await call(root + "/db-images")).total, 1);
  const file = new FormData();
  file.append("folder", "docs");
  file.append("file", new Blob(["hello"]), "test.txt");
  const upload = await call(ws + "/file", file, 201);
  assert.equal((await call(ws + "/file?id=" + upload.id)).toString(), "hello");
  await call(ws + "/secret", { name: "SAMPLE", secret: "content-never-visible" });
  assert.ok(!JSON.stringify(await call(ws + "/secret")).includes("content-never-visible"));
  await call(ws + "/function", { name: "total", body: "return input.a+input.b" });
  assert.equal((await call("/functions/" + id + "/total", { a: 2, b: 3 })).result, 5);
  const appRoot = "/apps/" + id;
  const otherAppRoot = "/apps/" + b.project.id;
  const creds = { email: "app@example.test", password: randomUUID() };
  await call(appRoot + "/register", creds, 403, pub);
  await call(ws + "/users", { action: "registration", enabled: true });
  const registered = await call(appRoot + "/register", creds, 201, pub);
  const appToken = { authorization: "Bearer " + registered.token };
  assert.equal((await call(appRoot + "/me", undefined, 200, appToken)).email, creds.email);
  await call(otherAppRoot + "/me", undefined, 401, appToken);
  await call(otherAppRoot + "/logout", {}, 401, appToken);
  assert.equal((await call(appRoot + "/me", undefined, 200, appToken)).email, creds.email);
  await call("/projects", undefined, 401, appToken);
  await call(appRoot + "/logout", {}, 200, appToken);
  await call(appRoot + "/me", undefined, 401, appToken);
  const appLogin = await call(appRoot + "/login", creds, 200, pub);
  const appLoginToken = { authorization: "Bearer " + appLogin.token };
  await call(appRoot + "/me", undefined, 200, appLoginToken);
  await call(ws + "/users", { id: registered.id, active: false });
  await call(appRoot + "/me", undefined, 401, appLoginToken);
  await call(ws + "/users", { id: registered.id, active: true });
  const cohort = { account: "demo", format: "text", channel: "social", paid: false };
  const rows = Array.from({ length: 6 }, (_, i) => ({
    ...cohort,
    topic: i < 3 ? "alpha" : "beta",
    externalId: String(i),
    body: "Post " + i,
    publishedAt: "2024-01-0" + (i + 1),
    hours: 24,
    impressions: 100,
    clicks: i < 3 ? 10 : 1,
  }));
  for (let i = 0; i < 2; i++) await call(ws + "/posts", { action: "import", rows, preview: false });
  assert.equal((await call(ws + "/posts")).count, 6);
  const study = await call(ws + "/posts", { action: "insights", ...cohort, goal: "clicks", hours: 24 });
  assert.equal(study.ranking[0].topic, "alpha");
  await call(ws + "/posts", {
    action: "feedback",
    ...cohort,
    text: "edit",
    original: study.variants[0],
    accepted: true,
  });
  process.env.PROJECTOS_AI_URL = source.url + "/model";
  process.env.PROJECTOS_AI_MODEL = "mock";
  process.env.PROJECTOS_AI_TOKEN = "";
  const generated = await call(ws + "/posts", { action: "insights", ...cohort, remote: true });
  assert.deepEqual(generated.variants, ["Draft one", "Draft two"]);
  const nextStudy = await call(ws + "/posts", { action: "insights", ...cohort });
  assert.equal(nextStudy.accepted, 1);
  assert.ok(!nextStudy.variants.includes(study.variants[0]));
  await call(ws + "/incident", { name: "sync", cause: "timeout", solution: "retry" });
  assert.equal((await call(ws + "/assistant", { question: "timeout" })).answer, "retry");
  const synced = await call(ws + "/connections", { name: "test" });
  assert.deepEqual(synced.rows, [{ name: "Only test", id: 1 }]);
  await call(ws + "/jobs", { kind: "report", name: "weekly" });
  await call(ws + "/jobs", { kind: "webhook", name: "deliver", target: "hook" });
  await call(ws + "/jobs", { kind: "backup", name: "nightly", cron: "0 1 * * *" });
  await promisify(execFile)(process.execPath, ["node_modules/tsx/dist/cli.mjs", "scripts/worker.ts", "--once"]);
  const jobs = await call(ws + "/jobs");
  assert.equal(jobs.reports.length, 1);
  assert.equal(JSON.parse(jobs.tasks.find((t) => t.name === "deliver").result).ok, true);
  const copy = await call(ws + "/backups", { action: "create" });
  assert.equal((await call(ws + "/backups", { action: "verify", id: copy.id })).records, 3);
  const restored = await call(
    ws + "/backups",
    { action: "restore", id: copy.id, environment: "staging", slug: "restored" },
    201,
  );
  const restoredId = restored.project.id,
    rr = "/projects/" + restoredId;
  projectIds.push(restoredId);
  assert.notEqual(restored.issuedKeys.secret, a.issuedKeys.secret);
  const newPub = { "x-api-key": restored.issuedKeys.publishable };
  await call(rr + "/products", undefined, 404, newPub);
  await call("/native/" + restoredId + "/notes", undefined, 403, newPub);
  assert.equal((await call(rr + "/products")).total, 2);
  const order = (await call(rr + "/orders")).data[0];
  assert.equal((await call(rr + "/products?id=" + order.product_id)).data.title, "A");
  assert.equal((await call(rr + "/sql-pages")).pages[0].engine, "native");
  assert.deepEqual(await call(rr + "/db-images?id=" + photo.id), bytes);
  assert.equal((await call("/native/" + restoredId + "/notes")).data[0].title, "sample");
  assert.equal((await call("/workspaces/" + restoredId + "/posts")).count, 6);
  assert.equal((await call("/projects/" + b.project.id + "/products")).total, 0);
  await call(ws + "/project", { name: "sample", status: "paused", environment: "development" });
  await call(items, undefined, 403);
  await call(appRoot + "/me", undefined, 404, appLoginToken);
  await call(ws + "/project", { name: "sample", status: "active", environment: "development" });
  const stats = await call("/monitoring/vitals?period=24h&projectId=" + id);
  assert.equal(stats.points.length, 20);
  assert.ok(stats.points.some((p) => p.requests > 0));
  await call("/monitoring/system", undefined, 401, pub);
  await call("/monitoring/system", undefined, 401, priv);
  const sysMonitor = await call("/monitoring/system?period=1h");
  assert.equal(sysMonitor.success, true);
  assert.ok(sysMonitor.snapshot.host.hostname);
  assert.ok(sysMonitor.snapshot.cpu.cores >= 1);
  assert.ok(sysMonitor.snapshot.memory.totalBytes > 0);
  assert.ok(sysMonitor.snapshot.storage.filesystems.length >= 1);
  assert.equal(sysMonitor.snapshot.engines.postgres.connected, true);
  assert.ok(sysMonitor.snapshot.engines.postgres.catalog.projectsTotal >= 1);
  assert.equal(sysMonitor.telemetry.points.length, 24);
  assert.ok(sysMonitor.telemetry.stats.totalRequests >= 1);
  const demo = await call("/projects", { name: "Demo", slug: "demo-optional", template: "store", samples: true }, 201);
  projectIds.push(demo.project.id);
  const demoPath = "/projects/" + demo.project.id;
  assert.equal((await call(demoPath + "/orders")).data[0].product_id, (await call(demoPath + "/products")).data[0].id);
  const loginRes = await fetch(base + "/api/v1/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json", "user-agent": "IntegrationTest/1.0" },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(loginRes.status, 200);
  assert.equal(loginRes.headers.get("cache-control"), "private, no-store");
  const loginCookie = loginRes.headers.get("set-cookie") ?? "";
  assert.match(loginCookie, /projectos_session=/i);
  assert.match(loginCookie, /HttpOnly/i);
  assert.match(loginCookie, /SameSite=lax/i);
  assert.match(loginCookie, /Path=\//i);
  assert.match(loginCookie, /Max-Age=604800/i);
  const extraSession = await loginRes.json();
  const extraAuth = { authorization: "Bearer " + extraSession.token };
  const meRes = await fetch(base + "/api/v1/auth/me", { headers: extraAuth });
  assert.equal(meRes.status, 200);
  assert.equal(meRes.headers.get("cache-control"), "private, no-store");
  requests += 2;
  await call("/account", undefined, 401, pub);
  await call("/account", undefined, 401, priv);
  const accountState = await call("/account");
  const currentRow = accountState.sessions.find((s) => s.current);
  const otherRow = accountState.sessions.find((s) => !s.current);
  assert.ok(currentRow && otherRow && otherRow.device === "IntegrationTest/1.0");
  await call("/account", { action: "revoke", id: currentRow.id }, 409);
  await call("/account", { action: "revoke", id: "missing-session-id" }, 404);
  await call("/account", { action: "revoke", id: otherRow.id });
  await call("/auth/me", undefined, 401, extraAuth);
  const secondExtra = await call("/auth/login", { email, password }, 200, {});
  const thirdExtra = await call("/auth/login", { email, password }, 200, {});
  await call("/auth/me", undefined, 200, { authorization: "Bearer " + secondExtra.token });
  await call("/auth/me", undefined, 200, { authorization: "Bearer " + thirdExtra.token });
  await call("/account", { action: "revoke_all" });
  await call("/auth/me", undefined, 401, { authorization: "Bearer " + secondExtra.token });
  await call("/auth/me", undefined, 401, { authorization: "Bearer " + thirdExtra.token });
  await call("/auth/me", undefined, 200);
  const logoutRes = await fetch(base + "/api/v1/auth/logout", {
    method: "POST",
    headers: { cookie: loginCookie.split(";")[0] },
  });
  assert.equal(logoutRes.status, 200);
  assert.equal(logoutRes.headers.get("cache-control"), "private, no-store");
  const clearCookie = logoutRes.headers.get("set-cookie") ?? "";
  assert.match(clearCookie, /projectos_session=;/i);
  assert.match(clearCookie, /HttpOnly/i);
  assert.match(clearCookie, /SameSite=lax/i);
  assert.match(clearCookie, /Max-Age=0/i);
  requests++;
  const tempPassword = `Aa1!${randomUUID()}`;
  await call(
    "/users",
    { name: "Weak", email: "weak-test@example.test", password: "password123", role: "VIEWER" },
    400,
  );
  const tempUser = (
    await call("/users", {
      name: "Session Test User",
      email: "session-test@example.test",
      password: tempPassword,
      role: "VIEWER",
    }, 201)
  ).user;
  const tempLogin = await call("/auth/login", { email: tempUser.email, password: tempPassword }, 200, {});
  const tempAuth = { authorization: "Bearer " + tempLogin.token };
  await call("/auth/me", undefined, 200, tempAuth);
  await call("/users/" + tempUser.id, { password: `Bb2@${randomUUID()}` }, 200, access, "PATCH");
  await call("/auth/me", undefined, 401, tempAuth);
  await call("/users/" + tempUser.id, undefined, 200, access, "DELETE");
  // Security hardening regression checks
  await call(root + "/native-sql", { sql: "SELECT pg_sleep(5)" }, 403);
  await call(root + "/native-sql", { sql: "SELECT pg_read_file('/etc/passwd')" }, 403);
  await call(root + "/native-sql", { sql: "DO $$ BEGIN END $$" }, 403);
  const secRes = await fetch(base + "/api/health");
  assert.equal(secRes.headers.get("x-content-type-options"), "nosniff");
  assert.equal(secRes.headers.get("x-frame-options"), "DENY");
  assert.equal(secRes.headers.get("x-powered-by"), null);
  assert.ok(secRes.headers.get("strict-transport-security"));
  assert.ok(secRes.headers.get("content-security-policy"));
  const csrfRes = await fetch(base + "/api/v1/account", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      cookie: loginCookie.split(";")[0],
      origin: "https://evil.example",
    },
    body: JSON.stringify({ action: "revoke_all" }),
  });
  assert.equal(csrfRes.status, 403);
  for (let i = 0; i < 4; i++) {
    await call("/auth/login", { email: "lockout-check@example.test", password: `Xx9!${randomUUID()}` }, 401, {});
  }
  await call("/auth/login", { email: "lockout-check@example.test", password: `Xx9!${randomUUID()}` }, 429, {});
  await call("/auth/login", { email: "lockout-check@example.test", password: `Xx9!${randomUUID()}` }, 429, {});
  assert.ok(a.issuedKeys.secret.startsWith("pos_sk_") && a.issuedKeys.secret.length >= 50);
  const setup = await call("/account", { action: "setup", password });
  const totp = new TOTP({ secret: setup.secret });
  if (Date.now() % 30000 > 26000) await new Promise((r) => setTimeout(r, 4100));
  const previous = totp.generate({ timestamp: Date.now() - 30000 });
  const mfaOther = await call("/auth/login", { email, password }, 200, {});
  await call("/auth/me", undefined, 200, { authorization: "Bearer " + mfaOther.token });
  await call("/account", { action: "enable", password, otp: previous });
  await call("/auth/me", undefined, 401, { authorization: "Bearer " + mfaOther.token });
  await call("/auth/login", { email, password, otp: previous }, 401, {});
  await call("/auth/login", { email, password }, 401, {});
  const mfa = await call("/auth/login", { email, password, otp: totp.generate() }, 200, {});
  assert.ok(mfa.token);
  await call("/account", { action: "disable", password, otp: totp.generate({ timestamp: Date.now() + 30000 }) });
  // Performance & partial dashboard regression checks
  const summaryList = await call("/projects?details=summary");
  assert.ok(summaryList.projects.some((p) => p.id === id && p.tables === undefined));
  const detailList = await call("/projects?details=" + id);
  const selectedItem = detailList.projects.find((p) => p.id === id);
  const otherItem = detailList.projects.find((p) => p.id === b.project.id);
  assert.ok(Array.isArray(selectedItem?.tables) && selectedItem.tables.length > 0);
  assert.equal(otherItem?.tables, undefined);
  const metaSec = await call(root + "/analytics?section=meta");
  assert.equal(metaSec.success, true);
  assert.ok("meta" in metaSec);
  const overviewSec = await call(root + "/analytics?section=overview&meta=1&mode=clean&range=all");
  assert.equal(overviewSec.section, "overview");
  assert.ok("meta" in overviewSec);
  const securitySec = await call(root + "/analytics?section=security&range=7d");
  assert.equal(securitySec.section, "security");
  const hygieneSec = await call(root + "/analytics?section=hygiene");
  assert.equal(hygieneSec.section, "hygiene");
  const fullDash = await call(root + "/analytics?mode=clean&range=all");
  assert.ok("dashboard" in fullDash);
  // Luxury upgrade endpoints: executive summary, live/journeys/session/contacts, custom widgets, verifier & web tables
  const execSummary = await call("/projects/summary");
  assert.equal(execSummary.success, true);
  assert.ok(execSummary.totals.projects >= 2);
  assert.ok(execSummary.byProject[id]?.tablesCount >= 1);
  assert.equal(execSummary.byProject[id]?.sparkline7d?.length, 7);
  const liveSec = await call(root + "/analytics?section=live");
  assert.equal(liveSec.section, "live");
  assert.ok(Array.isArray(liveSec.data?.feed));
  const journeysSec = await call(root + "/analytics?section=journeys&mode=clean&range=all");
  assert.equal(journeysSec.section, "journeys");
  assert.ok(Array.isArray(journeysSec.data?.funnel));
  await call(root + "/analytics?section=session", undefined, 400);
  const sessionSec = await call(root + "/analytics?section=session&sessionId=missing-session");
  assert.equal(sessionSec.section, "session");
  assert.ok(Array.isArray(sessionSec.data?.events));
  const contactsSec = await call(root + "/analytics?section=contacts&range=all");
  assert.equal(contactsSec.section, "contacts");
  assert.ok(Array.isArray(contactsSec.data?.leads));
  const verifyConn = await call(root + "/analytics", { action: "verify-connection" });
  assert.equal(verifyConn.status?.ok, true);
  assert.ok(verifyConn.status?.catalogTables >= 1);
  await call(
    root + "/analytics",
    {
      action: "save-widget",
      title: "Bad Mutating Widget",
      chartType: "kpi",
      source: "postgresql",
      sql: "DELETE FROM notes",
    },
    400,
  );
  const catWidget = await call(
    root + "/analytics",
    {
      action: "save-widget",
      title: "Total Product Value",
      chartType: "kpi",
      source: "catalog",
      tableName: "products",
      aggregation: "sum",
      valueColumn: "price",
    },
    201,
  );
  assert.equal(catWidget.widget?.result?.ok, true);
  assert.ok(typeof catWidget.widget?.result?.kpiValue === "number");
  const lineWidget = await call(
    root + "/analytics",
    {
      action: "save-widget",
      title: "Daily Products",
      chartType: "line",
      source: "catalog",
      tableName: "products",
      aggregation: "count",
      groupByColumn: "__day__",
    },
    201,
  );
  assert.equal(lineWidget.widget?.result?.ok, true);
  const sqlWidget = await call(
    root + "/analytics",
    {
      action: "save-widget",
      title: "Native Notes Count",
      chartType: "kpi",
      source: "postgresql",
      sql: "SELECT count(*) AS total FROM notes",
    },
    201,
  );
  assert.equal(sqlWidget.widget?.result?.ok, true);
  assert.equal(sqlWidget.widget?.result?.kpiValue, 1);
  const allWidgets = await call(root + "/analytics?section=widgets");
  assert.ok(allWidgets.data?.widgets?.length >= 3);
  const oneWidget = await call(root + "/analytics?section=widgets&widgetId=" + sqlWidget.widget.config.id);
  assert.equal(oneWidget.data?.widgets?.length, 1);
  await call(root + "/analytics", { action: "delete-widget", id: catWidget.widget.config.id });
  await call(root + "/analytics", { action: "delete-widget", id: lineWidget.widget.config.id });
  await call(root + "/analytics", { action: "delete-widget", id: sqlWidget.widget.config.id });
  const bRoot = "/projects/" + b.project.id;
  const prov1 = await call(bRoot + "/analytics", { action: "provision-web-tables" });
  assert.equal(prov1.created?.length, 5);
  const prov2 = await call(bRoot + "/analytics", { action: "provision-web-tables" });
  assert.equal(prov2.created?.length, 0);
  assert.equal(prov2.alreadyPresent?.length, 5);
  console.log(requests + " additional API requests verified.");
}
try {
  await createTestDatabase();
  await test();
} catch (e) {
  console.error(e.message, e.stdout ?? "", e.stderr ?? "", e.stack?.split("\n").slice(-6).join("\n"));
  process.exitCode = 1;
} finally {
  for (const s of [server, mock]) {
    s.close();
    s.closeAllConnections();
  }
  await app.close();
  await closeConnections();
  await dropTestDatabase().catch((error) => console.error("Could not drop the test database", error.message));
  rmSync(dir, { recursive: true, force: true });
  process.exit(process.exitCode ?? 0);
}

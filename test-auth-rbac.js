const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");

const base = process.env.PROJECTOS_TEST_BASE_URL?.replace(/\/+$/, "");
const email = process.env.PROJECTOS_TEST_ADMIN_EMAIL;
const password = process.env.PROJECTOS_TEST_ADMIN_PASSWORD;

let passed = 0;

async function request(
  label,
  path,
  status,
  { token, apiKey, body, method = body === undefined ? "GET" : "POST" } = {},
) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (apiKey) headers["x-api-key"] = apiKey;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const response = await fetch(`${base}/api/v1${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  });
  assert.equal(response.status, status, label);
  const data = await response.json();
  passed++;
  console.log(`PASS ${label}`);
  return data;
}

async function run() {
  if (!base || !email || !password) {
    throw new Error(
      "Set PROJECTOS_TEST_BASE_URL, PROJECTOS_TEST_ADMIN_EMAIL and PROJECTOS_TEST_ADMIN_PASSWORD for an isolated instance seeded with node prisma/seed.js",
    );
  }

  await request("Guest denied project listing", "/projects", 401);
  const anonymous = await request("Guest is unauthenticated", "/auth/me", 401);
  assert.equal(anonymous.registrationEnabled, false, "Run the suite with self-signup disabled");
  await request("Guest denied API docs", "/docs", 401);
  await request("Guest denied monitoring", "/monitoring/vitals", 401);
  await request("Guest denied system monitor", "/monitoring/system", 401);
  await request("Guest denied audit logs", "/monitoring/logs", 401);
  const login = await request("Administrator can log in", "/auth/login", 200, { body: { email, password } });
  assert.equal(login.user.role, "SUPER_ADMIN");
  assert.ok(login.token, "Login issues a session token");
  assert.ok(!Object.hasOwn(login.user, "apiKey"), "Login must not return an API key");
  const token = login.token;
  const { projects } = await request("Administrator can list projects", "/projects", 200, { token });
  const fixture = projects.find(
    (project) => project.slug === "ecommerce-core" && project.tables?.some((table) => table.name === "products"),
  );
  assert.ok(fixture, "Create the fixture in this isolated database with node prisma/seed.js");
  const projectPath = `/projects/${fixture.id}`;
  const records = `${projectPath}/products`;
  const runId = randomUUID();
  const viewerPassword = `Aa1!${randomUUID()}`;
  let viewer;
  let row;

  try {
    const created = await request("Administrator can issue a Viewer key", "/users", 201, {
      token,
      body: { name: "RBAC test viewer", email: `${runId}@example.test`, password: viewerPassword, role: "VIEWER" },
    });
    viewer = created.user;
    assert.ok(viewer.apiKey?.startsWith("pos_"), "Creation returns the key once");
    const inventory = await request("Administrator can list users", "/users", 200, { token });
    assert.ok(
      inventory.users.every((user) => !Object.hasOwn(user, "apiKey")),
      "User inventory must not include API keys",
    );
    const access = { apiKey: viewer.apiKey };
    const initial = await request("New viewer has no projects", "/projects", 200, access);
    assert.equal(initial.projects.length, 0);
    await request("No access before accepting invitation", records, 403, access);
    await request("Invite viewer", "/workspaces/" + fixture.id + "/team", 200, {
      token,
      body: { email: viewer.email, role: "VIEWER" },
    });
    const signed = await request("Viewer login", "/auth/login", 200, {
      body: { email: viewer.email, password: viewerPassword },
    });
    const account = await request("View invitation", "/account", 200, { token: signed.token });
    await request("Join project", "/account", 200, {
      token: signed.token,
      body: { action: "accept", id: account.invitations[0].id },
    });
    const visible = await request("Viewer sees assigned projects", "/projects", 200, access);
    assert.deepEqual(
      visible.projects.map((p) => p.id),
      [fixture.id],
    );
    await request("Viewer cannot create projects", "/projects", 403, {
      ...access,
      body: { name: "RBAC fixture", slug: runId },
    });
    await request("Viewer cannot manage users", "/users", 403, access);
    await request("Viewer can see project monitoring", "/monitoring/vitals?projectId=" + fixture.id, 200, access);
    await request("Viewer cannot see full system monitor", "/monitoring/system", 403, access);
    await request("Viewer cannot see alert settings", "/monitoring/alerts", 403, access);
    const sys = await request("Administrator can inspect full system monitor", "/monitoring/system?period=1h", 200, { token });
    assert.equal(sys.success, true);
    assert.ok(sys.snapshot.host.hostname && sys.snapshot.cpu.cores >= 1);
    assert.equal(sys.snapshot.engines.postgres.connected, true);
    for (const secretField of ["telegramBotToken", "discordWebhook"]) {
      assert.ok(!Object.hasOwn(sys.snapshot.operations.alerts, secretField));
    }
    const alerts = await request("Administrator can see alert settings", "/monitoring/alerts", 200, { token });
    for (const field of ["telegramBotToken", "discordWebhook"]) {
      assert.ok(!Object.hasOwn(alerts.config, field));
      assert.equal(typeof alerts.config[`${field}Configured`], "boolean");
    }

    const before = await request("Viewer can read table records", `${records}?limit=1`, 200, access);
    const inserted = await request("Administrator can create a test record", records, 201, {
      token,
      body: { title: `RBAC fixture ${runId}`, price: 10, stock: 1, is_featured: false },
    });
    row = inserted.data;
    const page = await request("Viewer can read a bounded page", `${records}?limit=1&offset=0`, 200, access);
    assert.equal(page.data.length, 1);
    assert.equal(page.data[0].id, row.id);
    assert.equal(page.total, before.total + 1);
    await request("Oversized page rejected", `${records}?limit=101`, 400, access);
    await request("Negative offset rejected", `${records}?offset=-1`, 400, access);
    const sql = await request("SQL editor executes against isolated PostgreSQL", `${projectPath}/sql`, 200, {
      token,
      body: { query: "SELECT 1 AS answer, true AS flag, '{\"ok\":true}'::json AS payload" },
    });
    assert.equal(sql.success, true);
    assert.deepEqual(sql.results[0].columns, ["answer", "flag", "payload"]);
    assert.deepEqual(sql.results[0].rows, [[1, true, '{"ok":true}']]);
    await request("Owner limits viewer to one table", "/workspaces/" + fixture.id + "/team", 200, {
      token,
      body: { action: "role", id: viewer.id, role: "VIEWER", allowedTables: ["products"] },
    });
    const limited = await request("Scoped viewer sees assigned schema only", projectPath + "/tables", 200, access);
    assert.deepEqual(
      limited.tables.map((t) => t.name),
      ["products"],
    );
    await request("Scoped member cannot read workspace files", "/workspaces/" + fixture.id + "/file", 403, access);
    await request("Scoped member cannot read another table", projectPath + "/orders", 404, access);
    await request("Scoped viewer retains selected table", records, 200, access);
  } finally {
    try {
      if (row)
        await request("Test record cleaned up", `${records}?id=${encodeURIComponent(row.id)}`, 200, {
          token,
          method: "DELETE",
        });
    } finally {
      try {
        if (viewer) await request("Test user cleaned up", `/users/${viewer.id}`, 200, { token, method: "DELETE" });
      } finally {
        await request("Administrator can end the Bearer session", "/auth/logout", 200, { token, method: "POST" });
      }
    }
  }

  await request("Ended Bearer session cannot read projects", "/projects", 401, { token });
  console.log(`${passed} API requests verified.`);
}

run().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});

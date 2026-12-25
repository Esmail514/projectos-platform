import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import {
  checkLoginLockout,
  checkRateLimit,
  clearLoginFailures,
  generateStrongPassword,
  recordLoginFailure,
  safeEqual,
  TooManyConcurrentError,
  validateStrongPassword,
  withConcurrencyLimit,
} from "../src/lib/security.ts";
import {
  createProjectApiKeyMaterial,
  generateApiKey,
  hashLegacyProjectApiKey,
  hashPassword,
  hashUserApiKey,
  verifyPasswordDetailed,
} from "../src/lib/auth.ts";
import { assertAllowed } from "../src/lib/project-database.ts";
import { closeCache } from "../src/lib/cache.ts";

test.after(async () => {
  await closeCache();
});

test("password policy rejects weak passwords and accepts generated strong ones", () => {
  assert.equal(validateStrongPassword("short").ok, false);
  assert.equal(validateStrongPassword("alllowercase123!").ok, false);
  assert.equal(validateStrongPassword("NoSymbolPassword123").ok, false);
  assert.equal(validateStrongPassword("Password123!@#").ok, false);
  assert.equal(validateStrongPassword("EsmailStrong!2026", { email: "esmail@example.com" }).ok, false);
  assert.equal(validateStrongPassword("Aaaaaaaa1!bb").ok, false);

  for (let i = 0; i < 5; i++) {
    const generated = generateStrongPassword(20);
    assert.ok(generated.length === 20);
    assert.equal(validateStrongPassword(generated, { email: "esmail@example.com", name: "Esmail" }).ok, true);
  }
});

test("hardened scrypt hashing verifies new hashes and flags legacy hashes for upgrade", async () => {
  const pwd = generateStrongPassword(20);
  const hashed = await hashPassword(pwd);
  assert.match(hashed, /^scrypt\$32768\$8\$1\$/);
  assert.deepEqual(await verifyPasswordDetailed(pwd, hashed), { valid: true, needsUpgrade: false });
  assert.deepEqual(await verifyPasswordDetailed("WrongPass!999", hashed), { valid: false, needsUpgrade: false });

  const legacySalt = crypto.randomBytes(16).toString("hex");
  const legacyKey = crypto.scryptSync(pwd, legacySalt, 64).toString("hex");
  const legacyHash = `${legacySalt}:${legacyKey}`;
  assert.deepEqual(await verifyPasswordDetailed(pwd, legacyHash), { valid: true, needsUpgrade: true });
  assert.deepEqual(await verifyPasswordDetailed("WrongPass!999", legacyHash), { valid: false, needsUpgrade: false });
});

test("API keys use 256-bit CSPRNG entropy and keyed HMAC-SHA256 hashing", () => {
  process.env.PROJECTOS_MASTER_KEY = crypto.randomBytes(32).toString("hex");
  const pub = createProjectApiKeyMaterial("publishable");
  const sec = createProjectApiKeyMaterial("secret");
  assert.ok(pub.rawKey.startsWith("pos_pk_") && pub.rawKey.length >= 50);
  assert.ok(sec.rawKey.startsWith("pos_sk_") && sec.rawKey.length >= 50);
  assert.ok(pub.keyHash.startsWith("hmac256:"));
  assert.ok(sec.keyHash.startsWith("hmac256:"));
  assert.notEqual(sec.keyHash, hashLegacyProjectApiKey(sec.rawKey));
  assert.ok(sec.encryptedSecret && sec.encryptedSecret.startsWith("v1."));
  const userKey = generateApiKey();
  assert.ok(userKey.startsWith("pos_") && userKey.length >= 47);
  assert.ok(hashUserApiKey(userKey).startsWith("hmac256:"));
  assert.equal(safeEqual("abc", "abc"), true);
  assert.equal(safeEqual("abc", "abd"), false);
  assert.equal(safeEqual("abc", "abcd"), false);
});

test("rate limiting, progressive login lockout, and concurrency caps enforce limits", async () => {
  const bucket = "unit-" + crypto.randomUUID();
  assert.equal((await checkRateLimit(bucket, 2, 10_000)).allowed, true);
  assert.equal((await checkRateLimit(bucket, 2, 10_000)).allowed, true);
  assert.equal((await checkRateLimit(bucket, 2, 10_000)).allowed, false);

  const email = `lock-${crypto.randomUUID()}@example.test`;
  await clearLoginFailures(email);
  for (let i = 0; i < 4; i++) {
    assert.equal((await recordLoginFailure(email)).locked, false);
  }
  assert.equal((await recordLoginFailure(email)).locked, true);
  assert.equal((await checkLoginLockout(email, "127.0.0.1")).locked, true);
  await clearLoginFailures(email);
  assert.equal((await checkLoginLockout(email, "127.0.0.1")).locked, false);

  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const first = withConcurrencyLimit("unit-conc", 1, async () => {
    await gate;
    return "ok";
  });
  await assert.rejects(
    withConcurrencyLimit("unit-conc", 1, async () => "blocked"),
    TooManyConcurrentError,
  );
  release();
  assert.equal(await first, "ok");
  assert.equal(await withConcurrencyLimit("unit-conc", 1, async () => "released"), "released");
});

test("SQL security filter blocks dangerous statements, functions, and resource bombs", () => {
  const blocked = [
    "SELECT pg_sleep(30)",
    "SELECT pg_read_file('/etc/passwd')",
    "SELECT lo_import('/etc/passwd')",
    "SELECT dblink('host=evil', 'SELECT 1')",
    "SELECT set_config('statement_timeout', '0', true)",
    "SELECT pg_terminate_backend(1234)",
    "DO $$ BEGIN PERFORM pg_sleep(5); END $$",
    "CREATE FUNCTION evil() RETURNS void AS $$ BEGIN END; $$ LANGUAGE plpgsql",
    "SELECT * FROM generate_series(1, 5000000)",
    "SELECT * FROM pg_shadow",
  ];
  for (const sql of blocked) {
    assert.throws(() => assertAllowed(sql), `Expected blocked SQL: ${sql}`);
  }
  assert.doesNotThrow(() => assertAllowed("SELECT 'pg_sleep(99)' AS safe_text"));
  assert.doesNotThrow(() => assertAllowed("CREATE TABLE items (id INT PRIMARY KEY, title TEXT)"));
  assert.doesNotThrow(() => assertAllowed("INSERT INTO items (id, title) VALUES (1, 'hello')"));
});

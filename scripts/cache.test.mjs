import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Redis } from "ioredis";
import {
  bumpCacheVersion,
  cacheDelete,
  cacheDeletePrefix,
  cacheGet,
  cacheKey,
  cacheRemember,
  cacheSet,
  cacheSetIfAbsent,
  cacheStatus,
  cacheVersion,
  closeCache,
} from "../src/lib/cache.ts";

const uniquePrefix = (label) => "projectos-cache-test-" + randomUUID().slice(0, 8) + "-" + label;
const initialRedisUrl = process.env.REDIS_URL || "redis://127.0.0.1:6379/0";

test("cache layer", async (t) => {
  await t.test("bounded in-memory fallback when REDIS_URL is not set", async () => {
    process.env.REDIS_URL = "";
    process.env.PROJECTOS_CACHE_PREFIX = uniquePrefix("memory");
    await closeCache();

    const key = cacheKey("demo", "item");
    await cacheSet(key, { n: 1, at: new Date("2026-01-01T00:00:00.000Z") }, 5000);
    const hit = await cacheGet(key);
    assert.equal(hit.n, 1);
    assert.ok(hit.at instanceof Date, "dates survive serialization");
    assert.equal(await cacheGet(cacheKey("demo", "missing")), undefined);

    await cacheDelete(key);
    assert.equal(await cacheGet(key), undefined);

    const shortKey = cacheKey("short");
    await cacheSet(shortKey, "expires", 25);
    await new Promise((resolve) => setTimeout(resolve, 60));
    assert.equal(await cacheGet(shortKey), undefined, "entries expire");

    let loads = 0;
    const rememberedKey = cacheKey("remembered");
    const load = async () => {
      loads++;
      await new Promise((resolve) => setTimeout(resolve, 20));
      return { value: 7 };
    };
    const [first, second] = await Promise.all([
      cacheRemember(rememberedKey, 5000, load),
      cacheRemember(rememberedKey, 5000, load),
    ]);
    assert.deepEqual(first, { value: 7 });
    assert.equal(first, second, "concurrent loads share one promise");
    assert.equal(loads, 1);

    let nullLoads = 0;
    const nullKey = cacheKey("null-result");
    const loadNull = async () => {
      nullLoads++;
      return null;
    };
    assert.equal(await cacheRemember(nullKey, 5000, loadNull), null);
    assert.equal(await cacheRemember(nullKey, 5000, loadNull), null);
    assert.equal(nullLoads, 1, "negative results are cached too");

    await cacheSet(cacheKey("group", "a"), 1, 5000);
    await cacheSet(cacheKey("group", "b"), 2, 5000);
    await cacheSet(cacheKey("other", "a"), 3, 5000);
    await cacheDeletePrefix(cacheKey("group") + ":");
    assert.equal(await cacheGet(cacheKey("group", "a")), undefined);
    assert.equal(await cacheGet(cacheKey("other", "a")), 3);

    const lock = cacheKey("lock");
    assert.equal(await cacheSetIfAbsent(lock, "1", 5000), true);
    assert.equal(await cacheSetIfAbsent(lock, "1", 5000), false);

    const topic = "test:" + randomUUID();
    assert.equal(await cacheVersion(topic), 0);
    assert.equal(await bumpCacheVersion(topic), 1);
    assert.equal(await cacheVersion(topic), 1);
  });

  await t.test("unreachable Redis degrades to memory without failing callers", async () => {
    process.env.PROJECTOS_CACHE_PREFIX = uniquePrefix("degraded");
    process.env.REDIS_URL = "redis://127.0.0.1:1";
    await closeCache();

    const started = performance.now();
    await cacheSet(cacheKey("fallback"), "ok", 5000);
    const elapsed = performance.now() - started;
    assert.ok(elapsed < 2500, "the first failed Redis attempt stays fast (" + Math.round(elapsed) + "ms)");
    assert.equal(await cacheGet(cacheKey("fallback")), "ok");

    const status = await cacheStatus();
    assert.equal(status.driver, "redis");
    assert.equal(status.connected, false);
    await closeCache();
  });

  await t.test("Redis backend when reachable", async (context) => {
    await closeCache();
    const url = process.env.TEST_REDIS_URL || initialRedisUrl;
    process.env.REDIS_URL = url;
    process.env.PROJECTOS_CACHE_PREFIX = uniquePrefix("redis");

    const status = await cacheStatus();
    if (!status.connected) {
      await closeCache();
      context.skip("Redis is not reachable at " + url.replace(/\/\/[^@/]*@/, "//***@"));
      return;
    }

    const direct = new Redis(url, { lazyConnect: true, connectTimeout: 1000, maxRetriesPerRequest: 1 });
    try {
      await direct.connect();
      const key = cacheKey("roundtrip");
      await cacheSet(key, { hello: "world" }, 5000);
      assert.equal(await direct.exists(key), 1, "writes land in Redis");
      await direct.del(key);
      assert.equal(await cacheGet(key), undefined, "Redis, not the memory mirror, is authoritative");

      await cacheSet(cacheKey("group", "a"), 1, 5000);
      await cacheSet(cacheKey("group", "b"), 2, 5000);
      await cacheDeletePrefix(cacheKey("group") + ":");
      assert.equal(await direct.exists(cacheKey("group", "a")), 0);
      assert.equal(await direct.exists(cacheKey("group", "b")), 0);
      assert.equal(await cacheGet(cacheKey("group", "a")), undefined);

      const topic = "test:" + randomUUID();
      assert.equal(await cacheVersion(topic), 0);
      assert.equal(await bumpCacheVersion(topic), 1);
      assert.equal(await direct.get(process.env.PROJECTOS_CACHE_PREFIX + ":cache:version:" + topic), "1");
      await direct.del(process.env.PROJECTOS_CACHE_PREFIX + ":cache:version:" + topic);
    } finally {
      direct.disconnect();
      await closeCache();
    }
  });
});

import test from "node:test";
import assert from "node:assert/strict";
import {
  canonicalizeHost,
  classifyTraffic,
  cleanEventRow,
  cleanHttpRequestRow,
  cleanPath,
  cleanRefererHost,
  cleanSessionRow,
  cleanVisitorRow,
  dedupByKey,
  maskEmail,
  maskIp,
} from "../src/lib/analytics-clean.ts";

const NOW = new Date("2026-12-25T12:00:00.000Z");
const SYNC = "2026-12-25 12:00:00.000";

test("host canonicalization detects local tests, non-standard ports, and www", () => {
  assert.deepEqual(canonicalizeHost("www.esmailx.com"), {
    hostCanonical: "esmailx.com",
    isLocalTest: false,
    isNonStandardPort: false,
  });
  assert.deepEqual(canonicalizeHost("127.0.0.1:3050"), {
    hostCanonical: "127.0.0.1",
    isLocalTest: true,
    isNonStandardPort: false,
  });
  assert.deepEqual(canonicalizeHost("esmailx.com:8443"), {
    hostCanonical: "esmailx.com",
    isLocalTest: false,
    isNonStandardPort: true,
  });
});

test("path cleaning and self-referral stripping normalize messy inputs", () => {
  assert.equal(cleanPath("//ar//projects/?foo=bar"), "/ar/projects");
  assert.equal(cleanPath("/"), "/");
  assert.deepEqual(cleanRefererHost("https://www.esmailx.com/ar/", "esmailx.com"), {
    refererHost: "direct",
    selfReferral: true,
  });
  assert.deepEqual(cleanRefererHost("https://github.com/Esmail514", "esmailx.com"), {
    refererHost: "github.com",
    selfReferral: false,
  });
});

test("traffic classification separates attack probes, bots, local tests, port probes, and clean human hits", () => {
  assert.equal(
    classifyTraffic({
      pathClean: "/wp-admin/install.php",
      userAgent: "Mozilla/5.0",
      isLocalTest: false,
      isNonStandardPort: false,
      isHosting: false,
      isTor: false,
      statusCode: 404,
    }),
    "attack_probe",
  );
  assert.equal(
    classifyTraffic({
      pathClean: "/wp-json/batch/v1",
      userAgent: "Mozilla/5.0",
      isLocalTest: false,
      isNonStandardPort: false,
      isHosting: false,
      isTor: false,
      statusCode: 200,
    }),
    "attack_probe",
  );
  assert.equal(
    classifyTraffic({
      pathClean: "/robots.txt",
      userAgent: "Mozilla/5.0",
      isLocalTest: false,
      isNonStandardPort: false,
      isHosting: false,
      isTor: false,
      statusCode: 200,
    }),
    "bot_crawler",
  );
  assert.equal(
    classifyTraffic({
      pathClean: "/js/qrcode_twint.js",
      userAgent: "Mozilla/5.0",
      isLocalTest: false,
      isNonStandardPort: false,
      isHosting: false,
      isTor: false,
      statusCode: 404,
    }),
    "attack_probe",
  );
  assert.equal(
    classifyTraffic({
      pathClean: "/ar",
      userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0",
      isLocalTest: false,
      isNonStandardPort: false,
      isHosting: false,
      isTor: false,
      statusCode: 200,
    }),
    "human_candidate",
  );
});

test("HTTP request, session, event, and visitor cleaners backfill and deduplicate correctly", () => {
  const req = cleanHttpRequestRow(
    "p1",
    "r1",
    NOW,
    {
      request_id: "req-1",
      host: "www.esmailx.com",
      path: "/wp-admin/install.php",
      status_code: 404,
      country: "",
      ip_address: "203.0.113.42",
      user_agent: "Mozilla/5.0",
      referer: "https://esmailx.com/",
      is_hosting: true,
    },
    SYNC,
  );
  assert.equal(req.host_canonical, "esmailx.com");
  assert.equal(req.traffic_class, "attack_probe");
  assert.equal(req.is_clean, 0);
  assert.equal(req.country, "Unknown");
  assert.equal(req.referer_host, "direct");
  assert.equal(req.ip_masked, "203.0.113.x");
  assert.ok(req.quality_issues.includes("attack_probe"));
  assert.ok(req.quality_issues.includes("missing_country"));
  assert.ok(req.quality_issues.includes("self_referral"));

  const session = cleanSessionRow(
    "p1",
    "s1",
    NOW,
    {
      session_id: "sess-1",
      visitor_id: "vis-1",
      duration_ms: 999999999,
      max_scroll_pct: 150,
      webdriver: true,
      referrer_host: "esmailx.com",
      country: "United States",
    },
    SYNC,
    "esmailx.com",
  );
  assert.equal(session.is_bot_session, 1);
  assert.equal(session.max_scroll_pct, 100);
  assert.equal(session.duration_clean_ms, 14_400_000);
  assert.equal(session.referrer_host, "direct");
  assert.ok(session.quality_issues.includes("duration_outlier"));
  assert.ok(session.quality_issues.includes("scroll_clamped"));

  const event = cleanEventRow(
    "p1",
    "e1",
    NOW,
    {
      event_id: "ev-1",
      session_id: "sess-1",
      event_name: "section_view",
      section: "",
      target: "",
      properties_json: { target: "projects", x_pct: 42.5, y_pct: 80.1 },
    },
    new Set(["sess-1"]),
    SYNC,
    "esmailx.com",
  );
  assert.equal(event.section_resolved, "projects");
  assert.equal(event.target_resolved, "projects");
  assert.equal(event.x_pct, 42.5);
  assert.equal(event.is_bot_session, 1);
  assert.ok(event.quality_issues.includes("section_backfilled"));

  const visitor = cleanVisitorRow(
    "p1",
    "v1",
    NOW,
    {
      visitor_id: "vis-1",
      last_country: "Yemen",
      last_country_code: "ye",
      visit_count: 3,
    },
    new Set(["vis-1"]),
    SYNC,
  );
  assert.equal(visitor.country, "Yemen");
  assert.equal(visitor.country_code, "YE");
  assert.equal(visitor.is_returning, 1);
  assert.equal(visitor.is_bot_visitor, 1);

  const deduped = dedupByKey([{ id: "a", v: 1 }, { id: "a", v: 2 }, { id: "b", v: 3 }], (x) => x.id);
  assert.equal(deduped.duplicatesRemoved, 1);
  assert.equal(deduped.rows.length, 2);
  assert.equal(maskIp("198.51.100.19"), "198.51.100.x");
  assert.equal(maskEmail("esmail@example.com"), "es***@example.com");
});

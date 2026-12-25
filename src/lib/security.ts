import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { cacheDelete, cacheGet, cacheIncrementWindow, cacheKey, cacheSet } from "./cache";

export class TooManyConcurrentError extends Error {
  constructor(message = "Server is busy handling requests for this resource. Try again shortly.") {
    super(message);
  }
}

export function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) {
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

/** Extract sanitized client IP safely behind Cloudflare Tunnel / reverse proxy. */
export function getClientIp(req: NextRequest): string {
  const candidates = [
    req.headers.get("cf-connecting-ip"),
    req.headers.get("x-real-ip"),
    req.headers.get("x-forwarded-for")?.split(",")[0],
  ];
  for (const raw of candidates) {
    const clean = raw?.trim().slice(0, 64);
    if (clean && /^[a-fA-F0-9:.]+$/.test(clean)) return clean;
  }
  return "unknown";
}

export interface RateLimitResult {
  allowed: boolean;
  count: number;
  limit: number;
  remaining: number;
  resetMs: number;
  retryAfterSec: number;
}

export async function checkRateLimit(
  bucket: string,
  limit: number,
  windowMs: number,
): Promise<RateLimitResult> {
  const safeLimit = Math.max(1, Math.round(limit));
  const key = cacheKey("rl", bucket);
  const { count, resetMs } = await cacheIncrementWindow(key, windowMs);
  return {
    allowed: count <= safeLimit,
    count,
    limit: safeLimit,
    remaining: Math.max(0, safeLimit - count),
    resetMs,
    retryAfterSec: Math.max(1, Math.ceil(resetMs / 1000)),
  };
}

export function rateLimitResponse(
  retryAfterSec: number,
  message = "Too many requests. Please slow down and try again shortly.",
): NextResponse {
  return NextResponse.json(
    { success: false, error: message },
    {
      status: 429,
      headers: {
        "Retry-After": String(Math.max(1, Math.round(retryAfterSec))),
        "Cache-Control": "private, no-store",
      },
    },
  );
}

export async function enforceRateLimit(
  bucket: string,
  limit: number,
  windowMs: number,
  message?: string,
): Promise<NextResponse | null> {
  const result = await checkRateLimit(bucket, limit, windowMs);
  return result.allowed ? null : rateLimitResponse(result.retryAfterSec, message);
}

export function enforceBodySize(req: NextRequest, maxBytes: number): NextResponse | null {
  const len = Number(req.headers.get("content-length") ?? "0");
  if (Number.isFinite(len) && len > maxBytes) {
    return NextResponse.json(
      { success: false, error: "Request payload too large" },
      { status: 413, headers: { "Cache-Control": "private, no-store" } },
    );
  }
  return null;
}

// Per-resource in-process concurrency guard to stop DB/ClickHouse connection exhaustion.
const concurrencyScope = globalThis as typeof globalThis & { __projectosConcurrency?: Map<string, number> };
const activeCounts = (concurrencyScope.__projectosConcurrency ??= new Map());

export async function withConcurrencyLimit<T>(
  bucket: string,
  maxConcurrent: number,
  work: () => Promise<T>,
): Promise<T> {
  const current = activeCounts.get(bucket) ?? 0;
  if (current >= maxConcurrent) {
    throw new TooManyConcurrentError();
  }
  activeCounts.set(bucket, current + 1);
  try {
    return await work();
  } finally {
    const next = (activeCounts.get(bucket) ?? 1) - 1;
    if (next <= 0) activeCounts.delete(bucket);
    else activeCounts.set(bucket, next);
  }
}

// Progressive account lockout backed by Redis/memory cache.
function lockoutDurationMs(failures: number): number {
  if (failures >= 16) return 60 * 60_000; // 1 hour
  if (failures >= 12) return 15 * 60_000; // 15 min
  if (failures >= 8) return 5 * 60_000; // 5 min
  if (failures >= 5) return 60_000; // 1 min
  return 0;
}

export async function checkLoginLockout(
  email: string,
  ip: string,
): Promise<{ locked: boolean; retryAfterSec: number }> {
  const normalized = email.trim().toLowerCase();
  const lockUntil = await cacheGet<number>(cacheKey("auth-lock", normalized));
  if (lockUntil && lockUntil > Date.now()) {
    return { locked: true, retryAfterSec: Math.max(1, Math.ceil((lockUntil - Date.now()) / 1000)) };
  }
  const ipLimit = await checkRateLimit(`auth-ip:${ip}`, 25, 5 * 60_000);
  if (!ipLimit.allowed) {
    return { locked: true, retryAfterSec: ipLimit.retryAfterSec };
  }
  return { locked: false, retryAfterSec: 0 };
}

export async function recordLoginFailure(email: string): Promise<{ locked: boolean; retryAfterSec: number }> {
  const normalized = email.trim().toLowerCase();
  const { count } = await cacheIncrementWindow(cacheKey("auth-fail", normalized), 60 * 60_000);
  const lockMs = lockoutDurationMs(count);
  if (lockMs > 0) {
    await cacheSet(cacheKey("auth-lock", normalized), Date.now() + lockMs, lockMs);
    return { locked: true, retryAfterSec: Math.ceil(lockMs / 1000) };
  }
  return { locked: false, retryAfterSec: 0 };
}

export async function clearLoginFailures(email: string): Promise<void> {
  const normalized = email.trim().toLowerCase();
  await cacheDelete(cacheKey("auth-fail", normalized), cacheKey("auth-lock", normalized));
}

const WEAK_PASSWORD_PARTS = [
  "password",
  "passw0rd",
  "123456",
  "12345678",
  "qwerty",
  "admin",
  "letmein",
  "welcome",
  "iloveyou",
  "projectos",
  "postgres",
  "clickhouse",
  "somah",
];

export function validateStrongPassword(
  password: unknown,
  context?: { email?: string; name?: string },
): { ok: true } | { ok: false; error: string } {
  if (typeof password !== "string") {
    return { ok: false, error: "Password is required" };
  }
  if (password.length < 12 || password.length > 256) {
    return { ok: false, error: "Password must be between 12 and 256 characters" };
  }
  if (!/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/[0-9]/.test(password) || !/[^A-Za-z0-9]/.test(password)) {
    return {
      ok: false,
      error: "Password must include uppercase, lowercase, a number, and a symbol",
    };
  }
  const lower = password.toLowerCase();
  if (/(.)\1{4,}/.test(password)) {
    return { ok: false, error: "Password must not repeat the same character excessively" };
  }
  if (WEAK_PASSWORD_PARTS.some((word) => lower.includes(word))) {
    return { ok: false, error: "Password contains a common weak phrase" };
  }
  const emailLocal = context?.email?.trim().toLowerCase().split("@")[0];
  if (emailLocal && emailLocal.length >= 4 && lower.includes(emailLocal)) {
    return { ok: false, error: "Password must not contain your email address" };
  }
  const namePart = context?.name?.trim().toLowerCase().replace(/\s+/g, "");
  if (namePart && namePart.length >= 4 && lower.includes(namePart)) {
    return { ok: false, error: "Password must not contain your name" };
  }
  return { ok: true };
}

export function generateStrongPassword(length = 20): string {
  const safeLen = Math.max(16, Math.min(64, length));
  const lower = "abcdefghijkmnopqrstuvwxyz";
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const digits = "23456789";
  const symbols = "!@#$%^&*()-_=+[]{}";
  const all = lower + upper + digits + symbols;
  const pick = (pool: string) => pool[crypto.randomInt(pool.length)];
  const chars = [pick(lower), pick(upper), pick(digits), pick(symbols)];
  while (chars.length < safeLen) chars.push(pick(all));
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

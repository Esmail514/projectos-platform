import { verifyOtp } from "@/lib/account";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  createSession,
  getUserPermissions,
  hashPassword,
  SESSION_COOKIE_NAME,
  sessionCookieOptions,
  verifyDummyPassword,
  verifyPasswordDetailed,
} from "@/lib/auth";
import {
  checkLoginLockout,
  clearLoginFailures,
  enforceBodySize,
  getClientIp,
  rateLimitResponse,
  recordLoginFailure,
} from "@/lib/security";

const noStore = { "Cache-Control": "private, no-store" };

export async function POST(req: NextRequest) {
  const sizeError = enforceBodySize(req, 16 * 1024);
  if (sizeError) return sizeError;

  try {
    const ip = getClientIp(req);
    const body = (await req.json().catch(() => null)) as {
      email?: unknown;
      password?: unknown;
      otp?: unknown;
    } | null;
    const email = body?.email;
    const password = body?.password;
    const otp = body?.otp;

    if (
      typeof email !== "string" ||
      !email.trim() ||
      email.length > 254 ||
      typeof password !== "string" ||
      !password ||
      password.length > 256
    ) {
      return NextResponse.json(
        { success: false, error: "Email and password are required" },
        { status: 400, headers: noStore },
      );
    }

    const normalizedEmail = email.toLowerCase().trim();
    const lock = await checkLoginLockout(normalizedEmail, ip);
    if (lock.locked) {
      return rateLimitResponse(lock.retryAfterSec, "Too many login attempts. Try again later.");
    }

    const user = await prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (!user || !user.isActive) {
      await verifyDummyPassword(password);
      const failure = await recordLoginFailure(normalizedEmail);
      void prisma.auditLog
        .create({
          data: {
            action: failure.locked ? "LOGIN_LOCKED" : "LOGIN_FAILED",
            target: normalizedEmail.slice(0, 120),
            ipAddress: ip,
          },
        })
        .catch(() => {});
      if (failure.locked) {
        return rateLimitResponse(failure.retryAfterSec, "Account temporarily locked. Try again later.");
      }
      return NextResponse.json(
        { success: false, error: "Invalid credentials" },
        { status: 401, headers: noStore },
      );
    }

    const { valid, needsUpgrade } = await verifyPasswordDetailed(password, user.passwordHash);
    if (!valid) {
      const failure = await recordLoginFailure(normalizedEmail);
      void prisma.auditLog
        .create({
          data: {
            actorId: user.id,
            action: failure.locked ? "LOGIN_LOCKED" : "LOGIN_FAILED",
            target: user.email,
            ipAddress: ip,
          },
        })
        .catch(() => {});
      if (failure.locked) {
        return rateLimitResponse(failure.retryAfterSec, "Account temporarily locked. Try again later.");
      }
      return NextResponse.json(
        { success: false, error: "Invalid credentials" },
        { status: 401, headers: noStore },
      );
    }

    if (user.otpSecret && !(await verifyOtp(user, otp))) {
      await recordLoginFailure(normalizedEmail);
      return NextResponse.json(
        { error: "OTP required", otpRequired: true },
        { status: 401, headers: noStore },
      );
    }

    await clearLoginFailures(normalizedEmail);

    // Transparently upgrade legacy password hashes to hardened scrypt (N=32768).
    if (needsUpgrade) {
      const upgraded = await hashPassword(password);
      await prisma.user.update({ where: { id: user.id }, data: { passwordHash: upgraded } }).catch(() => {});
    }

    const session = await createSession(user.id, req.headers.get("user-agent") ?? undefined);
    const permissions = getUserPermissions(user);

    void prisma.auditLog
      .create({
        data: {
          actorId: user.id,
          action: "LOGIN_SUCCESS",
          target: user.email,
          ipAddress: ip,
          details: needsUpgrade ? "password_hash_upgraded" : undefined,
        },
      })
      .catch(() => {});

    const response = NextResponse.json(
      {
        success: true,
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          permissions,
        },
        token: session.token,
        expiresAt: session.expiresAt,
      },
      { headers: noStore },
    );

    response.cookies.set(SESSION_COOKIE_NAME, session.token, sessionCookieOptions());
    return response;
  } catch {
    return NextResponse.json(
      { success: false, error: "Login unavailable" },
      { status: 500, headers: noStore },
    );
  }
}

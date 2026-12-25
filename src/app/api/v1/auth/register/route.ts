import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  hashPassword,
  hashUserApiKey,
  createSession,
  generateApiKey,
  getUserPermissions,
  isSelfSignupEnabled,
  SESSION_COOKIE_NAME,
  sessionCookieOptions,
} from "@/lib/auth";
import { enforceBodySize, enforceRateLimit, getClientIp, validateStrongPassword } from "@/lib/security";

const noStore = { "Cache-Control": "private, no-store" };

export async function POST(req: NextRequest) {
  const sizeError = enforceBodySize(req, 16 * 1024);
  if (sizeError) return sizeError;

  try {
    if (!isSelfSignupEnabled()) {
      return NextResponse.json(
        { success: false, error: "Self-registration is disabled" },
        { status: 403, headers: noStore },
      );
    }

    const ip = getClientIp(req);
    const limited = await enforceRateLimit(`register:${ip}`, 10, 15 * 60_000);
    if (limited) return limited;

    const { email, name, password } = (await req.json().catch(() => ({}))) ?? {};

    if (
      typeof email !== "string" ||
      !email.trim() ||
      email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
      typeof name !== "string" ||
      !name.trim() ||
      name.length > 160
    ) {
      return NextResponse.json(
        { success: false, error: "A valid name and email are required" },
        { status: 400, headers: noStore },
      );
    }

    const normalizedEmail = email.toLowerCase().trim();
    const policy = validateStrongPassword(password, { email: normalizedEmail, name: name.trim() });
    if (!policy.ok) {
      return NextResponse.json({ success: false, error: policy.error }, { status: 400, headers: noStore });
    }

    const existing = await prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (existing) {
      return NextResponse.json(
        { success: false, error: "User with this email already exists" },
        { status: 400, headers: noStore },
      );
    }

    const apiKey = generateApiKey();
    const user = await prisma.user.create({
      data: {
        email: normalizedEmail,
        name: name.trim(),
        passwordHash: await hashPassword(password as string),
        role: "VIEWER",
        apiKey: hashUserApiKey(apiKey),
      },
    });

    const session = await createSession(user.id, req.headers.get("user-agent") ?? undefined);
    const permissions = getUserPermissions(user);

    const response = NextResponse.json(
      {
        success: true,
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          apiKey,
          permissions,
        },
        token: session.token,
        expiresAt: session.expiresAt,
      },
      { status: 201, headers: noStore },
    );

    response.cookies.set(SESSION_COOKIE_NAME, session.token, sessionCookieOptions());
    return response;
  } catch {
    return NextResponse.json(
      { success: false, error: "Account service unavailable" },
      { status: 500, headers: noStore },
    );
  }
}

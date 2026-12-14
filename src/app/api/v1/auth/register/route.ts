import { digest } from "@/lib/vault";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  hashPassword,
  createSession,
  generateApiKey,
  getUserPermissions,
  isSelfSignupEnabled,
} from "@/lib/auth";

export async function POST(req: NextRequest) {
  try {
    if (!isSelfSignupEnabled()) {
      return NextResponse.json(
        { success: false, error: "Self-registration is disabled" },
        { status: 403 },
      );
    }
    const { email, name, password } = await req.json();

    if (
      typeof email !== "string" ||
      !email.trim() ||
      email.length > 254 ||
      typeof name !== "string" ||
      !name.trim() ||
      name.length > 160 ||
      typeof password !== "string" ||
      password.length < 8 ||
      password.length > 256
    ) {
      return NextResponse.json(
        {
          success: false,
          error: "A name, email, and password of 8–256 characters are required",
        },
        { status: 400 },
      );
    }

    const normalizedEmail = email.toLowerCase().trim();
    const existing = await prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (existing) {
      return NextResponse.json(
        { success: false, error: "User with this email already exists" },
        { status: 400 },
      );
    }

    const apiKey = generateApiKey();
    const user = await prisma.user.create({
      data: {
        email: normalizedEmail,
        name: name.trim(),
        passwordHash: await hashPassword(password),
        role: "VIEWER",
        apiKey: digest(apiKey),
      },
    });

    const session = await createSession(user.id);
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
      },
      { status: 201 },
    );

    response.cookies.set("projectos_session", session.token, {
      httpOnly: true,
      secure:
        process.env.NODE_ENV === "production" &&
        process.env.PROJECTOS_COOKIE_SECURE !== "false",
      sameSite: "lax",
      path: "/",
      maxAge: 30 * 24 * 60 * 60,
    });

    return response;
  } catch {
    return NextResponse.json(
      { success: false, error: "Account service unavailable" },
      { status: 500 },
    );
  }
}

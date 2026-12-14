import { throttled, verifyOtp } from "@/lib/account";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { verifyPassword, createSession, getUserPermissions } from "@/lib/auth";

export async function POST(req: NextRequest) {
  try {
    const { email, password, otp } = await req.json();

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
        { status: 400 },
      );
    }

    if (throttled("login:" + email.trim().toLowerCase()))
      return NextResponse.json({ error: "Try again later" }, { status: 429 });
    const user = await prisma.user.findUnique({
      where: { email: email.toLowerCase().trim() },
    });

    if (!user || !user.isActive) {
      return NextResponse.json(
        { success: false, error: "Invalid credentials" },
        { status: 401 },
      );
    }

    const isValid = await verifyPassword(password, user.passwordHash);
    if (!isValid) {
      return NextResponse.json(
        { success: false, error: "Invalid credentials" },
        { status: 401 },
      );
    }

    if (user.otpSecret && !(await verifyOtp(user, otp)))
      return NextResponse.json(
        { error: "OTP required", otpRequired: true },
        { status: 401 },
      );
    const session = await createSession(
      user.id,
      req.headers.get("user-agent") ?? undefined,
    );
    const permissions = getUserPermissions(user);

    const response = NextResponse.json({
      success: true,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        permissions,
      },
      token: session.token,
    });

    // Set HTTP-only Cookie for security
    response.cookies.set("projectos_session", session.token, {
      httpOnly: true,
      secure:
        process.env.NODE_ENV === "production" &&
        process.env.PROJECTOS_COOKIE_SECURE !== "false",
      sameSite: "lax",
      path: "/",
      maxAge: 30 * 24 * 60 * 60, // 30 days
    });

    return response;
  } catch {
    return NextResponse.json(
      { success: false, error: "Login unavailable" },
      { status: 500 },
    );
  }
}

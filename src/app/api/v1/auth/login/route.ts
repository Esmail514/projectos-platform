import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { verifyPassword, createSession, getUserPermissions, setSessionCookie } from "@/lib/auth";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const rawEmail = typeof body?.email === "string" ? body.email : "";
    const rawPassword = typeof body?.password === "string" ? body.password : "";

    const normalizedEmail = rawEmail.toLowerCase().trim();

    if (!normalizedEmail || !rawPassword) {
      return NextResponse.json(
        { success: false, error: "Email and password are required" },
        { status: 400 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (!user || !user.isActive) {
      return NextResponse.json(
        { success: false, error: "Invalid email or password" },
        { status: 401 }
      );
    }

    const isValid = verifyPassword(rawPassword, user.passwordHash);

    if (!isValid) {
      return NextResponse.json(
        { success: false, error: "Invalid email or password" },
        { status: 401 }
      );
    }

    const session = await createSession(user.id);
    const permissions = getUserPermissions(user);

    await prisma.auditLog.create({
      data: {
        action: "AUTH_LOGIN",
        target: user.email,
        details: JSON.stringify({ role: user.role, status: "SUCCESS" }),
        ipAddress: req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "127.0.0.1",
      },
    }).catch(() => {});

    const response = NextResponse.json({
      success: true,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        isActive: user.isActive,
        apiKey: user.apiKey,
        permissions,
      },
      token: session.token,
    });

    // Set HTTP-only Cookie for security
    setSessionCookie(response, req, session.token);

    return response;
  } catch {
    return NextResponse.json({ success: false, error: "Authentication failed" }, { status: 500 });
  }
}

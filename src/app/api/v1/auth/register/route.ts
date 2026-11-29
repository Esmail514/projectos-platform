import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { hashPassword, createSession, generateApiKey, getUserPermissions, setSessionCookie } from "@/lib/auth";

export async function POST(req: NextRequest) {
  try {
    const { email, name, password } = await req.json();

    if (!email || !name || !password) {
      return NextResponse.json(
        { success: false, error: "Name, email, and password are required" },
        { status: 400 }
      );
    }

    if (typeof email !== "string" || typeof name !== "string" || typeof password !== "string") {
      return NextResponse.json(
        { success: false, error: "Invalid registration payload" },
        { status: 400 }
      );
    }

    const normalizedEmail = email.toLowerCase().trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      return NextResponse.json(
        { success: false, error: "Invalid email address format" },
        { status: 400 }
      );
    }

    if (password.length < 6 || password.length > 128) {
      return NextResponse.json(
        { success: false, error: "Password must be between 6 and 128 characters" },
        { status: 400 }
      );
    }

    const user = await prisma.$transaction(async (tx) => {
      const existing = await tx.user.findUnique({
        where: { email: normalizedEmail },
      });

      if (existing) {
        throw new Error("DUPLICATE_EMAIL");
      }

      const usersCount = await tx.user.count();
      const role = usersCount === 0 ? "SUPER_ADMIN" : "DEVELOPER";

      return tx.user.create({
        data: {
          email: normalizedEmail,
          name: name.trim(),
          passwordHash: hashPassword(password),
          role,
          apiKey: generateApiKey(),
        },
      });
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
          apiKey: user.apiKey,
          permissions,
        },
        token: session.token,
      },
      { status: 201 }
    );

    setSessionCookie(response, req, session.token);

    return response;
  } catch (err: any) {
    if (err?.message === "DUPLICATE_EMAIL") {
      return NextResponse.json(
        { success: false, error: "User with this email already exists" },
        { status: 400 }
      );
    }
    return NextResponse.json({ success: false, error: "Registration failed" }, { status: 500 });
  }
}

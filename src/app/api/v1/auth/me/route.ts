import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, isSelfSignupEnabled } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const headers = { "Cache-Control": "private, no-store" };
  try {
    const { user, permissions } = await getCurrentUser(req);

    if (!user) {
      return NextResponse.json(
        {
          success: false,
          authenticated: false,
          registrationEnabled: isSelfSignupEnabled(),
          user: null,
          permissions,
        },
        { status: 401, headers },
      );
    }

    return NextResponse.json(
      {
        success: true,
        authenticated: true,
        registrationEnabled: isSelfSignupEnabled(),
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          permissions,
        },
        permissions,
      },
      { headers },
    );
  } catch {
    return NextResponse.json({ success: false, error: "Account service unavailable" }, { status: 500, headers });
  }
}

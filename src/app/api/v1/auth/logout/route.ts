import { digest } from "@/lib/vault";
import { NextRequest, NextResponse } from "next/server";
import {
  getBearerToken,
  revokeCachedSessions,
  SESSION_COOKIE_NAME,
  sessionCookieOptions,
} from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function POST(req: NextRequest) {
  try {
    const tokens = [getBearerToken(req), req.cookies.get(SESSION_COOKIE_NAME)?.value].filter((value): value is string =>
      Boolean(value),
    );

    if (tokens.length) {
      const hashes = [...new Set(tokens.map(digest))];
      await prisma.session.deleteMany({ where: { token: { in: hashes } } });
      await revokeCachedSessions(hashes);
    }

    const response = NextResponse.json({ success: true }, { headers: { "Cache-Control": "private, no-store" } });
    response.cookies.set(SESSION_COOKIE_NAME, "", sessionCookieOptions(0));
    return response;
  } catch {
    return NextResponse.json(
      { success: false, error: "Could not end the session" },
      { status: 500, headers: { "Cache-Control": "private, no-store" } },
    );
  }
}

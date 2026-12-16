import { digest } from "@/lib/vault";
import { NextRequest, NextResponse } from "next/server";
import { getBearerToken } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { cacheDelete, cacheKey } from "@/lib/cache";

export async function POST(req: NextRequest) {
  try {
    const tokens = [getBearerToken(req), req.cookies.get("projectos_session")?.value].filter((value): value is string =>
      Boolean(value),
    );

    if (tokens.length) {
      const hashes = tokens.map(digest);
      await prisma.session.deleteMany({ where: { token: { in: hashes } } });
      await cacheDelete(...hashes.map((hash) => cacheKey("auth", "session", hash)));
    }

    const response = NextResponse.json({ success: true });
    response.cookies.delete("projectos_session");
    return response;
  } catch {
    return NextResponse.json({ success: false, error: "Could not end the session" }, { status: 500 });
  }
}

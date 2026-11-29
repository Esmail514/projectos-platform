import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get("authorization");
    const bearerToken =
      authHeader && authHeader.startsWith("Bearer ")
        ? authHeader.substring(7).trim()
        : undefined;
    const cookieToken = req.cookies.get("projectos_session")?.value;

    const tokens = [bearerToken, cookieToken].filter((t): t is string => Boolean(t));

    if (tokens.length > 0) {
      await prisma.session.deleteMany({
        where: { token: { in: tokens } },
      });
    }

    const response = NextResponse.json({ success: true });
    response.cookies.delete("projectos_session");
    return response;
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

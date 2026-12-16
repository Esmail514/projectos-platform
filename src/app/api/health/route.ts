import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { cacheStatus } from "@/lib/cache";

export const dynamic = "force-dynamic";
export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return NextResponse.json(
      { status: "ok", release: process.env.PROJECTOS_RELEASE ?? "development", cache: await cacheStatus() },
      {
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch {
    return NextResponse.json(
      { status: "unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}

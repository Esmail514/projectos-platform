import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { cacheStatus } from "@/lib/cache";
import { clickhouseStatus } from "@/lib/clickhouse";

export const dynamic = "force-dynamic";
export async function GET() {
  try {
    const [, cache, clickhouse] = await Promise.all([
      prisma.$queryRaw`SELECT 1`,
      cacheStatus(),
      clickhouseStatus(),
    ]);
    return NextResponse.json(
      {
        status: "ok",
        release: process.env.PROJECTOS_RELEASE ?? "development",
        cache,
        clickhouse,
      },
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

import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { cacheKey, cacheRemember } from "@/lib/cache";

export async function GET(req: NextRequest) {
  try {
    const projectId = req.nextUrl.searchParams.get("projectId");
    if (!projectId || !/^[a-z0-9-]{1,100}$/i.test(projectId)) {
      return NextResponse.json({ error: "Invalid project identifier" }, { status: 400 });
    }
    const auth = await requireUser(req, "view_monitoring", { projectId });
    if (auth.error) return auth.error;
    const period = {
      path: { startsWith: "/api/v1/projects/" + projectId + "/" },
      createdAt: { gte: new Date(Date.now() - 86_400_000) },
    };
    const [total, failureCount, failures] = await cacheRemember(
      cacheKey("monitoring", "failures", projectId),
      5_000,
      () =>
        prisma.$transaction([
          prisma.telemetryEvent.count({ where: period }),
          prisma.telemetryEvent.count({ where: { ...period, statusCode: { gte: 400 } } }),
          prisma.telemetryEvent.findMany({
            where: { ...period, statusCode: { gte: 400 } },
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            take: 50,
            select: { id: true, path: true, method: true, statusCode: true, durationMs: true, createdAt: true },
          }),
        ]),
    );
    return NextResponse.json({ success: true, total, failureCount, failures }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ error: "Could not load failed requests" }, { status: 500 });
  }
}

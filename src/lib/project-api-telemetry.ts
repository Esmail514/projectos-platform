import { after, type NextRequest, type NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export async function trackProjectResponse(req: NextRequest, handler: () => Promise<NextResponse>) {
  const startedAt = performance.now();
  const response = await handler();
  if (response.status === 401) return response;

  const durationMs = Math.round((performance.now() - startedAt) * 100) / 100;
  after(async () => {
    try {
      await prisma.telemetryEvent.create({
        data: {
          path: req.nextUrl.pathname.replace(/^\/api\/v1\/native\/([^/]+)\//, "/api/v1/projects/$1/native/"),
          method: req.method,
          statusCode: response.status,
          durationMs,
        },
      });
    } catch {
      console.warn("Could not record API telemetry");
    }
  });
  return response;
}

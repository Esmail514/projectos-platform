import { NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
export const dynamic = "force-dynamic";
export async function GET(req: NextRequest, { params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const auth = await requireUser(req, undefined, { projectId, human: true });
  if (auth.error) return auth.error;
  if (auth.user.allowedTables) return new Response(null, { status: 403 });
  const latest = () =>
    prisma.auditLog.findFirst({
      where: { projectId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { id: true, action: true, createdAt: true },
    });
  let last = req.headers.get("last-event-id") ?? (await latest())?.id;
  let closed = false;
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (s: string) => controller.enqueue(encoder.encode(s));
      send("retry: 2000\n\n");
      try {
        for (let i = 0; i < 60 && !req.signal.aborted && !closed; i++) {
          await new Promise((resolve) => setTimeout(resolve, 1500));
          if (closed || req.signal.aborted) break;
          const current = await requireUser(req, undefined, { projectId, human: true });
          if (current.error || current.user.allowedTables) break;
          const event = await latest();
          if (event && event.id !== last) {
            last = event.id;
            send("id: " + last + "\ndata: " + JSON.stringify(event) + "\n\n");
          } else if (i % 10 === 0) send(": ping\n\n");
        }
      } finally {
        if (!closed) controller.close();
      }
    },
    cancel() {
      closed = true;
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}

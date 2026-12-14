import { NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { runFunction } from "@/lib/functions";
import { check, audit, json, failure } from "@/lib/service";
import { throttled } from "@/lib/account";
export async function POST(req: NextRequest, { params }: { params: Promise<{ projectId: string; name: string }> }) {
  try {
    const { projectId, name } = await params;
    const auth = await requireUser(req, "write_records", { projectId });
    if (auth.error) return auth.error;
    check(!auth.user.allowedTables, "Operation not permitted", 403);
    check(!throttled("function:" + projectId, 60), "Try later", 429);
    const result = await runFunction(projectId, name, await req.json());
    await audit(projectId, auth.user.id, "FUNCTION_RUN", name);
    return json({ result });
  } catch (e) {
    return failure(e);
  }
}

import { NextRequest, NextResponse } from "next/server";
import { AutoApiError, executeAutoAPI } from "@/lib/auto-api-engine";
import { requireUser } from "@/lib/auth";
import { trackProjectResponse } from "@/lib/project-api-telemetry";

type Context = { params: Promise<{ projectId: string; table: string }> };

async function respond(req: NextRequest, run: () => Promise<NextResponse>) {
  return trackProjectResponse(req, async () => {
    try {
      return await run();
    } catch (error) {
      if (error instanceof AutoApiError) {
        return NextResponse.json({ success: false, error: error.message }, { status: error.status });
      }
      if (error instanceof SyntaxError) {
        return NextResponse.json({ success: false, error: "Invalid JSON" }, { status: 400 });
      }
      return NextResponse.json({ success: false, error: "Could not complete the record request" }, { status: 500 });
    }
  });
}

export async function GET(req: NextRequest, { params }: Context) {
  return respond(req, async () => {
    const { projectId, table } = await params;
    const auth = await requireUser(req, undefined, { projectId });
    if (auth.error) return auth.error;

    const { searchParams } = req.nextUrl;
    const limit = Number(searchParams.get("limit") ?? 50);
    const offset = Number(searchParams.get("offset") ?? 0);
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100 || !Number.isSafeInteger(offset) || offset < 0) {
      throw new AutoApiError("Limit must be an integer from 1 to 100 and offset a nonnegative integer", 400);
    }

    const data = await executeAutoAPI(projectId, table, "LIST", { queryOptions: { limit, offset } });
    return NextResponse.json({ success: true, ...data });
  });
}

export async function POST(req: NextRequest, { params }: Context) {
  return respond(req, async () => {
    const { projectId, table } = await params;
    const auth = await requireUser(req, "write_records", { projectId });
    if (auth.error) return auth.error;

    const payload = await req.json();
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      throw new AutoApiError("Record must be a JSON object", 400);
    }

    const data = await executeAutoAPI(projectId, table, "CREATE", { payload, actorId: auth.user.id });
    return NextResponse.json({ success: true, data }, { status: 201 });
  });
}

export async function DELETE(req: NextRequest, { params }: Context) {
  return respond(req, async () => {
    const { projectId, table } = await params;
    const auth = await requireUser(req, "delete_records", { projectId });
    if (auth.error) return auth.error;

    const recordId = req.nextUrl.searchParams.get("id");
    if (!recordId) throw new AutoApiError("Record ID is required for deletion", 400);

    const data = await executeAutoAPI(projectId, table, "DELETE", { recordId, actorId: auth.user.id });
    return NextResponse.json({ success: true, data });
  });
}

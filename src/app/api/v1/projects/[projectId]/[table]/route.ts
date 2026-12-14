import { NextRequest, NextResponse } from "next/server";
import { AutoApiError, executeAutoAPI, saveRows } from "@/lib/auto-api-engine";
import { requireUser } from "@/lib/auth";
import { trackProjectResponse } from "@/lib/project-api-telemetry";
type Context = { params: Promise<{ projectId: string; table: string }> };
async function handler(req: NextRequest, { params }: Context) {
  return trackProjectResponse(req, async () => {
    try {
      const { projectId, table } = await params;
      const { method } = req;
      const auth = await requireUser(
        req,
        method === "GET" ? undefined : method === "DELETE" ? "delete_records" : "write_records",
        { projectId },
      );
      if (auth.error) return auth.error;
      const { user } = auth;
      const search = req.nextUrl.searchParams;
      const recordId = search.get("id") || undefined;
      const options = { user, recordId };
      if (method === "GET") {
        if (recordId)
          return NextResponse.json({ success: true, data: await executeAutoAPI(projectId, table, "GET", options) });
        const limit = Number(search.get("limit") ?? 50),
          offset = Number(search.get("offset") ?? 0);
        if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100 || !Number.isSafeInteger(offset) || offset < 0)
          throw new AutoApiError("Invalid pagination");
        const result = await executeAutoAPI(projectId, table, "LIST", {
          user,
          queryOptions: { ...Object.fromEntries(search), limit, offset },
        });
        return NextResponse.json({ success: true, ...result });
      }
      if (method === "DELETE")
        return NextResponse.json({ success: true, data: await executeAutoAPI(projectId, table, "DELETE", options) });
      if (user.allowedTables && !user.allowedTables.includes(table)) throw new AutoApiError("Table not found", 404);
      const payload = await req.json();
      if (method === "POST" && Array.isArray(payload)) {
        const preview = search.get("preview") === "true";
        const rows = await saveRows(projectId, table, payload, user.id, undefined, undefined, preview);
        return NextResponse.json(
          { success: true, count: rows.length, data: rows.slice(0, 5) },
          { status: preview ? 200 : 201 },
        );
      }
      if (!payload || typeof payload !== "object" || Array.isArray(payload))
        throw new AutoApiError("Expected JSON object");
      const data = await executeAutoAPI(projectId, table, method === "PATCH" ? "UPDATE" : "CREATE", {
        ...options,
        payload,
        version: req.headers.get("if-match") ?? undefined,
      });
      return NextResponse.json({ success: true, data }, { status: method === "PATCH" ? 200 : 201 });
    } catch (e) {
      const known = e instanceof AutoApiError;
      return NextResponse.json(
        { error: known ? e.message : "Request failed" },
        { status: known ? e.status : e instanceof SyntaxError ? 400 : 500 },
      );
    }
  });
}
export { handler as GET, handler as POST, handler as DELETE, handler as PATCH };

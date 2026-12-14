import { NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { sqliteTool } from "@/lib/project-files";
import { json, failure, check, audit } from "@/lib/service";
import { trackProjectResponse } from "@/lib/project-api-telemetry";
async function handler(req: NextRequest, { params }: { params: Promise<{ projectId: string; table: string }> }) {
  return trackProjectResponse(req, async () => {
    try {
      const { projectId, table } = await params;
      const method = req.method;
      const auth = await requireUser(
        req,
        method === "GET" ? undefined : method === "DELETE" ? "delete_records" : "write_records",
        { projectId },
      );
      if (auth.error) return auth.error;
      const policy = await prisma.resource.findUnique({
        where: { projectId_kind_name: { projectId, kind: "native", name: table } },
      });
      check(policy, "Not found", 404);
      const { columns, methods, publicRead } = JSON.parse(policy.value);
      check(
        methods.includes(method) &&
          (!auth.user.allowedTables || auth.user.allowedTables.includes(table)) &&
          (auth.user.keyType !== "publishable" || publicRead),
        "Forbidden",
        403,
      );
      const q = req.nextUrl.searchParams,
        limit = Number(q.get("limit") ?? 50),
        offset = Number(q.get("offset") ?? 0);
      check(Number.isSafeInteger(limit) && limit > 0 && limit <= 100 && Number.isSafeInteger(offset) && offset >= 0);
      const values = ["POST", "PATCH"].includes(method) ? await req.json() : {};
      check(
        values &&
          typeof values === "object" &&
          !Array.isArray(values) &&
          Object.keys(values).every((k) => columns.includes(k)),
      );
      const out = await sqliteTool<{ changes?: number }>(projectId, {
        action: method,
        table,
        columns,
        values,
        id: q.get("id"),
        limit,
        offset,
      }).catch(() => null);
      check(out, "Check table, primary key and field constraints");
      check(out.changes !== 0, "Not found", 404);
      if (method !== "GET") await audit(projectId, auth.user.id, "NATIVE_" + method, table);
      return json({ success: true, ...out }, method === "POST" ? 201 : 200);
    } catch (e) {
      return failure(e);
    }
  });
}
export { handler as GET, handler as POST, handler as PATCH, handler as DELETE };

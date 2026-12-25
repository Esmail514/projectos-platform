import { NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { cacheGet, cacheKey, cacheSet, cacheVersion, nativeCacheVersion } from "@/lib/cache";
import { prisma } from "@/lib/db";
import { projectStore } from "@/lib/project-database";
import { json, failure, check, audit } from "@/lib/service";
import { trackProjectResponse } from "@/lib/project-api-telemetry";
import { enforceBodySize, enforceRateLimit, getClientIp } from "@/lib/security";
async function handler(req: NextRequest, { params }: { params: Promise<{ projectId: string; table: string }> }) {
  return trackProjectResponse(req, async () => {
    const sizeError = enforceBodySize(req, 256 * 1024);
    if (sizeError) return sizeError;
    try {
      const { projectId, table } = await params;
      const ip = getClientIp(req);
      const ipLimited = await enforceRateLimit(`native-ip:${projectId}:${ip}`, 180, 60_000);
      if (ipLimited) return ipLimited;
      const projLimited = await enforceRateLimit(`native-proj:${projectId}`, 600, 60_000);
      if (projLimited) return projLimited;
      const method = req.method;
      const auth = await requireUser(
        req,
        method === "GET" ? undefined : method === "DELETE" ? "delete_records" : "write_records",
        { projectId },
      );
      if (auth.error) return auth.error;
      const policyKey = cacheKey(
        "native-policy",
        await cacheVersion(nativeCacheVersion(projectId)),
        projectId,
        table,
      );
      let policyValue = await cacheGet<string | null>(policyKey);
      if (policyValue === undefined) {
        const policy = await prisma.resource.findUnique({
          where: { projectId_kind_name: { projectId, kind: "native", name: table } },
        });
        policyValue = policy?.value ?? null;
        await cacheSet(policyKey, policyValue, policy ? 60_000 : 5_000);
      }
      check(policyValue, "Not found", 404);
      const { columns, methods, publicRead } = JSON.parse(policyValue);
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
      const out = await projectStore<{ changes?: number }>(projectId, {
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

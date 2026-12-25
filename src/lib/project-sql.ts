import { NextRequest, NextResponse } from "next/server";
import { hasPermission, requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { ProjectDatabaseError, runProjectDatabase } from "@/lib/project-database";
import { trackProjectResponse } from "@/lib/project-api-telemetry";
import { enforceBodySize, enforceRateLimit } from "@/lib/security";

export async function handleProjectSql(
  req: NextRequest,
  { params }: { params: Promise<{ projectId: string }> },
) {
  return trackProjectResponse(req, async () => {
    const sizeError = enforceBodySize(req, 64 * 1024);
    if (sizeError) return sizeError;
    try {
      const { projectId } = await params;
      const auth = await requireUser(req, "execute_sql", { projectId });
      if (auth.error) return auth.error;
      // Project SQL can change both schemas and records.
      if (
        !["manage_schema", "write_records", "delete_records"].every((permission) =>
          hasPermission(auth.user, permission as "manage_schema" | "write_records" | "delete_records"),
        )
      ) {
        return NextResponse.json(
          { error: "Native SQL requires schema, write and delete permissions." },
          { status: 403 },
        );
      }
      const limited = await enforceRateLimit(`sql:${projectId}:${auth.user.id}`, 20, 60_000);
      if (limited) return limited;
      const body = (await req.json()) as { sql?: unknown; query?: unknown } | null;
      const sql = body?.sql ?? body?.query;
      if (typeof sql !== "string" || !sql.trim() || sql.length > 10_000) {
        return NextResponse.json({ error: "Enter an SQL query of up to 10,000 characters." }, { status: 400 });
      }
      if (!(await prisma.project.findUnique({ where: { id: projectId }, select: { id: true } }))) {
        return NextResponse.json({ error: "Project not found." }, { status: 404 });
      }
      const output = await runProjectDatabase<{ results: unknown[] }>(projectId, { action: "sql", sql });
      if (!/^\s*(SELECT|EXPLAIN)\b/i.test(sql) || /;\s*\S/.test(sql)) {
        await prisma.auditLog.create({
          data: {
            projectId,
            actorId: auth.user.id,
            action: "NATIVE_SQL",
            target: sql.trim().split(/\s+/)[0].toUpperCase().slice(0, 20),
          },
        });
      }
      return NextResponse.json({ success: true, ...output }, { headers: { "Cache-Control": "private, no-store" } });
    } catch (error) {
      if (error instanceof ProjectDatabaseError)
        return NextResponse.json({ error: error.message }, { status: error.status });
      if (error instanceof SyntaxError) return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
      return NextResponse.json({ error: "Could not execute SQL." }, { status: 500 });
    }
  });
}

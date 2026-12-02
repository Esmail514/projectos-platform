import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { AutoApiError, executeAutoAPI } from "@/lib/auto-api-engine";
import { POST as createTable } from "../tables/route";
import { trackProjectResponse } from "@/lib/project-api-telemetry";

export async function POST(req: NextRequest, context: { params: Promise<{ projectId: string }> }) {
  return trackProjectResponse(req, () => runSql(req, context));
}

async function runSql(req: NextRequest, context: { params: Promise<{ projectId: string }> }) {
  try {
    const { projectId } = await context.params;
    const auth = await requireUser(req, "execute_sql", { projectId });
    if (auth.error) return auth.error;

    const body = await req.clone().json();
    const sql = body?.sql ?? body?.query;
    if (typeof sql !== "string" || sql.length > 12_000) {
      return NextResponse.json({ success: false, error: "Invalid SQL statement" }, { status: 400 });
    }

    if (typeof body.sql === "string" && /^\s*CREATE\s+TABLE\b/i.test(sql)) {
      return createTable(req, context);
    }

    const selection = /^\s*SELECT\s+\*\s+FROM\s+([a-z_][a-z0-9_]{0,62})(?:\s+LIMIT\s+(\d+))?(?:\s+OFFSET\s+(\d+))?\s*;?\s*$/i.exec(sql);
    if (!selection) {
      return NextResponse.json(
        { success: false, error: "This SQL statement requires an isolated database", code: "SQL_UNAVAILABLE" },
        { status: 503 },
      );
    }
    const [, table, limitText = "50", offsetText = "0"] = selection;
    const limit = Number(limitText);
    const offset = Number(offsetText);
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100 || !Number.isSafeInteger(offset)) {
      return NextResponse.json({ success: false, error: "Use LIMIT 1 to 100 and a nonnegative OFFSET" }, { status: 400 });
    }
    const result = await executeAutoAPI(projectId, table.toLowerCase(), "LIST", { queryOptions: { limit, offset } });
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    if (error instanceof AutoApiError) return NextResponse.json({ success: false, error: error.message }, { status: error.status });
    if (error instanceof SyntaxError) return NextResponse.json({ success: false, error: "Invalid JSON" }, { status: 400 });
    return NextResponse.json({ success: false, error: "Could not run the statement" }, { status: 500 });
  }
}

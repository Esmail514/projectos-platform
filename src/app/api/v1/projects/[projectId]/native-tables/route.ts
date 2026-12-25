import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import {
  ProjectDatabaseError,
  describeProjectTable,
  listProjectTables,
  projectStore,
} from "@/lib/project-database";
import { audit } from "@/lib/service";
import { enforceBodySize, enforceRateLimit } from "@/lib/security";

type Context = { params: Promise<{ projectId: string }> };

function checkTableAccess(allowedTables: string[] | null | undefined, table: string) {
  if (allowedTables && !allowedTables.includes(table)) {
    throw new ProjectDatabaseError("Table not found.", 404);
  }
}

export async function GET(req: NextRequest, { params }: Context) {
  try {
    const { projectId } = await params;
    const auth = await requireUser(req, undefined, { projectId, human: true });
    if (auth.error) return auth.error;
    const limited = await enforceRateLimit(`native-ui:${projectId}:${auth.user.id}`, 60, 60_000);
    if (limited) return limited;
    const table = req.nextUrl.searchParams.get("table");
    if (!table) {
      const tables = await listProjectTables(projectId, auth.user.allowedTables);
      return NextResponse.json({ success: true, tables }, { headers: { "Cache-Control": "private, no-store" } });
    }
    checkTableAccess(auth.user.allowedTables, table);
    const limit = Number(req.nextUrl.searchParams.get("limit") ?? 50);
    const offset = Number(req.nextUrl.searchParams.get("offset") ?? 0);
    const schema = await describeProjectTable(projectId, table);
    if (!schema) return NextResponse.json({ error: "Table not found." }, { status: 404 });
    const rows = await projectStore<{ data: Record<string, unknown>[]; total: number }>(projectId, {
      action: "GET",
      table,
      limit,
      offset,
    });
    return NextResponse.json(
      { success: true, table: schema, ...rows },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    if (error instanceof ProjectDatabaseError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json({ error: "Could not inspect project tables." }, { status: 500 });
  }
}

export async function POST(req: NextRequest, { params }: Context) {
  const sizeError = enforceBodySize(req, 256 * 1024);
  if (sizeError) return sizeError;
  try {
    const { projectId } = await params;
    const auth = await requireUser(req, "write_records", { projectId, human: true });
    if (auth.error) return auth.error;
    const limited = await enforceRateLimit(`native-ui:${projectId}:${auth.user.id}`, 60, 60_000);
    if (limited) return limited;
    const body = (await req.json()) as { table?: unknown; values?: unknown } | null;
    if (typeof body?.table !== "string") {
      return NextResponse.json({ error: "Select a table." }, { status: 400 });
    }
    checkTableAccess(auth.user.allowedTables, body.table);
    const result = await projectStore<{ changes: number }>(projectId, {
      action: "POST",
      table: body.table,
      values: body.values ?? {},
    });
    await audit(projectId, auth.user.id, "NATIVE_POST", body.table);
    return NextResponse.json({ success: true, ...result }, { status: 201 });
  } catch (error) {
    if (error instanceof ProjectDatabaseError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (error instanceof SyntaxError) return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
    return NextResponse.json({ error: "Could not insert record." }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest, { params }: Context) {
  const sizeError = enforceBodySize(req, 256 * 1024);
  if (sizeError) return sizeError;
  try {
    const { projectId } = await params;
    const auth = await requireUser(req, "write_records", { projectId, human: true });
    if (auth.error) return auth.error;
    const limited = await enforceRateLimit(`native-ui:${projectId}:${auth.user.id}`, 60, 60_000);
    if (limited) return limited;
    const body = (await req.json()) as { table?: unknown; id?: unknown; values?: unknown } | null;
    if (typeof body?.table !== "string") {
      return NextResponse.json({ error: "Select a table." }, { status: 400 });
    }
    checkTableAccess(auth.user.allowedTables, body.table);
    const result = await projectStore<{ changes: number }>(projectId, {
      action: "PATCH",
      table: body.table,
      id: body.id,
      values: body.values ?? {},
    });
    if (!result.changes) return NextResponse.json({ error: "Record not found." }, { status: 404 });
    await audit(projectId, auth.user.id, "NATIVE_PATCH", body.table);
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    if (error instanceof ProjectDatabaseError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (error instanceof SyntaxError) return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
    return NextResponse.json({ error: "Could not update record." }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: Context) {
  try {
    const { projectId } = await params;
    const auth = await requireUser(req, "delete_records", { projectId, human: true });
    if (auth.error) return auth.error;
    const limited = await enforceRateLimit(`native-ui:${projectId}:${auth.user.id}`, 60, 60_000);
    if (limited) return limited;
    const table = req.nextUrl.searchParams.get("table");
    const id = req.nextUrl.searchParams.get("id");
    if (!table || !id) return NextResponse.json({ error: "Table and record ID are required." }, { status: 400 });
    checkTableAccess(auth.user.allowedTables, table);
    const result = await projectStore<{ changes: number }>(projectId, {
      action: "DELETE",
      table,
      id,
      values: {},
    });
    if (!result.changes) return NextResponse.json({ error: "Record not found." }, { status: 404 });
    await audit(projectId, auth.user.id, "NATIVE_DELETE", table);
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    if (error instanceof ProjectDatabaseError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json({ error: "Could not delete record." }, { status: 500 });
  }
}

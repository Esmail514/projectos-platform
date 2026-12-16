import { validateRow, AutoApiError } from "@/lib/auto-api-engine";
import { invalidateProjectTables, tablesForProject } from "@/lib/catalog-cache";
import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { hasPermission, requireUser } from "@/lib/auth";
import { CreateTableSqlError, parseCreateTableSql } from "@/lib/create-table-sql";

// GET /api/v1/projects/[projectId]/tables
export async function GET(req: NextRequest, { params }: { params: Promise<{ projectId: string }> }) {
  try {
    const { projectId } = await params;
    const auth = await requireUser(req, undefined, { projectId });
    if (auth.error) return auth.error;
    const tables = (await tablesForProject(projectId)).filter(
      (table) =>
        (!auth.user.allowedTables || auth.user.allowedTables.includes(table.name)) &&
        (auth.user.keyType !== "publishable" || table.publicRead),
    );
    return NextResponse.json({ success: true, tables });
  } catch {
    return NextResponse.json({ success: false, error: "Could not load tables" }, { status: 500 });
  }
}

// POST /api/v1/projects/[projectId]/tables (requires manage_schema permission)
export async function POST(req: NextRequest, { params }: { params: Promise<{ projectId: string }> }) {
  try {
    const { projectId } = await params;
    const auth = await requireUser(req, "manage_schema", { projectId });
    if (auth.error) return auth.error;

    const body = await req.json();
    const fromSql = body != null && Object.hasOwn(body, "sql");
    if (fromSql && !hasPermission(auth.user, "execute_sql")) {
      return NextResponse.json({ success: false, error: "SQL editor permission required" }, { status: 403 });
    }
    const definition = fromSql ? parseCreateTableSql(body.sql) : body;
    const { name, displayName, description, columns = [] } = definition ?? {};
    const cleanTableName =
      typeof name === "string"
        ? name
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9_]/g, "_")
        : "";

    if (
      !/[a-z0-9]/.test(cleanTableName) ||
      cleanTableName.length > 63 ||
      ["tables", "sql"].includes(cleanTableName) ||
      !Array.isArray(columns) ||
      columns.length > 100 ||
      (displayName != null && (typeof displayName !== "string" || displayName.length > 160)) ||
      (description != null && (typeof description !== "string" || description.length > 2_000))
    ) {
      return NextResponse.json(
        { success: false, error: "A valid table name and column list are required" },
        { status: 400 },
      );
    }

    const columnNames = new Set<string>();
    const columnDefinitions: Prisma.ColumnSchemaCreateWithoutTableInput[] = [];
    for (const column of columns) {
      const { name, displayName, type = "string", isRequired = false, defaultValue } = column ?? {};
      const cleanName =
        typeof name === "string"
          ? name
              .trim()
              .toLowerCase()
              .replace(/[^a-z0-9_]/g, "_")
          : "";
      if (
        !/[a-z0-9]/.test(cleanName) ||
        cleanName.length > 63 ||
        cleanName === "id" ||
        columnNames.has(cleanName) ||
        !["string", "number", "boolean", "datetime", "json"].includes(type) ||
        typeof isRequired !== "boolean" ||
        (displayName != null && (typeof displayName !== "string" || displayName.length > 160))
      ) {
        return NextResponse.json(
          { success: false, error: "Column names must be valid and unique, with supported types" },
          { status: 400 },
        );
      }
      if (
        column.reference &&
        (type !== "string" ||
          typeof column.reference !== "string" ||
          !(await prisma.tableSchema.findUnique({ where: { projectId_name: { projectId, name: column.reference } } })))
      )
        return NextResponse.json({ error: "Invalid reference" }, { status: 400 });
      if (defaultValue != null && defaultValue !== "")
        validateRow(
          [{ name: cleanName, type, isRequired, isUnique: false, reference: null, defaultValue: String(defaultValue) }],
          {},
        );
      columnNames.add(cleanName);
      columnDefinitions.push({
        name: cleanName,
        displayName: displayName?.trim() || name.trim(),
        type,
        isRequired,
        isUnique: column.isUnique === true,
        reference:
          typeof column.reference === "string" && /^[a-z0-9_]{1,63}$/.test(column.reference) ? column.reference : null,
        defaultValue: defaultValue == null || defaultValue === "" ? null : String(defaultValue),
      });
    }

    const table = await prisma.$transaction(async (transaction) => {
      const created = await transaction.tableSchema.create({
        data: {
          projectId,
          publicRead: body.publicRead === true,
          name: cleanTableName,
          displayName: displayName?.trim() || name.trim(),
          description: description?.trim() || null,
          columns: { create: columnDefinitions },
        },
        include: { columns: true },
      });
      await transaction.auditLog.create({
        data: {
          projectId,
          actorId: auth.user.id,
          action: "TABLE_CREATE",
          target: created.name,
          details: `Created by ${auth.user.email}`,
        },
      });
      return created;
    });

    await invalidateProjectTables(projectId);
    return NextResponse.json({ success: true, table }, { status: 201 });
  } catch (error) {
    if (error instanceof AutoApiError) return NextResponse.json({ error: error.message }, { status: error.status });
    if (error instanceof CreateTableSqlError) {
      return NextResponse.json({ success: false, error: error.message }, { status: 400 });
    }
    if (error instanceof SyntaxError)
      return NextResponse.json({ success: false, error: "Invalid JSON" }, { status: 400 });
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2002") {
        return NextResponse.json(
          { success: false, error: "This table name already exists in the project" },
          { status: 409 },
        );
      }
      if (error.code === "P2003")
        return NextResponse.json({ success: false, error: "Project not found" }, { status: 404 });
    }
    return NextResponse.json({ success: false, error: "Could not create table" }, { status: 500 });
  }
}

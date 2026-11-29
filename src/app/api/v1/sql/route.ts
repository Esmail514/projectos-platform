import { NextRequest, NextResponse } from "next/server";
import { executeDirectSQL, getDatabaseSchema } from "@/lib/direct-sql-engine";
import { prisma } from "@/lib/db";
import { getCurrentUser, hasPermission } from "@/lib/auth";

// GET /api/v1/sql - Full database schema & metadata inspection
export async function GET(req: NextRequest) {
  try {
    const { user } = await getCurrentUser(req);
    const usersCount = await prisma.user.count();

    if (usersCount > 0) {
      if (!user) {
        return NextResponse.json(
          { success: false, error: "Authentication required to inspect database schema" },
          { status: 401 }
        );
      }
      if (!hasPermission(user, "execute_sql") && !hasPermission(user, "view_monitoring")) {
        return NextResponse.json(
          { success: false, error: "Access Denied: execute_sql permission required" },
          { status: 403 }
        );
      }
    }

    const schema = await getDatabaseSchema();
    return NextResponse.json({ success: true, schema });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to load database schema" },
      { status: 500 }
    );
  }
}

// POST /api/v1/sql - Execute arbitrary SQL statements (DDL, DML, DQL, multi-statement) across the entire DB
export async function POST(req: NextRequest) {
  try {
    const { user } = await getCurrentUser(req);
    const usersCount = await prisma.user.count();

    if (usersCount > 0) {
      if (!user) {
        return NextResponse.json(
          { success: false, error: "Authentication required to execute SQL commands" },
          { status: 401 }
        );
      }
      if (!hasPermission(user, "execute_sql")) {
        return NextResponse.json(
          { success: false, error: "Access Denied: execute_sql permission required" },
          { status: 403 }
        );
      }
    }

    const body = await req.json();
    const { query, projectId } = body || {};

    if (!query || typeof query !== "string" || !query.trim()) {
      return NextResponse.json(
        { success: false, error: "SQL command is required" },
        { status: 400 }
      );
    }

    const result = await executeDirectSQL(projectId || null, query, {
      allowSystemTables: usersCount === 0 || user?.role === "SUPER_ADMIN",
    });
    const schema = await getDatabaseSchema();

    return NextResponse.json({
      success: true,
      ...result,
      schema,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "SQL execution failed" },
      { status: 400 }
    );
  }
}

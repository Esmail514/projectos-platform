import { NextRequest } from "next/server";
import { handleProjectSql } from "@/lib/project-sql";

// Backward-compatible editor endpoint. Project SQL runs on the project's
// isolated PostgreSQL schema, never on the logical catalog tables.
export async function POST(req: NextRequest, context: { params: Promise<{ projectId: string }> }) {
  return handleProjectSql(req, context);
}

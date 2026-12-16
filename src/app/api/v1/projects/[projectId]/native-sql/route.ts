import { NextRequest } from "next/server";
import { handleProjectSql } from "@/lib/project-sql";

export async function POST(req: NextRequest, context: { params: Promise<{ projectId: string }> }) {
  return handleProjectSql(req, context);
}

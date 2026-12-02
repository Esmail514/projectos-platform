import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";

function describeColumn(type: string) {
  switch (type) {
    case "boolean": return { type: "boolean" };
    case "number": return { type: "number" };
    case "datetime": return { type: "string", format: "date-time" };
    case "json": return {};
    default: return { type: "string" };
  }
}

export async function GET(req: NextRequest) {
  try {
    const projectId = req.nextUrl.searchParams.get("projectId");
    const auth = await requireUser(req, undefined, projectId ? { projectId } : undefined);
    if (auth.error) return auth.error;
    const projects = await prisma.project.findMany({
      where: projectId ? { id: projectId } : undefined,
      select: {
        id: true,
        name: true,
        tables: {
          select: { name: true, columns: { select: { name: true, type: true, isRequired: true } } },
        },
      },
    });
    if (projectId && projects.length === 0) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    const paths: Record<string, unknown> = {};

    for (const proj of projects) {
      for (const table of proj.tables) {
        const basePath = `/api/v1/projects/${proj.id}/${table.name}`;
        const required = table.columns.filter((column) => column.isRequired).map((column) => column.name);

        paths[basePath] = {
          get: {
            tags: [proj.name],
            summary: `List a page of records from ${table.name}`,
            parameters: [
              { name: "limit", in: "query", schema: { type: "integer", default: 50, minimum: 1, maximum: 100 } },
              { name: "offset", in: "query", schema: { type: "integer", default: 0, minimum: 0 } },
            ],
            responses: {
              200: { description: "Successful response" },
              401: { description: "Authentication required" },
            },
          },
          post: {
            tags: [proj.name],
            summary: `Insert record into ${table.name}`,
            requestBody: {
              required: true,
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: Object.fromEntries(table.columns.map((column) => [column.name, describeColumn(column.type)])),
                    required: required.length > 0 ? required : undefined,
                  },
                },
              },
            },
            responses: {
              201: { description: "Record created successfully" },
              401: { description: "Authentication required" },
              403: { description: "Missing write_records permission" },
            },
          },
          delete: {
            tags: [proj.name],
            summary: `Delete record from ${table.name}`,
            parameters: [
              { name: "id", in: "query", required: true, schema: { type: "string" } },
            ],
            responses: {
              200: { description: "Record deleted" },
              401: { description: "Authentication required" },
              403: { description: "Missing delete_records permission" },
            },
          },
        };
      }
    }

    const openApiSpec = {
      openapi: "3.0.0",
      info: {
        title: "ProjectOS Auto-Generated API Gateway",
        version: "1.0.0",
        description: "Generated record endpoints for the tables in the ProjectOS catalog.",
      },
      components: {
        securitySchemes: {
          sessionCookie: { type: "apiKey", in: "cookie", name: "projectos_session" },
          sessionBearer: { type: "http", scheme: "bearer" },
          apiKey: { type: "apiKey", in: "header", name: "x-api-key" },
        },
      },
      security: [{ sessionCookie: [] }, { sessionBearer: [] }, { apiKey: [] }],
      paths,
    };

    return NextResponse.json(openApiSpec, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ error: "Could not generate API documentation" }, { status: 500 });
  }
}

import { projectsFor, readableTables } from "@/lib/access";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";

function describeColumn(type: string) {
  switch (type) {
    case "boolean":
      return { type: "boolean" };
    case "number":
      return { type: "number" };
    case "datetime":
      return { type: "string", format: "date-time" };
    case "json":
      return {};
    default:
      return { type: "string" };
  }
}

export async function GET(req: NextRequest) {
  try {
    const projectId = req.nextUrl.searchParams.get("projectId");
    const auth = await requireUser(req, undefined, projectId ? { projectId } : undefined);
    if (auth.error) return auth.error;
    const projects = await prisma.project.findMany({
      where: { ...projectsFor(auth.user), ...(projectId ? { id: projectId } : {}) },
      select: {
        id: true,
        name: true,
        memberships: { where: { userId: auth.user.id }, select: { allowedTables: true } },
        resources: { where: { kind: "native" }, select: { name: true, value: true } },
        tables: {
          where: readableTables(auth.user),
          select: { name: true, columns: { select: { name: true, type: true, isRequired: true } } },
        },
      },
    });
    if (projectId && projects.length === 0) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    const paths: Record<string, unknown> = {};

    for (const proj of projects) {
      const scope = auth.user.role === "SUPER_ADMIN" ? null : proj.memberships[0]?.allowedTables;
      const allowed: string[] | null = scope ? JSON.parse(scope) : null;
      for (const rule of proj.resources) {
        if (allowed && !allowed.includes(rule.name)) continue;
        const { columns, methods, publicRead } = JSON.parse(rule.value) as {
          columns: string[];
          methods: string[];
          publicRead: boolean;
        };
        const pub = auth.user.keyType === "publishable";
        if ((pub && !publicRead) || (auth.user.allowedTables && !auth.user.allowedTables.includes(rule.name))) continue;
        const endpoints = methods
          .filter((m) => !pub || m === "GET")
          .map((method) => [
            method.toLowerCase(),
            {
              tags: [proj.name],
              summary: method + " · PostgreSQL · " + rule.name + " (" + columns.join(", ") + ")",
              parameters: ["PATCH", "DELETE"].includes(method)
                ? [{ name: "id", in: "query", required: true, schema: { type: "string" } }]
                : [],
              responses: { [method === "POST" ? 201 : 200]: { description: "Success" } },
            },
          ]);
        if (endpoints.length) paths["/api/v1/native/" + proj.id + "/" + rule.name] = Object.fromEntries(endpoints);
      }
      for (const table of proj.tables) {
        if (allowed && !allowed.includes(table.name)) continue;
        const basePath = `/api/v1/projects/${proj.id}/${table.name}`;
        const required = table.columns.filter((column) => column.isRequired).map((column) => column.name);

        paths[basePath] = {
          get: {
            tags: [proj.name],
            summary: `List a page of records from ${table.name}`,
            parameters: [
              ...["id", "q", "sort", "dir", "filter", "value"].map((name) => ({
                name,
                in: "query",
                schema: { type: "string" },
              })),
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
                    properties: Object.fromEntries(
                      table.columns.map((column) => [column.name, describeColumn(column.type)]),
                    ),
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
          patch: {
            tags: [proj.name],
            summary: "Update a record by ID",
            parameters: [
              { name: "id", in: "query", required: true, schema: { type: "string" } },
              { name: "If-Match", in: "header", schema: { type: "string" } },
            ],
            requestBody: {
              required: true,
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: Object.fromEntries(table.columns.map((c) => [c.name, describeColumn(c.type)])),
                  },
                },
              },
            },
            responses: { 200: { description: "Updated" }, 409: { description: "Stale version or duplicate" } },
          },
          delete: {
            tags: [proj.name],
            summary: `Delete record from ${table.name}`,
            parameters: [{ name: "id", in: "query", required: true, schema: { type: "string" } }],
            responses: {
              200: { description: "Record deleted" },
              401: { description: "Authentication required" },
              403: { description: "Missing delete_records permission" },
            },
          },
        };
        if (auth.user.keyType === "publishable") paths[basePath] = { get: (paths[basePath] as { get: unknown }).get };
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

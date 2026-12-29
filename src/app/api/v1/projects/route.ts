import { projectsFor } from "@/lib/access";
import { scopeUser } from "@/lib/auth";
import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { createProjectApiKeyMaterial, requireUser } from "@/lib/auth";
import { cacheDeletePrefix, cacheKey, cacheRemember, cacheVersion, userCacheVersion } from "@/lib/cache";
import { tablesForProject } from "@/lib/catalog-cache";

// GET /api/v1/projects - List all projects
export async function GET(req: NextRequest) {
  try {
    const auth = await requireUser(req);
    if (auth.error) return auth.error;
    const selected = req.nextUrl.searchParams.get("details");
    const version = await cacheVersion(userCacheVersion(auth.user.id));
    const projects = await cacheRemember(
      cacheKey("projects", auth.user.id, version),
      15_000,
      () =>
        prisma.project.findMany({
          where: projectsFor(auth.user),
          include: {
            organization: { select: { id: true, name: true } },
            memberships: { where: { userId: auth.user.id }, select: { role: true, allowedTables: true } },
          },
          orderBy: { createdAt: "desc" },
        }),
    );

    const isSummaryOnly = selected === "summary";
    const selectedProject =
      selected && !isSummaryOnly ? projects.find((p) => p.id === selected && p.status === "active") : undefined;

    let selectedTables: Awaited<ReturnType<typeof tablesForProject>> | undefined;
    let tableLists: Map<string, Awaited<ReturnType<typeof tablesForProject>>> | undefined;

    if (selectedProject) {
      selectedTables = await tablesForProject(selectedProject.id);
    } else if (!selected) {
      tableLists = new Map(
        await Promise.all(
          projects
            .filter((project) => project.status === "active")
            .map(async (project) => [project.id, await tablesForProject(project.id)] as const),
        ),
      );
    }

    return NextResponse.json({
      success: true,
      projects: projects.map(({ memberships, ...project }) => {
        const scoped = scopeUser(auth.user, memberships[0]?.role ?? "VIEWER", memberships[0]?.allowedTables);
        const list = selected
          ? project.id === selectedProject?.id
            ? selectedTables
            : undefined
          : tableLists?.get(project.id);
        const visible =
          project.status !== "active"
            ? []
            : scoped.allowedTables
              ? list?.filter((t) => scoped.allowedTables!.includes(t.name))
              : list;
        return { ...project, tables: visible, projectRole: scoped.projectRole, projectPermissions: scoped.permissions };
      }),
    });
  } catch {
    return NextResponse.json({ success: false, error: "Could not load projects" }, { status: 500 });
  }
}

// POST /api/v1/projects - Create a new project (requires create_project permission)
export async function POST(req: NextRequest) {
  try {
    const auth = await requireUser(req, "create_project");
    if (auth.error) return auth.error;

    const body = await req.json();
    const { name, slug, description } = body ?? {};
    const dbType = "postgresql";
    const cleanSlug =
      typeof slug === "string"
        ? slug
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9-]/g, "-")
        : "";

    if (
      typeof name !== "string" ||
      !name.trim() ||
      name.length > 160 ||
      !/[a-z0-9]/.test(cleanSlug) ||
      cleanSlug.length > 120 ||
      (description != null && (typeof description !== "string" || description.length > 2000))
    ) {
      return NextResponse.json(
        { success: false, error: "A valid project name, slug, and description are required" },
        { status: 400 },
      );
    }

    const publishable = createProjectApiKeyMaterial("publishable");
    const secret = createProjectApiKeyMaterial("secret");
    const project = await prisma.$transaction(async (transaction) => {
      const created = await transaction.project.create({
        data: {
          name: name.trim(),
          slug: cleanSlug,
          description: description?.trim() || null,
          dbType,
          memberships: { create: { userId: auth.user.id, role: "OWNER" } },
          environment: ["development", "staging", "production"].includes(body.environment)
            ? body.environment
            : "development",
          ...(body.template === "store"
            ? {
                tables: {
                  create: [
                    {
                      name: "products",
                      columns: {
                        create: [
                          { name: "title", isRequired: true },
                          { name: "price", type: "number", isRequired: true },
                          { name: "stock", type: "number", defaultValue: "0" },
                        ],
                      },
                    },
                    {
                      name: "orders",
                      columns: {
                        create: [
                          { name: "product_id", reference: "products", isRequired: true },
                          { name: "quantity", type: "number", isRequired: true },
                          { name: "status", defaultValue: "pending" },
                        ],
                      },
                    },
                  ],
                },
              }
            : {}),
          apiKeys: {
            create: [
              {
                name: "Default Publishable Key",
                keyType: "publishable",
                keyHash: publishable.keyHash,
                keyPrefix: publishable.keyPrefix,
                keyPreview: publishable.keyPreview,
                publicKey: publishable.publicKey,
              },
              {
                name: "Default Secret Key",
                keyType: "secret",
                keyHash: secret.keyHash,
                keyPrefix: secret.keyPrefix,
                keyPreview: secret.keyPreview,
                publicKey: null,
                encryptedSecret: secret.encryptedSecret,
              },
            ],
          },
        },
      });
      if (body.template === "store" && body.samples === true) {
        const products = await transaction.tableSchema.findFirstOrThrow({
          where: { projectId: created.id, name: "products" },
        });
        const orders = await transaction.tableSchema.findFirstOrThrow({
          where: { projectId: created.id, name: "orders" },
        });
        const product = await transaction.recordRow.create({
          data: { tableId: products.id, data: JSON.stringify({ title: "Sample", price: 10, stock: 5 }) },
        });
        await transaction.recordRow.create({
          data: {
            tableId: orders.id,
            data: JSON.stringify({ product_id: product.id, quantity: 1, status: "pending" }),
          },
        });
      }
      await transaction.auditLog.create({
        data: {
          projectId: created.id,
          actorId: auth.user.id,
          action: "PROJECT_CREATE",
          target: created.name,
          details: `Created by ${auth.user.email} (${auth.user.role})`,
        },
      });
      return created;
    });

    await cacheDeletePrefix(cacheKey("projects", auth.user.id) + ":");
    return NextResponse.json(
      {
        success: true,
        project,
        issuedKeys: { publishable: publishable.rawKey, secret: secret.rawKey },
      },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof SyntaxError)
      return NextResponse.json({ success: false, error: "Invalid JSON" }, { status: 400 });
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json({ success: false, error: "This project slug already exists" }, { status: 409 });
    }
    return NextResponse.json({ success: false, error: "Could not create project" }, { status: 500 });
  }
}

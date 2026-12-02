import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { createProjectApiKeyMaterial, requireUser } from "@/lib/auth";

// GET /api/v1/projects - List all projects
export async function GET(req: NextRequest) {
  try {
    const auth = await requireUser(req);
    if (auth.error) return auth.error;
    const projects = await prisma.project.findMany({
      include: {
        tables: {
          include: {
            columns: true,
            _count: { select: { records: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json({ success: true, projects });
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
    const { name, slug, description, dbType = "postgresql" } = body ?? {};
    const cleanSlug = typeof slug === "string" ? slug.trim().toLowerCase().replace(/[^a-z0-9-]/g, "-") : "";

    if (typeof name !== "string" || !name.trim() || name.length > 160 || !/[a-z0-9]/.test(cleanSlug) || cleanSlug.length > 120 ||
      (description != null && (typeof description !== "string" || description.length > 2000)) ||
      !["postgresql", "sqlite", "mysql"].includes(dbType)) {
      return NextResponse.json(
        { success: false, error: "A valid project name, slug, description, and database type are required" },
        { status: 400 }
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
              },
            ],
          },
        },
      });
      await transaction.auditLog.create({
        data: {
          projectId: created.id,
          action: "PROJECT_CREATE",
          target: created.name,
          details: `Created by ${auth.user.email} (${auth.user.role})`,
        },
      });
      return created;
    });

    return NextResponse.json({
      success: true,
      project,
      issuedKeys: { publishable: publishable.rawKey, secret: secret.rawKey },
    }, { status: 201 });
  } catch (error) {
    if (error instanceof SyntaxError) return NextResponse.json({ success: false, error: "Invalid JSON" }, { status: 400 });
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json({ success: false, error: "This project slug already exists" }, { status: 409 });
    }
    return NextResponse.json({ success: false, error: "Could not create project" }, { status: 500 });
  }
}

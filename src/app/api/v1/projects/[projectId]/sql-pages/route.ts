import { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { hasPermission, requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

type Context = { params: Promise<{ projectId: string }> };

async function withPages(
  req: NextRequest,
  context: Context,
  action: (scope: { projectId: string; userId: string }) => Promise<NextResponse>,
) {
  try {
    const { projectId } = await context.params;
    const auth = await requireUser(req, "execute_sql", { projectId, human: true });
    if (auth.error) return auth.error;
    if (!hasPermission(auth.user, "manage_schema"))
      return NextResponse.json({ error: "Schema permission required" }, { status: 403 });

    return await action({ projectId, userId: auth.user.id });
  } catch (error) {
    if (error instanceof SyntaxError) return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2002") return NextResponse.json({ error: "Page already exists" }, { status: 409 });
      if (error.code === "P2003" || error.code === "P2025")
        return NextResponse.json({ error: "Project or page not found" }, { status: 404 });
    }
    return NextResponse.json({ error: "Could not access SQL pages" }, { status: 500 });
  }
}

function isSlot(slot: unknown): slot is number {
  return typeof slot === "number" && Number.isInteger(slot) && slot >= 1 && slot <= 100;
}

export async function GET(req: NextRequest, context: Context) {
  return withPages(req, context, async (scope) => {
    const pages = await prisma.projectSqlPage.findMany({
      where: scope,
      select: { slot: true, query: true, engine: true },
      orderBy: { slot: "asc" },
    });
    return NextResponse.json({ pages }, { headers: { "Cache-Control": "private, no-store" } });
  });
}

export async function POST(req: NextRequest, context: Context) {
  return withPages(req, context, async (scope) => {
    const { slot, query, engine = "catalog" } = (await req.json()) ?? {};
    if (
      !isSlot(slot) ||
      !["native", "catalog"].includes(engine) ||
      typeof query !== "string" ||
      query.length > 12_000
    ) {
      return NextResponse.json({ error: "Invalid page" }, { status: 400 });
    }
    const page = await prisma.projectSqlPage.create({
      data: { ...scope, slot, query, engine },
      select: { slot: true, query: true, engine: true },
    });
    return NextResponse.json({ page }, { status: 201 });
  });
}

export async function PUT(req: NextRequest, context: Context) {
  return withPages(req, context, async (scope) => {
    const { slot, query, engine = "catalog" } = (await req.json()) ?? {};
    if (
      !isSlot(slot) ||
      !["native", "catalog"].includes(engine) ||
      typeof query !== "string" ||
      query.length > 12_000
    ) {
      return NextResponse.json({ error: "Invalid page" }, { status: 400 });
    }
    await prisma.projectSqlPage.update({
      where: { projectId_userId_slot: { ...scope, slot } },
      data: { query, engine },
    });
    return NextResponse.json({ success: true });
  });
}

export async function DELETE(req: NextRequest, context: Context) {
  return withPages(req, context, async (scope) => {
    const slot = Number(req.nextUrl.searchParams.get("slot"));
    if (!isSlot(slot)) return NextResponse.json({ error: "Invalid page" }, { status: 400 });
    await prisma.projectSqlPage.delete({ where: { projectId_userId_slot: { ...scope, slot } } });
    return NextResponse.json({ success: true });
  });
}

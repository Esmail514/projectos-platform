import { sqliteTool } from "@/lib/project-files";
import { audit } from "@/lib/service";
import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { ProjectDatabaseError, runProjectDatabase } from "@/lib/project-database";
import { trackProjectResponse } from "@/lib/project-api-telemetry";

type Context = { params: Promise<{ projectId: string }> };
const maxImageBytes = 3 * 1024 * 1024;

function detectMime(data: Buffer) {
  if (data.length >= 8 && data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])))
    return "image/png";
  if (data.length >= 3 && data[0] === 255 && data[1] === 216 && data[2] === 255) return "image/jpeg";
  if (data.length >= 12 && data.toString("ascii", 0, 4) === "RIFF" && data.toString("ascii", 8, 12) === "WEBP")
    return "image/webp";
  return null;
}

async function getProjectId(context: Context) {
  const { projectId } = await context.params;
  const project = await prisma.project.findUnique({ where: { id: projectId }, select: { id: true } });
  return project?.id;
}

export async function GET(req: NextRequest, context: Context) {
  try {
    const projectId = await getProjectId(context);
    const auth = await requireUser(req, undefined, { projectId });
    if (auth.error) return auth.error;
    if (auth.user.allowedTables || auth.user.keyType === "publishable")
      return NextResponse.json({ error: "Private images" }, { status: 403 });
    if (!projectId) return NextResponse.json({ error: "Project not found." }, { status: 404 });
    const imageId = req.nextUrl.searchParams.get("id");
    if (imageId !== null) {
      if (!/^[a-f0-9-]{36}$/i.test(imageId)) return NextResponse.json({ error: "Invalid image." }, { status: 400 });
      const { image } = await runProjectDatabase<{ image: { mime: string; content: string } | null }>(projectId, {
        action: "image-read",
        id: imageId,
      });
      if (!image) return NextResponse.json({ error: "Image not found." }, { status: 404 });
      return new NextResponse(Buffer.from(image.content, "base64"), {
        headers: {
          "Content-Type": image.mime,
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }
    const offset = Number(req.nextUrl.searchParams.get("offset") ?? 0),
      limit = Number(req.nextUrl.searchParams.get("limit") ?? 100);
    if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(limit) || limit < 1 || limit > 100)
      return NextResponse.json({ error: "Invalid page" }, { status: 400 });
    const result = await sqliteTool<{ images: unknown[]; total: number; bytes: number }>(projectId, {
      action: "images",
      limit,
      offset,
    });
    return NextResponse.json({ success: true, ...result });
  } catch {
    return NextResponse.json({ error: "Could not load images." }, { status: 500 });
  }
}

export async function POST(req: NextRequest, context: Context) {
  return trackProjectResponse(req, async () => {
    try {
      const projectId = await getProjectId(context);
      const auth = await requireUser(req, "write_records", { projectId });
      if (auth.error) return auth.error;
      if (auth.user.allowedTables || auth.user.keyType === "publishable")
        return NextResponse.json({ error: "Private images" }, { status: 403 });
      if (!projectId) return NextResponse.json({ error: "Project not found." }, { status: 404 });
      const length = Number(req.headers.get("content-length"));
      if (!Number.isSafeInteger(length) || length <= 0 || length > maxImageBytes + 16_384) {
        return NextResponse.json({ error: "Upload one image up to 3 MB." }, { status: 413 });
      }
      const file = (await req.formData()).get("image");
      if (!(file instanceof File) || !file.size || file.size > maxImageBytes) {
        return NextResponse.json({ error: "Upload one image up to 3 MB." }, { status: 400 });
      }
      const content = Buffer.from(await file.arrayBuffer());
      const mime = detectMime(content);
      if (!mime) return NextResponse.json({ error: "Use a PNG, JPEG, or WebP image." }, { status: 415 });
      const id = randomUUID();
      await runProjectDatabase(projectId, {
        action: "image-create",
        id,
        name: file.name.slice(0, 160),
        mime,
        content: content.toString("base64"),
      });
      await audit(projectId, auth.user.id, "IMAGE_CREATE", id);
      return NextResponse.json({ success: true, id }, { status: 201 });
    } catch (error) {
      if (error instanceof ProjectDatabaseError)
        return NextResponse.json({ error: error.message }, { status: error.status });
      if (error instanceof TypeError) return NextResponse.json({ error: "Invalid image upload." }, { status: 400 });
      return NextResponse.json({ error: "Could not store the image." }, { status: 500 });
    }
  });
}
export async function DELETE(req: NextRequest, { params }: Context) {
  const { projectId } = await params;
  const auth = await requireUser(req, "delete_records", { projectId });
  if (auth.error) return auth.error;
  if (auth.user.allowedTables) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const id = req.nextUrl.searchParams.get("id");
  if (!id || !(await sqliteTool(projectId, { action: "delete-image", id })))
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  await audit(projectId, auth.user.id, "IMAGE_DELETE", id);
  return NextResponse.json({ success: true });
}

import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { AutoApiError } from "./auto-api-engine";
import { seal } from "./vault";
import { bumpCacheVersion, nativeCacheVersion } from "./cache";
export class InputError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}
export function check(value: unknown, message = "Invalid request", status = 400): asserts value {
  if (!value) throw new InputError(message, status);
}
export function field(value: unknown, max = 160) {
  check(typeof value === "string" && value.trim() && value.length <= max);
  return value.trim();
}
export function identifier(value: unknown) {
  const result = field(value, 63);
  check(/^[A-Za-z_][A-Za-z0-9_]*$/.test(result));
  return result;
}
export function emailField(value: unknown) {
  const email = field(value, 254).toLowerCase();
  check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email));
  return email;
}
export const json = (out: unknown, status = 200) =>
  NextResponse.json(out, { status, headers: { "Cache-Control": "private, no-store" } });
export function failure(e: unknown) {
  if (e instanceof InputError || e instanceof AutoApiError) return json({ error: e.message }, e.status);
  if (e instanceof SyntaxError) return json({ error: "Invalid JSON" }, 400);
  if (e instanceof Prisma.PrismaClientKnownRequestError) {
    if (e.code === "P2002") return json({ error: "Already exists" }, 409);
    if (e.code === "P2025") return json({ error: "Not found" }, 404);
  }
  console.error("Service operation failed", e instanceof Error ? e.name : "unknown");
  return json({ error: "Operation failed. Check service configuration." }, 500);
}
export async function audit(projectId: string, actorId: string, action: string, target: string) {
  await prisma.auditLog.create({ data: { projectId, actorId, action, target } });
}
export async function putResource(projectId: string, kind: string, name: string, data: unknown, credential?: string) {
  const value = JSON.stringify(data);
  const secret = credential ? seal(credential, projectId + ":" + kind + ":" + name) : undefined;
  const resource = await prisma.resource.upsert({
    where: { projectId_kind_name: { projectId, kind, name } },
    create: { projectId, kind, name, value, secret },
    update: { value, secret },
    select: { id: true, name: true, updatedAt: true },
  });
  if (kind === "native") await bumpCacheVersion(nativeCacheVersion(projectId));
  return resource;
}
export function resources(projectId: string, kind: string) {
  return prisma.resource
    .findMany({
      where: { projectId, kind },
      orderBy: { updatedAt: "desc" },
      select: { id: true, name: true, value: true, updatedAt: true },
    })
    .then((rows) => rows.map(({ value, ...row }) => ({ ...row, data: JSON.parse(value) })));
}

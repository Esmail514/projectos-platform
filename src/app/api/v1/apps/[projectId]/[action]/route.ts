import { randomBytes } from "node:crypto";
import { NextRequest } from "next/server";
import { requireUser, hashPassword, verifyPassword, getBearerToken } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { throttled } from "@/lib/account";
import { digest } from "@/lib/vault";
import { json, failure, check, emailField, audit } from "@/lib/service";
import {
  APP_SESSIONS_CACHE_VERSION,
  cacheDelete,
  cacheGet,
  cacheKey,
  cacheRemember,
  cacheSet,
  cacheVersion,
  projectCacheVersion,
} from "@/lib/cache";
const APP_SESSION_REVOKED_TTL_MS = 15_000;
async function handler(req: NextRequest, { params }: { params: Promise<{ projectId: string; action: string }> }) {
  try {
    const { projectId, action } = await params;
    const projectVersion = await cacheVersion(projectCacheVersion(projectId));
    check(
      await cacheRemember(cacheKey("apps", "project", projectId, projectVersion), 30_000, () =>
        prisma.project.findUnique({ where: { id: projectId, status: "active" }, select: { id: true } }),
      ),
      "Not found",
      404,
    );
    if (action === "me" || action === "logout") {
      check(req.method === (action === "me" ? "GET" : "POST"), "Invalid method", 405);
      const bearer = getBearerToken(req);
      check(bearer, "Invalid session", 401);
      const hash = digest(bearer);
      type AppSessionRecord = { user: { id: string; email: string }; expiresAt: Date } | null;
      const version = await cacheVersion(APP_SESSIONS_CACHE_VERSION);
      const cacheId = cacheKey("apps", "session", projectId, version, hash);
      const revokedId = cacheKey("apps", "session-revoked", projectId, hash);
      let session = await cacheGet<AppSessionRecord>(cacheId);
      if (session === undefined) {
        session = await prisma.appSession.findFirst({
          where: { hash, user: { projectId, active: true }, expiresAt: { gt: new Date() } },
          select: { user: { select: { id: true, email: true } }, expiresAt: true },
        });
        const ttl = session ? Math.min(60_000, session.expiresAt.getTime() - Date.now()) : 10_000;
        if (ttl > 0 && !(await cacheGet<string>(revokedId))) {
          await cacheSet(cacheId, session, ttl);
        }
      }
      check(session && new Date(session.expiresAt) > new Date(), "Invalid session", 401);
      if (action === "logout") {
        await prisma.appSession.deleteMany({ where: { hash, user: { projectId } } });
        await cacheSet(revokedId, "1", APP_SESSION_REVOKED_TTL_MS);
        await cacheDelete(cacheId);
      }
      return json(session.user);
    }
    check(req.method === "POST" && ["register", "login"].includes(action), "Not found", 404);
    const auth = await requireUser(req, undefined, { projectId });
    if (auth.error) return auth.error;
    check(
      auth.user.keyType === "publishable" && !auth.user.allowedTables,
      "An unscoped publishable key is required",
      403,
    );
    const { email: raw, password } = await req.json();
    const email = emailField(raw);
    check(!throttled(projectId + email) && !throttled("app:" + projectId, 100), "Try again later", 429);
    check(typeof password === "string" && password.length >= 12 && password.length <= 256);
    const token = randomBytes(32).toString("base64url"),
      expiresAt = new Date(Date.now() + 86400000);
    let user = await prisma.appUser.findUnique({ where: { projectId_email: { projectId, email } } });
    if (action === "register") {
      const enabled = await prisma.resource.findUnique({
        where: { projectId_kind_name: { projectId, kind: "auth", name: "registration" } },
      });
      check(enabled?.value === "true", "Registration disabled", 403);
      const passwordHash = await hashPassword(password);
      user = await prisma.$transaction(async (tx) => {
        const created = await tx.appUser.create({ data: { projectId, email, passwordHash } });
        await tx.appSession.create({ data: { userId: created.id, hash: digest(token), expiresAt } });
        return created;
      });
      await audit(projectId, user.id, "APP_REGISTER", user.id);
    } else {
      check(user && user.active && (await verifyPassword(password, user.passwordHash)), "Invalid credentials", 401);
      await prisma.appSession.create({ data: { userId: user.id, hash: digest(token), expiresAt } });
    }
    return json({ id: user.id, email, token, expiresAt }, action === "register" ? 201 : 200);
  } catch (e) {
    return failure(e);
  }
}
export { handler as GET, handler as POST };

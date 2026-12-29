import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { requireUser, hasPermission } from "@/lib/auth";
import { canAdmin, isOwner } from "@/lib/access";
import { audit, json, failure, field, emailField, identifier, check, putResource, resources } from "@/lib/service";
import { inviteEmail } from "@/lib/mail";
import { backup, restore, readBackup, removeBackup } from "@/lib/backups";
import { publishNative, alterCatalog, schemaHistory } from "@/lib/schema-service";
import { nextRun, report, validateJob } from "@/lib/jobs";
import { available, syncSource } from "@/lib/connectors";
import { advise, importPosts, insights } from "@/lib/intelligence";
import { unseal } from "@/lib/vault";
import {
  API_KEYS_CACHE_VERSION,
  APP_SESSIONS_CACHE_VERSION,
  bumpCacheVersion,
  cacheDelete,
  cacheKey,
  cacheSet,
  cacheVersion,
  invalidateUserCache,
  nativeCacheVersion,
  projectCacheVersion,
} from "@/lib/cache";
import { invalidateProjectListCaches, invalidateProjectTables } from "@/lib/catalog-cache";

type Context = { params: Promise<{ projectId: string; service: string }> };
const environment = (v: unknown) => {
  check(v === "production" || v === "development" || v === "staging");
  return v;
};
const kinds = ["secret", "function", "incident", "native", "feedback", "file", "draft"];
async function handler(req: NextRequest, { params }: Context) {
  try {
    const { projectId, service } = await params;
    const auth = await requireUser(req, undefined, { projectId, human: true, inactive: service === "project" });
    if (auth.error) return auth.error;
    const { user } = auth,
      actorId = user.id;
    const admin = canAdmin(user) && hasPermission(user, "manage_schema");
    const owner = isOwner(user) && admin;
    const write = hasPermission(user, "write_records");
    const read = req.method === "GET";
    check(!user.allowedTables, "Table-only membership", 403);
    const restricted = [
      "project",
      "team",
      "backups",
      "jobs",
      "connections",
      "secret",
      "function",
      "users",
      "schema",
      "native",
    ];
    if (restricted.includes(service)) check(admin, "Project administrator required", 403);
    if (["backups", "project", "connections", "secret", "jobs"].includes(service))
      check(owner, "Project owner required", 403);
    if (!read && !admin)
      check(req.method === "DELETE" ? hasPermission(user, "delete_records") : write, "Insufficient permissions", 403);
    const q = req.nextUrl.searchParams;
    if (read) {
      switch (service) {
        case "team": {
          const [members, invites] = await Promise.all([
            prisma.membership.findMany({
              where: { projectId },
              include: { user: { select: { name: true, email: true } } },
            }),
            prisma.invitation.findMany({ where: { projectId } }),
          ]);
          return json({ members, invites });
        }
        case "backups":
          return json(
            await prisma.backup.findMany({ where: { projectId }, orderBy: { createdAt: "desc" }, take: 100 }),
          );
        case "project":
          return json(
            await prisma.project.findUnique({
              where: { id: projectId },
              include: { organization: { select: { name: true } } },
            }),
          );
        case "users": {
          const [users, authRes] = await Promise.all([
            prisma.appUser.findMany({
              where: { projectId },
              select: { id: true, email: true, active: true, createdAt: true },
            }),
            resources(projectId, "auth"),
          ]);
          return json({ users, enabled: authRes[0]?.data ?? false });
        }
        case "schema":
          return json(await schemaHistory(projectId));
        case "jobs": {
          const [tasks, policyRes, reportsRes] = await Promise.all([
            prisma.job.findMany({ where: { projectId }, orderBy: { name: "asc" } }),
            resources(projectId, "policy"),
            resources(projectId, "report"),
          ]);
          return json({ tasks, policy: policyRes[0]?.data, reports: reportsRes.slice(0, 12) });
        }
        case "report":
          check(hasPermission(user, "view_monitoring"), "Forbidden", 403);
          return json(await report(projectId));
        case "connections":
          return json({ available: available(projectId), history: await resources(projectId, "sync") });
        case "posts": {
          const [posts, count, feedback, drafts] = await Promise.all([
            prisma.post.findMany({
              where: { projectId },
              include: { metrics: true },
              orderBy: { publishedAt: "desc" },
              take: 200,
            }),
            prisma.post.count({ where: { projectId } }),
            resources(projectId, "feedback"),
            resources(projectId, "draft"),
          ]);
          return json({ posts, count, feedback, drafts });
        }
        case "file": {
          const id = q.get("id");
          if (id) {
            const file = await prisma.resource.findUniqueOrThrow({ where: { projectId, kind: "file", id } });
            const data = unseal(file.secret!, projectId + ":file:" + file.name);
            return new Response(new Uint8Array(Buffer.from(data, "base64")), {
              headers: {
                "Content-Type": "application/octet-stream",
                "Content-Disposition":
                  "attachment; filename*=UTF-8''" + encodeURIComponent(file.name.split("/").pop()!),
                "Cache-Control": "no-store",
                "X-Content-Type-Options": "nosniff",
              },
            });
          }
          return json(await resources(projectId, "file"));
        }
        default:
          check(kinds.includes(service), "Not found", 404);
          return json(await resources(projectId, service));
      }
    }
    if (req.method === "DELETE") {
      const id = field(q.get("id"));
      if (service === "team") {
        check(owner, "Owner required", 403);
        if (q.has("invite")) await prisma.invitation.delete({ where: { id, projectId } });
        else {
          await prisma.membership.deleteMany({ where: { projectId, userId: id, role: { not: "OWNER" } } });
          await bumpCacheVersion(projectCacheVersion(projectId));
          await invalidateUserCache(id);
        }
      } else if (service === "jobs") await prisma.job.delete({ where: { id, projectId, leaseId: null } });
      else if (service === "backups") await removeBackup(projectId, id);
      else if (service === "posts") await prisma.post.delete({ where: { id, projectId } });
      else {
        check(kinds.includes(service), "Not found", 404);
        await prisma.resource.delete({ where: { id, projectId, kind: service } });
        if (service === "native") await bumpCacheVersion(nativeCacheVersion(projectId));
      }
      await audit(projectId, actorId, service.toUpperCase() + "_DELETE", id);
      return json({ success: true });
    }
    if (service === "file") {
      check(Number(req.headers.get("content-length")) <= 8500000, "8 MB maximum");
      const form = await req.formData(),
        file = form.get("file");
      check(file instanceof File && file.size > 0 && file.size <= 8388608);
      const folder = String(form.get("folder") || "").replace(/^\/+|\/+$/g, "");
      const name = field([folder, file.name].filter(Boolean).join("/"), 320);
      check(!name.includes("..") && !name.includes("\\") && !/[\r\n]/.test(name));
      check(
        !(await prisma.resource.findUnique({ where: { projectId_kind_name: { projectId, kind: "file", name } } })),
        "File already exists",
        409,
      );
      const created = await putResource(
        projectId,
        "file",
        name,
        { size: file.size, type: file.type },
        Buffer.from(await file.arrayBuffer()).toString("base64"),
      );
      await audit(projectId, actorId, "FILE_CREATE", name);
      return json(created, 201);
    }
    const body = await req.json();
    check(body && typeof body === "object" && !Array.isArray(body));
    const { action } = body;
    const log = (event: string, name: string) => audit(projectId, actorId, event, name);
    switch (service) {
      case "project": {
        const name = field(body.name),
          status = field(body.status);
        check(["active", "archived", "paused"].includes(status));
        const org = body.organization ? field(body.organization) : null;
        const organization = org
          ? await prisma.organization.upsert({
              where: { ownerId_name: { ownerId: actorId, name: org } },
              create: { ownerId: actorId, name: org },
              update: {},
            })
          : null;
        const result = await prisma.project.update({
          where: { id: projectId },
          data: {
            name,
            status,
            description: body.description ? field(body.description, 2000) : null,
            organizationId: organization?.id ?? null,
            environment: environment(body.environment),
          },
        });
        await bumpCacheVersion(projectCacheVersion(projectId));
        await bumpCacheVersion(API_KEYS_CACHE_VERSION);
        await invalidateProjectListCaches(projectId);
        await log("PROJECT_UPDATE", status);
        return json(result);
      }
      case "team": {
        check(owner, "Owner required", 403);
        const role = field(body.role);
        check(["ADMIN", "EDITOR", "VIEWER"].includes(role));
        if (action === "role") {
          const allowed = body.allowedTables;
          if (allowed != null)
            check(
              Array.isArray(allowed) &&
                allowed.length <= 100 &&
                allowed.every((t) => typeof t === "string" && /^[a-zA-Z0-9_]{1,63}$/.test(t)),
            );
          const memberId = field(body.id);
          const member = await prisma.membership.updateMany({
            where: { projectId, userId: memberId, role: { not: "OWNER" } },
            data: { role, allowedTables: role === "ADMIN" || !allowed?.length ? null : JSON.stringify(allowed) },
          });
          check(member.count, "Member not found", 404);
          await bumpCacheVersion(projectCacheVersion(projectId));
          await invalidateUserCache(memberId);
          await log("MEMBERSHIP_UPDATE", memberId + " · " + role);
          return json({ success: true });
        }
        const email = emailField(body.email);
        check(email !== user.email);
        const expiresAt = new Date(Date.now() + 604800000);
        const invitation = await prisma.invitation.upsert({
          where: { projectId_email: { projectId, email } },
          update: { role, expiresAt },
          create: { projectId, email, role, expiresAt },
          include: { project: { select: { name: true } } },
        });
        await log("INVITE_CREATE", email);
        return json({ sent: await inviteEmail(email, invitation.project.name), expiresAt });
      }
      case "backups": {
        if (action === "create") return json(await backup(projectId, actorId));
        const id = field(body.id);
        if (action === "verify") {
          const { project } = await readBackup(projectId, id);
          return json({
            verified: true,
            tables: project.tables.length,
            records: project.tables.reduce((sum, t) => sum + t.records.length, 0),
            pages: project.sqlPages.length,
          });
        }
        check(action === "restore" && hasPermission(user, "create_project"), "Cannot restore", 403);
        const slug = field(body.slug, 120);
        check(/^[a-z0-9][a-z0-9-]*$/.test(slug));
        return json(await restore(projectId, id, actorId, slug, environment(body.environment)), 201);
      }
      case "schema": {
        if (action === "inspect" || action === "publish") {
          check(hasPermission(user, "execute_sql"), "SQL required", 403);
          const result = await publishNative(projectId, body);
          if (action === "publish") await log("NATIVE_PUBLISH", body.name);
          return json(result);
        }
        check(action === "visibility" || action === "column");
        const updated = await alterCatalog(projectId, actorId, body);
        await invalidateProjectTables(projectId);
        return json(updated);
      }
      case "users": {
        if (action === "registration") {
          await putResource(projectId, "auth", "registration", body.enabled === true);
          await log("APP_REGISTRATION", String(body.enabled));
        } else {
          const id = field(body.id);
          const sessionVersion = await cacheVersion(APP_SESSIONS_CACHE_VERSION);
          const deletedHashes = await prisma.$transaction(async (tx) => {
            await tx.appUser.update({ where: { projectId, id }, data: { active: body.active === true } });
            const existing = await tx.appSession.findMany({ where: { userId: id }, select: { hash: true } });
            await tx.appSession.deleteMany({ where: { userId: id } });
            return existing.map((session) => session.hash);
          });
          if (deletedHashes.length) {
            await Promise.all(
              deletedHashes.map((hash) => cacheSet(cacheKey("apps", "session-revoked", projectId, hash), "1", 15_000)),
            );
            await cacheDelete(
              ...deletedHashes.map((hash) => cacheKey("apps", "session", projectId, sessionVersion, hash)),
            );
          }
          await bumpCacheVersion(APP_SESSIONS_CACHE_VERSION);
          await log("APP_USER_STATUS", id);
        }
        return json({ success: true });
      }
      case "jobs": {
        if (action === "policy") {
          const { processor, errors, latency } = body;
          check([processor, errors, latency].every((v) => Number.isSafeInteger(v) && v > 0) && processor <= 100);
          await putResource(projectId, "policy", "monitor", { processor, errors, latency });
          await log("POLICY_UPDATE", "monitor");
          return json({ success: true });
        }
        if (action === "run") {
          await prisma.job.update({
            where: { id: field(body.id), projectId, leaseId: null },
            data: { nextRun: new Date(), attempts: 0 },
          });
          await log("JOB_QUEUE", body.id);
          return json({ queued: true });
        }
        const name = field(body.name),
          kind = field(body.kind),
          target = String(body.target ?? "");
        validateJob(projectId, kind, target);
        const cron = body.cron ? field(body.cron, 120) : null;
        const payload = JSON.stringify({ name: target, input: body.input ?? {} });
        check(payload.length < 64000);
        const job = await prisma.job.create({
          data: { projectId, name, kind, payload, cron, nextRun: cron ? nextRun(cron) : new Date() },
        });
        await log("JOB_CREATE", name);
        return json(job);
      }
      case "connections": {
        const name = field(body.name);
        const rows = await syncSource(projectId, name, body.table ? identifier(body.table) : undefined);
        await log("SOURCE_READ", name);
        return json({ rows });
      }
      case "assistant":
        check(hasPermission(user, "view_monitoring") && write, "Editor required", 403);
        return json(await advise(projectId, body));
      case "posts": {
        if (action === "insights") return json(await insights(projectId, body));
        if (action === "import") {
          const result = await importPosts(projectId, body.rows, body.preview !== false);
          if (!result.preview) await log("POST_IMPORT", String(result.count));
          return json(result);
        }
        check(["feedback", "draft"].includes(action));
        const key = action === "draft" && body.id ? field(body.id) : crypto.randomUUID();
        const value = {
          text: field(body.text, 12000),
          channel: field(body.channel),
          account: field(body.account),
          format: field(body.format),
          paid: body.paid === true,
          accepted: body.accepted === true,
          original: field(body.original ?? body.text, 12000),
        };
        await log("CONTENT_" + action.toUpperCase(), key);
        return json(await putResource(projectId, action, key, value));
      }
      case "secret":
      case "function":
      case "incident": {
        const name = service === "incident" ? field(body.name) : identifier(body.name);
        const data =
          service === "function"
            ? { body: field(body.body, 16000) }
            : service === "incident"
              ? { cause: field(body.cause, 2000), solution: field(body.solution, 5000) }
              : { configured: true };
        const entry = await putResource(
          projectId,
          service,
          name,
          data,
          service === "secret" ? field(body.secret, 16000) : undefined,
        );
        await log(service.toUpperCase() + "_SAVE", name);
        return json(entry);
      }
      default:
        return json({ error: "Not found" }, 404);
    }
  } catch (e) {
    return failure(e);
  }
}
export { handler as GET, handler as POST, handler as DELETE };

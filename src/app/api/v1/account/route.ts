import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  getBearerToken,
  requireUser,
  revokeCachedSessions,
  SESSION_COOKIE_NAME,
  verifyPassword,
} from "@/lib/auth";
import { authenticator, throttled, verifyOtp } from "@/lib/account";
import { digest, seal, unseal } from "@/lib/vault";
import { bumpCacheVersion, invalidateUserCache, projectCacheVersion } from "@/lib/cache";

const noStore = { "Cache-Control": "private, no-store" };
const fail = (status = 400, error = "Check credentials or invitation") =>
  NextResponse.json({ error }, { status, headers: noStore });
async function account(req: NextRequest, withSecrets = false) {
  const token = getBearerToken(req) ?? req.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!token || req.headers.has("x-api-key") || req.headers.has("apikey")) return;
  const auth = await requireUser(req, undefined, { human: true });
  if (auth.error || auth.user.keyType) return;
  const user = await prisma.user.findUnique({
    where: { id: auth.user.id },
    select: withSecrets
      ? { id: true, email: true, passwordHash: true, otpSecret: true, otpPending: true, lastOtpStep: true }
      : { id: true, email: true, otpSecret: true },
  });
  if (!user) return;
  return { user, hash: digest(token) };
}
export async function GET(req: NextRequest) {
  const result = await account(req, false);
  if (!result) return fail(401);
  const { user, hash } = result;
  const [sessions, invitations] = await Promise.all([
    prisma.session.findMany({
      where: { userId: user.id, expiresAt: { gt: new Date() } },
      select: { id: true, token: true, device: true, createdAt: true, expiresAt: true },
      orderBy: { createdAt: "desc" },
    }),
    prisma.invitation.findMany({
      where: { email: user.email, expiresAt: { gt: new Date() } },
      include: { project: { select: { name: true } } },
    }),
  ]);
  return NextResponse.json(
    {
      enabled: !!user.otpSecret,
      invitations,
      sessions: sessions.map(({ token, id, device, createdAt, expiresAt }) => ({
        id,
        device,
        createdAt,
        expiresAt,
        current: token === hash,
      })),
    },
    { headers: noStore },
  );
}
export async function POST(req: NextRequest) {
  const result = await account(req, true);
  if (!result) return fail(401);
  const { user, hash } = result;
  const fullUser = user as {
    id: string;
    email: string;
    passwordHash: string;
    otpSecret: string | null;
    otpPending: string | null;
    lastOtpStep: bigint | null;
  };
  const { action, id, password, otp } = (await req.json().catch(() => ({}))) ?? {};
  if (action === "revoke" && typeof id === "string") {
    const target = await prisma.session.findFirst({
      where: { id, userId: user.id },
      select: { id: true, token: true },
    });
    if (!target) return fail(404, "Session not found");
    if (target.token === hash) return fail(409, "Cannot revoke the current session");
    await prisma.session.deleteMany({ where: { id: target.id, userId: user.id, token: { not: hash } } });
    await revokeCachedSessions([target.token]);
    await invalidateUserCache(user.id);
  } else if (action === "revoke_all") {
    const deletedTokens = await prisma.$transaction(async (tx) => {
      const others = await tx.session.findMany({
        where: { userId: user.id, token: { not: hash } },
        select: { token: true },
      });
      await tx.session.deleteMany({ where: { userId: user.id, token: { not: hash } } });
      return others.map((s) => s.token);
    });
    await revokeCachedSessions(deletedTokens);
    await invalidateUserCache(user.id);
  } else if (["accept", "decline"].includes(action) && typeof id === "string") {
    let acceptedProjectId: string | null = null;
    const ok = await prisma.$transaction(async (tx) => {
      const invite = await tx.invitation.findFirst({ where: { id, email: user.email, expiresAt: { gt: new Date() } } });
      if (!invite) return false;
      await tx.invitation.delete({ where: { id } });
      if (action === "accept") {
        const { projectId, role } = invite;
        acceptedProjectId = projectId;
        await tx.membership.upsert({
          where: { projectId_userId: { projectId, userId: user.id } },
          create: { projectId, userId: user.id, role },
          update: {},
        });
        await tx.auditLog.create({
          data: { projectId, actorId: user.id, action: "INVITE_ACCEPT", target: user.email },
        });
      }
      return true;
    });
    if (!ok) return fail(404);
    if (acceptedProjectId) await bumpCacheVersion(projectCacheVersion(acceptedProjectId));
    await invalidateUserCache(user.id);
  } else {
    if (
      throttled(fullUser.id) ||
      typeof password !== "string" ||
      password.length > 256 ||
      !(await verifyPassword(password, fullUser.passwordHash))
    )
      return fail(403);
    if (action === "setup" && !fullUser.otpSecret) {
      const totp = authenticator(fullUser.email);
      await prisma.user.update({ where: { id: fullUser.id }, data: { otpPending: seal(totp.secret.base32, fullUser.id) } });
      return NextResponse.json({ secret: totp.secret.base32 }, { headers: { "Cache-Control": "no-store" } });
    }
    const enable = action === "enable";
    let lastOtpStep: bigint | null = null;
    if (enable) {
      if (fullUser.otpSecret || !fullUser.otpPending || typeof otp !== "string") return fail();
      const now = Date.now();
      const delta = authenticator(fullUser.email, unseal(fullUser.otpPending, fullUser.id)).validate({
        token: otp,
        window: 1,
        timestamp: now,
      });
      if (delta === null) return fail();
      lastOtpStep = BigInt(Math.floor(now / 30000) + delta);
    } else if (action !== "disable" || !(await verifyOtp(fullUser, otp))) return fail();
    const deletedTokens = await prisma.$transaction(async (tx) => {
      const others = await tx.session.findMany({
        where: { userId: fullUser.id, token: { not: hash } },
        select: { token: true },
      });
      await tx.user.update({
        where: { id: fullUser.id, otpPending: fullUser.otpPending, otpSecret: fullUser.otpSecret },
        data: { otpSecret: enable ? fullUser.otpPending : null, otpPending: null, lastOtpStep },
      });
      await tx.session.deleteMany({ where: { userId: fullUser.id, token: { not: hash } } });
      await tx.auditLog.create({
        data: { actorId: fullUser.id, target: fullUser.email, action: enable ? "MFA_ENABLE" : "MFA_DISABLE" },
      });
      return others.map((s) => s.token);
    });
    await revokeCachedSessions(deletedTokens);
    await invalidateUserCache(user.id);
  }
  return NextResponse.json({ success: true }, { headers: noStore });
}

import { TOTP, Secret } from "otpauth";
import { prisma } from "./db";
import { unseal } from "./vault";
export function authenticator(email: string, secret?: string) {
  return new TOTP({
    issuer: "ProjectOS",
    label: email,
    secret: secret ? Secret.fromBase32(secret) : new Secret({ size: 20 }),
  });
}
export async function verifyOtp(user: { id: string; email: string; otpSecret: string | null }, token: unknown) {
  if (!user.otpSecret || typeof token !== "string" || !/^\d{6}$/.test(token)) return false;
  const now = Date.now();
  const delta = authenticator(user.email, unseal(user.otpSecret, user.id)).validate({
    token,
    window: 1,
    timestamp: now,
  });
  if (delta === null) return false;
  const step = BigInt(Math.floor(now / 30000) + delta);
  return (
    (
      await prisma.user.updateMany({
        where: { id: user.id, otpSecret: user.otpSecret, OR: [{ lastOtpStep: null }, { lastOtpStep: { lt: step } }] },
        data: { lastOtpStep: step },
      })
    ).count === 1
  );
}
const attempts = new Map<string, { count: number; until: number }>();
export function throttled(key: string, limit = 10) {
  const now = Date.now();
  if (attempts.size > 5000) for (const [k, v] of attempts) if (v.until <= now) attempts.delete(k);
  let bucket = attempts.get(key);
  if (!bucket || bucket.until <= now) {
    if (attempts.size >= 10000) return true;
    bucket = { count: 0, until: now + 60000 };
    attempts.set(key, bucket);
  }
  return ++bucket.count > limit;
}

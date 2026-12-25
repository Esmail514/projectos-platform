import { createCipheriv, createDecipheriv, createHmac, randomBytes, createHash } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";

export function digest(value: string) {
  return "sha256:" + createHash("sha256").update(value).digest("hex");
}

export function keyedDigest(value: string, context = "api-key") {
  return "hmac256:" + createHmac("sha256", key()).update(`${context}:${value}`).digest("hex");
}
function key() {
  const configured = process.env.PROJECTOS_MASTER_KEY;
  if (configured) {
    if (!/^[a-f0-9]{64}$/i.test(configured)) throw new Error("Invalid master key");
    return Buffer.from(configured, "hex");
  }
  if (process.env.NODE_ENV === "production") throw new Error("PROJECTOS_MASTER_KEY required");
  const dir = resolve(process.env.PROJECTOS_DATA_DIR || process.env.PROJECTOS_DATABASE_DIR || ".project-data");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const path = resolve(dir, ".master");
  try {
    writeFileSync(path, randomBytes(32), { flag: "wx", mode: 0o600 });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
  }
  return readFileSync(path);
}
export function seal(plain: string, context: string) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key(), iv);
  cipher.setAAD(Buffer.from(context));
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return "v1." + Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url");
}
export function unseal(value: string, context: string) {
  if (!value.startsWith("v1.")) throw new Error("Invalid ciphertext");
  const raw = Buffer.from(value.slice(3), "base64url");
  const decipher = createDecipheriv("aes-256-gcm", key(), raw.subarray(0, 12));
  decipher.setAAD(Buffer.from(context));
  decipher.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
}
export function savedSecret(value: string | null, context: string) {
  return value?.startsWith("v1.") ? unseal(value, context) : value;
}

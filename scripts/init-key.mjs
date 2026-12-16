import { randomBytes } from "node:crypto";
import { appendFileSync, chmodSync, existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
const path = resolve(process.env.PROJECTOS_DATA_DIR || process.env.PROJECTOS_DATABASE_DIR || ".project-data", ".master");
if (process.env.PROJECTOS_MASTER_KEY) {
  if (!/^[a-f0-9]{64}$/i.test(process.env.PROJECTOS_MASTER_KEY)) throw Error("Invalid configured master key");
  console.log("Using existing master key");
} else {
  const key = existsSync(path) ? readFileSync(path) : randomBytes(32);
  if (key.length !== 32) throw Error("Invalid development key");
  if (existsSync(".env")) chmodSync(".env", 0o600);
  appendFileSync(".env", "\nPROJECTOS_MASTER_KEY=" + key.toString("hex") + "\n", { mode: 0o600 });
  console.log("Master key saved in .env. Keep a separate protected copy.");
}

import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";

type DatabaseAction = { action: "sql"; sql: string } | { action: "image-list" } |
  { action: "image-create"; id: string; name: string; mime: string; content: string } | { action: "image-read"; id: string };

export class ProjectDatabaseError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

let activeOperations = 0;
const pendingOperations: (() => void)[] = [];

export async function runProjectDatabase<T>(projectId: string, payload: DatabaseAction): Promise<T> {
  if (activeOperations >= 4) {
    if (pendingOperations.length >= 16) throw new ProjectDatabaseError("Project database is busy. Try again shortly.", 503);
    await new Promise<void>((ready) => pendingOperations.push(ready));
  } else {
    activeOperations++;
  }
  try {
    const directory = resolve(process.env.PROJECTOS_DATABASE_DIR || ".project-data");
    await mkdir(directory, { recursive: true });
    const filename = createHash("sha256").update(projectId).digest("hex") + ".sqlite";
    return await new Promise<T>((resolveResult, reject) => {
      const child = spawn(process.execPath, [join(process.cwd(), "src", "lib", "project-database-worker.cjs"), join(directory, filename)], {
        windowsHide: true,
        stdio: ["pipe", "pipe", "ignore"],
        env: { NODE_ENV: process.env.NODE_ENV, SystemRoot: process.env.SystemRoot, TMP: process.env.TMP, TEMP: process.env.TEMP },
      });
      const chunks: Buffer[] = [];
      let bytes = 0;
      let exceeded = false;
      let timedOut = false;
      const timeout = setTimeout(() => { timedOut = true; child.kill(); }, 6000);
      child.on("error", () => { clearTimeout(timeout); reject(new ProjectDatabaseError("Could not start project database.", 503)); });
      child.stdout.on("data", (chunk: Buffer) => {
        bytes += chunk.length;
        if (bytes > 5 * 1024 * 1024) { exceeded = true; child.kill(); }
        else chunks.push(chunk);
      });
      child.on("close", (code) => {
        clearTimeout(timeout);
        if (timedOut) return reject(new ProjectDatabaseError("Database execution timed out.", 504));
        if (exceeded) return reject(new ProjectDatabaseError("Result is too large.", 413));
        if (code !== 0) return reject(new ProjectDatabaseError("Project database is unavailable.", 503));
        try {
          const output = JSON.parse(Buffer.concat(chunks).toString("utf8"));
          if (output.error) reject(new ProjectDatabaseError(output.error));
          else resolveResult(output.result as T);
        } catch {
          reject(new ProjectDatabaseError("Could not read the database result.", 503));
        }
      });
      child.stdin.on("error", () => {});
      child.stdin.end(JSON.stringify(payload));
    });
  } finally {
    const next = pendingOperations.shift();
    if (next) next();
    else activeOperations--;
  }
}

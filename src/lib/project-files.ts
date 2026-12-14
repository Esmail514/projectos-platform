import { createHash } from "node:crypto";
import { join, resolve } from "node:path";
import { mkdir } from "node:fs/promises";
import { spawn } from "node:child_process";

export async function databasePath(projectId: string) {
  const directory = resolve(process.env.PROJECTOS_DATABASE_DIR || ".project-data");
  await mkdir(directory, { recursive: true, mode: 0o700 });
  return join(directory, createHash("sha256").update(projectId).digest("hex") + ".sqlite");
}
export async function sqliteTool<T>(projectId: string, input: Record<string, unknown>): Promise<T> {
  const path = await databasePath(projectId);
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.platform === "win32" ? "python" : "python3",
      ["-I", join(process.cwd(), "src/lib/sqlite-tools.py"), path],
      {
        env: { NODE_ENV: process.env.NODE_ENV, PATH: process.env.PATH, SystemRoot: process.env.SystemRoot },
        stdio: ["pipe", "pipe", "ignore"],
        timeout: 30000,
      },
    );
    const chunks: Buffer[] = [];
    let size = 0;
    child.on("error", reject);
    child.stdout.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > 6 * 1024 * 1024) child.kill();
      else chunks.push(chunk);
    });
    child.on("close", (code) => {
      if (code !== 0) return reject(Error("SQLite operation failed"));
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString()));
      } catch {
        reject(Error("Invalid database response"));
      }
    });
    child.stdin.on("error", () => {});
    child.stdin.end(JSON.stringify(input));
  });
}

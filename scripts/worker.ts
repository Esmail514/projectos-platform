import { tick } from "../src/lib/jobs";
import { closeCache } from "../src/lib/cache";
import { prisma } from "../src/lib/db";
import { setTimeout as delay } from "node:timers/promises";
const stop = new AbortController();
process.once("SIGTERM", () => stop.abort());
process.once("SIGINT", () => stop.abort());
async function main() {
  do {
    try {
      await tick();
    } catch {
      console.error("Worker tick failed");
      if (process.argv.includes("--once")) process.exitCode = 1;
    }
    if (process.argv.includes("--once")) break;
    await delay(30000, undefined, { signal: stop.signal }).catch(() => {});
  } while (!stop.signal.aborted);
}
main().finally(async () => {
  await closeCache();
  await prisma.$disconnect();
});

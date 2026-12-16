import { cacheDelete, cacheDeletePrefix, cacheKey, cacheRemember } from "./cache";
import { prisma } from "./db";

/**
 * The logical table list (columns + record counts) is read on every dashboard
 * load. It is cached briefly per project; mutations clear it explicitly and
 * the short TTL bounds record-count staleness.
 */
export const CATALOG_TABLES_TTL_MS = 10_000;

export function tablesForProject(projectId: string) {
  return cacheRemember(cacheKey("tables", projectId), CATALOG_TABLES_TTL_MS, () =>
    prisma.tableSchema.findMany({
      where: { projectId },
      include: {
        columns: true,
        _count: { select: { records: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
  );
}

export function tableForProject(projectId: string, name: string) {
  return cacheRemember(cacheKey("table", projectId, name), 30_000, () =>
    prisma.tableSchema.findFirst({
      where: { projectId, name },
      include: { columns: true },
    }),
  );
}

export async function invalidateProjectTables(projectId: string) {
  await cacheDelete(cacheKey("tables", projectId));
  await cacheDeletePrefix(cacheKey("table", projectId) + ":");
}

/** Clears per-user project list snapshots after project-level changes. */
export async function invalidateProjectListCaches(projectId: string) {
  const members = await prisma.membership.findMany({ where: { projectId }, select: { userId: true } });
  await Promise.all(members.map((member) => cacheDeletePrefix(cacheKey("projects", member.userId) + ":")));
}

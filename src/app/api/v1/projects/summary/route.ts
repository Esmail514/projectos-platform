import { NextRequest, NextResponse } from "next/server";
import { projectsFor } from "@/lib/access";
import { requireUser } from "@/lib/auth";
import { cacheKey, cacheRemember, cacheVersion, userCacheVersion } from "@/lib/cache";
import { clickhouseConfigured, clickhouseQuery, ensureClickHouseSchema } from "@/lib/clickhouse";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

export interface ProjectSummaryMetric {
  projectId: string;
  tablesCount: number;
  recordsCount: number;
  cleanVisits7d: number;
  noiseVisits7d: number;
  contactsCount: number;
  sparkline7d: number[];
  lastSyncAt: string | null;
}

export async function GET(req: NextRequest) {
  try {
    const auth = await requireUser(req);
    if (auth.error) return auth.error;

    const version = await cacheVersion(userCacheVersion(auth.user.id));
    const summary = await cacheRemember(cacheKey("projects-summary", auth.user.id, version), 15_000, async () => {
      const projects = await prisma.project.findMany({
        where: projectsFor(auth.user),
        select: { id: true, status: true },
      });
      const ids = projects.map((p) => p.id);
      if (!ids.length) {
        return {
          totals: { projects: 0, tables: 0, records: 0, cleanVisits7d: 0, noiseVisits7d: 0, contacts: 0 },
          byProject: {} as Record<string, ProjectSummaryMetric>,
        };
      }

      const [tableCounts, recordCounts] = await Promise.all([
        prisma.tableSchema.groupBy({
          by: ["projectId"],
          where: { projectId: { in: ids } },
          _count: { _all: true },
        }),
        prisma.$queryRaw<{ project_id: string; cnt: number }[]>`
          SELECT t."projectId" AS project_id, count(r."id")::int AS cnt
          FROM "TableSchema" t
          LEFT JOIN "RecordRow" r ON r."tableId" = t."id"
          WHERE t."projectId" = ANY(${ids}::text[])
          GROUP BY t."projectId"
        `,
      ]);

      const tableMap = new Map(tableCounts.map((t) => [t.projectId, t._count._all]));
      const recordMap = new Map(recordCounts.map((r) => [r.project_id, Number(r.cnt ?? 0)]));

      // Build 7-day date labels (UTC)
      const days: string[] = [];
      for (let i = 6; i >= 0; i--) {
        days.push(new Date(Date.now() - i * 86_400_000).toISOString().slice(0, 10));
      }

      const chClean = new Map<string, number>();
      const chNoise = new Map<string, number>();
      const chContacts = new Map<string, number>();
      const chSync = new Map<string, string>();
      const chSpark = new Map<string, Map<string, number>>();

      if (clickhouseConfigured()) {
        try {
          await ensureClickHouseSchema();
          const [dailyRows, contactRows, syncRows] = await Promise.all([
            clickhouseQuery<{ project_id: string; day: string; clean: number; noise: number }>(
              `SELECT project_id, toString(toDate(received_at)) AS day,
                      countIf(is_clean = 1) AS clean,
                      countIf(is_bot_or_noise = 1) AS noise
               FROM analytics_http_requests FINAL
               WHERE received_at >= now64(3) - INTERVAL 7 DAY
               GROUP BY project_id, day`,
            ),
            clickhouseQuery<{ project_id: string; cnt: number }>(
              `SELECT project_id, count() AS cnt FROM analytics_contacts FINAL GROUP BY project_id`,
            ),
            clickhouseQuery<{ project_id: string; latest: string }>(
              `SELECT project_id, toString(max(started_at)) AS latest
               FROM analytics_sync_runs WHERE status = 'ok' GROUP BY project_id`,
            ),
          ]);

          const idSet = new Set(ids);
          for (const row of dailyRows) {
            if (!idSet.has(row.project_id)) continue;
            chClean.set(row.project_id, (chClean.get(row.project_id) ?? 0) + Number(row.clean ?? 0));
            chNoise.set(row.project_id, (chNoise.get(row.project_id) ?? 0) + Number(row.noise ?? 0));
            let dayMap = chSpark.get(row.project_id);
            if (!dayMap) {
              dayMap = new Map();
              chSpark.set(row.project_id, dayMap);
            }
            dayMap.set(row.day, Number(row.clean ?? 0));
          }
          for (const row of contactRows) {
            if (idSet.has(row.project_id)) chContacts.set(row.project_id, Number(row.cnt ?? 0));
          }
          for (const row of syncRows) {
            if (idSet.has(row.project_id)) chSync.set(row.project_id, row.latest);
          }
        } catch {
          // ClickHouse summary is optional; fall back gracefully to catalog metrics.
        }
      }

      const byProject: Record<string, ProjectSummaryMetric> = {};
      let totalTables = 0;
      let totalRecords = 0;
      let totalClean = 0;
      let totalNoise = 0;
      let totalContacts = 0;

      for (const p of projects) {
        const tablesCount = tableMap.get(p.id) ?? 0;
        const recordsCount = recordMap.get(p.id) ?? 0;
        const cleanVisits7d = chClean.get(p.id) ?? 0;
        const noiseVisits7d = chNoise.get(p.id) ?? 0;
        const contactsCount = chContacts.get(p.id) ?? 0;
        const dayMap = chSpark.get(p.id);
        const sparkline7d = days.map((d) => dayMap?.get(d) ?? 0);

        totalTables += tablesCount;
        totalRecords += recordsCount;
        totalClean += cleanVisits7d;
        totalNoise += noiseVisits7d;
        totalContacts += contactsCount;

        byProject[p.id] = {
          projectId: p.id,
          tablesCount,
          recordsCount,
          cleanVisits7d,
          noiseVisits7d,
          contactsCount,
          sparkline7d,
          lastSyncAt: chSync.get(p.id) ?? null,
        };
      }

      return {
        totals: {
          projects: projects.length,
          tables: totalTables,
          records: totalRecords,
          cleanVisits7d: totalClean,
          noiseVisits7d: totalNoise,
          contacts: totalContacts,
        },
        byProject,
      };
    });

    return NextResponse.json({ success: true, ...summary }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ success: false, error: "Could not load project summary" }, { status: 500 });
  }
}

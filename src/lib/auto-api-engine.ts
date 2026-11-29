import { prisma } from "./db";

export interface QueryOptions {
  limit?: number;
  offset?: number;
  sortBy?: string;
  order?: "asc" | "desc";
  filter?: Record<string, any>;
}

const DISALLOWED_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function sanitizeRecordPayload(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("Request body must be a valid JSON object");
  }
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!DISALLOWED_KEYS.has(k)) {
      clean[k] = v;
    }
  }
  return clean;
}

function safeParseRecordData(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export async function executeAutoAPI(
  projectId: string,
  tableName: string,
  action: "LIST" | "GET" | "CREATE" | "UPDATE" | "DELETE",
  options: {
    recordId?: string;
    payload?: Record<string, any>;
    queryOptions?: QueryOptions;
  } = {}
) {
  const startTime = performance.now();

  // Find project and table schema
  const table = await prisma.tableSchema.findFirst({
    where: {
      projectId,
      name: tableName,
    },
    include: {
      columns: true,
    },
  });

  if (!table) {
    throw new Error(`Table '${tableName}' not found in project '${projectId}'`);
  }

  let result: any = null;

  switch (action) {
    case "LIST": {
      const rawLimit = options.queryOptions?.limit;
      const rawOffset = options.queryOptions?.offset;
      const limit = Number.isFinite(rawLimit)
        ? Math.min(Math.max(1, Number(rawLimit)), 200)
        : 50;
      const offset = Number.isFinite(rawOffset)
        ? Math.max(0, Number(rawOffset))
        : 0;

      const [rows, total] = await Promise.all([
        prisma.recordRow.findMany({
          where: { tableId: table.id },
          skip: offset,
          take: limit,
          orderBy: { createdAt: "desc" },
        }),
        prisma.recordRow.count({ where: { tableId: table.id } }),
      ]);

      result = {
        table: table.name,
        total,
        limit,
        offset,
        data: rows.map((r) => ({
          id: r.id,
          createdAt: r.createdAt,
          updatedAt: r.updatedAt,
          ...safeParseRecordData(r.data),
        })),
      };
      break;
    }

    case "GET": {
      if (!options.recordId) throw new Error("recordId is required for GET");
      const row = await prisma.recordRow.findFirst({
        where: { id: options.recordId, tableId: table.id },
      });
      if (!row) throw new Error("Record not found");
      result = {
        id: row.id,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        ...safeParseRecordData(row.data),
      };
      break;
    }

    case "CREATE": {
      const dataPayload = sanitizeRecordPayload(options.payload ?? {});
      // Validate required columns & uniqueness
      for (const col of table.columns) {
        const val = dataPayload[col.name];
        if (col.isRequired && (val === undefined || val === null || val === "")) {
          throw new Error(`Column '${col.name}' is required`);
        }
        if (col.isUnique && val !== undefined && val !== null) {
          const existingRows = await prisma.recordRow.findMany({
            where: { tableId: table.id },
            select: { data: true },
          });
          if (existingRows.some((r) => safeParseRecordData(r.data)[col.name] === val)) {
            throw new Error(`Duplicate value for unique column '${col.name}'`);
          }
        }
      }

      const newRow = await prisma.recordRow.create({
        data: {
          tableId: table.id,
          data: JSON.stringify(dataPayload),
        },
      });

      await prisma.auditLog.create({
        data: {
          projectId,
          action: "RECORD_CREATE",
          target: `${tableName}:${newRow.id}`,
          details: JSON.stringify(dataPayload).slice(0, 1000),
        },
      });

      result = {
        id: newRow.id,
        createdAt: newRow.createdAt,
        ...dataPayload,
      };
      break;
    }

    case "UPDATE": {
      if (!options.recordId) throw new Error("recordId is required for UPDATE");
      const existing = await prisma.recordRow.findFirst({
        where: { id: options.recordId, tableId: table.id },
      });
      if (!existing) throw new Error("Record not found");

      const cleanPatch = sanitizeRecordPayload(options.payload ?? {});
      const existingData = safeParseRecordData(existing.data);
      const mergedData = { ...existingData, ...cleanPatch };

      const updated = await prisma.recordRow.update({
        where: { id: existing.id },
        data: {
          data: JSON.stringify(mergedData),
        },
      });

      result = {
        id: updated.id,
        updatedAt: updated.updatedAt,
        ...mergedData,
      };
      break;
    }

    case "DELETE": {
      if (!options.recordId) throw new Error("recordId is required for DELETE");
      const deleted = await prisma.recordRow.deleteMany({
        where: { id: options.recordId, tableId: table.id },
      });
      if (deleted.count === 0) {
        throw new Error("Record not found");
      }

      await prisma.auditLog.create({
        data: {
          projectId,
          action: "RECORD_DELETE",
          target: `${tableName}:${options.recordId}`,
        },
      });

      result = { success: true, id: options.recordId };
      break;
    }
  }

  const durationMs = Math.round((performance.now() - startTime) * 100) / 100;

  try {
    await prisma.telemetryEvent.create({
      data: {
        path: `/api/v1/projects/${projectId}/${tableName}`,
        method: action,
        statusCode: 200,
        durationMs,
      },
    });
  } catch {}

  return { ...result, _meta: { durationMs } };
}

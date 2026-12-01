import { Prisma } from "@prisma/client";
import { prisma } from "./db";

export interface QueryOptions {
  limit?: number;
  offset?: number;
}

export class AutoApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export async function executeAutoAPI(
  projectId: string,
  tableName: string,
  action: "LIST" | "GET" | "CREATE" | "UPDATE" | "DELETE",
  options: {
    recordId?: string;
    payload?: Record<string, unknown>;
    queryOptions?: QueryOptions;
    actorId?: string;
  } = {}
) {
  const startTime = performance.now();

  // Find project and table schema
  const table = await prisma.tableSchema.findUnique({
    where: { projectId_name: { projectId, name: tableName } },
    select: { id: true, name: true, columns: action === "CREATE" },
  });

  if (!table) {
    throw new AutoApiError("Table not found in this project", 404);
  }

  let result;

  switch (action) {
    case "LIST": {
      const { limit = 50, offset = 0 } = options.queryOptions || {};
      const where = { tableId: table.id };
      const [rows, total] = await prisma.$transaction([
        prisma.recordRow.findMany({
          where,
          skip: offset,
          take: limit,
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        }),
        prisma.recordRow.count({ where }),
      ]);

      result = {
        table: table.name,
        total,
        data: rows.map((r) => ({
          ...JSON.parse(r.data),
          id: r.id,
          createdAt: r.createdAt,
          updatedAt: r.updatedAt,
        })),
      };
      break;
    }

    case "GET": {
      if (!options.recordId) throw new Error("recordId is required for GET");
      const row = await prisma.recordRow.findUnique({
        where: { id: options.recordId, tableId: table.id },
      });
      if (!row) throw new AutoApiError("Record not found in this table", 404);
      result = {
        ...JSON.parse(row.data),
        id: row.id,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      };
      break;
    }

    case "CREATE": {
      const dataPayload = options.payload || {};
      // Validate columns
      for (const col of table.columns) {
        if (col.isRequired && dataPayload[col.name] === undefined) {
          throw new AutoApiError(`Column '${col.name}' is required`, 400);
        }
      }

      const newRow = await prisma.$transaction(async (transaction) => {
        const created = await transaction.recordRow.create({
          data: { tableId: table.id, data: JSON.stringify(dataPayload) },
        });
        await transaction.auditLog.create({
          data: {
            projectId,
            action: "RECORD_CREATE",
            target: `${tableName}:${created.id}`,
            details: JSON.stringify({ actorId: options.actorId }),
          },
        });
        return created;
      });

      result = {
        ...dataPayload,
        id: newRow.id,
        createdAt: newRow.createdAt,
        updatedAt: newRow.updatedAt,
      };
      break;
    }

    case "UPDATE": {
      if (!options.recordId) throw new Error("recordId is required for UPDATE");
      const existing = await prisma.recordRow.findUnique({
        where: { id: options.recordId, tableId: table.id },
      });
      if (!existing) throw new AutoApiError("Record not found in this table", 404);

      const existingData = JSON.parse(existing.data);
      const mergedData = { ...existingData, ...options.payload };

      const updated = await prisma.recordRow.update({
        where: { id: options.recordId, tableId: table.id },
        data: {
          data: JSON.stringify(mergedData),
        },
      });

      result = {
        ...mergedData,
        id: updated.id,
        createdAt: updated.createdAt,
        updatedAt: updated.updatedAt,
      };
      break;
    }

    case "DELETE": {
      if (!options.recordId) throw new Error("recordId is required for DELETE");
      const id = options.recordId;
      try {
        await prisma.$transaction([
          prisma.recordRow.delete({ where: { id, tableId: table.id } }),
          prisma.auditLog.create({
            data: {
              projectId,
              action: "RECORD_DELETE",
              target: `${tableName}:${id}`,
              details: JSON.stringify({ actorId: options.actorId }),
            },
          }),
        ]);
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
          throw new AutoApiError("Record not found in this table", 404);
        }
        throw error;
      }

      result = { success: true, id: options.recordId };
      break;
    }
  }

  const durationMs = Math.round((performance.now() - startTime) * 100) / 100;

  return { ...result, _meta: { durationMs } };
}

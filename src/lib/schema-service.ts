import { prisma } from "./db";
import { validateRow, checkLinks } from "./auto-api-engine";
import { check, field, identifier, putResource, resources } from "./service";
import { projectStore } from "./project-database";

type Input = Record<string, unknown>;
export async function publishNative(projectId: string, input: Input) {
  const table = identifier(input.name);
  const description = await projectStore<{ columns: string[]; pk: string[] }>(projectId, {
    action: "inspect",
    table,
  }).catch(() => null);
  check(description, "Select an existing PostgreSQL table");
  if (input.action === "inspect") return description;
  const columns = input.columns,
    methods = input.methods;
  check(
    Array.isArray(columns) && columns.length && columns.every((c) => description.columns.includes(identifier(c))),
    "Select valid fields",
  );
  check(
    Array.isArray(methods) && methods.length && methods.every((m) => ["GET", "POST", "PATCH", "DELETE"].includes(m)),
  );
  if (methods.includes("PATCH") || methods.includes("DELETE"))
    check(
      description.pk.length === 1 && columns.includes(description.pk[0]),
      "Include a single primary key for updates and deletes",
    );
  return putResource(projectId, "native", table, { columns, methods, publicRead: input.publicRead === true });
}
export async function alterCatalog(projectId: string, actorId: string, input: Input) {
  const name = identifier(input.table);
  return prisma.$transaction(
    async (tx) => {
      const table = await tx.tableSchema.findUniqueOrThrow({
        where: { projectId_name: { projectId, name } },
        include: { columns: true },
      });
      const tableId = table.id;
      if (input.action === "visibility") {
        await tx.tableSchema.update({
          where: { id: tableId },
          data: {
            publicRead: input.publicRead === true,
            displayName: input.displayName ? field(input.displayName) : undefined,
          },
        });
      } else {
        const colName = identifier(input.name);
        check(!["id", "createdat", "updatedat"].includes(colName.toLowerCase()) && colName === colName.toLowerCase());
        const current = table.columns.find((c) => c.name === colName);
        const type = field(input.type);
        check(["string", "datetime", "boolean", "number", "json"].includes(type));
        const reference = input.reference ? identifier(input.reference) : null;
        if (reference)
          check(
            type === "string" &&
              (await tx.tableSchema.findUnique({ where: { projectId_name: { projectId, name: reference } } })),
            "Reference a table in this project",
          );
        const column = {
          tableId,
          name: colName,
          type,
          reference,
          displayName: input.displayName ? field(input.displayName) : colName,
          isRequired: input.required === true,
          isUnique: input.unique === true,
          defaultValue: input.defaultValue ? field(input.defaultValue, 2000) : null,
        };
        if (column.defaultValue) validateRow([column], {});
        check(current || table.columns.length < 100);
        const columns = [...table.columns.filter((c) => c.name !== colName), column];
        const seen = new Set<string>();
        const rows = await tx.recordRow.findMany({ where: { tableId } });
        for (const row of rows) {
          const values = validateRow(columns, JSON.parse(row.data));
          await checkLinks(tx, projectId, [column], values);
          if (column.isUnique && values[colName] != null) {
            const key = JSON.stringify(values[colName]);
            check(!seen.has(key), "Duplicate values", 409);
            seen.add(key);
          }
          const data = JSON.stringify(values);
          if (data !== row.data) await tx.recordRow.update({ where: { id: row.id }, data: { data } });
        }
        await tx.columnSchema.upsert({
          where: { tableId_name: { tableId, name: colName } },
          create: column,
          update: column,
        });
      }
      const updated = await tx.tableSchema.findUniqueOrThrow({ where: { id: tableId }, include: { columns: true } });
      await tx.auditLog.create({
        data: {
          projectId,
          actorId,
          action: "SCHEMA_UPDATE",
          target: name,
          details: JSON.stringify({ before: table, after: updated }),
        },
      });
      return updated;
    },
    { timeout: 30000 },
  );
}
export async function schemaHistory(projectId: string) {
  const [history, native] = await Promise.all([
    prisma.auditLog.findMany({
      where: { projectId, action: { in: ["SCHEMA_UPDATE", "TABLE_CREATE", "NATIVE_SQL", "NATIVE_PUBLISH"] } },
      orderBy: { createdAt: "desc" },
      take: 40,
      select: { id: true, createdAt: true, action: true, target: true, actorId: true, details: true },
    }),
    resources(projectId, "native"),
  ]);
  return { history, native };
}

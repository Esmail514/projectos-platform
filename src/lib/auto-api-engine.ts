import { Prisma, type ColumnSchema, type RecordRow } from "@prisma/client";
import { prisma } from "./db";
import { tableForProject } from "./catalog-cache";
import type { User } from "@/types";

export interface QueryOptions {
  limit?: number;
  offset?: number;
  q?: string;
  sort?: string;
  dir?: string;
  filter?: string;
  value?: string;
}
export class AutoApiError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}
type Field = Pick<ColumnSchema, "name" | "type" | "isRequired" | "isUnique" | "defaultValue" | "reference">;
type Values = Record<string, unknown>;
const decode = (r: RecordRow) => ({ ...JSON.parse(r.data), id: r.id, createdAt: r.createdAt, updatedAt: r.updatedAt });
export function validateRow(columns: Field[], input: Values) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new AutoApiError("Expected an object");
  const data: Values = Object.create(null);
  for (const key of Object.keys(input))
    if (!columns.some((c) => c.name === key)) throw new AutoApiError("Unknown field: " + key);
  for (const c of columns) {
    let v = Object.hasOwn(input, c.name) ? input[c.name] : undefined;
    if (v === undefined && c.defaultValue != null) {
      try {
        v = ["string", "datetime"].includes(c.type) ? c.defaultValue : JSON.parse(c.defaultValue);
      } catch {
        throw new AutoApiError("Invalid default: " + c.name);
      }
    }
    if (v == null) {
      if (c.isRequired) throw new AutoApiError("Required: " + c.name);
      if (v === null) data[c.name] = null;
      continue;
    }
    if (c.type === "datetime") {
      if (
        typeof v !== "string" ||
        !/^\d{4}-\d\d-\d\d(T.*)?$/.test(v) ||
        !Number.isFinite(Date.parse(v)) ||
        !Number.isFinite(Date.parse(v.slice(0, 10))) ||
        new Date(v.slice(0, 10)).toISOString().slice(0, 10) !== v.slice(0, 10)
      )
        throw new AutoApiError("Invalid date: " + c.name);
      v = new Date(v).toISOString();
    } else if (
      c.type !== "json" &&
      (typeof v !== c.type ||
        (typeof v === "number" && !Number.isFinite(v)) ||
        (typeof v === "string" && c.isRequired && !v.trim()))
    )
      throw new AutoApiError(c.name + " must be " + c.type);
    data[c.name] = v;
  }
  if (Buffer.byteLength(JSON.stringify(data)) > 256 * 1024) throw new AutoApiError("Record too large", 413);
  return data;
}
export async function checkLinks(tx: Prisma.TransactionClient, projectId: string, columns: Field[], data: Values) {
  for (const col of columns)
    if (col.reference && data[col.name] != null) {
      const id = data[col.name];
      if (
        typeof id !== "string" ||
        !(await tx.recordRow.findFirst({
          where: { id, table: { projectId, name: col.reference } },
          select: { id: true },
        }))
      )
        throw new AutoApiError("Invalid reference: " + col.name);
    }
}
export async function saveRows(
  projectId: string,
  tableName: string,
  inputs: Values[],
  actorId: string,
  id?: string,
  version?: string,
  preview = false,
) {
  if (!Array.isArray(inputs) || !inputs.length || inputs.length > 1000) throw new AutoApiError("Expected 1–1000 rows");
  return prisma.$transaction(
    async (tx) => {
      const table = await tx.tableSchema.findUnique({
        where: { projectId_name: { projectId, name: tableName } },
        include: { columns: true },
      });
      if (!table) throw new AutoApiError("Table not found", 404);
      const old = id ? await tx.recordRow.findUnique({ where: { id, tableId: table.id } }) : null;
      if (id && !old) throw new AutoApiError("Record not found", 404);
      if (version && old && old.updatedAt.toISOString() !== version.replaceAll('"', ""))
        throw new AutoApiError("Version conflict", 409);
      const unique = table.columns.filter((c) => c.isUnique);
      const seen = new Set<string>();
      function check(values: Values) {
        for (const c of unique)
          if (values[c.name] != null) {
            const key = JSON.stringify([c.name, values[c.name]]);
            if (seen.has(key)) throw new AutoApiError("Duplicate: " + c.name, 409);
            seen.add(key);
          }
      }
      if (unique.length)
        for (const row of await tx.recordRow.findMany({
          where: { tableId: table.id, ...(id ? { id: { not: id } } : {}) },
          select: { data: true },
        }))
          check(JSON.parse(row.data));
      const rows = [];
      for (const [index, input] of inputs.entries()) {
        try {
          const values = validateRow(table.columns, old ? { ...JSON.parse(old.data), ...input } : input);
          check(values);
          await checkLinks(tx, projectId, table.columns, values);
          if (preview) {
            rows.push(values);
            continue;
          }
          const data = JSON.stringify(values);
          const r = old
            ? await tx.recordRow.update({
                where: { id: old.id, updatedAt: old.updatedAt },
                data: { data, updatedAt: new Date(Math.max(Date.now(), old.updatedAt.getTime() + 1)) },
              })
            : await tx.recordRow.create({ data: { tableId: table.id, data } });
          rows.push(decode(r));
        } catch (e) {
          if (e instanceof AutoApiError) throw new AutoApiError("Row " + (index + 1) + " · " + e.message, e.status);
          throw e;
        }
      }
      if (!preview)
        await tx.auditLog.create({
          data: {
            actorId,
            projectId,
            action: id ? "RECORD_UPDATE" : inputs.length === 1 ? "RECORD_CREATE" : "RECORD_IMPORT",
            target: tableName + ":" + (rows.length === 1 ? rows[0].id : rows.length),
          },
        });
      return rows;
    },
    { timeout: 30000 },
  );
}
export async function executeAutoAPI(
  projectId: string,
  tableName: string,
  action: "LIST" | "GET" | "CREATE" | "UPDATE" | "DELETE",
  options: {
    user?: User;
    actorId?: string;
    recordId?: string;
    version?: string;
    payload?: Values;
    queryOptions?: QueryOptions;
  } = {},
) {
  const start = performance.now();
  const { recordId: id, user, actorId = user?.id } = options;
  const table = await tableForProject(projectId, tableName);
  if (
    !table ||
    (user && user.keyType === "publishable" && !table.publicRead) ||
    (user?.allowedTables && !user.allowedTables.includes(tableName))
  )
    throw new AutoApiError("Table not found", 404);
  const meta = () => ({ _meta: { durationMs: Math.round((performance.now() - start) * 100) / 100 } });
  if (action === "LIST") {
    const {
      limit = 50,
      offset = 0,
      q = "",
      sort = "createdAt",
      dir = "desc",
      filter,
      value,
    } = options.queryOptions ?? {};
    const column = (name: string) => {
      const definition = table.columns.find((c) => c.name === name);
      if (!definition) throw new AutoApiError("Unknown field");
      const text = Prisma.sql`("data"::jsonb ->> ${name})`;
      if (definition.type === "number") return Prisma.sql`NULLIF(${text}, '')::double precision`;
      if (definition.type === "boolean") return Prisma.sql`NULLIF(${text}, '')::boolean`;
      return text;
    };
    const order =
      sort === "createdAt"
        ? Prisma.sql`"createdAt"`
        : sort === "updatedAt"
          ? Prisma.sql`"updatedAt"`
          : sort === "id"
            ? Prisma.sql`"id"`
            : column(sort);
    const direction = dir === "asc" ? Prisma.sql`ASC` : Prisma.sql`DESC`;
    const filterColumn = filter ? table.columns.find((c) => c.name === filter) : null;
    if (filter && !filterColumn) throw new AutoApiError("Unknown field");
    let filterValue: unknown = value ?? "";
    if (filterColumn?.type === "number") {
      const parsed = Number(value);
      if (!Number.isFinite(parsed)) throw new AutoApiError("Invalid filter value");
      filterValue = parsed;
    } else if (filterColumn?.type === "boolean") {
      if (!["true", "false"].includes(String(value))) throw new AutoApiError("Invalid filter value");
      filterValue = String(value) === "true";
    }
    const where = Prisma.sql`"tableId"=${table.id} ${q ? Prisma.sql`AND ("data" ILIKE ${"%" + q + "%"} OR "id"=${q})` : Prisma.empty} ${filterColumn ? Prisma.sql`AND ${column(filterColumn.name)}=${filterValue}` : Prisma.empty}`;
    const [rows, counts] = await Promise.all([
      prisma.$queryRaw<
        RecordRow[]
      >`SELECT * FROM "RecordRow" WHERE ${where} ORDER BY ${order} ${direction},"id" DESC LIMIT ${limit} OFFSET ${offset}`,
      prisma.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM "RecordRow" WHERE ${where}`,
    ]);
    return { table: tableName, total: Number(counts[0].n), data: rows.map(decode), ...meta() };
  }
  if (action !== "CREATE" && !id) throw new AutoApiError("Record ID required");
  if (action === "GET") {
    const row = await prisma.recordRow.findUnique({ where: { id, tableId: table.id } });
    if (!row) throw new AutoApiError("Record not found", 404);
    return { ...decode(row), ...meta() };
  }
  if (!actorId) throw new AutoApiError("Actor required", 403);
  if (action === "DELETE") {
    await prisma.$transaction(async (tx) => {
      const refs = await tx.columnSchema.findMany({ where: { reference: tableName, table: { projectId } } });
      for (const ref of refs) {
        const linked = await tx.$queryRaw<
          unknown[]
        >`SELECT "id" FROM "RecordRow" WHERE "tableId"=${ref.tableId} AND ("data"::jsonb ->> ${ref.name})=${id} LIMIT 1`;
        if (linked.length) throw new AutoApiError("Referenced by " + ref.name, 409);
      }
      if (!(await tx.recordRow.deleteMany({ where: { id, tableId: table.id } })).count)
        throw new AutoApiError("Record not found", 404);
      await tx.auditLog.create({ data: { actorId, projectId, action: "RECORD_DELETE", target: tableName + ":" + id } });
    });
    return { id, ...meta() };
  }
  const [row] = await saveRows(
    projectId,
    tableName,
    [options.payload ?? {}],
    actorId,
    action === "UPDATE" ? id : undefined,
    options.version,
  );
  return { ...row, ...meta() };
}

import type { ColumnSchema } from "@/types";

const types: Record<string, ColumnSchema["type"]> = {
  text: "string", varchar: "string",
  smallint: "number", int: "number", integer: "number", bigint: "number",
  real: "number", numeric: "number", decimal: "number", float: "number",
  bool: "boolean", boolean: "boolean",
  date: "datetime", datetime: "datetime", timestamp: "datetime", timestamptz: "datetime",
  json: "json", jsonb: "json",
};

export class CreateTableSqlError extends Error {}

export function parseCreateTableSql(sql: unknown) {
  if (typeof sql !== "string" || sql.length > 12_000) {
    throw new CreateTableSqlError("Enter a CREATE TABLE statement of at most 12,000 characters.");
  }

  const statement = /^\s*CREATE\s+TABLE\s+([a-z_][a-z0-9_]{0,62})\s*\(([\s\S]+)\)\s*;?\s*$/i.exec(sql);
  if (!statement) throw new CreateTableSqlError("Enter one CREATE TABLE statement with an unquoted table name.");

  const [, name, definitions] = statement;
  const columns = definitions.split(",").map((definition) => {
    const column = /^\s*([a-z_][a-z0-9_]{0,62})\s+([a-z]+)(?:\s+(NOT\s+NULL))?\s*$/i.exec(definition);
    if (!column) throw new CreateTableSqlError("Use column_name TYPE with optional NOT NULL for each column.");

    const columnName = column[1].toLowerCase();
    const sqlType = column[2].toLowerCase();
    if (!Object.hasOwn(types, sqlType)) throw new CreateTableSqlError("Unsupported column data type.");
    if (["id", "createdat", "updatedat"].includes(columnName)) {
      throw new CreateTableSqlError("ProjectOS adds id, createdAt and updatedAt automatically.");
    }

    return { name: columnName, type: types[sqlType], isRequired: Boolean(column[3]) };
  });
  return { name: name.toLowerCase(), columns };
}

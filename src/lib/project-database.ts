import { createHash } from "node:crypto";
import { Pool, type PoolClient } from "pg";
import { bumpCacheVersion, cacheKey, cacheRemember, cacheVersion, schemaCacheVersion } from "./cache";
import { TooManyConcurrentError, withConcurrencyLimit } from "./security";

export type NativeTableColumn = {
  name: string;
  type: string;
  nullable: boolean;
  hasDefault: boolean;
  isPrimary: boolean;
};

export type NativeTableInfo = {
  name: string;
  columns: NativeTableColumn[];
  pk: string[];
  rowCount: number;
};

type DatabaseAction =
  | { action: "sql"; sql: string }
  | { action: "image-list" }
  | { action: "image-create"; id: string; name: string; mime: string; content: string }
  | { action: "image-read"; id: string };

type StoreInput = Record<string, unknown> & { action?: unknown };

export class ProjectDatabaseError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

const MAX_STATEMENTS = 15;
const MAX_ROWS = 100;
const STATEMENT_TIMEOUT_MS = 5000;
const MAX_CONCURRENT_PER_PROJECT = 3;
const MAX_CONCURRENT_GLOBAL = 8;
const IMAGE_TABLE = "__projectos_images";

declare global {
  var projectosDataPool: { url: string; pool: Pool } | undefined;
}

function dataDatabaseUrl() {
  const url = process.env.PROJECTOS_DATA_DATABASE_URL || process.env.DATABASE_URL;
  if (!url) throw new ProjectDatabaseError("Project database is not configured.", 503);
  if (/^(file|sqlite):/i.test(url)) {
    throw new ProjectDatabaseError("Project databases require PostgreSQL. Set DATABASE_URL to a postgresql:// URL.", 503);
  }
  return url;
}

function dataPool() {
  const url = dataDatabaseUrl();
  if (globalThis.projectosDataPool?.url !== url) {
    globalThis.projectosDataPool = {
      url,
      pool: new Pool({
        connectionString: url,
        max: 12,
        connectionTimeoutMillis: 5000,
        idleTimeoutMillis: 30000,
        statement_timeout: 10000,
        query_timeout: 12000,
        application_name: "projectos-project-database",
      }),
    };
  }
  return globalThis.projectosDataPool.pool;
}

export function projectSchemaNames(projectId: string) {
  const token = createHash("sha256").update(projectId).digest("hex").slice(0, 24);
  return { schema: `p_${token}`, role: `r_${token}` };
}

function quoteIdent(value: string) {
  return '"' + value.replaceAll('"', '""') + '"';
}

function identifier(value: unknown) {
  if (typeof value !== "string" || !/^[A-Za-z_][A-Za-z0-9_]{0,62}$/.test(value))
    throw new ProjectDatabaseError("Invalid table or column name.");
  return value;
}

function tableIdentifier(value: unknown) {
  const name = identifier(value);
  if (name.toLowerCase().startsWith("__projectos_")) throw new ProjectDatabaseError("Table is reserved.");
  return name;
}

function serializeValue(value: unknown) {
  if (value === null || value === undefined) return null;
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return `[BLOB · ${value.byteLength} bytes]`;
  if (typeof value === "bigint") return value.toString();
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object") {
    try {
      const text = JSON.stringify(value);
      return text.length > 2000 ? text.slice(0, 2000) + "…" : text;
    } catch {
      return String(value);
    }
  }
  if (typeof value === "string" && value.length > 2000) return value.slice(0, 2000) + "…";
  return value;
}

function splitStatements(sql: string) {
  const statements: string[] = [];
  const n = sql.length;
  let i = 0;

  const skipTrivia = (start: number) => {
    let pos = start;
    while (pos < n) {
      const ch = sql[pos];
      if (/\s/.test(ch) || ch === ";") pos++;
      else if (sql.startsWith("--", pos)) {
        const newline = sql.indexOf("\n", pos + 2);
        pos = newline === -1 ? n : newline + 1;
      } else if (sql.startsWith("/*", pos)) {
        let depth = 1;
        pos += 2;
        while (pos < n && depth > 0) {
          if (sql.startsWith("/*", pos)) {
            depth++;
            pos += 2;
          } else if (sql.startsWith("*/", pos)) {
            depth--;
            pos += 2;
          } else pos++;
        }
      } else break;
    }
    return pos;
  };

  i = skipTrivia(0);
  while (i < n) {
    const start = i;
    let foundEnd = false;
    while (i < n) {
      const ch = sql[i];
      if (ch === "'" || ch === '"') {
        const quote = ch;
        i++;
        while (i < n) {
          if (sql[i] === quote) {
            if (sql[i + 1] === quote) i += 2;
            else {
              i++;
              break;
            }
          } else i++;
        }
      } else if (ch === "$") {
        const tag = /^\$[A-Za-z_][A-Za-z0-9_]*\$|^\$\$/.exec(sql.slice(i))?.[0];
        if (tag) {
          const end = sql.indexOf(tag, i + tag.length);
          i = end === -1 ? n : end + tag.length;
        } else i++;
      } else if (sql.startsWith("--", i)) {
        const newline = sql.indexOf("\n", i + 2);
        i = newline === -1 ? n : newline + 1;
      } else if (sql.startsWith("/*", i)) {
        let depth = 1;
        i += 2;
        while (i < n && depth > 0) {
          if (sql.startsWith("/*", i)) {
            depth++;
            i += 2;
          } else if (sql.startsWith("*/", i)) {
            depth--;
            i += 2;
          } else i++;
        }
      } else if (ch === ";") {
        statements.push(sql.slice(start, i + 1).trim());
        i = skipTrivia(i + 1);
        foundEnd = true;
        break;
      } else i++;
    }
    if (!foundEnd) {
      const tail = sql.slice(start).trim();
      if (tail) statements.push(tail);
      break;
    }
  }
  return statements.filter(Boolean);
}

function stripLeadingTrivia(statement: string) {
  let i = 0;
  const n = statement.length;
  while (i < n) {
    if (/\s/.test(statement[i])) i++;
    else if (statement.startsWith("--", i)) {
      const newline = statement.indexOf("\n", i + 2);
      i = newline === -1 ? n : newline + 1;
    } else if (statement.startsWith("/*", i)) {
      const end = statement.indexOf("*/", i + 2);
      i = end === -1 ? n : end + 2;
    } else break;
  }
  return statement.slice(i);
}

function leadingWords(statement: string) {
  return (
    stripLeadingTrivia(statement)
      .match(/^[A-Za-z]+(?:\s+[A-Za-z]+)?/)?.[0]
      ?.toUpperCase()
      .split(/\s+/) ?? []
  );
}

function statementSummary(statement: string) {
  const cleaned = stripLeadingTrivia(statement)
    .replace(/\s+/g, " ")
    .replace(/;$/, "")
    .trim();
  const head = cleaned.split("(")[0].trim();
  return head.length > 72 ? head.slice(0, 72) + "…" : head;
}

const forbiddenFirst = new Set([
  "BEGIN",
  "START",
  "COMMIT",
  "END",
  "ROLLBACK",
  "ABORT",
  "SAVEPOINT",
  "RELEASE",
  "SET",
  "RESET",
  "COPY",
  "VACUUM",
  "ANALYZE",
  "REINDEX",
  "CLUSTER",
  "CHECKPOINT",
  "DISCARD",
  "LISTEN",
  "NOTIFY",
  "UNLISTEN",
  "LOAD",
  "GRANT",
  "REVOKE",
  "DO",
  "CALL",
  "EXECUTE",
  "PREPARE",
  "DEALLOCATE",
  "LOCK",
  "SECURITY",
]);
const forbiddenSecond: Record<string, Set<string>> = {
  CREATE: new Set([
    "ROLE",
    "USER",
    "DATABASE",
    "TABLESPACE",
    "EXTENSION",
    "SCHEMA",
    "PUBLICATION",
    "SUBSCRIPTION",
    "FUNCTION",
    "PROCEDURE",
    "TRIGGER",
    "EVENT",
    "SERVER",
    "FOREIGN",
  ]),
  ALTER: new Set(["ROLE", "USER", "DATABASE", "SYSTEM", "TABLESPACE", "FUNCTION", "PROCEDURE", "SERVER", "FOREIGN"]),
  DROP: new Set([
    "ROLE",
    "USER",
    "DATABASE",
    "TABLESPACE",
    "EXTENSION",
    "SCHEMA",
    "OWNED",
    "PUBLICATION",
    "SUBSCRIPTION",
    "FUNCTION",
    "PROCEDURE",
    "TRIGGER",
    "EVENT",
    "SERVER",
    "FOREIGN",
  ]),
};

function stripLiteralsAndComments(sql: string) {
  return sql
    .replace(/--[^\n]*/g, " ")
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/\$([A-Za-z_][A-Za-z0-9_]*)?\$[\s\S]*?\$\1?\$/g, " '' ")
    .replace(/'(?:''|[^'])*'/g, " '' ");
}

const DANGEROUS_SQL_RE =
  /\b(pg_sleep|pg_sleep_for|pg_sleep_until|pg_read_file|pg_read_binary_file|pg_ls_dir|pg_stat_file|pg_execute_server_program|lo_import|lo_export|lo_create|lo_unlink|dblink|dblink_exec|dblink_connect|set_config|pg_terminate_backend|pg_cancel_backend|pg_reload_conf|pg_rotate_logfile|pg_advisory_lock|pg_advisory_xact_lock|query_to_xml|table_to_xml|schema_to_xml|database_to_xml|pg_shadow|pg_authid|pg_stat_activity)\b/i;

export function assertAllowed(statement: string) {
  const [first, second] = leadingWords(statement);
  if (forbiddenFirst.has(first) || (second && forbiddenSecond[first]?.has(second)))
    throw new ProjectDatabaseError(
      second
        ? `${first} ${second} is not available in the project SQL editor. Each run is committed atomically.`
        : `${first} is not available in the project SQL editor. Each run is committed atomically.`,
      403,
    );
  const scrubbed = stripLiteralsAndComments(statement);
  const match = DANGEROUS_SQL_RE.exec(scrubbed);
  if (match) {
    throw new ProjectDatabaseError(
      `Function or system object "${match[1]}" is blocked for database security.`,
      403,
    );
  }
  const largeSeries = /generate_series\s*\([^,]+,\s*(\d{6,})/i.exec(scrubbed);
  if (largeSeries && Number(largeSeries[1]) >= 100_000) {
    throw new ProjectDatabaseError("generate_series exceeds the maximum allowed range (100,000).", 400);
  }
}

function pgError(error: unknown): ProjectDatabaseError {
  if (error instanceof ProjectDatabaseError) return error;
  if (error instanceof TooManyConcurrentError) return new ProjectDatabaseError(error.message, 429);
  const code = (error as { code?: string })?.code;
  if (code === "57014") return new ProjectDatabaseError("Database execution timed out.", 504);
  if (code === "53100") return new ProjectDatabaseError("Query exceeded temporary disk limit.", 400);
  if (code === "53200") return new ProjectDatabaseError("Query exceeded memory limit.", 400);
  if (code === "53300") return new ProjectDatabaseError("Database is busy. Try again shortly.", 503);
  if (code === "42501") return new ProjectDatabaseError("Permission denied.", 403);
  if (code === "23505") return new ProjectDatabaseError("A unique value already exists.", 409);
  if (code === "23503") return new ProjectDatabaseError("A referenced record does not exist.", 409);
  if (code === "42P01") return new ProjectDatabaseError("Table not found.", 400);
  if (code === "42703") return new ProjectDatabaseError("Column not found.", 400);
  if (code === "42P07") return new ProjectDatabaseError("Table already exists.", 409);
  if (code === "42701") return new ProjectDatabaseError("Column already exists.", 409);
  if (code === "42601") return new ProjectDatabaseError("Invalid SQL syntax.", 400);
  if (code === "22P02") return new ProjectDatabaseError("Invalid value type.", 400);
  if (code === "23502") return new ProjectDatabaseError("A required value is missing.", 400);
  if (code === "23514") return new ProjectDatabaseError("A value violates a check constraint.", 400);
  if (code === "40001" || code === "40P01")
    return new ProjectDatabaseError("Conflicting update. Try again.", 409);
  return new ProjectDatabaseError("Database operation failed.", 400);
}

const initialized = new Map<string, Promise<void>>();

async function initializeProject(projectId: string) {
  const { schema, role } = projectSchemaNames(projectId);
  const client = await dataPool().connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [projectId]);
    const {
      rows: [{ current_user: appRole }],
    } = await client.query<{ current_user: string }>("SELECT current_user");
    await client.query(`CREATE SCHEMA IF NOT EXISTS ${quoteIdent(schema)} AUTHORIZATION ${quoteIdent(appRole)}`);
    const existingRole = await client.query("SELECT 1 FROM pg_roles WHERE rolname=$1", [role]);
    if (!existingRole.rowCount) await client.query(`CREATE ROLE ${quoteIdent(role)} NOLOGIN`);
    await client.query(`GRANT ${quoteIdent(role)} TO ${quoteIdent(appRole)}`);
    await client.query(`REVOKE ALL ON SCHEMA ${quoteIdent(schema)} FROM PUBLIC`);
    await client.query(`GRANT USAGE, CREATE ON SCHEMA ${quoteIdent(schema)} TO ${quoteIdent(role)}`);
    await client.query(
      `CREATE TABLE IF NOT EXISTS ${quoteIdent(schema)}.${quoteIdent(IMAGE_TABLE)} (
         id TEXT PRIMARY KEY,
         name TEXT NOT NULL,
         mime TEXT NOT NULL,
         content BYTEA NOT NULL,
         "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now()
       )`,
    );
    await client.query(`ALTER TABLE ${quoteIdent(schema)}.${quoteIdent(IMAGE_TABLE)} OWNER TO ${quoteIdent(appRole)}`);
    await client.query(`REVOKE ALL ON TABLE ${quoteIdent(schema)}.${quoteIdent(IMAGE_TABLE)} FROM PUBLIC`);
    await client.query(`REVOKE ALL ON TABLE ${quoteIdent(schema)}.${quoteIdent(IMAGE_TABLE)} FROM ${quoteIdent(role)}`);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw pgError(error);
  } finally {
    client.release();
  }
}

export function ensureProjectDatabase(projectId: string) {
  let pending = initialized.get(projectId);
  if (!pending) {
    pending = initializeProject(projectId).catch((error) => {
      initialized.delete(projectId);
      throw error;
    });
    initialized.set(projectId, pending);
  }
  return pending;
}

async function withProjectRole<T>(projectId: string, work: (client: PoolClient) => Promise<T>) {
  await ensureProjectDatabase(projectId);
  const { schema, role } = projectSchemaNames(projectId);
  return withConcurrencyLimit("pg:global", MAX_CONCURRENT_GLOBAL, () =>
    withConcurrencyLimit(`pg:${projectId}`, MAX_CONCURRENT_PER_PROJECT, async () => {
      const client = await dataPool().connect();
      try {
        // One round trip with strict resource caps. SET LOCAL reverts automatically
        // when the transaction ends before returning the client to the pool.
        await client.query(
          [
            "BEGIN",
            `SET LOCAL ROLE ${quoteIdent(role)}`,
            `SET LOCAL search_path TO ${quoteIdent(schema)}`,
            "SET LOCAL statement_timeout = " + STATEMENT_TIMEOUT_MS,
            "SET LOCAL lock_timeout = 1500",
            "SET LOCAL idle_in_transaction_session_timeout = 10000",
            "SET LOCAL work_mem = '8MB'",
          ].join("; "),
        );
        const result = await work(client);
        await client.query("COMMIT");
        return result;
      } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw pgError(error);
      } finally {
        client.release();
      }
    }),
  ).catch((error) => {
    throw pgError(error);
  });
}

async function assertProjectRole(client: PoolClient, role: string) {
  const { rows } = await client.query<{ current_user: string }>("SELECT current_user");
  if (rows[0]?.current_user !== role)
    throw new ProjectDatabaseError("Changing the database role is not allowed in the project SQL editor.", 403);
}

async function executeBatch(client: PoolClient, sql: string, role: string) {
  const statements = splitStatements(sql);
  if (!statements.length) throw new ProjectDatabaseError("Enter an SQL query.");
  if (statements.length > MAX_STATEMENTS)
    throw new ProjectDatabaseError(`At most ${MAX_STATEMENTS} statements are supported in a batch.`);
  const results: unknown[] = [];
  for (const statement of statements) {
    assertAllowed(statement);
    const result = await client.query({ text: statement, rowMode: "array" });
    await assertProjectRole(client, role);
    if (!result.fields?.length) {
      const command = (result.command || leadingWords(statement)[0] || "OK").toUpperCase();
      results.push({
        changes: Math.max(0, result.rowCount ?? 0),
        command,
        statement: statementSummary(statement),
      });
      continue;
    }
    const columns = result.fields.map((field) => field.name);
    const truncated = result.rows.length > MAX_ROWS;
    results.push({
      columns,
      rows: result.rows.slice(0, MAX_ROWS).map((row) => (row as unknown[]).map(serializeValue)),
      truncated,
    });
  }
  return { results };
}

async function imageList(projectId: string, limit = 100, offset = 0) {
  await ensureProjectDatabase(projectId);
  const { schema } = projectSchemaNames(projectId);
  const table = `${quoteIdent(schema)}.${quoteIdent(IMAGE_TABLE)}`;
  const [totals, rows] = await Promise.all([
    dataPool().query<{ total: number; bytes: string }>(
      `SELECT count(*)::int AS total, COALESCE(sum(octet_length(content)),0)::bigint AS bytes FROM ${table}`,
    ),
    dataPool().query(
      `SELECT id, name, mime, octet_length(content) AS size, "createdAt" FROM ${table}
       ORDER BY "createdAt" DESC, id DESC LIMIT $1 OFFSET $2`,
      [limit, offset],
    ),
  ]);
  return {
    total: totals.rows[0]?.total ?? 0,
    bytes: Number(totals.rows[0]?.bytes ?? 0),
    images: rows.rows,
  };
}

async function deleteImage(projectId: string, id: string) {
  await ensureProjectDatabase(projectId);
  const { schema } = projectSchemaNames(projectId);
  const result = await dataPool().query(
    `DELETE FROM ${quoteIdent(schema)}.${quoteIdent(IMAGE_TABLE)} WHERE id=$1`,
    [id],
  );
  return Math.max(0, result.rowCount ?? 0);
}

export async function runProjectDatabase<T>(projectId: string, payload: DatabaseAction): Promise<T> {
  if (payload.action === "sql") {
    if (typeof payload.sql !== "string" || !payload.sql.trim() || payload.sql.length > 12_000)
      throw new ProjectDatabaseError("Enter an SQL query of up to 12,000 characters.");
    const changesSchema = splitStatements(payload.sql).some((statement) => {
      const [first] = leadingWords(statement);
      return first === "CREATE" || first === "ALTER" || first === "DROP";
    });
    const result = await withProjectRole(projectId, (client) =>
      executeBatch(client, payload.sql, projectSchemaNames(projectId).role),
    );
    if (changesSchema) await bumpCacheVersion(schemaCacheVersion(projectId));
    return result as T;
  }
  if (payload.action === "image-list") {
    const { images } = await imageList(projectId);
    return { images } as T;
  }
  await ensureProjectDatabase(projectId);
  const { schema } = projectSchemaNames(projectId);
  const table = `${quoteIdent(schema)}.${quoteIdent(IMAGE_TABLE)}`;
  if (payload.action === "image-create") {
    await dataPool().query(
      `INSERT INTO ${table} (id, name, mime, content) VALUES ($1,$2,$3,$4)`,
      [payload.id, payload.name, payload.mime, Buffer.from(payload.content, "base64")],
    );
    return { id: payload.id } as T;
  }
  if (payload.action === "image-read") {
    const { rows } = await dataPool().query<{ mime: string; content: string }>(
      `SELECT mime, encode(content,'base64') AS content FROM ${table} WHERE id=$1`,
      [payload.id],
    );
    return { image: rows[0] ?? null } as T;
  }
  throw new ProjectDatabaseError("Unsupported database operation.");
}

async function describeTable(client: PoolClient, schema: string, table: string) {
  const { rows: columns } = await client.query<{ name: string; type: string }>(
    `SELECT a.attname AS name, format_type(a.atttypid, a.atttypmod) AS type
     FROM pg_attribute a
     JOIN pg_class c ON c.oid=a.attrelid
     JOIN pg_namespace n ON n.oid=c.relnamespace
     WHERE n.nspname=$1 AND c.relname=$2 AND a.attnum>0 AND NOT a.attisdropped
       AND c.relkind IN ('r','p')
     ORDER BY a.attnum`,
    [schema, table],
  );
  const { rows: primary } = await client.query<{ name: string }>(
    `SELECT a.attname AS name
     FROM pg_index i
     JOIN pg_attribute a ON a.attrelid=i.indrelid AND a.attnum=ANY(i.indkey)
     JOIN pg_class c ON c.oid=i.indrelid
     JOIN pg_namespace n ON n.oid=c.relnamespace
     WHERE n.nspname=$1 AND c.relname=$2 AND i.indisprimary
     ORDER BY array_position(i.indkey::smallint[], a.attnum::smallint)`,
    [schema, table],
  );
  if (!columns.length) return null;
  return {
    columns: columns.filter((column) => !column.type.includes("bytea")).map((column) => column.name),
    pk: primary.map((column) => column.name),
  };
}

function preparedValue(value: unknown) {
  if (value === undefined) return null;
  if (value === null || typeof value !== "object") return value;
  if (value instanceof Date || Buffer.isBuffer(value)) return value;
  return JSON.stringify(value);
}

export async function projectStore<T>(projectId: string, input: StoreInput): Promise<T> {
  const action = input.action;
  if (action === "images") {
    const limit = Number(input.limit ?? 100);
    const offset = Number(input.offset ?? 0);
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100 || !Number.isSafeInteger(offset) || offset < 0)
      throw new ProjectDatabaseError("Invalid image page.");
    return (await imageList(projectId, limit, offset)) as T;
  }
  if (action === "delete-image") {
    if (typeof input.id !== "string" || !input.id) throw new ProjectDatabaseError("Invalid image.");
    return (await deleteImage(projectId, input.id)) as T;
  }

  const table = tableIdentifier(input.table);
  const schema = projectSchemaNames(projectId).schema;
  const descriptionKey = cacheKey(
    "describe",
    await cacheVersion(schemaCacheVersion(projectId)),
    projectId,
    table,
  );
  const description = await cacheRemember(descriptionKey, 60_000, () =>
    withProjectRole(projectId, (client) => describeTable(client, schema, table)),
  );
  if (!description) throw new ProjectDatabaseError("Table not found.", 404);
  if (action === "inspect") return description as T;

  const result = await withProjectRole(projectId, async (client) => {
    const columns = Array.isArray(input.columns)
      ? input.columns.map((column) => identifier(column))
      : description.columns;
    if (!columns.length || columns.length > 100 || !columns.every((column) => description.columns.includes(column)))
      throw new ProjectDatabaseError("Select valid fields.");
    const target = `${quoteIdent(schema)}.${quoteIdent(table)}`;

    if (action === "GET") {
      const limit = Number(input.limit ?? 50);
      const offset = Number(input.offset ?? 0);
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100 || !Number.isSafeInteger(offset) || offset < 0)
        throw new ProjectDatabaseError("Invalid page.");
      const projection = columns.map(quoteIdent).join(",");
      const orderBy = description.pk.length ? ` ORDER BY ${description.pk.map(quoteIdent).join(",")} ASC` : "";
      const rows = await client.query(`SELECT ${projection} FROM ${target}${orderBy} LIMIT $1 OFFSET $2`, [
        limit,
        offset,
      ]);
      const count = await client.query<{ total: number }>(`SELECT count(*)::int AS total FROM ${target}`);
      return { data: rows.rows, total: count.rows[0]?.total ?? 0 } as T;
    }

    const values = input.values;
    if (!values || typeof values !== "object" || Array.isArray(values))
      throw new ProjectDatabaseError("Expected an object of values.");
    const entries = Object.entries(values);
    if (!entries.every(([key]) => columns.includes(key))) throw new ProjectDatabaseError("Select valid fields.");

    if (action === "POST") {
      if (!entries.length) {
        const res = await client.query(`INSERT INTO ${target} DEFAULT VALUES`);
        return { changes: Math.max(0, res.rowCount ?? 0) } as T;
      }
      const names = entries.map(([name]) => quoteIdent(name)).join(",");
      const placeholders = entries.map((_, index) => `$${index + 1}`).join(",");
      const res = await client.query(
        `INSERT INTO ${target} (${names}) VALUES (${placeholders})`,
        entries.map(([, value]) => preparedValue(value)),
      );
      return { changes: Math.max(0, res.rowCount ?? 0) } as T;
    }

    const primaryKey = description.pk[0];
    if (action !== "PATCH" && action !== "DELETE") throw new ProjectDatabaseError("Unsupported operation.");
    if (description.pk.length !== 1 || !columns.includes(primaryKey))
      throw new ProjectDatabaseError("Include a single primary key for updates and deletes.");
    if (typeof input.id !== "string" && typeof input.id !== "number")
      throw new ProjectDatabaseError("Record ID required.");
    if (action === "PATCH") {
      if (!entries.length || entries.some(([name]) => name === primaryKey))
        throw new ProjectDatabaseError("Select fields to update.");
      const assignments = entries
        .map(([name], index) => `${quoteIdent(name)}=$${index + 1}`)
        .join(",");
      const res = await client.query(
        `UPDATE ${target} SET ${assignments} WHERE ${quoteIdent(primaryKey)}=$${entries.length + 1}`,
        [...entries.map(([, value]) => preparedValue(value)), input.id],
      );
      return { changes: Math.max(0, res.rowCount ?? 0) } as T;
    }
    const res = await client.query(`DELETE FROM ${target} WHERE ${quoteIdent(primaryKey)}=$1`, [input.id]);
    return { changes: Math.max(0, res.rowCount ?? 0) } as T;
  });
  if (action === "POST" || action === "DELETE") {
    await bumpCacheVersion(schemaCacheVersion(projectId));
  }
  return result;
}

export async function listProjectTables(
  projectId: string,
  allowedTables?: string[] | null,
): Promise<NativeTableInfo[]> {
  const { schema } = projectSchemaNames(projectId);
  const allowedSet = allowedTables?.length ? new Set(allowedTables) : null;
  const scopeKey = allowedSet ? [...allowedSet].sort().join(",") : "*";
  const version = await cacheVersion(schemaCacheVersion(projectId));
  return cacheRemember(cacheKey("native-tables", version, projectId, scopeKey), 5_000, () =>
    withProjectRole(projectId, async (client) => {
      const { rows: tableRows } = await client.query<{ name: string }>(
        `SELECT c.relname AS name
         FROM pg_class c
         JOIN pg_namespace n ON n.oid=c.relnamespace
         WHERE n.nspname=$1 AND c.relkind IN ('r','p') AND NOT c.relispartition AND c.relname<>$2
         ORDER BY c.relname`,
        [schema, IMAGE_TABLE],
      );
      const visibleNames = tableRows
        .map((row) => row.name)
        .filter((name) => !allowedSet || allowedSet.has(name));
      if (!visibleNames.length) return [];

      // Fetch columns + primary-key flags in one query, then row counts in one UNION ALL query (no concurrent client.query).
      const { rows: columnRows } = await client.query<{
        tableName: string;
        name: string;
        type: string;
        nullable: boolean;
        hasDefault: boolean;
        pkPos: number | null;
      }>(
        `SELECT c.relname AS "tableName", a.attname AS name,
                format_type(a.atttypid, a.atttypmod) AS type,
                NOT a.attnotnull AS nullable,
                (a.atthasdef OR a.attidentity <> '') AS "hasDefault",
                array_position(i.indkey::smallint[], a.attnum::smallint) AS "pkPos"
         FROM pg_attribute a
         JOIN pg_class c ON c.oid=a.attrelid
         JOIN pg_namespace n ON n.oid=c.relnamespace
         LEFT JOIN pg_index i ON i.indrelid=c.oid AND i.indisprimary
         WHERE n.nspname=$1 AND c.relname = ANY($2::text[]) AND a.attnum>0 AND NOT a.attisdropped
         ORDER BY c.relname, a.attnum`,
        [schema, visibleNames],
      );

      const countSql = visibleNames
        .map(
          (name, idx) =>
            `SELECT $${idx + 1}::text AS name, count(*)::int AS total FROM ${quoteIdent(schema)}.${quoteIdent(name)}`,
        )
        .join(" UNION ALL ");
      const { rows: countRows } = await client.query<{ name: string; total: number }>(countSql, visibleNames);

      const pkEntries = new Map<string, { name: string; pos: number }[]>();
      const colMap = new Map<string, NativeTableColumn[]>();
      for (const row of columnRows) {
        if (row.pkPos != null) {
          const list = pkEntries.get(row.tableName) ?? [];
          list.push({ name: row.name, pos: row.pkPos });
          pkEntries.set(row.tableName, list);
        }
        if (row.type.includes("bytea")) continue;
        const list = colMap.get(row.tableName) ?? [];
        list.push({
          name: row.name,
          type: row.type,
          nullable: row.nullable,
          hasDefault: row.hasDefault,
          isPrimary: row.pkPos != null,
        });
        colMap.set(row.tableName, list);
      }

      const countMap = new Map(countRows.map((row) => [row.name, row.total]));
      return visibleNames.map((name) => ({
        name,
        columns: colMap.get(name) ?? [],
        pk: (pkEntries.get(name) ?? []).sort((a, b) => a.pos - b.pos).map((p) => p.name),
        rowCount: countMap.get(name) ?? 0,
      }));
    }),
  );
}

export async function describeProjectTable(
  projectId: string,
  tableName: string,
): Promise<NativeTableInfo | null> {
  const table = tableIdentifier(tableName);
  const list = await listProjectTables(projectId, [table]);
  return list[0] ?? null;
}

export async function adoptProjectSchema(projectId: string) {
  await ensureProjectDatabase(projectId);
  const { schema, role } = projectSchemaNames(projectId);
  const client = await dataPool().connect();
  try {
    await client.query("BEGIN");
    const {
      rows: [{ current_user: appRole }],
    } = await client.query<{ current_user: string }>("SELECT current_user");
    const { rows } = await client.query<{ relname: string; relkind: string }>(
      `SELECT c.relname, c.relkind
       FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
       WHERE n.nspname=$1 AND c.relkind IN ('r','p','S','v','m') AND c.relname<>$2
       ORDER BY CASE WHEN c.relkind IN ('r','p') THEN 0 WHEN c.relkind IN ('v','m') THEN 1 ELSE 2 END, c.relname`,
      [schema, IMAGE_TABLE],
    );
    await client.query(`GRANT USAGE, CREATE ON SCHEMA ${quoteIdent(schema)} TO ${quoteIdent(role)}`);
    for (const object of rows) {
      const kind =
        object.relkind === "S"
          ? "SEQUENCE"
          : object.relkind === "v"
            ? "VIEW"
            : object.relkind === "m"
              ? "MATERIALIZED VIEW"
              : "TABLE";
      await client.query(
        `ALTER ${kind} ${quoteIdent(schema)}.${quoteIdent(object.relname)} OWNER TO ${quoteIdent(role)}`,
      );
    }
    await client.query(`ALTER TABLE ${quoteIdent(schema)}.${quoteIdent(IMAGE_TABLE)} OWNER TO ${quoteIdent(appRole)}`);
    await client.query(`REVOKE ALL ON TABLE ${quoteIdent(schema)}.${quoteIdent(IMAGE_TABLE)} FROM ${quoteIdent(role)}`);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw pgError(error);
  } finally {
    client.release();
  }
}

export async function dropProjectDatabase(projectId: string) {
  const { schema, role } = projectSchemaNames(projectId);
  initialized.delete(projectId);
  const pool = dataPool();
  await pool.query(`DROP SCHEMA IF EXISTS ${quoteIdent(schema)} CASCADE`);
  await pool.query(`DROP ROLE IF EXISTS ${quoteIdent(role)}`).catch(() => {});
}

export async function closeProjectDatabase() {
  if (globalThis.projectosDataPool) {
    const { pool } = globalThis.projectosDataPool;
    globalThis.projectosDataPool = undefined;
    await pool.end().catch(() => {});
  }
}

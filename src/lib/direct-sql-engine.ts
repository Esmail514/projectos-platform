import { prisma } from "./db";

export interface SqlStatementResult {
  index: number;
  statement: string;
  kind: "QUERY" | "DML" | "DDL" | "PRAGMA" | "TRANSACTION" | "COMMAND";
  rows: Record<string, any>[];
  rowsCount: number;
  affectedRows: number;
  durationMs: number;
}

export interface DirectSqlExecutionResult {
  query: string;
  statements: SqlStatementResult[];
  statementsCount: number;
  rowsCount: number;
  rows: Record<string, any>[];
  affectedRows: number;
  durationMs: number;
  message: string;
}

export interface DatabaseColumnInfo {
  cid: number;
  name: string;
  type: string;
  notnull: boolean;
  defaultValue: string | null;
  pk: boolean;
}

export interface DatabaseObjectInfo {
  name: string;
  type: "table" | "view";
  sql: string | null;
  rowCount: number;
  isSystem: boolean;
  columns: DatabaseColumnInfo[];
}

export interface DatabaseIndexOrTrigger {
  name: string;
  type: "index" | "trigger";
  tableName: string;
  sql: string | null;
}

export interface DatabaseSchemaOverview {
  tables: DatabaseObjectInfo[];
  views: DatabaseObjectInfo[];
  indexes: DatabaseIndexOrTrigger[];
  triggers: DatabaseIndexOrTrigger[];
  summary: {
    totalTables: number;
    customTables: number;
    systemTables: number;
    totalViews: number;
    totalIndexes: number;
    totalTriggers: number;
    totalRows: number;
  };
}

const SYSTEM_TABLES = new Set([
  "User",
  "Session",
  "Project",
  "TableSchema",
  "ColumnSchema",
  "RecordRow",
  "AuditLog",
  "TelemetryEvent",
  "AlertConfig",
  "_prisma_migrations",
]);

/**
 * Recursively convert BigInt, Buffer, Uint8Array, and Date values so JSON serialization never throws.
 */
export function sanitizeSqlValue(val: unknown): unknown {
  if (typeof val === "bigint") {
    if (val <= BigInt(Number.MAX_SAFE_INTEGER) && val >= BigInt(Number.MIN_SAFE_INTEGER)) {
      return Number(val);
    }
    return val.toString();
  }
  if (val instanceof Date) {
    return val.toISOString();
  }
  if (typeof Buffer !== "undefined" && Buffer.isBuffer(val)) {
    return `<Buffer ${val.length}B: ${val.toString("hex").slice(0, 32)}${val.length > 16 ? "..." : ""}>`;
  }
  if (val instanceof Uint8Array) {
    return `<Blob ${val.byteLength}B>`;
  }
  if (Array.isArray(val)) {
    return val.map(sanitizeSqlValue);
  }
  if (val !== null && typeof val === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      out[k] = sanitizeSqlValue(v);
    }
    return out;
  }
  return val;
}

/**
 * Strip leading whitespace and SQL comments (-- line and /* block *\/) to identify command keyword.
 */
function stripLeadingComments(sql: string): string {
  let i = 0;
  const len = sql.length;
  while (i < len) {
    while (i < len && /\s/.test(sql[i])) i++;
    if (sql[i] === "-" && sql[i + 1] === "-") {
      i += 2;
      while (i < len && sql[i] !== "\n") i++;
      continue;
    }
    if (sql[i] === "/" && sql[i + 1] === "*") {
      i += 2;
      while (i < len && !(sql[i] === "*" && sql[i + 1] === "/")) i++;
      i += 2;
      continue;
    }
    break;
  }
  return sql.slice(i);
}

/**
 * Strip strings & comments to inspect top-level keywords safely (e.g. RETURNING, TRIGGER blocks).
 */
function stripQuotesAndComments(sql: string): string {
  let out = "";
  let i = 0;
  const len = sql.length;

  while (i < len) {
    const ch = sql[i];
    const next = sql[i + 1];

    if (ch === "-" && next === "-") {
      while (i < len && sql[i] !== "\n") i++;
      out += " ";
      continue;
    }
    if (ch === "/" && next === "*") {
      i += 2;
      while (i < len && !(sql[i] === "*" && sql[i + 1] === "/")) i++;
      i += 2;
      out += " ";
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") {
      const quote = ch;
      i++;
      while (i < len) {
        if (sql[i] === quote) {
          if (sql[i + 1] === quote) {
            i += 2;
            continue;
          }
          i++;
          break;
        }
        i++;
      }
      out += " ";
      continue;
    }
    if (ch === "[") {
      i++;
      while (i < len && sql[i] !== "]") i++;
      i++;
      out += " ";
      continue;
    }

    out += ch;
    i++;
  }

  return out;
}

/**
 * Split multi-statement SQL scripts cleanly, respecting string literals, quoted identifiers,
 * comments, and CREATE TRIGGER ... BEGIN ... END; blocks.
 */
export function splitSqlStatements(sql: string): string[] {
  const statements: string[] = [];
  let current = "";
  let i = 0;
  const len = sql.length;
  let insideTriggerBody = false;
  let triggerBlockDepth = 0;

  const isWordChar = (c: string | undefined) => !!c && /[a-zA-Z0-9_$]/.test(c);

  while (i < len) {
    const ch = sql[i];
    const next = sql[i + 1];

    // Line comment --
    if (ch === "-" && next === "-") {
      const start = i;
      i += 2;
      while (i < len && sql[i] !== "\n") i++;
      current += sql.slice(start, i);
      continue;
    }

    // Block comment /* ... */
    if (ch === "/" && next === "*") {
      const start = i;
      i += 2;
      while (i < len && !(sql[i] === "*" && sql[i + 1] === "/")) i++;
      i = Math.min(len, i + 2);
      current += sql.slice(start, i);
      continue;
    }

    // Quoted strings / identifiers
    if (ch === "'" || ch === '"' || ch === "`") {
      const quote = ch;
      const start = i;
      i++;
      while (i < len) {
        if (sql[i] === quote) {
          if (sql[i + 1] === quote) {
            i += 2;
            continue;
          }
          i++;
          break;
        }
        i++;
      }
      current += sql.slice(start, i);
      continue;
    }

    // Bracket identifier [...]
    if (ch === "[") {
      const start = i;
      i++;
      while (i < len && sql[i] !== "]") i++;
      if (i < len) i++;
      current += sql.slice(start, i);
      continue;
    }

    // Word token inspection for CREATE TRIGGER ... BEGIN ... END;
    if (/[a-zA-Z]/.test(ch) && !isWordChar(sql[i - 1])) {
      const start = i;
      while (i < len && isWordChar(sql[i])) i++;
      const word = sql.slice(start, i);
      const upper = word.toUpperCase();
      current += word;

      if (!insideTriggerBody) {
        const cleanStart = stripLeadingComments(current).trim().toUpperCase();
        if (/^CREATE\s+(TEMP\s+|TEMPORARY\s+)?TRIGGER\b/.test(cleanStart) && upper === "BEGIN") {
          insideTriggerBody = true;
          triggerBlockDepth = 1;
        }
      } else {
        if (upper === "CASE" || upper === "BEGIN") {
          triggerBlockDepth++;
        } else if (upper === "END") {
          triggerBlockDepth = Math.max(0, triggerBlockDepth - 1);
          if (triggerBlockDepth === 0) {
            insideTriggerBody = false;
          }
        }
      }
      continue;
    }

    // Statement delimiter ;
    if (ch === ";" && !insideTriggerBody) {
      const trimmed = current.trim();
      if (trimmed && stripLeadingComments(trimmed).trim() !== "") {
        statements.push(trimmed);
      }
      current = "";
      i++;
      continue;
    }

    current += ch;
    i++;
  }

  const tail = current.trim();
  if (tail && stripLeadingComments(tail).trim() !== "") {
    statements.push(tail);
  }

  return statements;
}

function classifyStatement(stmt: string): {
  kind: SqlStatementResult["kind"];
  returnsRows: boolean;
} {
  const effective = stripLeadingComments(stmt).trim();
  const upperHead = effective.toUpperCase();
  const topKeywords = stripQuotesAndComments(effective).toUpperCase();

  if (
    upperHead.startsWith("SELECT") ||
    upperHead.startsWith("WITH") ||
    upperHead.startsWith("EXPLAIN") ||
    upperHead.startsWith("VALUES")
  ) {
    return { kind: "QUERY", returnsRows: true };
  }

  if (upperHead.startsWith("PRAGMA")) {
    return { kind: "PRAGMA", returnsRows: true };
  }

  if (
    upperHead.startsWith("INSERT") ||
    upperHead.startsWith("UPDATE") ||
    upperHead.startsWith("DELETE") ||
    upperHead.startsWith("REPLACE")
  ) {
    const hasReturning = /\bRETURNING\b/.test(topKeywords);
    return { kind: "DML", returnsRows: hasReturning };
  }

  if (
    upperHead.startsWith("CREATE") ||
    upperHead.startsWith("ALTER") ||
    upperHead.startsWith("DROP")
  ) {
    return { kind: "DDL", returnsRows: false };
  }

  if (
    upperHead.startsWith("BEGIN") ||
    upperHead.startsWith("COMMIT") ||
    upperHead.startsWith("END") ||
    upperHead.startsWith("ROLLBACK") ||
    upperHead.startsWith("SAVEPOINT") ||
    upperHead.startsWith("RELEASE")
  ) {
    return { kind: "TRANSACTION", returnsRows: false };
  }

  return { kind: "COMMAND", returnsRows: false };
}

/**
 * Strip comments & single-quoted string values while preserving table identifiers to inspect safety boundaries.
 */
function stripCommentsAndStringValues(sql: string): string {
  let out = "";
  let i = 0;
  const len = sql.length;
  while (i < len) {
    const ch = sql[i];
    const next = sql[i + 1];
    if (ch === "-" && next === "-") {
      while (i < len && sql[i] !== "\n") i++;
      out += " ";
      continue;
    }
    if (ch === "/" && next === "*") {
      i += 2;
      while (i < len && !(sql[i] === "*" && sql[i + 1] === "/")) i++;
      i += 2;
      out += " ";
      continue;
    }
    if (ch === "'") {
      i++;
      while (i < len) {
        if (sql[i] === "'") {
          if (sql[i + 1] === "'") {
            i += 2;
            continue;
          }
          i++;
          break;
        }
        i++;
      }
      out += " ";
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

const SENSITIVE_SYSTEM_TABLES = ["User", "Session", "AlertConfig", "_prisma_migrations"];

function assertSqlStatementSafety(stmt: string, allowSystemTables: boolean) {
  const inspectable = stripCommentsAndStringValues(stmt);
  const upper = inspectable.toUpperCase();

  // Block SQLite filesystem / extension escape primitives for all callers
  if (
    /\bATTACH\b/.test(upper) ||
    /\bDETACH\b/.test(upper) ||
    /\bLOAD_EXTENSION\b/.test(upper) ||
    /\bVACUUM\s+INTO\b/.test(upper)
  ) {
    throw new Error(
      "Blocked SQL command: ATTACH, DETACH, LOAD_EXTENSION, and VACUUM INTO are prohibited for security"
    );
  }

  if (!allowSystemTables) {
    for (const sysTable of SENSITIVE_SYSTEM_TABLES) {
      const pattern = new RegExp(`(?:^|[^A-Za-z0-9_])${sysTable}(?:[^A-Za-z0-9_]|$)`, "i");
      if (pattern.test(inspectable)) {
        throw new Error(
          `Access Denied: Super Admin role required to query or modify internal '${sysTable}' table`
        );
      }
    }

    const kind = classifyStatement(stmt).kind;
    if (kind === "DDL" || kind === "PRAGMA") {
      for (const internalTbl of SYSTEM_TABLES) {
        const pattern = new RegExp(`(?:^|[^A-Za-z0-9_])${internalTbl}(?:[^A-Za-z0-9_]|$)`, "i");
        if (kind === "DDL" && pattern.test(inspectable)) {
          throw new Error(
            `Access Denied: Super Admin role required to run DDL on platform table '${internalTbl}'`
          );
        }
      }
    }
  }
}

export async function executeDirectSQL(
  projectId: string | null,
  sqlQuery: string,
  options: { allowSystemTables?: boolean } = {}
): Promise<DirectSqlExecutionResult> {
  const startTime = performance.now();
  const sanitized = sqlQuery.trim();
  const allowSystemTables = Boolean(options.allowSystemTables);

  if (!sanitized) {
    throw new Error("SQL query cannot be empty");
  }

  const statements = splitSqlStatements(sanitized);
  if (statements.length === 0) {
    throw new Error("No executable SQL statements found");
  }

  for (const stmt of statements) {
    assertSqlStatementSafety(stmt, allowSystemTables);
  }

  const statementResults: SqlStatementResult[] = [];
  let totalAffectedRows = 0;

  for (let idx = 0; idx < statements.length; idx++) {
    const stmt = statements[idx];
    const stmtStart = performance.now();
    const { kind, returnsRows } = classifyStatement(stmt);

    let rows: Record<string, any>[] = [];
    let affectedRows = 0;

    try {
      if (returnsRows) {
        const rawRows = (await prisma.$queryRawUnsafe(stmt)) as any[];
        const cleanRows = Array.isArray(rawRows)
          ? (sanitizeSqlValue(rawRows) as Record<string, any>[])
          : rawRows != null
          ? [sanitizeSqlValue(rawRows) as Record<string, any>]
          : [];
        rows = cleanRows;
      } else {
        const count = await prisma.$executeRawUnsafe(stmt);
        affectedRows = typeof count === "number" ? count : Number(count || 0);
        totalAffectedRows += affectedRows;
      }
    } catch (err: any) {
      const prefix =
        statements.length > 1 ? `Statement #${idx + 1} failed: ` : "SQL Error: ";
      throw new Error(`${prefix}${err?.message || "Execution failed"}`);
    }

    const stmtDuration = Math.round((performance.now() - stmtStart) * 100) / 100;
    statementResults.push({
      index: idx + 1,
      statement: stmt,
      kind,
      rows,
      rowsCount: rows.length,
      affectedRows,
      durationMs: stmtDuration,
    });
  }

  const durationMs = Math.round((performance.now() - startTime) * 100) / 100;

  // Pick primary display rows from the last statement that returned rows (typical SQL script UX)
  const lastResultWithRows = [...statementResults]
    .reverse()
    .find((s) => s.rows.length > 0);
  const primaryRows = lastResultWithRows ? lastResultWithRows.rows : [];

  const summaryMessage =
    statements.length > 1
      ? `Executed ${statements.length} SQL statements (${primaryRows.length} rows returned, ${totalAffectedRows} affected)`
      : statementResults[0].rows.length > 0
      ? `Returned ${statementResults[0].rows.length} row(s)`
      : `Executed ${statementResults[0].kind} (${totalAffectedRows} affected)`;

  // Audit & telemetry logging (non-fatal if DB table was temporarily altered/locked)
  try {
    await prisma.auditLog.create({
      data: {
        projectId: projectId || null,
        action: "DIRECT_SQL_EXEC",
        target: projectId ? `SQL_ENGINE:${projectId}` : "GLOBAL_DB_SQL",
        details: sanitized.substring(0, 500),
      },
    });

    await prisma.telemetryEvent.create({
      data: {
        path: projectId ? `/api/v1/projects/${projectId}/sql` : "/api/v1/sql",
        method: "POST",
        statusCode: 200,
        durationMs,
      },
    });
  } catch {}

  return {
    query: sanitized,
    statements: statementResults,
    statementsCount: statementResults.length,
    rowsCount: primaryRows.length,
    rows: primaryRows,
    affectedRows: totalAffectedRows,
    durationMs,
    message: summaryMessage,
  };
}

/**
 * Introspect the entire live SQLite database (all tables, views, columns, row counts, indexes, triggers).
 */
export async function getDatabaseSchema(): Promise<DatabaseSchemaOverview> {
  const masterRowsRaw = (await prisma.$queryRawUnsafe(
    `SELECT name, type, tbl_name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type ASC, name ASC;`
  )) as any[];
  const masterRows = sanitizeSqlValue(masterRowsRaw) as Array<{
    name: string;
    type: string;
    tbl_name: string;
    sql: string | null;
  }>;

  const tables: DatabaseObjectInfo[] = [];
  const views: DatabaseObjectInfo[] = [];
  const indexes: DatabaseIndexOrTrigger[] = [];
  const triggers: DatabaseIndexOrTrigger[] = [];

  for (const item of masterRows) {
    if (item.type === "index") {
      indexes.push({
        name: item.name,
        type: "index",
        tableName: item.tbl_name,
        sql: item.sql || null,
      });
      continue;
    }

    if (item.type === "trigger") {
      triggers.push({
        name: item.name,
        type: "trigger",
        tableName: item.tbl_name,
        sql: item.sql || null,
      });
      continue;
    }

    if (item.type === "table" || item.type === "view") {
      const escapedDouble = item.name.replace(/"/g, '""');
      const escapedSingle = item.name.replace(/'/g, "''");

      let columns: DatabaseColumnInfo[] = [];
      let rowCount = 0;

      try {
        const rawCols = (await prisma.$queryRawUnsafe(
          `PRAGMA table_info('${escapedSingle}');`
        )) as any[];
        const cleanCols = sanitizeSqlValue(rawCols) as any[];
        columns = cleanCols.map((c) => ({
          cid: Number(c.cid ?? 0),
          name: String(c.name ?? ""),
          type: String(c.type || "ANY"),
          notnull: Boolean(c.notnull),
          defaultValue: c.dflt_value != null ? String(c.dflt_value) : null,
          pk: Number(c.pk ?? 0) > 0,
        }));
      } catch {}

      try {
        const countRes = (await prisma.$queryRawUnsafe(
          `SELECT COUNT(*) AS cnt FROM "${escapedDouble}";`
        )) as any[];
        const cleanCount = sanitizeSqlValue(countRes) as any[];
        rowCount = Number(cleanCount?.[0]?.cnt ?? 0);
      } catch {}

      const obj: DatabaseObjectInfo = {
        name: item.name,
        type: item.type as "table" | "view",
        sql: item.sql || null,
        rowCount,
        isSystem: SYSTEM_TABLES.has(item.name),
        columns,
      };

      if (item.type === "view") {
        views.push(obj);
      } else {
        tables.push(obj);
      }
    }
  }

  const customTables = tables.filter((t) => !t.isSystem).length;
  const systemTables = tables.filter((t) => t.isSystem).length;
  const totalRows = tables.reduce((acc, t) => acc + t.rowCount, 0);

  return {
    tables,
    views,
    indexes,
    triggers,
    summary: {
      totalTables: tables.length,
      customTables,
      systemTables,
      totalViews: views.length,
      totalIndexes: indexes.length,
      totalTriggers: triggers.length,
      totalRows,
    },
  };
}

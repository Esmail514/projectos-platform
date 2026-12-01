const { readFileSync } = require("node:fs");
const { DatabaseSync, constants } = require("node:sqlite");

const payload = JSON.parse(readFileSync(0, "utf8"));
const db = new DatabaseSync(process.argv[2], { timeout: 2000, defensive: true });
const imageTable = "__projectos_images";
const safePragmas = new Set(["table_info", "table_xinfo", "table_list", "index_list", "index_info", "index_xinfo", "foreign_key_list", "foreign_key_check", "integrity_check", "quick_check"]);

function serializeValue(value) {
  if (typeof value === "bigint") return value.toString();
  if (value instanceof Uint8Array) return "[BLOB · " + value.byteLength + " bytes]";
  if (typeof value === "string" && value.length > 2000) return value.slice(0, 2000) + "…";
  return value;
}

function executeQuery(sql) {
  db.setAuthorizer((action, first, second) => {
    if (action === constants.SQLITE_ATTACH || action === constants.SQLITE_DETACH) return constants.SQLITE_DENY;
    if (action === constants.SQLITE_PRAGMA && !safePragmas.has(first?.toLowerCase())) return constants.SQLITE_DENY;
    if (action === constants.SQLITE_FUNCTION && second?.toLowerCase() === "load_extension") return constants.SQLITE_DENY;
    if (action !== constants.SQLITE_READ && [first, second].some((name) => name?.toLowerCase() === imageTable)) return constants.SQLITE_DENY;
    return constants.SQLITE_OK;
  });
  const results = [];
  let remaining = sql;
  while (remaining.trim()) {
    // Remove leading comments and empty statements before preparing the next real statement.
    remaining = remaining.replace(/^(?:\s|;|--[^\n]*(?:\n|$)|\/\*[\s\S]*?\*\/)+/, "");
    if (!remaining) break;
    if (results.length === 20) throw new Error("At most 20 statements are supported in a batch.");
    const statement = db.prepare(remaining);
    remaining = remaining.slice(statement.sourceSQL.length);
    statement.setReadBigInts(true);
    const columns = statement.columns().map((column) => column.name);
    if (!columns.length) {
      results.push({ changes: Number(statement.run().changes) });
      continue;
    }
    statement.setReturnArrays(true);
    const rows = [];
    let truncated = false;
    for (const record of statement.iterate()) {
      if (rows.length >= 100) {
        truncated = true;
        break;
      }
      rows.push(record.map(serializeValue));
    }
    results.push({ columns, rows, truncated });
  }
  if (db.isTransaction) {
    db.exec("ROLLBACK");
    throw new Error("Finish the transaction with COMMIT or ROLLBACK in the same execution.");
  }
  return { results };
}

function run() {
  db.exec("PRAGMA hard_heap_limit=67108864; PRAGMA temp_store=MEMORY; PRAGMA max_page_count=65536;");
  db.exec("CREATE TABLE IF NOT EXISTS __projectos_images (id TEXT PRIMARY KEY, name TEXT NOT NULL, mime TEXT NOT NULL, content BLOB NOT NULL, createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)");
  switch (payload.action) {
    case "sql": return executeQuery(payload.sql);
    case "image-list": return {
      images: db.prepare("SELECT id, name, mime, length(content) AS size, createdAt FROM __projectos_images ORDER BY createdAt DESC, id DESC LIMIT 100").all(),
    };
    case "image-create": {
      db.prepare("INSERT INTO __projectos_images (id, name, mime, content) VALUES (?, ?, ?, ?)").run(payload.id, payload.name, payload.mime, Buffer.from(payload.content, "base64"));
      return { id: payload.id };
    }
    case "image-read": {
      const image = db.prepare("SELECT mime, content FROM __projectos_images WHERE id = ?").get(payload.id);
      return { image: image ? { mime: image.mime, content: Buffer.from(image.content).toString("base64") } : null };
    }
    default: throw new Error("Unsupported database operation.");
  }
}

try {
  const result = run();
  process.stdout.write(JSON.stringify({ result }));
} catch (error) {
  process.stdout.write(JSON.stringify({ error: error.message }));
} finally {
  db.close();
}

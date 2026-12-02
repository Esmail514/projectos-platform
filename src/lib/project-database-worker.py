import base64
import json
import sqlite3
import sys

IMAGE_TABLE = "__projectos_images"
SAFE_PRAGMAS = {
    "table_info",
    "table_xinfo",
    "table_list",
    "index_list",
    "index_info",
    "index_xinfo",
    "foreign_key_list",
    "foreign_key_check",
    "integrity_check",
    "quick_check",
}


def serialize_value(value):
    if isinstance(value, bool):
        return value
    if isinstance(value, int):
        return str(value)
    if isinstance(value, (bytes, bytearray, memoryview)):
        return f"[BLOB · {len(value)} bytes]"
    if isinstance(value, str) and len(value) > 2000:
        return value[:2000] + "…"
    return value


def split_statements(sql: str):
    statements = []
    n = len(sql)

    def skip_trivia(pos: int) -> int:
        while pos < n:
            ch = sql[pos]
            if ch.isspace() or ch == ";":
                pos += 1
            elif sql.startswith("--", pos):
                nl = sql.find("\n", pos + 2)
                pos = n if nl == -1 else nl + 1
            elif sql.startswith("/*", pos):
                end = sql.find("*/", pos + 2)
                if end == -1:
                    return pos
                pos = end + 2
            else:
                break
        return pos

    i = skip_trivia(0)
    while i < n:
        start = i
        found_end = False
        while i < n:
            ch = sql[i]
            if ch in ("'", '"', "`"):
                quote = ch
                i += 1
                while i < n:
                    if sql[i] == quote:
                        if i + 1 < n and sql[i + 1] == quote:
                            i += 2
                        else:
                            i += 1
                            break
                    else:
                        i += 1
            elif ch == "[":
                end = sql.find("]", i + 1)
                i = n if end == -1 else end + 1
            elif sql.startswith("--", i):
                nl = sql.find("\n", i + 2)
                i = n if nl == -1 else nl + 1
            elif sql.startswith("/*", i):
                end = sql.find("*/", i + 2)
                if end == -1:
                    i = n
                    break
                i = end + 2
            elif ch == ";":
                candidate = sql[start : i + 1]
                if sqlite3.complete_statement(candidate):
                    statements.append(candidate)
                    i = skip_trivia(i + 1)
                    found_end = True
                    break
                i += 1
            else:
                i += 1
        if not found_end:
            tail = sql[start:].strip()
            if tail:
                statements.append(sql[start:])
            break
    return statements


def execute_query(db: sqlite3.Connection, sql: str):
    def authorizer(action, first, second, _db_name, _source):
        if action in (sqlite3.SQLITE_ATTACH, sqlite3.SQLITE_DETACH):
            return sqlite3.SQLITE_DENY
        if action == sqlite3.SQLITE_PRAGMA and (first or "").lower() not in SAFE_PRAGMAS:
            return sqlite3.SQLITE_DENY
        if action == sqlite3.SQLITE_FUNCTION and (second or "").lower() == "load_extension":
            return sqlite3.SQLITE_DENY
        if action != sqlite3.SQLITE_READ and any(
            (name or "").lower() == IMAGE_TABLE for name in (first, second)
        ):
            return sqlite3.SQLITE_DENY
        return sqlite3.SQLITE_OK

    db.set_authorizer(authorizer)
    results = []
    for statement in split_statements(sql):
        if len(results) == 20:
            raise ValueError("At most 20 statements are supported in a batch.")
        cursor = db.execute(statement)
        if cursor.description is None:
            results.append({"changes": max(0, cursor.rowcount)})
            cursor.close()
            continue
        columns = [column[0] for column in cursor.description]
        fetched = cursor.fetchmany(101)
        truncated = len(fetched) > 100
        rows = [[serialize_value(value) for value in record] for record in fetched[:100]]
        cursor.close()
        results.append({"columns": columns, "rows": rows, "truncated": truncated})

    if db.in_transaction:
        db.execute("ROLLBACK")
        raise ValueError("Finish the transaction with COMMIT or ROLLBACK in the same execution.")
    return {"results": results}


def run():
    payload = json.loads(sys.stdin.buffer.read().decode("utf-8"))
    db = sqlite3.connect(sys.argv[1], timeout=2.0, isolation_level=None)
    try:
        if hasattr(db, "setconfig") and hasattr(sqlite3, "SQLITE_DBCONFIG_DEFENSIVE"):
            db.setconfig(sqlite3.SQLITE_DBCONFIG_DEFENSIVE, True)
        db.execute("PRAGMA hard_heap_limit=67108864")
        db.execute("PRAGMA temp_store=MEMORY")
        db.execute("PRAGMA max_page_count=65536")
        db.execute(
            f"CREATE TABLE IF NOT EXISTS {IMAGE_TABLE} "
            "(id TEXT PRIMARY KEY, name TEXT NOT NULL, mime TEXT NOT NULL, content BLOB NOT NULL, createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)"
        )
        action = payload.get("action")
        if action == "sql":
            return execute_query(db, payload["sql"])
        if action == "image-list":
            cursor = db.execute(
                f"SELECT id, name, mime, length(content) AS size, createdAt FROM {IMAGE_TABLE} ORDER BY createdAt DESC, id DESC LIMIT 100"
            )
            columns = [column[0] for column in cursor.description]
            images = [dict(zip(columns, row)) for row in cursor.fetchall()]
            cursor.close()
            return {"images": images}
        if action == "image-create":
            db.execute(
                f"INSERT INTO {IMAGE_TABLE} (id, name, mime, content) VALUES (?, ?, ?, ?)",
                (
                    payload["id"],
                    payload["name"],
                    payload["mime"],
                    base64.b64decode(payload["content"]),
                ),
            )
            return {"id": payload["id"]}
        if action == "image-read":
            row = db.execute(
                f"SELECT mime, content FROM {IMAGE_TABLE} WHERE id = ?",
                (payload["id"],),
            ).fetchone()
            return {
                "image": {
                    "mime": row[0],
                    "content": base64.b64encode(bytes(row[1])).decode("ascii"),
                }
                if row
                else None
            }
        raise ValueError("Unsupported database operation.")
    finally:
        db.close()


if __name__ == "__main__":
    try:
        output = {"result": run()}
    except Exception as error:
        output = {"error": str(error)}
    sys.stdout.buffer.write(json.dumps(output, ensure_ascii=False).encode("utf-8"))

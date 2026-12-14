"""Maintenance operations with bound values and an explicit table/column allow list."""
import json
import sqlite3
import sys
import re

req = json.load(sys.stdin)
db = sqlite3.connect(sys.argv[1], timeout=5)
db.execute("PRAGMA foreign_keys=ON")
db.execute("PRAGMA hard_heap_limit=67108864")
kind = req["action"]


def ident(name):
    if not re.fullmatch(r"[a-zA-Z_][a-zA-Z0-9_]{0,62}", name):
        raise ValueError()
    return '"' + name + '"'


def execute():
    if kind == "backup":
        with sqlite3.connect(req["path"]) as target:
            db.backup(target)
            if target.execute("PRAGMA quick_check").fetchone()[0] != "ok":
                raise ValueError()
        return True
    if kind == "check":
        return db.execute("PRAGMA quick_check").fetchone()[0] == "ok"
    if kind == "images":
        if not db.execute("SELECT 1 FROM sqlite_master WHERE name='__projectos_images'").fetchone():
            return {"total": 0, "bytes": 0, "images": []}
        count, size = db.execute("SELECT count(*),sum(length(content)) FROM __projectos_images").fetchone()
        rows = db.execute("SELECT id,name,mime,length(content) AS size,createdAt FROM __projectos_images ORDER BY createdAt DESC,id DESC LIMIT ? OFFSET ?", (req["limit"],req["offset"]))
        keys = [x[0] for x in rows.description]
        return {"total": count, "bytes": size or 0, "images": [dict(zip(keys,row)) for row in rows]}
    if kind == "delete-image":
        return db.execute("DELETE FROM __projectos_images WHERE id=?", (req["id"],)).rowcount
    table = req["table"]
    if table.lower().startswith(("__projectos_", "sqlite_")):
        raise ValueError()
    target = ident(table)
    entry = db.execute("SELECT sql FROM sqlite_master WHERE type='table' AND name=?", (table,)).fetchone()
    if not entry or "VIRTUAL TABLE" in entry[0].upper():
        raise ValueError()
    info = db.execute("PRAGMA table_info(" + target + ")").fetchall()
    names = [x[1] for x in info if "BLOB" not in x[2].upper()]
    pk = [x[1] for x in info if x[5]]
    if kind == "inspect":
        return {"columns": names, "pk": pk}
    cols = req["columns"]
    if not cols or not set(cols).issubset(names):
        raise ValueError()
    projection = ",".join(map(ident, cols))
    if kind == "GET":
        rows = db.execute("SELECT " + projection + " FROM " + target + " LIMIT ? OFFSET ?", (req["limit"],req["offset"]))
        return {"data": [dict(zip(cols,row)) for row in rows], "total":db.execute("SELECT COUNT(*) FROM "+target).fetchone()[0]}
    values = req["values"]
    if not set(values).issubset(cols):
        raise ValueError()
    if kind == "POST" and values:
        sql = "INSERT INTO " + target + " (" + ",".join(map(ident, values)) + ") VALUES (" + ",".join("?" for _ in values) + ")"
        return {"changes": db.execute(sql, list(values.values())).rowcount}
    if len(pk) != 1 or pk[0] not in cols or not req.get("id"):
        raise ValueError()
    where = " WHERE " + ident(pk[0]) + "=?"
    if kind == "PATCH" and values and pk[0] not in values:
        sql = "UPDATE " + target + " SET " + ",".join(ident(key)+"=?" for key in values) + where
        return {"changes": db.execute(sql, [*values.values(), req["id"]]).rowcount}
    if kind == "DELETE":
        return {"changes": db.execute("DELETE FROM " + target + where, (req["id"],)).rowcount}
    raise ValueError()


with db:
    result = execute()
    output = json.dumps(result, allow_nan=False)
db.close()
print(output)

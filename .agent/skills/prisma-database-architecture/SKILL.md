---
name: prisma-database-architecture
description: Prisma ORM schema design, SQLite/PostgreSQL performance, SQL injection prevention, transaction integrity, and relation indexing best practices sourced from prisma/skills.
---

# Prisma & Database Architecture (`prisma/skills`)

Source Repository: `https://github.com/prisma/skills`

## Schema, Query & Data Integrity Rules

1. **Schema & Index Discipline (`prisma/schema.prisma`)**:
   - Add explicit `@@index(...)` on high-frequency filter and foreign-key columns (`Session.userId`, `Session.expiresAt`, `RecordRow.tableId`, `AuditLog.createdAt`, `AuditLog.projectId`, `TelemetryEvent.createdAt`, `TelemetryEvent.statusCode`) so live dashboards and log streams avoid full-table scans.
2. **Raw SQL Safety vs Prisma Typed Queries**:
   - Never pass interpolated untrusted strings into `$queryRawUnsafe` / `$executeRawUnsafe` without strict RBAC authorization (`execute_sql` + `SUPER_ADMIN` / explicit project policy) and protection against catastrophic SQLite maintenance/filesystem primitives (e.g., `ATTACH DATABASE`, `LOAD_EXTENSION`).
   - Parameterize values wherever structured CRUD (`auto-api-engine.ts`) handles records, and verify ownership (`existing.tableId === table.id` on `GET`/`UPDATE`/`DELETE` in Auto-API so cross-table/cross-project IDOR is impossible!).
3. **Transactions & Concurrent Races**:
   - Wrap read-check-create/update sequences in `prisma.$transaction` when uniqueness or bootstrap state matters (e.g., first-user `SUPER_ADMIN` registration race, schema column replacement).
   - Use bounded limits and `select` projections on queries (`take`, excluding `passwordHash` and sensitive secrets).
4. **Error Hygiene**:
   - Catch Prisma error codes (`P2002`, `P2025`, etc.) cleanly and return sanitized API error messages without leaking filesystem paths or raw SQL stack traces.

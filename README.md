# ProjectOS

مساحة عمل لإدارة المشاريع وبيانات التطبيقات ومحتواها، بالعربية والإنجليزية. راجع [دليل التشغيل](OPERATIONS.ar.md) للترقية والتعلّم من المنشورات والنسخ الاحتياطي.

## Local setup

Use Node.js 20.20.2 and PostgreSQL 16 (14 or newer works). Copy .env.example to .env on a fresh install only. Keep the existing environment, master key and PostgreSQL database on upgrades. The sample DATABASE_URL points to a local `projectos_dev` database.

The PostgreSQL login used by the app needs `LOGIN`, `CREATEROLE` (to provision one role per project) and `CREATE` on its database. The local development login also gets `CREATEDB` because the test suite creates temporary databases. Install the PostgreSQL client tools (`psql`, `pg_dump`, `pg_restore`) for backups, restores and deployments.

```sh
sudo -u postgres psql <<'SQL'
CREATE ROLE projectos LOGIN CREATEDB CREATEROLE PASSWORD 'change-me';
CREATE DATABASE projectos_dev OWNER projectos;
SQL
```

```sh
npm ci
npm run init:key
npm run upgrade
```

For the first administrator set PROJECTOS_ADMIN_EMAIL and PROJECTOS_ADMIN_PASSWORD (12 or more characters) in .env, then run the following commands. Remove bootstrap credentials after use. Rotate legacy demo credentials before using real data.

```sh
node --env-file=.env seed-users.js
npm run dev
```

Open [the workspace](http://localhost:3000). Run `npm run worker` separately for alerts, scheduled jobs and cleanup. Production uses `npm run build` then `npm start`. Both processes need the same working directory, environment, key and PostgreSQL connection.

## Data and access

- Platform permissions cap each project role. Super administrators can access every project. Self-signup defaults to off. Invitation acceptance happens in Account with the invited address.
- Logical tables and records live in the PostgreSQL catalog. The SQL editor, native SQL and images use an isolated PostgreSQL schema and role per project. Each SQL run is committed atomically and accepts up to 20 statements, displaying up to 100 rows per result; saved SQL pages are kept per user. Publish only selected columns and methods through Schema. A database label does not provision a remote server.
- See `/api/v1/docs?projectId=ID` while signed in. Logical table routes support GET, POST, PATCH and DELETE. Use `?id=ID` for one row, send its updatedAt in If-Match for safe editing, and preview imports with `?preview=true`. Example query components include `limit=50&offset=0&sort=price&dir=asc&filter=title&value=Sample`.
- Use the platform session or an appropriately scoped x-api-key. Public keys require explicitly public reads. Keep secret keys on the server. Application sessions are separate from workspace credentials.
- QuickJS functions receive JSON as input and return JSON. They have no injected filesystem or network API. Use a configured webhook for outbound automation. Consumers must deduplicate Idempotency-Key across retries.
- Remote sources are operator-configured. PostgreSQL and MySQL support catalog inspection and bounded previews. HTTP connections read the configured JSON endpoint. They do not deploy, administer or provision infrastructure.

## Verification

Project secret API keys created or rotated with this version are encrypted with the platform master key and can be revealed in project settings by an authorized project administrator. Reveal actions are audited. Keep the master key backed up. Existing hash-only keys remain valid but require rotation to enable later reveals. Apply `npm run upgrade` with the required PostgreSQL connection before running this version to add the nullable encrypted-secret field.

```sh
npm run lint
npm run typecheck
npm run build
npm test
```

The integration suite runs the production build against a disposable PostgreSQL database, temporary project schemas and loopback HTTP services. Never seed the demo fixtures into production.

## Caching

Sessions, project membership, API keys, catalogs, telemetry and monitoring snapshots are cached. Set `REDIS_URL` to share the cache between processes; when it is omitted or Redis is unreachable the app automatically uses a bounded in-process fallback, so nothing stops working without Redis. `/api/health` reports the active `cache.driver` and `cache.connected` state. Mutations invalidate the affected cache entries immediately, and short TTLs bound any cross-process staleness (1–60 seconds). Set `PROJECTOS_CACHE_PREFIX` when several deployments share one Redis database. For production, use a dedicated Redis logical database (for example `/2`) and `noeviction` or `allkeys-lru` with enough memory for keys plus small JSON values.

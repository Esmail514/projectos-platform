# ProjectOS

مساحة عمل لإدارة المشاريع وبيانات التطبيقات ومحتواها، بالعربية والإنجليزية. راجع [دليل التشغيل](OPERATIONS.ar.md) للترقية والتعلّم من المنشورات والنسخ الاحتياطي.

## Local setup

Use Node.js 20.20.2 and Python 3.11+ with SQLite. Copy .env.example to .env on a fresh install only. Keep the existing environment, catalog, master key and project files on upgrades. The sample DATABASE_URL resolves to prisma/dev.db.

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

Open [the workspace](http://localhost:3000). Run `npm run worker` separately for alerts, scheduled jobs and cleanup. Production uses `npm run build` then `npm start`. Both processes need the same working directory, environment, key, persistent volumes and Python runtime.

## Data and access

- Platform permissions cap each project role. Super administrators can access every project. Self-signup defaults to off. Invitation acceptance happens in Account with the invited address.
- Logical tables and records live in the SQLite catalog. Native SQL uses an independent SQLite file per project. Publish only selected columns and methods through Schema. A database label does not provision a remote server.
- See `/api/v1/docs?projectId=ID` while signed in. Logical table routes support GET, POST, PATCH and DELETE. Use `?id=ID` for one row, send its updatedAt in If-Match for safe editing, and preview imports with `?preview=true`. Example query components include `limit=50&offset=0&sort=price&dir=asc&filter=title&value=Sample`.
- Use the platform session or an appropriately scoped x-api-key. Public keys require explicitly public reads. Keep secret keys on the server. Application sessions are separate from workspace credentials.
- QuickJS functions receive JSON as input and return JSON. They have no injected filesystem or network API. Use a configured webhook for outbound automation. Consumers must deduplicate Idempotency-Key across retries.
- Remote sources are operator-configured. PostgreSQL and MySQL support catalog inspection and bounded previews. HTTP connections read the configured JSON endpoint. They do not deploy, administer or provision infrastructure.

## Verification

```sh
npm run lint
npm run typecheck
npm run build
npm test
```

The integration suite runs the production build against a disposable SQLite catalog, separate project files and loopback HTTP services. Never seed the demo fixtures into production.

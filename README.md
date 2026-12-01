# ProjectOS

ProjectOS is a private workspace for managing a project catalog, virtual tables, generated REST APIs, users, and platform activity. The workspace supports Arabic (RTL) and English (LTR).

ProjectOS مساحة عمل خاصة لإدارة المشاريع والجداول الافتراضية وواجهات REST والمستخدمين ونشاط المنصة. يوضح [تقرير المراجعة](PROJECTOS-REVIEW.ar.md) الإصلاحات وخارطة طريق ربط المشاريع الخارجية وعزل بياناتها.

## Run locally

Use Node.js 20 or newer. For a clean checkout, copy `.env.example` to `.env` and set its SQLite URL. Keep your existing `.env` when upgrading. `file:./dev.db` resolves to `prisma/dev.db`.

```sh
npm ci
npm run prisma:generate
npm run prisma:push
```

On Windows, if Prisma cannot create a **new** SQLite file, create an empty file at the configured path and rerun `npm run prisma:push`. With the example URL, use `New-Item -ItemType File -Path prisma/dev.db` in PowerShell when the file is absent.

Set `PROJECTOS_ADMIN_EMAIL` and `PROJECTOS_ADMIN_PASSWORD` in your environment or your local `.env` before bootstrapping the first administrator. Use a unique password with at least 12 characters. `PROJECTOS_ADMIN_NAME` is optional. The bootstrap command preserves existing users and credentials.

```sh
node --env-file=.env seed-users.js
npm run dev
```

Open [the workspace](http://localhost:3000) and sign in with the configured administrator. An authorized administrator can create further users in **Users & Permissions**. Self-registration is off by default. Setting `PROJECTOS_ALLOW_SELF_SIGNUP=true` grants new signups the platform-wide `VIEWER` role, including read access to the shared catalog and records.

The previous demo seeder used public passwords. For databases seeded with that version, reset affected passwords and API keys and deactivate unused accounts in **Users & Permissions** before using real data.

## API and data model

- Generated table endpoints support listing (`GET`), creating (`POST`), and deleting (`DELETE`) records. Lists accept `limit` from 1 to 100 (default 50) and a nonnegative `offset`. Use `/api/v1/docs` while signed in for the current OpenAPI document.
- Authenticate requests with the session cookie, an `Authorization: Bearer` session token, or `x-api-key`. The API shows a user's key at issuance or rotation. Store it before closing the dialog.
- Table schemas and records are stored in the shared SQLite database. The selected database engine is catalog metadata. The project SQL editor supports creating logical tables with `CREATE TABLE` and reading a bounded page of rows with `SELECT * FROM table LIMIT 50`. Independent project databases and project-level memberships are planned.
- The SQL editor stores up to 100 saved pages per user and project. Use **Save page** to persist a draft. On an existing installation, run `npm run prisma:push` and `npm run prisma:generate` before restarting the app to add storage for SQL pages.
- Project monitoring lists the latest 50 recorded API failures from the last 24 hours. Requests captured by the data and SQL routes are scoped to the selected project.
- Monitoring shows recent generated API traffic and vitals of the host running ProjectOS. The alert screen supports saving channel settings and sending explicit test notifications. An automatic threshold evaluation worker is planned.

## Verification

```sh
npx tsc --noEmit --incremental false
npm run build
```

Run `node test-auth-rbac.js` against a disposable local instance with sample data from `node prisma/seed.js`. Provide `PROJECTOS_TEST_BASE_URL`, `PROJECTOS_TEST_ADMIN_EMAIL`, and `PROJECTOS_TEST_ADMIN_PASSWORD` in the test process environment. Use a separate SQLite file for the disposable instance.

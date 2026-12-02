# QPSTEMPC LINK Deployment Runbook

## Preconditions

Do not deploy until the following are complete:

- the authoritative database baseline is approved and independently preserved;
- all P0 incident and governance gates are signed;
- `SESSION_SIGNING_SECRET` and `MFA_ENCRYPTION_KEY` are persistent secrets;
- `DATABASE_PATH`, `STORAGE_ROOT`, and `BACKUP_DIR` point to persistent storage;
- an external backup destination and restore owner are configured;
- the malware scanner and quarantine workflow are operational;
- TLS and trusted reverse-proxy settings are approved.

## Build

```powershell
npm ci
npm run lint
npm test
npm run build
```

The release artifact must include `dist/`, `server.ts`, `src/server/`, `package.json`, and `package-lock.json`.

## Container Deployment

```powershell
$env:SESSION_SIGNING_SECRET="replace-with-persistent-secret"
$env:MFA_ENCRYPTION_KEY="replace-with-persistent-secret"
docker compose up -d --build
```

Set `REQUIRE_EXISTING_DATABASE=true` for production after the database volume is initialized. Set `QUARANTINE_UNSCANNED_UPLOADS=true` unless an approved scanner explicitly marks uploads clean.

## Health Checks

- `GET /api/health/live`: process liveness only.
- `GET /api/health/ready`: database integrity, foreign-key, and migration readiness.
- `GET /api/health`: backward-compatible application/database health.

A load balancer must not route traffic unless `/api/health/ready` returns HTTP 200.

## Migration and Startup

The server:

- refuses unknown migration versions;
- creates a pre-migration SQLite snapshot in `BACKUP_DIR` before pending migrations in production;
- applies migrations transactionally;
- checkpoints the database;
- refuses to continue if integrity or foreign-key validation fails.

For a database restore or migration rollback, stop the application before replacing any database or upload files.

## Reverse Proxy

The reverse proxy must:

- terminate TLS;
- forward `X-Forwarded-Proto` and `X-Forwarded-Host`;
- support WebSocket upgrade at `/ws/messaging`;
- configure upload and response limits;
- preserve `X-Request-ID` or allow the app to generate one;
- route only `/api/health/ready` for readiness.

## Backup and Restore

Before any upgrade:

1. create a paired archive through the approved administration/backup workflow;
2. verify database integrity and upload hashes;
3. copy the archive and SHA-256 manifest off-host;
4. retain the pre-migration snapshot;
5. record the release, migration target, and operator.

Restore only in an isolated environment, verify integrity and foreign keys, reconcile uploads, run migrations, start the app, and execute smoke tests before routing production traffic.

## Graceful Shutdown

Send `SIGTERM` to the Node process or container. The application closes WebSockets, stops scheduler work, closes Vite when active, checkpoints SQLite with `TRUNCATE`, closes the database, and exits cleanly.

## Rollback

1. stop routing traffic;
2. stop the application;
3. restore the release artifact and pre-migration snapshot;
4. restore the matching upload volume;
5. verify integrity and foreign keys;
6. run `/api/health/ready`;
7. execute staff/member/public smoke tests;
8. resume routing traffic only after verification.

## Stop Conditions

Rollback immediately if:

- `/api/health/ready` fails;
- migrations report unknown or missing versions;
- integrity or foreign-key checks fail;
- backup verification fails;
- authentication or RBAC isolation tests fail;
- uploads escape quarantine unexpectedly;
- live security alerts show unauthorized private-network access.

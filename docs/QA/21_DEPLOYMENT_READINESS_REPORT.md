# QPSTEMPC LINK — STAGE D: INSTALLATION & DEPLOYMENT READINESS REPORT

**Audit Stage:** Stage D — Operational Readiness Audit (Phase 19: Installation & Deployment Readiness)  
**Canonical Baseline Commit:** `920c118c06c3b51566e9602b92cc2ad147f32303` (`main`)  
**Source Tree SHA-256:** `ac4278f7d5cff69af01552ebdee9a91f6f505b265b7fbede805839e5ab6dbcbf`  
**Audit Mode:** Strictly Read-Only (`dist/`, `package.json`, `server.ts`, and `./data/` untouched)  
**Test Cases Covered:** `TC-DEP-001`, `TC-DEP-002`  
**Execution Evidence:** `/tmp/qpstempc-qa-stage-d/evidence-d3-dr-dep-priv.json`, `/tmp/qpstempc-qa-stage-d/evidence-d4-ux-calc.json`  
**Date:** 2026-11-28

---

## 1. EXECUTIVE SUMMARY

| Test ID | Scope | Verdict | Primary Result / Defect |
|---|---|---|---|
| `TC-DEP-001` | Clean installation in empty temp dirs & production fail-fast secret guardrails | **PASS** | `getConfig()` cleanly fails fast in `NODE_ENV=production` when `SESSION_SIGNING_SECRET` or `MFA_ENCRYPTION_KEY` is omitted; clean empty-directory init builds schema v1–v23 (`133` tables) and returns `/api/health = 200` + `/api/admin/system-health = healthy`. |
| `TC-DEP-002` | Graceful shutdown, WAL checkpoint, TypeScript lint, dependencies & deployment packaging | **FAIL** | **`QA-D-008` (Medium — P1):** `npm run lint` (`tsc --noEmit`) passed (`0` errors) and direct `node server.ts` handles `SIGTERM` in `30 ms` with `0`-byte WAL, **but** zero containerization (`Dockerfile`/`docker-compose.yml`), zero CI/CD (`.github/workflows`), zero process supervision (`systemd`/`PM2`), missing prebuilt `dist/` guard, `npx tsx` `SIGTERM` forwarding hazard (`86,552`-byte uncheckpointed WAL), POSIX-only `start` script, and experimental `node:sqlite` runtime dependency remain unresolved. |

---

## 2. `TC-DEP-001` — CLEAN INSTALLATION & PRODUCTION GUARDRAILS (`PASS`)

### 2.1 Fail-Fast Production Secret Validation (`src/server/config.ts`)
- **Missing `SESSION_SIGNING_SECRET` (`NODE_ENV=production`):** Threw fatal startup error:
  `"FATAL: SESSION_SIGNING_SECRET must be set in production."`
- **Missing `MFA_ENCRYPTION_KEY` (`NODE_ENV=production`):** Threw fatal startup error:
  `"FATAL: MFA_ENCRYPTION_KEY must be set in production so encrypted MFA secrets survive restarts."`
- **Verdict:** Prevents silent ephemeral secret generation that would invalidate all staff/member sessions or corrupt encrypted TOTP MFA secrets on server restart.

### 2.2 Clean-Room Schema Initialization & Health Checks
- Bootstrapped into completely empty `DATABASE_PATH`, `STORAGE_ROOT`, and `BACKUP_DIR` paths:
  - Migrations `v1` through **`v23`** applied automatically with **`133` SQLite tables** created (`dbEngine: "SQLite (node:sqlite WAL)"`).
  - `GET /api/health` → **`HTTP 200`** (`{"service":"QPSTEMPC LINK","status":"ok","timestamp":"..."}`).
  - `GET /api/admin/system-health` (authenticated `sys_admin`) → **`HTTP 200`**, `state: "healthy"`, `sqlServerMigrationReady: false`.

---

## 3. `TC-DEP-002` — GRACEFUL SHUTDOWN, BUILD HYGIENE & DEPLOYMENT PACKAGING (`FAIL` — `QA-D-008`)

### 3.1 Static Compilation Check (`npm run lint`)
- Executed read-only `npm run lint` (`tsc --noEmit`): **PASS (`0` TypeScript errors)**.
- *(Note: `npm run build` was intentionally NOT executed in the workspace root to obey the strict read-only audit boundary and avoid writing a new `dist/` artifact.)*

### 3.2 Graceful `SIGTERM` Shutdown & WAL Checkpoint Comparison (`server.ts:61-100`)

| Launch Method (`NODE_ENV=production`) | Started Cleanly | `/api/health` | `SIGTERM` Exit Code | Shutdown Duration | `-wal` File Size After Exit | Post-Shutdown `integrity_check` |
|---|---:|---:|---:|---:|---:|---|
| **Direct `node server.ts`** *(Node v22.23.5 native TS)* | Yes | `200` | **`0`** | **`30 ms`** | **`0 bytes`** (Clean `TRUNCATE`) | `ok` |
| **Wrapper `npx tsx server.ts`** | Yes | `200` | **`null`** *(signal not cleanly drained)* | `6.91 ms` | **`86,552 bytes`** *(uncheckpointed)* | `ok` (WAL replayed on reopen) |

- **Operational Hazard (`QA-D-008`):** `package.json` defines `"start": "NODE_ENV=production tsx server.ts"`. Running behind npm/npx/tsx wrappers in production risks interrupting `SIGTERM` propagation before `checkpointDatabase(db, 'TRUNCATE')` completes, AND `NODE_ENV=production ...` syntax fails on native Windows hosts without `cross-env`.

### 3.3 Deployment Packaging & Operational Artifact Audit

| Artifact / Operational Control | Present? | Audit Finding |
|---|---|---|
| `.env.example` | **Yes** | Present; documents core environment variables without hardcoded secrets. |
| `Dockerfile` / `docker-compose.yml` | **No** | Missing containerization & reproducible runtime image spec. |
| `.github/workflows/*` (CI/CD) | **No** | No automated test, lint, security scan, or build pipeline on push/PR. |
| `systemd` unit / `ecosystem.config.cjs` (PM2) | **No** | No process supervisor, log rotation, or auto-restart specification. |
| Production `dist/` startup guard (`server.ts:23-41`) | **No** | `server.ts` serves `dist/index.html` in `NODE_ENV=production` without checking at boot whether `dist/` exists; missing `dist/` causes silent SPA `ENOENT` failures after startup. |
| Database migration rollback / MSSQL layer | **No** | Forward-only SQLite migrations (`v1..v23`); `sqlServerMigrationReady: false`; no automated down-migrations. |
| Structured JSON logging & external metrics | **No** | Uses `console.log`/`console.error` only; no structured log shipping or Prometheus/OpenTelemetry metrics. |

### 3.4 Runtime & Dependency Review (`package.json`)
- **Runtime:** `Node.js v22.23.5`. `node:sqlite` emits `ExperimentalWarning: SQLite is an experimental feature and might change at any time` on every boot — must be acknowledged as a stability risk for long-term cooperative production deployments.
- **Key Dependencies:** `express@^4.21.2`, `react@^19.0.1`, `zod@^4.6.7`, `ws@^8.23.0`, `multer@^2.5.0`, `exceljs@^4.4.0`, `jspdf@^4.2.1`, `nodemailer@^10.6.1`, `vite@^8.3.0`, `vitest@^5.1.1`.
- **Minor Packaging Hygiene:** `@types/nodemailer` is declared under runtime `dependencies` instead of `devDependencies`.

---

## 4. REMEDIATION RECOMMENDATIONS (`QA-D-008`)

1. Add a startup check in `server.ts` when `NODE_ENV === 'production'` to verify `dist/index.html` exists (fail-fast with a clear message if `npm run build` was not run).
2. Add production process supervision (`systemd` unit file or `Dockerfile` using `exec node server.ts` directly so PID 1 receives `SIGTERM` cleanly and completes WAL `TRUNCATE` checkpointing).
3. Establish a minimal GitHub Actions CI workflow running `npm run lint`, `npm test`, and `npm run build` on pull requests.
4. Prepare an explicit deployment & rollback runbook covering pre-upgrade backup (DB + `STORAGE_ROOT`), cold-restore drill, TLS reverse-proxy config (`Nginx`/`Caddy` with `TRUST_PROXY` and WebSocket upgrade headers), and `globalApiLimiter` sizing for shared branch NAT IPs.

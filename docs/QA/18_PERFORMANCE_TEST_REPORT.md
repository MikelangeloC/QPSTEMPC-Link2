# QPSTEMPC LINK — STAGE D: PERFORMANCE, LOAD & CONCURRENCY BENCHMARK REPORT

**Audit Stage:** Stage D — Operational Readiness Audit (Phase 16: Performance & Load)  
**Canonical Baseline Commit:** `920c118c06c3b51566e9602b92cc2ad147f32303` (`main`)  
**Source Tree SHA-256:** `ac4278f7d5cff69af01552ebdee9a91f6f505b265b7fbede805839e5ab6dbcbf`  
**Audit Mode:** Strictly Read-Only (Isolated Temporary WAL SQLite DB, Localhost HTTP + WebSocket Server)  
**Test Cases Covered:** `TC-PERF-001`, `TC-PERF-002`, `TC-PERF-003`  
**Execution Evidence:** `/tmp/qpstempc-qa-stage-d/evidence-d2-performance.json`  
**Date:** 2026-11-28

---

## 1. EXECUTIVE SUMMARY

Performance and concurrency testing was executed against a dedicated, isolated instance of QPSTEMPC LINK (`Node.js v22.23.5`, `node:sqlite` in WAL mode with `busy_timeout = 5000 ms`) pre-seeded with **3,300+ domain records** (`1,200` tasks, `1,050` documents with FTS5 index, `1,050` knowledge articles with FTS5 index, seeded in `116.66 ms`).

| Test ID | Benchmark Profile | Verdict | Key Measured Result |
|---|---|---|---|
| `TC-PERF-001` | Baseline (5c) & Normal (20c) Mixed Read/Write | **PASS** | 0% errors, 0 `SQLITE_BUSY`; Normal (20c) p50 `82.07 ms`, p95 `155.13 ms`, `234.64 req/s`. |
| `TC-PERF-002` | Busy (40c), Heavy (75c), Stress (100c), 50c Pure Writes & WebSocket Broadcast | **PASS** *(with `QA-D-010` caveats)* | 0% errors & 0 `SQLITE_BUSY` across all concurrency tiers including 50c simultaneous writes (`338.78 req/s`); WS fan-out p95 `3.50 ms` (25/25 delivered). |
| `TC-PERF-003` | FTS5 & LIKE Search (1,050–1,200 rows) + 10× Concurrent 2 MB PDF Uploads | **PASS** *(with `QA-D-010` caveats)* | FTS5 p95 `55.96–64.93 ms`; non-FTS5 LIKE task search p95 `246.55 ms` (~4× slower); 10× 2 MB concurrent uploads `69.02 MB/s` (0% errors, RSS peak `510.94 MB`). |

> **Critical Production Environment Note (`QA-D-010`):** Load benchmarks ran with `NODE_ENV=test`, where `globalApiLimiter` (`src/server/app.ts:111`) permits `10,000 req/min` per IP. In **`NODE_ENV=production`**, `globalApiLimiter` enforces **`300 req/min` per IP (`5 req/s`)** using an in-memory map. Cooperative branch offices where 20–50 staff share a single NAT/WAN IP address would hit `HTTP 429 Too Many Requests` well below SQLite's actual capacity unless per-IP limits are tuned or keyed by authenticated session/user alongside IP.

---

## 2. `TC-PERF-001` & `TC-PERF-002` — CONCURRENCY TIER BENCHMARK RESULTS

**Mixed Workload Composition (per worker loop):** 20% `GET /api/dashboard`, 20% `GET /api/tasks?limit=25`, 20% `GET /api/portal/public/overview`, 20% `GET /api/portal/public/loan-config`, 20% `POST /api/tasks` (authenticated SQLite write).

| Tier | Concurrent Workers | Total Reqs | Succeeded | Error Rate | `SQLITE_BUSY` | Throughput (req/s) | p50 (ms) | p95 (ms) | p99 (ms) | Max (ms) | Event Loop p99 (ms) | RSS (MB) | Heap Used (MB) | CPU User/Sys (ms) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| **Baseline (`TC-PERF-001`)** | 5 | 100 | 100 | 0.00% | 0 | 189.42 | 23.97 | 46.82 | 52.64 | 74.23 | 21.73 | 311.86 | 49.66 | 550 / 10 |
| **Normal (`TC-PERF-001`)** | 20 | 300 | 300 | 0.00% | 0 | 234.64 | 82.07 | 155.13 | 186.43 | 226.09 | 38.93 | 323.13 | 58.70 | 1,300 / 50 |
| **Busy (`TC-PERF-002`)** | 40 | 160 | 160 | 0.00% | 0 | 240.75 | 114.05 | 423.97 | 490.28 | 500.98 | 35.91 | 338.55 | 73.93 | 650 / 40 |
| **Heavy (`TC-PERF-002`)** | 75 | 225 | 225 | 0.00% | 0 | 243.68 | 137.99 | 699.53 | 766.26 | 771.81 | 105.58 | 346.27 | 62.60 | 910 / 30 |
| **Stress (`TC-PERF-002`)** | 100 | 300 | 300 | 0.00% | 0 | 328.22 | 232.08 | 598.92 | 664.43 | 668.62 | 190.45 | 370.23 | 92.00 | 920 / 30 |
| **Pure Write Contention** | 50 | 100 | 100 | 0.00% | 0 | 338.78 | 142.74 | 150.70 | 151.79 | 159.32 | 114.69 | 387.54 | 103.87 | 290 / 20 |

### 2.1 Analysis of Concurrency & Event-Loop Behavior
- **SQLite WAL Serialization Stability:** Because `node:sqlite` runs synchronously inside a single Node.js process on a single WAL connection, concurrent HTTP writes serialize naturally inside the event loop without cross-process lock collisions (`0 SQLITE_BUSY` across 1,085 total HTTP requests including 297 writes).
- **Event-Loop Latency Escalation at Heavy/Stress Tiers:** Synchronous SQLite execution causes Node.js event-loop p99 lag to rise from `21.73 ms` (5c) → `38.93 ms` (20c) → `105.58 ms` (75c) → **`190.45 ms`** (100c). While acceptable for a ~20–40 concurrent-user branch pilot, single-process horizontal scaling is blocked by SQLite + in-memory WebSocket/rate-limit/idempotency state.

### 2.2 WebSocket Real-Time Fan-Out Latency (`TC-PERF-002`)
- **Setup:** 8 authenticated staff WebSocket clients + 1 authenticated member WebSocket client joined to the same conversation room on `/ws/messaging` (using first-message `{ type: 'auth', token }` handshake).
- **Test:** 25 sequential member messages posted via `POST /api/portal/me/conversations/:id/messages`; measured round-trip delivery time to staff WebSocket listener.
- **Results:**
  - **Delivery Reliability:** `25 / 25` (`100%`)
  - **Latency:** p50 = **`2.62 ms`**, p95 = **`3.50 ms`**, p99 = **`5.65 ms`**, Max = **`5.65 ms`**.

---

## 3. `TC-PERF-003` — SEARCH & CONCURRENT FILE UPLOAD BENCHMARKS

### 3.1 Full-Text Search (FTS5) vs Unindexed `LIKE` Search Across 1,050–1,200 Records
*(10 concurrent workers × 10 queries = 100 searches per endpoint across 6 cooperative keywords.)*

| Endpoint | Indexing Strategy | Dataset Size | Throughput (req/s) | p50 (ms) | p95 (ms) | p99 (ms) | Max (ms) | Error Rate | Event Loop p99 (ms) |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `GET /api/documents?search=...` | **SQLite FTS5** (`documents_fts`) | 1,050 rows | 181.51 | 55.32 | **64.93** | 73.33 | 77.63 | 0.00% | 30.70 |
| `GET /api/knowledge?search=...` | **SQLite FTS5** (`knowledge_articles_fts`) | 1,050 rows | 212.59 | 47.50 | **55.96** | 63.55 | 74.22 | 0.00% | 24.08 |
| `GET /api/tasks?search=...` | **Unindexed `LIKE %...%`** (`src/server/routes/tasks.ts:240-245`) | 1,200 rows | **51.18** | 197.32 | **246.55** | 251.97 | 270.74 | 0.00% | 65.60 |

- **Observation (`QA-D-010`):** FTS5-backed searches (`documents`, `knowledge_articles`) perform **~3.8× to 4.4× faster** than `LIKE %...%` task search (`55–65 ms` p95 vs `246.55 ms` p95). At 10,000+ historical tasks, unindexed `LIKE` scans will degrade past 1 second and stall the single-threaded Node event loop.

### 3.2 Concurrent File Upload Throughput (10× Simultaneous 2 MB Valid PDFs)
- **Payload:** 10 concurrent `POST /api/documents` multipart uploads, each carrying a valid `2,097,137`-byte (`2.00 MB`) PDF (`20.00 MB` aggregate).
- **Measured Results:**
  - **Success Rate:** `10 / 10` (`HTTP 201 Created`, `0%` errors, `0` `SQLITE_BUSY`)
  - **Total Batch Wall Time:** `289.77 ms`
  - **Aggregate Throughput:** **`69.02 MB/s`**
  - **Individual Upload Latency:** p50 = `271.64 ms`, p95 = `287.49 ms`, Max = `287.49 ms`
  - **Memory Spike Observation (`QA-D-010`):** Node RSS surged from `428.23 MB` to **`510.94 MB`** (`+82.7 MB` for 20 MB of concurrent uploads) because Multer uses `memoryStorage()` across upload handlers (`documents.ts`, `portalMember.ts`, `serviceApplications.ts`). Under maximum allowed file sizes (10–25 MB × multiple concurrent users), in-memory buffering risks Node OOM crashes on memory-constrained VPS hosts (e.g., 1–2 GB RAM).

---

## 4. CAPACITY & SCALING VERDICT

1. **Controlled Branch Pilot (10–30 Concurrent Users):** **Technically viable** on a single Node.js + WAL SQLite host (`2–4 GB RAM`, SSD) once `globalApiLimiter` NAT behavior (`QA-D-010`) and Stage B/C/D P0 blockers are remediated.
2. **Multi-Branch / High-Concurrency Production (75+ Concurrent Users / Multi-Instance HA):** **Not viable on single-process SQLite + in-memory state** — requires migrating to a client-server RDBMS (PostgreSQL or SQL Server), externalizing rate-limit/idempotency/WS pub-sub state (e.g., Redis), switching Multer to disk-streaming temp storage, and adding FTS5 indexing to `tasks`.

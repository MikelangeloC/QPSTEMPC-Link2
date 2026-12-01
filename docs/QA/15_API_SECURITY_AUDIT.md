# QPSTEMPC LINK — STAGE C AUDIT REPORT: API SECURITY & OWASP BASELINE

**Report ID:** `QA-STAGE-C-15`  
**Audit Date:** 2026-11-28  
**Audit Scope:** Full Express Route Surface Sweep (312 mounted routes / 24 routers), Unauthenticated Access Rejection (`TC-API-001`), Input Validation / Mass Assignment / Malformed JSON (`TC-API-002`), Rate Limiting (`TC-API-003`), `/api/docs` Parity (`TC-API-004`), SQLi & FTS5 Injection (`TC-SEC-001`), XSS & Static Sink Audit (`TC-SEC-002`), Production Security Headers & CSP (`TC-SEC-004`), SSRF Protection (`TC-SEC-005`), Error & Secret Hygiene (`TC-SEC-006`), Broadcasts API-vs-UI Governance (`TC-SEC-007`)  
**Tested Source Snapshot SHA-256:** `ac4278f7d5cff69af01552ebdee9a91f6f505b265b7fbede805839e5ab6dbcbf`  
**Execution Environment:** Isolated temporary DBs (`NODE_ENV=test` & `NODE_ENV=production`) under `/tmp/qpstempc-qa-stage-c/run-c3-api/`  
**Evidence Harness:** `audit-c3-api-owasp.ts` → `/tmp/qpstempc-qa-stage-c/evidence-c3-api.json`

---

## 1. EXECUTIVE SUMMARY

Programmatic traversal of `createApp()` enumerated **312 live mounted routes** across all 24 Express routers and static discovery handlers. Sweeping **100% of all 276 protected API routes without credentials returned zero unauthenticated leaks (`TC-API-001` PASS)**. Parameterized SQLite queries and FTS5 sanitization withstood all 15 SQLi/FTS5 probes with zero `500` errors (`TC-SEC-001` PASS), frontend source scanning confirmed **zero `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `document.write`, `eval`, or `new Function` sinks (`TC-SEC-002` PASS)**, and production error responses suppressed stack traces and secrets cleanly (`TC-SEC-006` PASS).

However, **one High-severity vulnerability (`QA-C-005`)**, **one Medium-severity configuration vulnerability (`QA-C-013`)**, **one Low-severity input-handling defect (`QA-C-014`)**, and **two governance/documentation findings (`QA-B-009` / `TC-API-004`)** were confirmed:
1. **`QA-C-005` (High — Confirmed Vulnerability, `TC-SEC-005`):** **SSRF filter bypass** in `isSafeExternalUrl()` (`src/server/services/messagingService.ts:102-133, 452`) via IPv4-mapped IPv6 hex normalization (`http://[::ffff:127.0.0.1]/` → `[::ffff:7f00:1]`, `http://[::ffff:169.254.169.254]/` → `[::ffff:a9fe:a9fe]`), unchecked DNS resolution/rebinding (`http://127.0.0.1.nip.io/` saved with `HTTP 200 OK`), and unblocked HTTP redirects (`fetch` defaults to `redirect: 'follow'`).
2. **`QA-C-013` (Medium — Confirmed Vulnerability, `TC-SEC-004`):** Production HTTP responses **omit both `X-Frame-Options` and CSP `frame-ancestors`** (no clickjacking protection) and expose **`X-Powered-By: Express`**.
3. **`QA-C-014` (Low — Confirmed Software Defect, `TC-API-002`):** Malformed JSON bodies (`body-parser` `SyntaxError`, `entity.parse.failed`) and unexpected multipart fields (`MulterError: LIMIT_UNEXPECTED_FILE`) fall through `errorHandler.ts` as **HTTP `500 INTERNAL_ERROR`** instead of HTTP `400`.
4. **`TC-API-004` (Info/Low Drift):** `/api/docs` documents **23 groups / 218 entries** compared to **312 mounted Express routes** (94 route/method entries omitted or drifted), though `/api/docs` is properly protected (`401` unauthenticated in `production`).
5. **`TC-SEC-007` (`QA-B-009` Reconfirmed):** All 29 `/api/broadcasts/*` endpoints enforce `broadcasts.read`/`write`/`approve` RBAC properly on the backend, while `MemberBroadcastsPage.tsx` remains unimported/unmounted in `src/App.tsx`.

---

## 2. DETAILED RUNTIME TEST MATRIX

| Check ID | Catalog Ref | Scope / Probes | Observed Runtime Evidence | Status | Defect |
|---|---|---|---|---|---|
| `API-UNAUTH-SWEEP` | `TC-API-001` | All 276 protected routes across 312 mounted routes (0 credentials) + `/api/docs` in prod | `unauthLeaks: []` (0/276 leaks); prod `/api/docs` unauth → `401` | **PASS** | — |
| `API-INPUT-VALIDATION` | `TC-API-002` | Malformed JSON, negative/huge pagination, mass assignment on profile, unexpected Multer field | Pagination clamped (`200`), mass assignment ignored, **but** malformed JSON → **`500`** and `MulterError` → **`500`** | **FAIL** | **`QA-C-014`** |
| `SEC-SQLI-FTS5` | `TC-SEC-001` | 5 SQLi + malformed FTS5 payloads × 3 search endpoints (`/org/search`, `/tasks`, `/portal-admin/members`) | 15/15 returned `200`, `any500: false`, `users` table intact | **PASS** | — |
| `SEC-XSS-STATIC` | `TC-SEC-002` | Full static scan of `src/` (excluding `server/`) + prod CSP header | 0 dangerous DOM sinks (`dangerouslySetInnerHTML`/`innerHTML`/`eval`); prod CSP `script-src 'self'; object-src 'none'` | **PASS** | — |
| `SEC-HEADERS-PROD` | `TC-SEC-004` | Production HTTPS response headers (`GET /api/health`) | CSP, `nosniff`, HSTS (`max-age=31536000; includeSubDomains`), `Referrer-Policy`, `Permissions-Policy` present; **missing `X-Frame-Options` & `frame-ancestors`; `X-Powered-By: Express` exposed** | **FAIL** | **`QA-C-013`** |
| `SEC-SSRF` | `TC-SEC-005` | 17 SSRF URL vectors against `isSafeExternalUrl()` + live `PATCH /api/admin/integrations/:id` | Loopback/RFC1918/decimal/hex/octal/`[::1]`/`file://` blocked; **BYPASSED by `[::ffff:127.0.0.1]`, `[::ffff:169.254.169.254]`, and `127.0.0.1.nip.io` (`PATCH` → `200 OK`)** | **FAIL** | **`QA-C-005`** |
| `SEC-ERROR-HYGIENE` | `TC-SEC-006` | Production `404` & invalid-ID errors + secret regex scan | Clean JSON `{"error":"...","code":"NOT_FOUND"}`; zero stack traces, file paths, or secret markers | **PASS** | — |
| `AUTH-RATELIMIT-PROD` | `TC-API-003` | 32-request burst to `POST /api/auth/login` in `NODE_ENV=production` | `429` enforced starting at request #31; `/api/health` exempt | **PASS** | — |
| `SEC-BROADCASTS-API` | `TC-SEC-007` | `/api/broadcasts/*` RBAC check + `src/` mount grep | RBAC enforced (`employee` read `200`, `auditor` write `403`, `approve` restricted); `MemberBroadcastsPage.tsx` still unmounted in `App.tsx` | **FAIL** *(Governance)* | `QA-B-009` |
| `API-DOCS-PARITY` | `TC-API-004` | Compare `/api/docs` array entries vs mounted Express stack | `/api/docs`: 23 groups / 218 entries vs 312 live mounted routes (94 omitted/drifted) | **FAIL** *(Low)* | Doc Drift |

---

## 3. CONFIRMED DEFECTS & ROOT CAUSE ANALYSIS

### 3.1 `QA-C-005` — SSRF Filter Bypass via IPv4-Mapped IPv6 Hex Normalization, DNS Rebinding & HTTP Redirects (High — Confirmed Vulnerability)
- **Affected Source Path:** `src/server/services/messagingService.ts:102-133, 452`
- **Root Cause:**
  1. Node's WHATWG `new URL('http://[::ffff:127.0.0.1]/')` normalizes IPv4-mapped IPv6 addresses to compressed hex form (`[::ffff:7f00:1]` and `[::ffff:a9fe:a9fe]` for cloud metadata `169.254.169.254`). Because `isSafeExternalUrl()` checks only IPv4 dotted quads and `::1`/`fc`/`fd`/`fe80` prefixes, both loopback and AWS/GCP metadata IPv4-mapped IPv6 addresses return `{ ok: true }`.
  2. `isSafeExternalUrl()` performs only lexical hostname inspection without resolving DNS (`dns.lookup(..., { all: true })`) before outbound dispatch — allowing any external hostname pointing to `127.0.0.1` or `169.254.169.254` (e.g., `http://127.0.0.1.nip.io/`) to be saved via `PATCH /api/admin/integrations/:id` (`HTTP 200 OK`) and fetched.
  3. `fetchFn(rawUrl, ...)` at `messagingService.ts:452` does not specify `redirect: 'error'` (or manual redirect re-validation), so a `302 Found` from a public host to an internal endpoint would be followed automatically.
- **Reproducible Evidence (`evidence-c3-api.json`):**
  - `isSafeExternalUrl('http://[::ffff:127.0.0.1]/')` → `{"ok":true,"parsed":"http://[::ffff:7f00:1]/"}`
  - `isSafeExternalUrl('http://[::ffff:169.254.169.254]/')` → `{"ok":true,"parsed":"http://[::ffff:a9fe:a9fe]/"}`
  - `PATCH /api/admin/integrations/1` with `{"endpointUrl":"http://127.0.0.1.nip.io/hook"}` → **`HTTP 200 OK`** (while `http://169.254.169.254/latest/meta-data/` returned `400`).
- **Recommended Remediation (Post-Audit):** Block all `::ffff:` IPv4-mapped IPv6 addresses (or decode the 32-bit hex suffix and validate through the IPv4 private/loopback/link-local filter), require `https:` for production integration endpoints, resolve DNS and validate all resolved IPs immediately prior to outbound requests, and pass `redirect: 'error'` to `fetch`.

### 3.2 `QA-C-013` — Missing Clickjacking Protection & `X-Powered-By` Disclosure in Production (Medium — Confirmed Vulnerability)
- **Affected Source Path:** `src/server/app.ts:40-85`
- **Observed Production Headers:** `x-powered-by: Express`; `x-frame-options: null`; CSP lacks `frame-ancestors`.
- **Recommended Remediation (Post-Audit):** Call `app.disable('x-powered-by')` and add `frame-ancestors 'self'` (or an explicit env-configured allowlist when embedded in authorized portals) alongside `X-Frame-Options: SAMEORIGIN` in production.

### 3.3 `QA-C-014` — Malformed JSON & Unexpected Multipart Fields Return HTTP 500 (Low — Confirmed Software Defect)
- **Affected Source Path:** `src/server/middleware/errorHandler.ts`
- **Reproducible Evidence:**
  - `POST /api/auth/login` with malformed JSON `{"email": "broken` → **`HTTP 500`** (internal log: `SyntaxError: Unterminated string in JSON ... type: 'entity.parse.failed', status: 400`).
  - `POST /api/applications/public/membership` with wrong multipart field name `attachments` → **`HTTP 500 INTERNAL_ERROR`** (internal log: `MulterError: Unexpected file field, code: 'LIMIT_UNEXPECTED_FILE'`).
- **Recommended Remediation (Post-Audit):** Explicitly map `entity.parse.failed` (`SyntaxError` with `status === 400`) and `MulterError` instances to clean `HTTP 400` responses in `errorHandler.ts`.

# QPSTEMPC LINK — STAGE C AUDIT REPORT: FILE UPLOAD & DOWNLOAD SECURITY

**Report ID:** `QA-STAGE-C-17`  
**Audit Date:** 2026-11-28  
**Audit Scope:** All 4 File Upload & Download Subsystems — Controlled Document Repository (`src/server/routes/documents.ts`), Member Portal / MCC Attachments (`src/server/routes/portalMember.ts`, `src/server/routes/internalMemberComms.ts`), Online Service & Membership Application Attachments (`src/server/routes/serviceApplications.ts`), and CMS Media Library (`src/server/routes/webContent.ts`); Magic-Byte Validation, Extension/Double-Extension Filtering, Empty/Oversized File Rejection, Path Traversal Sanitization, Cross-Member/Cross-Department Authorization, Missing Disk File Handling, Malware Scanning (`scan_status`), Response Headers, and Download Audit Logging  
**Tested Source Snapshot SHA-256:** `ac4278f7d5cff69af01552ebdee9a91f6f505b265b7fbede805839e5ab6dbcbf`  
**Execution Environment:** Isolated temporary DBs and isolated `STORAGE_ROOT` directories under `/tmp/qpstempc-qa-stage-c/run-c5-file-offline-audit/` (zero writes to `./data/`; strictly read-only on source code)  
**Evidence Harnesses:** `audit-c5-file-offline-audit.ts` (`evidence-c5-file-offline-audit.json`), `audit-c5b-micro.ts` (`evidence-c5b-micro.json`), `audit-c5c-app-att.ts` (`evidence-c5c-app-att.json`)

---

## 1. EXECUTIVE SUMMARY

| Subsystem | Magic-Byte / Type Validation | Traversal & Storage Isolation | Cross-Account / Cross-Dept Authz | Download Headers & AV Quarantine | Download Audit Trail | Overall Verdict |
|---|---|---|---|---|---|---|
| **MOD-10 Controlled Documents** (`documents.ts`) | **PASS** (0-byte, `.exe`, `.pdf.exe`, PDF/PNG/DOCX spoofs all `400`) | **PASS** (UUID randomized inside storage root) | **PASS** (cross-dept `403`) | **PASS** (`attachment`, `nosniff`) | **PARTIAL** *(grants/denials omit audit)* | **PASS** *(Core file controls)* |
| **MOD-20 CMS Media Library** (`webContent.ts`) | **PASS** (SVG & HTML-as-PNG `400`; valid PNG `201`) | **PASS** (`..%2F..%2Fpackage.json` `404`; strict filename regex) | **PASS** (public asset GET; manage gated by `portal.content.manage`) | **PASS** (`image/png`, `nosniff`) | N/A (public static media) | **PASS** |
| **MOD-15/16 Portal & MCC Attachments** (`portalMember.ts`, `internalMemberComms.ts`) | **PASS** (SVG-as-JPG `400`; SHA-256 computed) | **PASS** (UUID randomized inside `storageRoot`) | **PASS** (Member B `404`; MKT staff on HRC conv `403`) | **FAIL (`QA-C-010`)** — `scan_status='scanner_unavailable'` served `200 OK` | **FAIL (`QA-C-012`)** — 0 audit rows on 2 downloads | **FAIL** |
| **MOD-17 Service & Membership App Attachments** (`serviceApplications.ts`) | **PASS** *(Note: wrong multipart field triggers `500` via `QA-C-014`)* | **PASS** (UUID storage; missing disk file → `404 FILE_MISSING`) | **PASS** (Member B `404`) | **FAIL (`QA-C-010`, `QA-C-011`)** — `Content-Disposition: inline` on PDFs with client MIME; no `scan_status` or `sha256_hash` | **FAIL (`QA-C-012`)** — 0 audit rows on 2 downloads | **FAIL** |

All four upload subsystems enforce solid core perimeter validation against extension abuse, magic-byte spoofing, empty files, path traversal, and cross-member/cross-department attachment downloads (`TC-FILE-001`, `TC-FILE-002`, `TC-FILE-003` **PASS**). However, **three Medium-severity vulnerabilities** were confirmed in the portal and service-application download pipelines (`TC-FILE-004` **FAIL**, `TC-FILE-005` **FAIL**):
1. **`QA-C-010` (Medium — Confirmed Vulnerability, `TC-FILE-004`):** Portal/MCC attachments stored with `scan_status = 'scanner_unavailable'` are served directly (`HTTP 200 OK`) to both members and cooperative staff without antivirus scanning, quarantine enforcement, or warning; Service Application attachments store no `scan_status` or `sha256_hash` metadata at all.
2. **`QA-C-011` (Medium — Confirmed Vulnerability, `TC-FILE-005`):** Both member and staff Service Application attachment download routes (`src/server/routes/serviceApplications.ts:2009, 2864`) unconditionally return **`Content-Disposition: inline`** with the client-supplied `Content-Type` (e.g., `inline; filename="id-proof.pdf"` with `application/pdf`) and incomplete filename header sanitization (stripping only `"` rather than CR/LF/control chars), enabling in-browser rendering of untrusted member-uploaded PDFs/documents in the application origin.
3. **`QA-C-012` (Medium — Confirmed Vulnerability, `TC-FILE-005` / Report `20`):** Downloading sensitive member attachments via Portal/MCC or Service Applications writes **zero rows to `audit_logs`** (`auditLogsAddedOnTwoDownloads: 0`), preventing forensic tracing of who accessed member ID proofs, payslips, and financial statements.

---

## 2. DETAILED RUNTIME TEST MATRIX

| Check ID | Catalog Ref | Test Scenario | Observed Runtime Evidence | Status | Defect |
|---|---|---|---|---|---|
| `FILE-DOCS-SUBSYSTEM` | `TC-FILE-001`, `TC-FILE-003` | Upload `.exe`, `.pdf.exe`, spoofed PDF/PNG/DOCX, and `../../evil-traversal.pdf` to `/api/documents`; test cross-dept & authorized download | Bad ext `400`, double ext `400`, spoofed PDF/PNG/DOCX `400`/`400`/`400`; traversal filename stored as UUID `edd40c04-e235-47d4-a98a-795b0b2b7b7b.pdf` inside `STORAGE_ROOT` (`storedPathOutsideStorage: false`); cross-dept GET `403`; authorized GET `200` with `Content-Disposition: attachment; filename="evil-traversal.pdf"` | **PASS** | — |
| `FILE-ZERO-BYTE` | `TC-FILE-002` | Upload 0-byte `.pdf` to `/api/documents` | Rejected `HTTP 400`, `code: "INVALID_FILE_SIGNATURE"`, `"Uploaded file cannot be empty."` | **PASS** | — |
| `FILE-CMS-SUBSYSTEM` | `TC-FILE-001`, `TC-FILE-003` | Upload `.svg` and HTML-disguised-as-`.png` to CMS media; upload valid PNG; request `..%2F..%2Fpackage.json` | SVG `400`, HTML-as-PNG `400`, valid PNG `201`; traversal GET `404`; valid GET `200 image/png` | **PASS** | — |
| `FILE-PORTAL-SUBSYSTEM` | `TC-FILE-001`, `TC-FILE-004`, `TC-FILE-005` | Upload SVG-as-JPG & valid PDF to Portal conversation; check DB `scan_status` & `sha256`; test Member B, cross-dept MKT staff, authorized Member A, and authorized staff download; count `audit_logs` | SVG-as-JPG `400`, valid PDF `201` (`hasSha256: true`, **`scanStatusInDb: "scanner_unavailable"`**); Member B `404`, MKT cross-dept `403`; **unscanned file served `200 OK` to both member & staff** (`attachment; filename="statement.pdf"`); **`auditLogsAddedOnTwoDownloads: 0`** | **FAIL** | **`QA-C-010`**, **`QA-C-012`** |
| `FILE-APPS-SUBSYSTEM` | `TC-FILE-005` | Download Service Application PDF attachment (`id-proof.pdf`) as Member A, Member B, and Admin; delete backing disk file and re-download; count `audit_logs` | Member B `404 NOT_FOUND` (PASS); missing disk file `404 FILE_MISSING` without stack leak (PASS); Member A & Admin both received `200 OK` with **`Content-Disposition: inline; filename="id-proof.pdf"`** and **`Content-Type: application/pdf`**; **`auditLogsAdded: 0`** | **FAIL** | **`QA-C-011`**, **`QA-C-012`** |
| `FILE-MULTER-FIELD` | `TC-API-002` | Submit unexpected multipart file field name to `POST /api/applications/public/membership` | Returned `HTTP 500 INTERNAL_ERROR` (`MulterError: LIMIT_UNEXPECTED_FILE`) instead of `400` | **FAIL** | `QA-C-014` |

---

## 3. CONFIRMED DEFECTS & ROOT CAUSE ANALYSIS

### 3.1 `QA-C-010` — Unscanned Attachments (`scanner_unavailable`) Served Directly Without Quarantine or AV Integration (Medium — Confirmed Vulnerability)
- **Affected Source Paths:**
  - `src/server/routes/portalMember.ts:2310-2355` (member attachment download)
  - `src/server/routes/internalMemberComms.ts:930-969` (staff attachment download)
  - `src/server/routes/serviceApplications.ts:1985-2012, 2840-2868` (application attachments lack `scan_status` and `sha256_hash` columns/checks)
- **Root Cause:** Although `member_attachments` records `scan_status = 'scanner_unavailable'` when no antivirus engine (e.g., ClamAV) is integrated, download routes only block `scan_status === 'infected'` (or never quarantine `scanner_unavailable`), serving unscanned user-uploaded PDFs/DOCX/XLSX directly to cooperative staff workstations (`HTTP 200 OK`). Service application attachments do not record scan state or cryptographic SHA-256 digests at all.
- **Recommended Remediation (Post-Audit):** Integrate an async malware scanning daemon (e.g., ClamAV / ICAP) with quarantine enforcement (blocking downloads while `pending`/`infected`), add `scan_status` + `sha256_hash` to service application attachments, and require explicit policy-controlled override or fail-closed quarantine in production when the scanner is offline.

### 3.2 `QA-C-011` — Unsafe `Content-Disposition: inline` & Client-Supplied MIME on Service Application Attachment Downloads (Medium — Confirmed Vulnerability)
- **Affected Source Paths:**
  - `src/server/routes/serviceApplications.ts:2008-2010` (`GET /api/applications/me/attachments/:attachmentId`)
  - `src/server/routes/serviceApplications.ts:2863-2865` (`GET /api/applications/staff/attachments/:attachmentId`)
- **Code Evidence:**
  ```ts
  res.setHeader('Content-Type', att.mime_type || 'application/octet-stream');
  res.setHeader('Content-Disposition', `inline; filename="${path.basename(att.original_filename).replace(/"/g, '')}"`);
  ```
- **Impact:** Unlike `documents.ts` (strictly `attachment`) and `portalMember.ts` (restricts `inline` to verified safe image types only), `serviceApplications.ts` serves uploaded PDFs and office files `inline` inside the authenticated cooperative origin and only strips double quotes from `original_filename` (omitting `\r`, `\n`, and semicolon sanitization).
- **Recommended Remediation (Post-Audit):** Default to `Content-Disposition: attachment` for all non-image types (matching `portalMember.ts:2351`), derive `Content-Type` from the server-validated allowlist/magic bytes rather than stored client `mime_type`, and sanitize `filename` against CR/LF/control characters (`[^A-Za-z0-9._-]`).

### 3.3 `QA-C-012` (File Download Audit Portion) — Zero Audit Trail for Member & Application Attachment Downloads (Medium — Confirmed Vulnerability)
- **Affected Source Paths:** `src/server/routes/portalMember.ts:2310-2355`, `src/server/routes/internalMemberComms.ts:930-969`, `src/server/routes/serviceApplications.ts:1985-2012, 2840-2868`
- **Observed Evidence:** Across two authenticated portal attachment downloads and two authenticated service application attachment downloads, `audit_logs` recorded `0` new rows. See Report `20_SECURITY_LOGGING_AND_AUDIT_TRAIL.md` for consolidated security logging findings.

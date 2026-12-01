# QPSTEMPC LINK — System Administration & Operations Manual

## 1. Environment & Deployment Configuration
Configure environment variables (see `.env.example` — never commit real secrets to version control):
- `PORT=3000`
- `NODE_ENV=production`
- `DATABASE_PATH=./data/qpstempc_link.sqlite`
- `STORAGE_ROOT=./data/uploads`
- `BACKUP_DIR=./data/backups`
- `ADMIN_BOOTSTRAP_PASSCODE=` *(optional pre-shared passcode required during initial sys_admin setup)*
- `SESSION_SIGNING_SECRET=` & `MFA_ENCRYPTION_KEY=` *(recommended stable random 32+ byte strings in production)*

### Build & Start Commands
```bash
npm install
npm run build
npm start
```

## 2. Initial System Administrator Bootstrap
When the database starts with zero `sys_admin` accounts, the login screen presents the **Initial System Administrator Setup** form (protected by `ADMIN_BOOTSTRAP_PASSCODE` if set). Once the first administrator account is created, the `/api/auth/bootstrap` endpoint permanently locks (`409 Conflict`).

## 3. User Lifecycle & RBAC Governance
- **Provisioning (`/admin/users`)**: Create employee accounts with unique Employee Codes, roles (`sys_admin`, `management`, `dept_head`, `research_staff`, `employee`), primary department, and temporary passwords (`mustChangePassword = true`).
- **Account Lockout & Recovery**: Accounts automatically lock for 15 minutes after 5 failed logins. Administrators can click **Unlock** or generate a single-use 30-minute **Reset Token** when external SMTP is not configured.
- **RBAC Matrix (`/admin/permissions`)**: Inspect and update granular module permissions (`tasks.*`, `requests.*`, `approvals.*`, `documents.*`, `admin.*`) or create custom roles. `sys_admin` is protected against losing `admin.roles`.

## 4. Backup, Restore Verification & Rollback Procedures
1. Navigate to **Administration → System Health & Backups** (`/admin/health`).
2. Click **Create Live Backup** to run SQLite's online WAL backup API into `BACKUP_DIR`, recording file size and SHA-256 checksum in `backup_records`.
3. Click **Verify Restore** on any snapshot. The server verifies the SHA-256 digest, copies the snapshot to an isolated temporary database file, opens it, and executes:
   - `PRAGMA integrity_check` (must return `ok`)
   - `PRAGMA foreign_key_check` (must return `0` violations)
   - Core table presence check (`departments >= 12`).
4. **Manual Production Restore / Rollback**:
   - Stop the application server (`npm start` process).
   - Back up the current `qpstempc_link.sqlite` file.
   - Replace `DATABASE_PATH` with the verified backup `.sqlite` file from `BACKUP_DIR` (remove stale `-wal` / `-shm` files).
   - Restart the server and verify `/api/health` returns `200 OK` (`status: "ok"`).

## 5. External Integration Boundaries & SQL Server Migration
Navigate to **Administration → Integrations** (`/admin/integrations`) to configure endpoint URLs, trigger live connectivity tests (`QPSTEMPC Connect`, `Microsoft SQL Server Core Bridge`, `Core Cooperative Financials Bridge`, `Facebook Messenger`, `SMTP Mail Relay`, `SMS Gateway`, `Core Membership Registry`, `Antivirus Scanner`), and view the T-SQL migration DDL (`src/server/db/sqlserver-ddl.ts`).

## 6. Member Portal Administration & Verification (`/portal-admin`)
- **Membership Verification Queue**: Review member accounts in `verification_pending`, validate cooperative membership references, and approve (`verified_member`), request clarification, or decline (`contact_verified`). Restricted/suspended status updates immediately notify the member and revoke active sessions upon suspension.
- **Dynamic Inquiry Category & Department Routing Builder**: Create, edit, reorder, activate/deactivate categories, assign default receiving departments and optional default staff assignees, set first-response/resolution SLA targets, and toggle `requires_verified_member` or member reopen windows without code changes.
- **File & Portal Policy Controls**: Configure maximum upload MB, per-member storage quota MB, allowed file extensions, reopen window days, retention policy days, and automatic acknowledgement notices.
- **Help Center & Announcements**: Publish cooperative FAQs, guides, and public or verified-member-only announcements.

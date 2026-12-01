# QPSTEMPC LINK — User Operations Manual

## 1. Getting Started & Authentication
- **First-Time Access**: Sign in with your institutional email and temporary password issued by System Administration. You will be prompted to rotate your temporary password immediately from **Profile & Security Preferences**.
- **Two-Factor Authentication (MFA)**: Open **Profile & Preferences** → click **Set Up Authenticator MFA** → scan the QR code with your authenticator app and enter the 6-digit code. Store the 8 single-use backup codes safely.
- **Password Recovery**: On the login screen, click **Recover Access**. If external SMTP relay is not configured, request a one-time recovery token from your System Administrator and enter it on the reset form.

## 2. Navigation & Workspace Tools
- **Sidebar**: Displays only modules authorized for your role plus shortcuts to all 12 Department Workspaces.
- **Global Search**: Click **Search Workspace** in the top bar to search across tasks, requests, documents, employees, research studies, and knowledge articles.
- **Favorites & Recent**: Click the star icon in the header to pin frequently visited views.

## 3. Core Workflows
### Tasks & Workflows (`/tasks`)
- Switch between **List**, **Kanban**, **Calendar**, and **Timeline** views, and filter by `My Tasks`, `Team`, `Department`, or `All`.
- Tasks with open blocking dependencies cannot be marked `Completed` until prerequisite tasks are completed.
- Department Heads and Management can verify completed tasks (`Verify Completion`) or escalate overdue work.

### Interdepartmental Requests (`/requests`)
- Submit structured requests from your originating department to any of the 12 receiving departments.
- Receiving teams can **Accept**, **Reassign**, **Request Clarification**, **Reject** (notes required), **Escalate**, or **Complete** (resolution notes required).

### Department Workspaces (`/departments`)
- Access dedicated operational hubs for Marketing, Loans, Collection, Accounting, Membership, HR / Compliance, MIS, Satellite Office, Credit Risk, Research and Innovation, Maintenance, and Supplies.
- **Supplies (`SUP`)**: Add catalog items and record atomic issuances/replenishments (overdrafts beyond available stock are blocked).
- **MIS (`MIS`) & Maintenance (`MNT`)**: Track IT assets and preventive facility equipment schedules.

### Approval Center (`/approvals`)
- Submit items into configurable multi-step approval routes.
- Approvers act via **Awaiting My Decision** (`Approve`, `Recommend`, `Return`, `Reject`, `Escalate`). Requesters are blocked by Separation of Duties from acting on their own submissions.

### Documents, Meetings, Research & Projects
- **Documents (`/documents`)**: Upload files (`PDF`, `DOCX`, `XLSX`, `CSV`, `PNG/JPG`, `TXT`), manage versions, set `public_internal`, `department`, or `restricted` visibility, and grant user-level access.
- **Research (`/research`)**: Register studies, build surveys, collect responses, materialize survey responses into datasets, or upload `.csv`/`.xlsx` files for automatic descriptive statistics (mean, median, min, max, standard deviation, frequencies, and missing/duplicate counts).
- **Meetings (`/meetings`)**: Schedule meetings, track RSVPs and attendance, publish minutes/decisions/resolutions, and create action items linked directly to operational tasks.
- **Member Inquiries (`/inquiries`)**: Register walk-in/phone/email inquiries or batch-import `.csv`/`.xlsx` sheets for departmental assignment and resolution tracking.

## 4. QPSTEMPC LINK Member Portal (`/`, `/portal*`)
- **Installable PWA**: Open the Member Portal on mobile or desktop and use the **Install App** button (or browser *Add to Home Screen*) for quick access and offline public announcement/FAQ availability.
- **Self-Service Onboarding**:
  1. Register with full name, mobile number, optional email, password, and RA 10173 Privacy & Terms acceptance (`/portal/register`).
  2. Complete 6-digit OTP contact verification (`/portal/verify-contact`).
  3. Submit cooperative membership reference details (`/portal/verify-membership`) for Membership Department review. *(Never enter ATM PINs, CVVs, banking passwords, or OTPs.)*
- **Two-Way Messaging & Attachments (`/portal/conversations`)**: Start inquiries by category (`Loans`, `Savings`, `Membership`, `Dormitel`, `WebTech`, `General Inquiries`), attach permitted `JPG`/`JPEG`/`PNG`/`PDF` documents with live previews, receive real-time staff updates, request resolution, or reopen within the configured window.
- **Account Security (`/portal/security`)**: Rotate passwords, enroll TOTP Authenticator MFA + backup codes, manage active sessions, and review login history.

## 5. LINK Internal — Member Communications Center (`/member-comms`)
- Switch across the 10 operational inbox views (`All`, `Unassigned`, `My Assigned`, `Department`, `Unread`, `Pending`, `Waiting for Member`, `Waiting for Department`, `Resolved`, `Closed`).
- Send **Public Replies** to members or strictly separated **Internal Notes** visible only to authorized staff.
- Assign or reassign inquiries, refer inquiries to another cooperative department, escalate urgent cases, share authorized attachments, and transition conversation statuses.

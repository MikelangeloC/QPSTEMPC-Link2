# Document 2 (Part C): Module Specifications (Administration, Content, Knowledge & Privacy)

- **Project:** QPSTEMPC LINK (Member Communication and Support System)
- **Prepared for:** Quezon Public School Teachers and Employees Multi-Purpose Cooperative (QPSTEMPC)
- **Section:** Document 2 of 10 (Part C: Modules F1, F2, F5, F6, F7, F8, G1, G2, G5)  

---

## Module F1: Employee Accounts

### 1. Module Identification
- **Module ID:** `F1`
- **Module Name:** Employee Accounts
- **Category:** Administration and Management
- **Scope Status:** Included (Immediate Scope)

### 2. Description and Objectives
Governs the complete lifecycle of internal QPSTEMPC staff accounts, provisioning, updating department/office assignments, managing time-bound temporary cross-department assistance, suspending, and deactivating accounts, under formal HR/Compliance or Management authorization so every internal action is tied to an accountable employee.

### 3. User Roles
- **System Administrator:** Provisions, modifies, suspends, unlocks, and deactivates employee accounts **only upon documented HR/Compliance or Management authorization**.
- **Department Head:** Authorizes time-bound **temporary cross-department assistance** for employees assisting their department; views staff roster within their own department.
- **HR/Compliance & Authorized Management:** Authorizes employee onboarding/offboarding/role changes and reviews employee account status and audit records.
- **All Employees:** Manage their own password and mandatory MFA enrollment (`SEC-FR-001`).

### 4. Functional Requirements
- **ADM-FR-001:** The system shall allow System Administrators to create employee accounts with Employee Code, Full Name, Official Email Address, Position/Title, Role (`F2`), single **Official Department** (selected from the controlled 12-department list), and assigned **Branch / Satellite Office** (selected from the controlled office reference list), plus an authorization reference/note from HR/Compliance or Management.
- **ADM-FR-002:** The system shall enforce that each employee holds exactly **one official department** at a time.
- **ADM-FR-003:** The system shall support recording **Temporary Cross-Department Assistance** grants with Target Department, Start Date, End Date, Reason, and authorizing **Department Head**; upon reaching the End Date, temporary access shall automatically expire without manual intervention.
- **ADM-FR-004:** The system shall require newly provisioned employees to set a strong personal password and complete mandatory **Multi-Factor Authentication (MFA)** enrollment upon initial sign-in.
- **ADM-FR-005:** The system shall allow suspending or deactivating an employee account (immediately terminating all active sessions) and shall properly handle any conversations currently assigned to the deactivated employee by prompting reassignment or returning them to the department's Unassigned Queue.
- **ADM-FR-006:** The system shall never permanently delete an employee account that has historical messages, approvals, or audit entries; historical accountability must remain intact through deactivation.

### 5. Detailed Workflows
1. **Employee Onboarding:** HR/Compliance or Management authorizes access. System Administrator creates Employee Account with official department, satellite office, role, and authorization reference. System issues temporary onboarding credentials. Employee signs in, sets strong password, enrolls MFA, and gains access strictly to authorized department screens.
2. **Temporary Cross-Department Assistance:** Loans Department faces peak volume. Loans Department Head authorizes a Marketing Officer to assist Loans for 14 days. Authorization recorded with Start Date and End Date. During those dates, employee can work the Loans inbox. On End Date + 1, system automatically revokes Loans access and logs expiration in Audit Trail.
3. **Employee Offboarding / Suspension:** HR/Compliance or Management directs deactivation. System Administrator deactivates account. Active sessions terminate immediately. Open assigned conversations are flagged for Department Head reassignment.

### 6. Screen and Interface Descriptions
- **Employee Directory & Account Management Screen:** Searchable, filterable list by Department, Branch/Satellite Office, Role, and Status (`Active`, `Locked`, `Suspended`, `Deactivated`), with actions to Create Account, Edit Assignment, Manage Temporary Access, Unlock Account, Reset Password/MFA, and Suspend/Deactivate.

### 7. Business Rules
- `BR-061`: System Administrators may provision, modify, suspend, or deactivate employee accounts only upon proper HR/Compliance or Management authorization.
- `BR-062`: Each employee belongs to exactly one official department at a time; Satellite Office is tracked separately as physical workplace location.
- `BR-063`: Temporary cross-department assignments require concerned Department Head authorization and mandatory start and end dates, with automatic expiration.

### 8. Data Fields and Information Requirements
- Employee Code, Full Name, Official Email, Position Title, Role Tier, Official Department (1 of 12), Assigned Branch/Satellite Office, Account Status, MFA Status, Authorization Reference Note, Temporary Cross-Department Grants (Target Department, Authorizing Department Head, Start Date, End Date, Status), Created/Modified Audit Metadata.

### 9. Notifications
- Onboarding activation alert to new employee; lock/unlock/deactivation security alerts to System Admin and HR/Compliance; expiration notice to Department Head when temporary cross-department access is about to expire or expires.

### 10. Error and Exception Handling
- Attempting to set a temporary assignment End Date earlier than Start Date: rejected with inline error.
- Attempting to deactivate the sole remaining active System Administrator account: blocked to prevent administrative lockout.

### 11. Access Restrictions
- Employee account provisioning and modification restricted strictly to System Administrators acting on documented authorization; Department Heads may authorize temporary access for their own department only.

### 12. Reports and Outputs
- Feeds Employee Access & Temporary Cross-Department Assignment oversight views and Audit Trails (`F6`).

### 13. Acceptance Criteria
- Employee cannot hold two official departments simultaneously; temporary cross-department access works only between its start and end dates and expires automatically; deactivating an employee immediately revokes sessions and protects open conversations from becoming orphaned.

---

## Module F2: User Roles and Permissions

### 1. Module Identification
- **Module ID:** `F2`
- **Module Name:** User Roles and Permissions
- **Category:** Administration and Management
- **Scope Status:** Included (Immediate Scope)

### 2. Description and Objectives
Defines and enforces the role-based access control framework across QPSTEMPC LINK so every internal employee, supervisor, executive, compliance officer, administrator, member, and guest receives strictly the minimum access necessary for their duties, protecting department isolation and separation of duties.

### 3. User Roles
- **System Administrator (with Management authorization):** Configures and maintains role permission assignments within governance boundaries.
- **Authorized Management & HR/Compliance:** Reviews role definitions, permission changes, and separation-of-duties compliance.

### 4. Functional Requirements
- **ADM-FR-007:** The system shall support the confirmed role tiers:
  - Guest / Prospective Member
  - Cooperative Member (Unverified)
  - Cooperative Member (Verified; Kamay-ari)
  - Regular Employee / Department Staff
  - Department Head
  - Authorized Management / Executive
  - Compliance / Audit Reviewer
  - System Administrator
- **ADM-FR-008:** The system shall enforce permissions strictly at the system level on every screen, action, report, and file download, not merely by hiding navigation links.
- **ADM-FR-009:** The system shall enforce hard **Separation of Duties** guardrails so that:
  - System Administrators do not automatically hold content approval authority (Announcements `D4`, Website/FAQ `G1`) or loan policy approval authority (`C2`).
  - No role, including System Administrators, can edit or delete Audit Trail entries (`F6`).
  - Department Heads and Regular Staff remain confined to their own department's conversations and reports (except active time-bound temporary cross-department assignments).
- **ADM-FR-010:** Every role assignment or permission modification shall be recorded in the immutable Audit Trail (`F6`) with prior value, new value, acting administrator, and authorization note.

### 5. Detailed Workflows
1. Management/HR approves a role update for an employee (e.g., promotion from Regular Employee to Department Head).
2. System Administrator updates the employee's role with authorization note. System immediately applies updated permissions on next action/session refresh and records change in Audit Trail.

### 6. Screen and Interface Descriptions
- **Roles & Permissions Matrix Screen (System Administration):** Clear table displaying each Role Tier against functional capabilities (Communication, Membership Verification, Loan Calculator/Policy, Announcements/Content, Reporting, Audit, System Admin) with separation-of-duties locks visually marked.

### 7. Business Rules
- `BR-064`: External member roles and internal employee roles are strictly segregated; an account cannot simultaneously hold an external member session and internal staff administrative rights through the same portal surface.
- `BR-065`: Final granular authorization exceptions (such as exact Management confidentiality masks) remain **TBD by management**.

### 8. Data Fields and Information Requirements
- Role Code & Name, Role Category (`External` vs. `Internal`), Permission Flags per Module, Separation-of-Duties Lock Indicators, Assigned User Count, Last Modified By & Timestamp.

### 9. Notifications
- Security notification to HR/Compliance and Management whenever privileged roles (Department Head, Management, Compliance, System Administrator) are assigned or modified.

### 10. Error and Exception Handling
- Unauthorized action attempts always return a clear, neutral *"Access Restricted"* notice and record an unauthorized-access event in Audit Trails (`F6`).

### 11. Access Restrictions
- Viewing role definitions limited to System Administrator, Compliance/Audit Reviewer, and Authorized Management; modifying role assignments restricted to System Administrator upon proper authorization.

### 12. Reports and Outputs
- Exportable User-to-Role and Permission Review summary for periodic CDA/Compliance access audits.

### 13. Acceptance Criteria
- Every role tier enforces its documented permissions across all modules; System Administrator cannot approve announcements or loan policy without explicit separate Management authorization; all permission changes are audited.

---

## Module F5: System Administration

### 1. Module Identification
- **Module ID:** `F5`
- **Module Name:** System Administration
- **Category:** Administration and Management
- **Scope Status:** Included (Immediate Scope)

### 2. Description and Objectives
Provides a controlled administrative hub for maintaining operational reference lists, configurable system parameters (SLA targets, attachment limits, security thresholds, retention rules), inquiry routing rules, and scheduled maintenance notices, replacing the excluded standalone Department (`F3`) and Branch/Satellite Office (`F4`) management modules with lightweight controlled reference lists.

### 3. User Roles
- **System Administrator:** Manages technical settings, reference lists, routing configuration, and maintenance schedules upon Management approval.
- **Authorized Management & Compliance:** Reviews configuration state and approves policy parameters before implementation.

### 4. Functional Requirements
- **ADM-FR-011:** The system shall maintain **controlled reference lists** for:
  - QPSTEMPC's **12 Official Departments** (used by Employee Accounts `F1`, Department Routing `A3`, Referrals `A11`, Knowledge Base `G2`, and Reporting).
  - **Branches and Satellite Offices** (used by Employee Accounts `F1`, Member Account Creation `B2`, Member Profiles `A12`/`B6`, and Verification `B3`).
- **ADM-FR-012:** The system shall provide centralized configuration screens for management-approved operational parameters, including:
  - Inquiry Categories, Subcategories, and Department Routing mappings (`A3`)
  - SLA First-Response and Resolution Targets per Department & Priority (`A10`)
  - Permitted Attachment File Formats and Maximum Size Limits (`A8`)
  - Security Parameters (password complexity rules, failed-login lockout thresholds, idle session timeout durations, and Member MFA policy toggles; exact thresholds **TBD by management**)
  - Data Retention Schedules (exact retention periods **TBD by management and regulatory requirements**)
  - Scheduled Maintenance Windows and Maintenance Notice Banners
- **ADM-FR-013:** Every configuration change shall require confirmation and be permanently recorded in the Audit Trail (`F6`) with old and new values.
- **ADM-FR-014:** System Administration controls shall clearly separate **technical system configuration** from **business policy/content approval** (Announcements `D4`, Website/FAQ `G1`, Loan Products `C2`).

### 5. Detailed Workflows
1. Management approves an updated SLA threshold or attachment size limit. System Administrator opens **System Administration > Operational Settings**. Updates the parameter and enters brief change reference. Saves. The change takes effect immediately and is logged in the Audit Trail.
2. Scheduled maintenance planned. System Administrator schedules maintenance banner under System Notifications (`F8`). Users receive advance notice before maintenance begins.

### 6. Screen and Interface Descriptions
- **System Administration Console:** Clear categorized tabs (*Reference Lists: Departments & Offices*, *Routing & Categories*, *SLA Settings*, *File & Attachment Rules*, *Security & Retention Settings*, *Maintenance Notices*).

### 7. Business Rules
- `BR-066`: All 12 cooperative departments and physical branches/satellite offices are maintained as controlled reference lists, not free-text entries, to guarantee clear routing and accurate reporting.
- `BR-067`: All numeric thresholds (SLA durations, file limits, lockouts, timeouts, retention windows) remain configurable and **TBD by management**.

### 8. Data Fields and Information Requirements
- Reference List Entries (Code, Display Name, Active Flag), Setting Key, Current Value, Previous Value, Effective Date, Updated By, Authorization/Change Note.

### 9. Notifications
- Notifies Compliance/Management when security-sensitive settings (lockout rules, MFA policy, retention windows, attachment restrictions) are modified.

### 10. Error and Exception Handling
- Out-of-bounds configuration inputs (e.g., negative SLA hours or no-byte file limit) are blocked with clear validation messages.
- Deactivating a reference list item (e.g., a closed satellite office) prevents future selection while preserving historical records intact.

### 11. Access Restrictions
- Strictly restricted to System Administrator for editing; read-only visibility available to Authorized Management and Compliance/Audit Reviewer.

### 12. Reports and Outputs
- Configuration Change Log accessible within Audit Trails (`F6`).

### 13. Acceptance Criteria
- Controlled reference lists properly feed employee accounts, member profiles, and routing; modifying any operational parameter updates system behavior without breaking historical records and writes an immutable audit log entry.

---

## Module F6: Audit Trails

### 1. Module Identification
- **Module ID:** `F6`
- **Module Name:** Audit Trails
- **Category:** Administration and Management
- **Scope Status:** Included (Immediate Scope)

### 2. Description and Objectives
Maintains a tamper-evident, chronological, **strictly immutable** record of every security-relevant, governance, and sensitive operational event across QPSTEMPC LINK to uphold employee accountability, internal controls, CDA governance expectations, and RA 10173 compliance.

### 3. User Roles
- **Authorized Management / Executive:** Read-only access to search, filter, and export audit records.
- **Compliance / Audit Reviewer (HR/Compliance):** Read-only access to search, filter, and export audit records for oversight and compliance inspections.
- **Designated System Administrators:** Read-only viewing access subject to separation of duties (**no ability to alter, hide, or delete any audit entry**).

### 4. Functional Requirements
- **ADM-FR-015:** The system shall maintain strictly **immutable** Audit Trails: no user role, including System Administrators, shall be permitted to edit, overwrite, suppress, or delete audit entries.
- **ADM-FR-016:** The system shall automatically log, at minimum, the following event categories:
  - Authentication events (successful sign-ins, failed sign-ins, MFA verifications, account lockouts, password resets, sign-outs)
  - Employee account lifecycle changes (`F1`) and Role/Permission changes (`F2`)
  - Temporary cross-department access authorizations and expirations (`F1`)
  - Membership Verification submissions, document requests, approvals, and rejections (`B3`)
  - Member Profile changes (both self-service edits and staff-approved verified field updates `B6`)
  - Conversation Routing, Assignments/Reassignments, Department Referrals (sent, accepted, returned), and Escalations (`A3`, `A4`, `A11`)
  - Governance approvals and rejections (Announcements `D4`, Website/FAQ `G1`, Knowledge Base `G2`, Loan Products & Calculator Policies `C2`)
  - Sensitive file/attachment uploads and downloads (`A8`, `B3`)
  - Unauthorized access attempts and System Administration setting changes (`F5`)
  - Data Privacy Notice publications and member/guest consent acceptances (`G5`)
- **ADM-FR-017:** Every audit record shall capture Event Timestamp (standardized), Actor Identity & Role, Actor Department, Action Type, Affected Entity/Record Reference, Before/After Summary (for modifications), Outcome (`Success` / `Denied` / `Failed`), and Origin Details (where appropriate for security investigation).
- **ADM-FR-018:** Authorized reviewers shall be able to filter Audit Trails by Date Range, Actor, Role, Department, Event Category, Entity Reference, and Outcome, and export filtered audit logs (printable summary and spreadsheet export), with every audit export itself logged.

### 5. Detailed Workflows
1. Any auditable action occurs anywhere in the system. System automatically writes an immutable audit entry as part of the action.
2. Compliance Officer opens **Audit Trails**. Filters for *"Member Verification Decisions"* over the last quarter. Reviews timestamps, reviewers, and outcomes. Exports audit extract for CDA/internal review.

### 6. Screen and Interface Descriptions
- **Audit Trail Explorer:** Filter bar (Date Range, Action Category, Actor, Department, Outcome, Keyword/Reference), paginated chronological ledger, expandable detail drawer showing before/after changes, and Export action. No Edit or Delete buttons exist anywhere on this screen.

### 7. Business Rules
- `BR-068`: Audit trails are strictly append-only and immutable across all roles, including System Administrators.
- `BR-069`: Audit log retention periods and archival policies are **TBD by management and applicable regulatory requirements**.

### 8. Data Fields and Information Requirements
- Audit Event ID, Event Timestamp, Actor ID / Name / Role / Department, Action Code & Description, Target Module & Record Reference, Change Summary (Before/After), Outcome, Reason/Authorization Note (where applicable).

### 9. Notifications
- High-severity audit events (repeated failed logins, unauthorized access attempts, privileged role modifications) automatically trigger System Notifications (`F8`).

### 10. Error and Exception Handling
- Sensitive credential values (such as passwords, MFA secrets, or OTP codes) must **never** be written into audit log details.

### 11. Access Restrictions
- Read-only access limited strictly to Authorized Management, Compliance/Audit Reviewers (HR/Compliance), and designated System Administrators, subject to separation of duties. Regular staff and members have no access.

### 12. Reports and Outputs
- Filterable Audit Trail exports (printable and spreadsheet format).

### 13. Acceptance Criteria
- All required event types generate complete, accurate audit entries; no UI control or administrative action can edit or delete an existing audit record; passwords and secrets never appear in audit logs.

---

## Module F7: Activity Monitoring

### 1. Module Identification
- **Module ID:** `F7`
- **Module Name:** Activity Monitoring
- **Category:** Administration and Management
- **Scope Status:** Included (Immediate Scope)

### 2. Description and Objectives
Gives authorized operational leaders, Compliance, and System Administrators real-time, role-appropriate visibility into active platform usage, authentication/security health, queue backlogs, and pending approvals so emerging operational bottlenecks or unusual activity can be spotted early.

### 3. User Roles
- **Department Head:** Sees activity monitoring indicators scoped strictly to their own department (active team workload, unassigned queue age, approaching SLAs, pending referrals).
- **Authorized Management / Executive:** Sees cross-department operational health summaries (total active inquiries, SLA compliance posture, escalated cases, pending approvals across announcements/content/loans).
- **Compliance / Audit Reviewer:** Sees security and governance monitoring views (failed login spikes, locked accounts, active temporary cross-department assignments, pending privacy re-consents).
- **System Administrator:** Sees operational health indicators (active sessions, locked accounts, notification delivery errors, maintenance status) without bypassing confidentiality restrictions on member conversation contents.

### 4. Functional Requirements
- **ADM-FR-019:** The system shall provide role-scoped Activity Monitoring dashboards showing live operational snapshots tailored to the viewer's role boundaries.
- **ADM-FR-020:** For security oversight, the system shall monitor and highlight active user sessions (with ability for System Administrators to terminate compromised sessions upon authorization), failed login spikes, locked accounts, and expiring temporary cross-department assignments.
- **ADM-FR-021:** For service oversight, the system shall highlight pending verification queues, unacknowledged department referrals, SLA warnings/breaches, and pending management approvals (announcements, website/FAQ, loan policies).

### 5. Detailed Workflows
1. Compliance Officer opens **Activity Monitoring**. Sees 3 locked employee accounts and 2 expiring temporary cross-department assignments. Investigates audit entries and coordinates with System Admin / Department Heads.
2. Department Head opens **Activity Monitoring (My Department)**. Spots rising unassigned inquiries approaching SLA warning. Assigns cases among available team members.

### 6. Screen and Interface Descriptions
- **Operational Oversight Dashboard:** Role-filtered summary cards (Active Inquiries, Overdue/Escalated Cases, Pending Verifications, Pending Approvals, Security Alerts, Active Temporary Access), drill-down lists respecting department isolation, and refresh timestamp.

### 7. Business Rules
- `BR-070`: Activity Monitoring must strictly respect role and department boundaries (a Department Head never sees another department's individual queue metrics; System Admin technical monitoring never exposes masked member personal details unnecessarily).

### 8. Data Fields and Information Requirements
- Active Session Summaries, Login Failure & Lockout Counts, Expiring Temporary Access List, Pending Approval Counts, Department Queue Aging & SLA Health Counters, Notification Delivery Health Indicators.

### 9. Notifications
- Feeds security anomaly and threshold alerts into System Notifications (`F8`).

### 10. Error and Exception Handling
- If one operational counter fails to load, remaining dashboard cards continue rendering properly with an inline retry notice.

### 11. Access Restrictions
- Strictly scoped by role tier; regular frontline staff and members have no access to Activity Monitoring.

### 12. Reports and Outputs
- Links directly into full analytical reports in Document 7 (`RPT-FR-001` through `RPT-FR-007`).

### 13. Acceptance Criteria
- Each oversight role sees only the operational indicators authorized for their scope; locked accounts and active temporary assignments are immediately visible to Compliance and System Administration.

---

## Module F8: System Notifications

### 1. Module Identification
- **Module ID:** `F8`
- **Module Name:** System Notifications
- **Category:** Administration and Management
- **Scope Status:** Included (Immediate Scope)

### 2. Description and Objectives
Delivers critical operational, governance, security, and maintenance alerts to the right QPSTEMPC stakeholders, separate from routine member-staff chat replies, so account lockouts, pending executive approvals, SLA escalations, and planned maintenance windows receive timely attention.

### 3. User Roles
- **System Administrator:** Receives security/system health alerts and schedules advance maintenance notices.
- **HR/Compliance & Authorized Management:** Receives security/lockout escalations, privileged access change notices, and pending governance approval reminders (Announcements `D4`, Website/FAQ `G1`, Knowledge Base `G2`, Loan Products `C2`).
- **Department Heads:** Receives SLA warning/breach alerts, escalated case notices, incoming referral alerts, and expiring temporary cross-department access reminders.
- **All Users (Staff & Members):** Sees advance **Scheduled Maintenance Banners** when published by System Administration.

### 4. Functional Requirements
- **ADM-FR-022:** The system shall generate automatic System Notifications for:
  - **Security Alerts & Account Lockouts** (repeated failed logins, locked staff/member accounts, privileged role changes)
  - **Pending Governance Approvals** (Announcements, Website/FAQ changes, Cooperative Knowledge Base policies, Loan Product/Calculator updates awaiting review or approval)
  - **SLA Warnings, SLA Breaches, and Case Escalations**
  - **Expiring Temporary Cross-Department Assignments**
  - **Scheduled Maintenance Advisories** (banner + advance notice to staff and members)
- **ADM-FR-023:** Critical security and SLA escalation notifications shall not be muteable by recipients.
- **ADM-FR-024:** System Administrators shall be able to schedule, activate, and clear non-intrusive **Scheduled Maintenance Banners** displaying the planned date, time window, and expected impact across internal and/or public portals.

### 5. Detailed Workflows
1. Employee account locks after repeated failed logins. System Notification immediately alerts System Administrator and HR/Compliance with account reference and timestamp.
2. System Administrator schedules Sunday maintenance window. Publishes Scheduled Maintenance Banner. Active banner displays clearly across portals ahead of the maintenance period and auto-clears upon window end.

### 6. Screen and Interface Descriptions
- **System Alerts Feed (Inside Notification Center):** Visually tagged by severity (*Security*, *Approval Required*, *SLA Escalation*, *Maintenance*) with direct links to take action.
- **Maintenance Banner Manager (System Administration):** Message text, audience (`Internal Staff Only`, `Member Portal & Public`, `All`), start/end display timestamps, and active preview.

### 7. Business Rules
- `BR-071`: Security, lockout, and SLA escalation alerts cannot be disabled in personal user preferences.
- `BR-072`: Exact reminder intervals for unactioned pending approvals or maintenance lead times are configurable (**TBD by management**).

### 8. Data Fields and Information Requirements
- Alert Category, Severity, Triggering Event Reference, Recipient Role/User, Message Summary, Created Timestamp, Acknowledged/Read Status, Maintenance Window Start/End.

### 9. Notifications
- Delivered via mandatory In-App channel and recommended Email channel (`A13`).

### 10. Error and Exception Handling
- Duplicate identical system alerts within a short burst (e.g., repeated rapid failed logins on one account) are grouped/throttled so administrators receive clear actionable alerts rather than alert fatigue.

### 11. Access Restrictions
- Security and governance alerts are routed exclusively to their authorized administrative, compliance, supervisory, or management roles.

### 12. Reports and Outputs
- Alert history traceable via Activity Monitoring (`F7`) and Audit Trails (`F6`).

### 13. Acceptance Criteria
- Account lockouts, pending approvals, SLA breaches, and scheduled maintenance notices all trigger timely, accurately targeted System Notifications; critical alerts cannot be silenced by users.

---

## Module G1: Public Website & Help/FAQ Content Management

### 1. Module Identification
- **Module ID:** `G1`
- **Module Name:** Public Website & Help/FAQ Content Management
- **Category:** Additional Included Capabilities (Content & Public Support)
- **Scope Status:** Included (Immediate Scope)

### 2. Description and Objectives
Enables QPSTEMPC to maintain accurate, up-to-date public portal content, including cooperative overview sections, Main Office and Satellite Office contact information and hours, self-service Help/FAQ articles, and member guidance, following the same disciplined Marketing-draft / Management-approval workflow used for Member Announcements.

### 3. User Roles
- **Guest / Unverified Member / Verified Kamay-ari:** Reads public landing pages, cooperative contact/office directory, and searchable Help/FAQ articles.
- **Marketing Department (or Designated Content Owners):** Drafts and updates public website sections and Help/FAQ articles.
- **Authorized Management:** Reviews and approves all public website and FAQ updates before publication.
- **System Administrator:** Manages publishing permissions and technical administration without content approval authority.

### 4. Functional Requirements
- **CNT-FR-001:** The system shall provide a public-facing portal landing experience presenting QPSTEMPC's identity, cooperative service overview, official office contact details and business hours, links to Public Announcements (`D4`), Loan Product Information (`C2`), Public Loan Estimator (`C1`), Help/FAQ Center, Data Privacy Notice (`G5`), and Member Sign-In / Account Creation (`B2`) / Guest Inquiry (`A1`).
- **CNT-FR-002:** The system shall provide a searchable, categorized **Public Help & FAQ Center** helping members and visitors find answers to common questions (membership verification, account creation, loan requirements, office hours) before submitting an inquiry.
- **CNT-FR-003:** Updates to public website sections and Help/FAQ articles shall strictly follow the confirmed approval workflow: `Draft (Marketing / Designated Content Owner)` -> `Pending Management Approval` -> `Approved & Published`.
- **CNT-FR-004:** The system shall support previewing draft content before approval and archiving outdated FAQ articles without broken links.

### 5. Detailed Workflows
1. Marketing updates an FAQ article explaining Membership Verification requirements. Saves draft. Submits for Management approval.
2. Authorized Management reviews side-by-side changes. Clicks **Approve & Publish** (or **Return with Comments**). Updated FAQ immediately appears in the Public Help Center and approval is logged in Audit Trails (`F6`).

### 6. Screen and Interface Descriptions
- **Public Help & FAQ Center:** Prominent search bar, topic category tabs, expandable question-and-answer items, and a "Still need help? Submit an Inquiry" link to `A1`.
- **Public Content Manager (Internal):** Sections for Landing Content, Contact/Office Information, and FAQ Articles, showing Draft / Pending Approval / Published status and Approval History.

### 7. Business Rules
- `BR-073`: Public Website and FAQ updates follow the exact announcement approval workflow: Marketing or designated content owners prepare content; Management approves publication; System Administrators do not hold content approval authority.
- `BR-074`: All public pages must preserve official QPSTEMPC branding and clear cooperative identity.

### 8. Data Fields and Information Requirements
- Content Section / FAQ Title, Category, Body Content, Display Order, Workflow Status (`Draft`, `Pending Approval`, `Published`, `Archived`), Content Owner/Author, Management Approver, Publication Timestamp, Last Updated Timestamp.

### 9. Notifications
- Notifies Authorized Management when public content or FAQ edits await approval; notifies Marketing upon approval or return.

### 10. Error and Exception Handling
- Empty FAQ search returns a helpful message with popular topics and a direct link to submit a member/guest inquiry.

### 11. Access Restrictions
- Public/Members view only `Published` content; editing restricted to Marketing / designated content owners; approving/publishing restricted to Authorized Management.

### 12. Reports and Outputs
- Content approval history recorded in Audit Trails (`F6`).

### 13. Acceptance Criteria
- Visitors can search published FAQs without logging in; Marketing edits remain hidden from the public until approved by Authorized Management.

---

## Module G2: Internal Knowledge Base

### 1. Module Identification
- **Module ID:** `G2`
- **Module Name:** Internal Knowledge Base
- **Category:** Additional Included Capabilities (Content & Staff Support)
- **Scope Status:** Included (Immediate Scope)

### 2. Description and Objectives
Equips QPSTEMPC staff with an internal, searchable library of official cooperative procedures, inquiry-handling playbooks, and department guidelines, strictly separated into **Cooperative-Wide** and **Department-Restricted** articles, so employees give accurate, consistent answers to Kamay-ari.

### 3. User Roles
- **Regular Employee / Department Staff:** Searches and reads published Cooperative-Wide articles plus published Department-Restricted articles belonging to their official department (or active temporary cross-department assignment); may draft/propose articles if authorized by their Department Head.
- **Department Head:** Reviews and approves **Department-Specific** guides for their own department; may also draft Cooperative-Wide proposals for Management review.
- **Authorized Management:** Reviews and approves **Cooperative-Wide** policies and official procedures; holds read access across all published knowledge articles.
- **Compliance / Audit Reviewer:** Read-only access for policy governance review.

### 4. Functional Requirements
- **CNT-FR-005:** The system shall support two visibility scopes for Internal Knowledge Base articles:
  - **Cooperative-Wide:** Visible to all authenticated internal QPSTEMPC staff.
  - **Department-Restricted:** Visible exclusively to staff belonging to that specific department (plus active temporary helpers, Authorized Management, and Compliance reviewers).
- **CNT-FR-006:** The system shall enforce dual approval governance:
  - **Department-Specific Guides:** Approved for publication by the respective **Department Head**.
  - **Cooperative-Wide Policies & Official Procedures:** Approved for publication by **Authorized Management**.
- **CNT-FR-007:** The system shall provide fast keyword, category, and tag search across all articles the logged-in employee is authorized to view, plus quick lookup access directly alongside the Staff Shared Inbox (`A2`) while answering member inquiries.
- **CNT-FR-008:** The system shall display article version number, effective date, last review date, and approving authority on every published guide, and support archiving superseded procedures.

### 5. Detailed Workflows
1. **Department-Specific Guide:** Loans Officer drafts *"Checklist for Reviewing Loan Eligibility Inquiries"* (Scope = Loans Department). Submits to Loans Department Head. Department Head reviews and clicks **Approve & Publish**. Visible immediately to Loans staff only.
2. **Cooperative-Wide Policy:** HR/Compliance or Marketing drafts *"Standard Kamay-ari Inquiry Handling & Privacy Etiquette"* (Scope = Cooperative-Wide). Submits to Authorized Management. Management reviews and clicks **Approve & Publish**. Visible to all 12 departments.

### 6. Screen and Interface Descriptions
- **Internal Knowledge Base Library:** Search bar, scope tabs (*All Authorized*, *Cooperative-Wide*, *My Department*), category filters, article cards showing version/last-reviewed date, and clear reader view with printable summary option.
- **Quick Reference Drawer (Inside Staff Inbox):** Lightweight search panel allowing staff to look up SOPs without leaving an active member conversation.

### 7. Business Rules
- `BR-075`: Department-restricted articles must never be visible to staff in other departments or to external members/guests.
- `BR-076`: Department Heads approve only their own department's guides; Cooperative-Wide policies require Authorized Management approval.
- `BR-077`: Internal Knowledge Base content is strictly internal and must never appear in Public Website or Help/FAQ searches (`G1`).

### 8. Data Fields and Information Requirements
- Article Title, Visibility Scope (`Cooperative-Wide`, `Department-Restricted`), Owning Department, Category, Body Content, Supporting Reference Attachments (optional), Version Number, Effective Date, Workflow Status (`Draft`, `Pending Approval`, `Published`, `Archived`), Author, Approver, Approval Timestamp.

### 9. Notifications
- Notifies Department Head or Authorized Management when an article awaits approval; notifies author upon approval or return.

### 10. Error and Exception Handling
- Attempting to open a direct link to another department's restricted article returns an *"Access Restricted"* notice and logs the attempt.

### 11. Access Restrictions
- Completely hidden from Guests and Cooperative Members; department-restricted articles enforce strict department isolation.

### 12. Reports and Outputs
- Article publication/approval audit history recorded in Audit Trails (`F6`).

### 13. Acceptance Criteria
- Loans Department Head approves a Loans-only guide and staff in Marketing cannot find or view it; Management approves a Cooperative-Wide procedure and all 12 departments can read it; no internal article is ever accessible to members or guests.

---

## Module G5: Data Privacy Notice & Member Consent Tracking

### 1. Module Identification
- **Module ID:** `G5`
- **Module Name:** Data Privacy Notice & Member Consent Tracking
- **Category:** Additional Included Capabilities (Privacy & Regulatory Governance)
- **Scope Status:** Included (Immediate Scope)

### 2. Description and Objectives
Supports QPSTEMPC's obligations under the **Data Privacy Act of 2012 (Republic Act No. 10173)** and applicable **National Privacy Commission (NPC)** issuances by maintaining versioned Data Privacy Notices, capturing verifiable timestamped consent from members and guest inquirers, managing re-consent on material policy changes, and supporting configurable retention governance.

### 3. User Roles
- **Guest / Prospective Member:** Reviews the active Data Privacy Notice and records explicit consent before submitting a guest inquiry (`A1`) or creating an account (`B2`).
- **Cooperative Member (Verified / Unverified):** Views their consent history in Member Profile (`B6`) and completes re-consent when a material update to the Data Privacy Notice is published.
- **HR/Compliance (Data Protection Officer / Compliance Reviewer):** Drafts/reviews Data Privacy Notice versions, monitors consent records, and audits compliance.
- **Authorized Management:** Approves publication of new Data Privacy Notice versions and designates whether an update is a **Material Change** requiring member re-consent.
- **System Administrator:** Manages technical retention configuration per approved compliance schedule without policy approval authority.

### 4. Functional Requirements
- **PRV-FR-001:** The system shall maintain **versioned Data Privacy Notices** (and Terms of Use), preserving full historical text, version number, effective date, approval record, and Material Change indicator for every published version.
- **PRV-FR-002:** The system shall block Member Account Creation (`B2`) and Guest Inquiry Submission (`A1`) unless the user takes an explicit affirmative consent action (unchecked by default) referencing the exact active Privacy Notice version.
- **PRV-FR-003:** The system shall store a verifiable **timestamped consent record** linking the member (or guest inquiry reference), the exact Privacy Notice version accepted, consent purpose (Account Creation, Guest Inquiry, Re-Consent), and timestamp.
- **PRV-FR-004:** When Authorized Management publishes a new Data Privacy Notice flagged as a **Material Change**, the system shall automatically prompt returning authenticated members upon their next sign-in to review a clear summary of changes and provide explicit re-consent before continuing to member-specific services (exact re-consent grace/enforcement procedure **TBD by management and Compliance**).
- **PRV-FR-005:** The system shall support configurable **Data Retention Policies** across guest inquiries, closed conversations, verification documents, surveys, and audit/login logs, with exact retention periods and disposal procedures **TBD by management and NPC/CDA regulatory review**.

### 5. Detailed Workflows
1. **Initial Consent Capture:** User creates account (`B2`) or submits guest inquiry (`A1`). Reads active Data Privacy Notice (e.g., Version 1.0). Ticks mandatory consent checkbox. Submits. System records immutable timestamped consent entry.
2. **Material Privacy Notice Update:** Compliance prepares Version 2.0 reflecting updated NPC guidance. Marks as *Material Change* with plain-language summary. Management approves and publishes. Returning Kamay-ari sees a clear Privacy Update Re-Consent screen at next sign-in. Reviews and accepts Version 2.0. New consent timestamp logged while Version 1.0 record remains preserved.

### 6. Screen and Interface Descriptions
- **Public Data Privacy Notice Page:** Always accessible from the footer of every public and member page, displaying active version number, effective date, Data Protection Officer contact details, and member rights under RA 10173.
- **Re-Consent Prompt Modal / Gate:** Displays version number, concise summary of what changed, link to full notice, mandatory checkbox, and **Accept & Continue** button.
- **Privacy Notice Governance & Consent Log (Compliance / Management):** Version history list, Draft/Approval workflow, and searchable read-only consent evidence log.

### 7. Business Rules
- `BR-078`: Consent checkboxes must never be pre-checked; consent must always be an explicit, affirmative user action.
- `BR-079`: Historical Data Privacy Notice versions and prior consent records must remain preserved for regulatory proof.
- `BR-080`: Exact retention schedules, disposal workflows, and detailed RA 10173 / NPC compliance interpretations remain **TBD pending Management and Compliance review**.

### 8. Data Fields and Information Requirements
- Notice Version Number, Effective Date, Notice Full Text, Summary of Changes, Material Change Flag, Approval Metadata (Compliance Reviewer & Management Approver), Consent Record ID, Consenter Reference (Member Account or Guest Inquiry Reference), Accepted Version, Purpose, Consent Timestamp.

### 9. Notifications
- Notifies Authorized Management when a Privacy Notice revision awaits approval; optional notification to members upon material privacy update.

### 10. Error and Exception Handling
- Attempting to submit account registration or guest inquiry without checking the consent box triggers an immediate, accessible inline validation message.

### 11. Access Restrictions
- Consent evidence logs are restricted strictly to Compliance / Audit Reviewers and Authorized Management (read-only); regular frontline staff cannot browse member consent logs.

### 12. Reports and Outputs
- Exportable Consent Compliance Summary (counts of accepted vs. pending re-consent members) for Compliance / NPC readiness reviews.

### 13. Acceptance Criteria
- Account creation and guest inquiries cannot proceed without explicit unchecked-by-default consent; every consent stores the exact notice version and timestamp; publishing a Material Change triggers the re-consent prompt on member sign-in without overwriting prior consent history.

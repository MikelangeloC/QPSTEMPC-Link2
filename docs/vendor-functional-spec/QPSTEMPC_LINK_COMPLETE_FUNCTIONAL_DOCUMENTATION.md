# QPSTEMPC LINK
## Functional System Documentation and Business Requirements

- **Prepared for:** Quezon Public School Teachers and Employees Multi-Purpose Cooperative (QPSTEMPC)
- **Intended Audience:** JNova IT Solutions (External Software Development Provider) and QPSTEMPC Project Stakeholders
- **Scope:** Member Communication and Support System (Standalone Functional Reference)
- **Status:** Baseline Requirements (Confirmed Scope with Open Policy Items Marked TBD)
- **Version:** 1.0

---

## Introduction

This package documents the functional requirements, user roles, operational workflows, screen expectations, business rules, reporting outputs, security controls, and acceptance criteria for **QPSTEMPC LINK**.

It is intended for formal handoff to **JNova IT Solutions**, the external software development provider engaged to build a member communication and support system for the Quezon Public School Teachers and Employees Multi-Purpose Cooperative (QPSTEMPC). The requirements reflect confirmed decisions from cooperative stakeholders. Any policy figure, numeric threshold, or governance detail that still requires Management, Compliance, or Board sign-off is marked **TBD** and must remain configurable in the delivered system.

Technical implementation decisions (programming stack, hosting architecture, and internal data design) are left to JNova IT Solutions, provided all functional, security, and privacy requirements in this package are met.

---

## Package Contents

| Section | File Name | Contents |
| :--- | :--- | :--- |
| **Index** | `00_MASTER_PACKAGE_OVERVIEW_AND_INDEX.md` | Package summary, requirement ID conventions, and approved scope register |
| **Document 1** | `01_SYSTEM_OVERVIEW.md` | Cooperative background, business objectives, organizational structure, system boundaries, and regulatory context |
| **Document 2 (Part A)** | `02A_MODULE_SPECS_COMMUNICATION_AND_SUPPORT.md` | Module specifications for Communication and Member Support (`A1` to `A13`) |
| **Document 2 (Part B)** | `02B_MODULE_SPECS_MEMBERSHIP_LOANS_AND_SERVICES.md` | Module specifications for Membership (`B2, B3, B6, B7`), Loan Services (`C1 to C3, C8`), Announcements and Feedback (`D4, D5`), and Future Development reference |
| **Document 2 (Part C)** | `02C_MODULE_SPECS_ADMIN_CONTENT_AND_PRIVACY.md` | Module specifications for Administration (`F1, F2, F5 to F8`), Public Content and Knowledge Base (`G1, G2`), and Data Privacy (`G5`) |
| **Document 2 (Appendix)** | `02D_APPENDIX_LOAN_CALCULATOR_COMPUTATION_BASELINE.md` | Loan Calculator mathematical formulas, deduction and OTC fee rules, EIR transparency calculations, Public Estimator rules, and 25-product Reference Computation Baseline (subject to final Management and Board validation) |
| **Document 3** | `03_USER_ROLES_AND_PERMISSION_MATRIX.md` | Role definitions, department isolation rules, temporary cross-department access, and permission matrix |
| **Document 4** | `04_END_TO_END_BUSINESS_WORKFLOWS.md` | End-to-end operational lifecycles, workflow diagrams, reassignments, referrals, escalations, and exception paths |
| **Document 5** | `05_USER_INTERFACE_AND_SCREEN_SPECIFICATIONS.md` | Screen-level functional expectations, form fields, validation rules, states, and navigation |
| **Document 6** | `06_BUSINESS_RULES_AND_VALIDATION_CATALOG.md` | Numbered business rules (`BR-001` to `BR-084`) showing Confirmed vs. Pending Management Approval status |
| **Document 7** | `07_REPORTS_AND_ANALYTICS_REQUIREMENTS.md` | Operational reports, filters, department access boundaries, and export requirements |
| **Document 8** | `08_SECURITY_PRIVACY_AND_AUDIT_REQUIREMENTS.md` | Authentication, role authorization, field masking, RA 10173 privacy controls, and immutable audit logging |
| **Document 9** | `09_INTEGRATION_AND_EXTERNAL_DEPENDENCIES.md` | Standalone boundary, external service dependencies, policy inputs, and operational readiness items |
| **Document 10** | `10_TESTING_AND_ACCEPTANCE_CRITERIA.md` | Functional test scenarios (`TC-001` to `TC-035`) and User Acceptance Testing (UAT) exit criteria |
| **Document 11** | `11_QUALITY_CONTROL_AND_TRACEABILITY_MATRIX.md` | Document review notes, Open Decisions (TBD) Register, module dependency map, and Requirements Traceability Matrix |

*(A single combined file, `QPSTEMPC_LINK_COMPLETE_FUNCTIONAL_DOCUMENTATION.md`, compiles all sections above in order for printing or single-file distribution.)*

---

## Requirement Numbering and Status Labels

Each functional requirement, rule, and test case carries a standard prefix for tracking across build and UAT:

| Prefix | Domain |
| :--- | :--- |
| `MSG-FR-###` | Communication and Member Support (`A1` to `A13`) |
| `MEM-FR-###` | Membership Services (`B2`, `B3`, `B6`, `B7`) |
| `LOAN-FR-###` | Loan Services (`C1`, `C2`, `C3`, `C8`) |
| `SVC-FR-###` | Member Announcements and Surveys/Feedback (`D4`, `D5`) |
| `ADM-FR-###` | Administration, Governance, and Monitoring (`F1`, `F2`, `F5` to `F8`) |
| `CNT-FR-###` | Public Website/FAQ and Internal Knowledge Base (`G1`, `G2`) |
| `PRV-FR-###` | Data Privacy Notice and Consent Tracking (`G5`) |
| `BR-###` | Business Rules and Validations |
| `RPT-FR-###` | Reports and Analytics |
| `SEC-FR-###` | Security, Privacy, and Audit Controls |
| `TC-###` | Functional Test Scenarios |

### Status Labels

- **Confirmed:** Approved for immediate build scope.
- **Recommended / Optional:** Endorsed as a secondary capability (such as email notifications alongside mandatory in-app alerts), subject to final implementation confirmation.
- **For Future Development:** Deferred beyond this release. Listed for scope clarity only and not part of current deliverables.
- **TBD (Pending Management / Compliance Approval):** Policy numbers, thresholds, retention schedules, or governance rules awaiting formal sign-off from QPSTEMPC Management, the Board of Directors, or Compliance prior to production setup.

---

## Approved Scope Register

### Immediate Scope (32 Included Modules)

| Category | Module ID | Module Name |
| :--- | :---: | :--- |
| **A. Communication and Member Support** | `A1` | Member Messaging Center |
| | `A2` | Staff Shared Inbox |
| | `A3` | Department Routing |
| | `A4` | Conversation Assignment and Reassignment |
| | `A5` | Internal Notes |
| | `A6` | Saved Replies |
| | `A7` | Conversation Labels |
| | `A8` | Attachments and File Sharing |
| | `A9` | Conversation History |
| | `A10` | SLA and Response Monitoring |
| | `A11` | Escalation and Referral |
| | `A12` | Member Profiles and Communication Records |
| | `A13` | Notifications |
| **B. Membership Services** | `B2` | Member Account Creation |
| | `B3` | Membership Verification |
| | `B6` | Member Profile |
| | `B7` | Membership Inquiries |
| **C. Loan Services** | `C1` | Loan Calculator (Public/Member Estimator and Internal Staff Loan Calculator) |
| | `C2` | Loan Product Information |
| | `C3` | Loan Eligibility Inquiry |
| | `C8` | Loan Inquiry Management |
| **D. Other Member Services** | `D4` | Member Announcements (Portal and Public Advisories) |
| | `D5` | Surveys and Feedback |
| **F. Administration and Management** | `F1` | Employee Accounts |
| | `F2` | User Roles and Permissions |
| | `F5` | System Administration |
| | `F6` | Audit Trails |
| | `F7` | Activity Monitoring |
| | `F8` | System Notifications |
| **G. Content, Knowledge, and Privacy** | `G1` | Public Website and Help/FAQ Content Management |
| | `G2` | Internal Knowledge Base |
| | `G5` | Data Privacy Notice and Member Consent Tracking |

### Deferred Scope (For Future Development: 11 Modules)

- **Membership Services:** `B1` Membership Registration, `B4` Member Information Management, `B5` Membership Status, `B8` Member Records and Document Submission
- **Loan Services:** `C4` Loan Application, `C5` Loan Application Tracking, `C6` Loan Requirements and Document Submission, `C7` Loan Status Notifications
- **Other Member Services:** `D1` Dormitel Reservation and Booking, `D2` Online Member Services Hub, `D3` Remittance or Payment Confirmation
- **Notification Channel Enhancement:** SMS Notifications (subject to future cost review and Management approval)

### Out of Scope (16 Excluded Modules)

- **Internal Operations:** `E1` to `E11` (Department Workspaces, Task Management, Interdepartmental Requests, Project Management, Document Management, Meeting Management, Approval Workflows, Internal Collaboration, Research and Innovation, Internal Surveys/Data Collection, Internal Operational Reports)
- **Administration:** `F3` Standalone Department Management, `F4` Standalone Branch and Satellite Office Management (controlled reference lists inside System Administration and Employee Accounts are used instead)
- **Additional Out-of-Scope Items:** `G3` Broadcast Contact Directory and Campaign Reporting, `G4` Co-Maker Endorsement Workflow, `G6` Staff Workspace Preferences/Themes

Deferred or excluded items may not be added to the current release without written approval from QPSTEMPC Management.

---

# Document 1: System Overview

- **Project:** QPSTEMPC LINK (Member Communication and Support System)
- **Prepared for:** Quezon Public School Teachers and Employees Multi-Purpose Cooperative (QPSTEMPC)
- **Section:** Document 1 of 10

---

## 1.1 Background

The Quezon Public School Teachers and Employees Multi-Purpose Cooperative (QPSTEMPC) serves public school teachers, school personnel, and cooperative members (referred to internally as **Kamay-ari**) across Quezon Province and its operating offices. Because members are assigned to schools and districts spread across the province, many need a reliable remote channel to check membership verification requirements, read official advisories, review loan products and eligibility guidelines, and ask account-related questions before traveling to an office in person.

When member inquiries arrive through scattered or informal channels, threads are hard to track across departments, context gets lost during handoffs, sensitive member details risk being seen outside the responsible unit, and management has limited visibility into response times or recurring concerns.

**QPSTEMPC LINK** defines the functional requirements for a dedicated member communication and support platform. This document sets out the cooperative's operating structure, scope boundaries, user groups, and regulatory expectations so **JNova IT Solutions** can design and build a solution aligned with QPSTEMPC's daily operations.

---

## 1.2 Business Objectives

The delivered system is expected to meet seven core objectives:

1. **Centralized Member Support:** Provide Kamay-ari, unverified registrants, and prospective members with one structured channel to submit inquiries and follow their conversation history.
2. **Accurate Department Routing:** Route incoming inquiries to the appropriate department among QPSTEMPC's 12 departments based on inquiry category, reducing misdirected messages and manual forwarding.
3. **Department-Level Confidentiality:** Restrict member conversations, internal staff notes, and uploaded documents to authorized staff in the owning department, while giving authorized Management controlled read-only oversight.
4. **Cooperative Governance and Separation of Duties:** Separate drafting, compliance or risk review, management approval, and technical administration across public announcements, website content, loan product information, and immutable audit records.
5. **Self-Service Reference Information:** Publish official loan product details, a non-binding public/member loan estimator, a guided eligibility pre-check, public Help/FAQ articles, and cooperative announcements so members have clear baseline information before messaging staff.
6. **Service Accountability:** Monitor response and resolution timeliness using configurable service level agreements (SLAs), formal escalations, acknowledged inter-department referrals, and member satisfaction feedback.
7. **Regulatory Compliance:** Support cooperative compliance with the Philippine Data Privacy Act of 2012 (RA 10173), Cooperative Development Authority (CDA) governance standards, and applicable DepEd Automatic Payroll Deduction System (APDS) rules.

---

## 1.3 System Scope

Project scope is divided into three categories: Immediate Scope, For Future Development, and Out of Scope.

### Immediate Scope
- **Communication and Member Support (`A1` to `A13`):** Member messaging portal, department shared inbox, category-based routing, self-claim and reassignment, staff-only internal notes, cooperative-wide and departmental saved replies, internal conversation labels, controlled file attachments, full conversation history, configurable SLA tracking, escalations and acknowledged department referrals, staff-facing member communication profiles with role-based field masking, and in-app notifications (with email notifications recommended).
- **Membership Services (`B2`, `B3`, `B6`, `B7`):** Self-service portal account creation with mandatory privacy consent, manual membership verification by Membership staff (with authorized Satellite Office assistance), member profile updates with staff approval for verified identity fields, and categorized membership inquiries.
- **Loan Services (`C1`, `C2`, `C3`, `C8`):** A non-binding Public/Member Loan Estimator and a separate Internal Staff Loan Calculator driven by configurable Board-approved product parameters, published Loan Product Information, a dual-mode Loan Eligibility Inquiry (non-binding self-check plus structured inquiry to Loans), and categorized Loan Inquiry Management with optional attachment of saved estimates.
- **Announcements and Member Feedback (`D4`, `D5`):** Management-approved public and member-only announcements, post-conversation satisfaction ratings, and general member surveys and feedback.
- **Administration, Content, Knowledge, and Privacy (`F1`, `F2`, `F5` to `F8`, `G1`, `G2`, `G5`):** Employee account lifecycle controls, role-based permissions and time-bound temporary cross-department assignments, system administration settings (including controlled department and branch reference lists), immutable audit trails, activity monitoring, system notifications, Public Website and Help/FAQ publishing, Internal Knowledge Base (cooperative-wide and department-restricted), and versioned Data Privacy Notices with timestamped consent logs.
- **Operational Reporting:** Seven defined member-support and communication reports with printable summaries and spreadsheet exports, respecting department isolation.

### Deferred Scope (For Future Development)
- Online Membership Registration (`B1`), Full Member Information Management (`B4`), Automated Membership Status Engine (`B5`), and Membership Document Submission Portal (`B8`).
- Online Loan Application (`C4`), Loan Application Tracking (`C5`), Online Loan Document Submission (`C6`), and Loan Status Notifications (`C7`).
- Dormitel Reservation and Booking (`D1`), Online Member Services Hub (`D2`), Remittance or Payment Confirmation (`D3`), and SMS Notification Delivery (subject to future cost review and Management approval).

### Out of Scope
- Broadcast contact directory and campaign reporting (`G3`).
- All Internal Operations modules (`E1` to `E11`: department workspaces, task management, interdepartmental requests, projects, internal document management, meetings, internal approvals, internal collaboration, research and innovation tools, internal data collection surveys, and internal operational reports).
- Standalone Department Management (`F3`) and Branch/Satellite Office Management (`F4`) modules (handled instead via controlled reference lists inside System Administration and Employee Accounts).
- Co-Maker Endorsement Workflow (`G4`) and Staff Workspace Personalization/Themes (`G6`).

---

## 1.4 Intended Users

External cooperative users and internal QPSTEMPC personnel operate under separate access paths:

| User Group | Description | Primary Access Area |
| :--- | :--- | :--- |
| **Guest / Prospective Member** | Unauthenticated visitor, prospective Kamay-ari, or member who has not signed in | Public website, Help/FAQ, public announcements, Loan Product Information, non-binding Public Loan Estimator, guest inquiry submission |
| **Cooperative Member (Unverified)** | Registered portal user awaiting manual verification by Membership staff | Public pages, own basic profile, verification submission and status tracking, general and membership inquiries |
| **Cooperative Member (Verified / Kamay-ari)** | Registered member confirmed against official QPSTEMPC records | Full Member Messaging Center, all member inquiry categories, member-only announcements, Loan Estimator with estimate sharing, Eligibility Inquiry, Member Profile, Feedback and Surveys |
| **Regular Employee / Department Staff** | Frontline staff member belonging to one official QPSTEMPC department | Own department's Shared Inbox, self-claiming and replying to inquiries, Internal Notes, Saved Replies, Labels, Department Knowledge Base, Internal Loan Calculator (for authorized Loans staff) |
| **Department Head** | Head of one of QPSTEMPC's 12 departments | Full oversight of own department's inbox, SLA alerts and escalations, referral acceptance, temporary cross-department access authorization, department saved replies/labels/knowledge guides, department reports |
| **Authorized Management / Executive** | General Manager and designated executive officers | Read-only cross-department oversight (subject to confidentiality rules), approval of announcements, website/FAQ updates, cooperative-wide knowledge articles, loan product policy updates, escalated case oversight, cross-department reports, audit trail review |
| **Compliance / Audit Reviewer** | HR/Compliance or designated internal audit staff | Read-only review of immutable audit trails, activity monitoring, privacy consent records, and governance compliance |
| **System Administrator** | Technical custodian responsible for system operation and user provisioning | Employee account provisioning and deactivation (upon HR/Compliance or Management authorization), role and permission maintenance, reference lists, system settings and maintenance notices, read-only audit trail viewing (no policy or content approval authority) |

---

## 1.5 Organizational Structure

QPSTEMPC operates across **12 official departments**:

1. **Marketing:** Member engagement, public information, drafting announcements and website/FAQ updates, and general or prospective-member inquiries.
2. **Loans:** Loan product guidance, loan eligibility verification, loan calculator assessments, renewal/reloan questions, and documentary requirement inquiries.
3. **Collection:** Loan repayment follow-up, referred payment or deduction concerns, and delinquency or settlement inquiries.
4. **Accounting:** Payment posting clarifications, accounting reconciliations, and referred billing or deduction inquiries.
5. **Membership:** Primary authority for manual Kamay-ari verification, membership inquiries, verified record update approvals, and share capital/dividend questions.
6. **HR/Compliance:** Employee account authorization oversight, RA 10173 and CDA compliance governance, and audit/activity reviews.
7. **MIS:** Technical operations, system administration support, and technical inquiry handling or referrals.
8. **Satellite Office:** Physical service offices where employees from various departments may be stationed; authorized personnel may assist with membership verification and handle approved local inquiries.
9. **Credit Risk:** Reviews loan eligibility criteria and computation rules prior to Management approval; handles referred credit-risk inquiries.
10. **Research and Innovation:** Reviews authorized member survey and satisfaction results to support service improvements.
11. **Maintenance:** Handles facility-related inquiries routed to the unit.
12. **Supplies:** Handles supply-related inquiries routed to the unit.

### Personnel Assignment Rules
- **Single Official Department:** Every employee belongs to one official department at a time.
- **Satellite Office Location:** A Satellite Office is recorded as a physical workplace assignment separate from an employee's official department, since personnel from different departments may be stationed at a satellite office.
- **Temporary Cross-Department Assistance:** When operational backup is needed, an employee may be granted temporary access to assist another department only with formal authorization from the concerned Department Head, with fixed start and end dates logged in the audit trail.

---

## 1.6 System Boundaries

**QPSTEMPC LINK is a standalone functional reference.** In immediate scope, it does not exchange live member, accounting, payroll, or core banking data with QPSTEMPC's existing internal systems or with other separate software projects.

Specifically:
- **No Core Banking / BMS Integration:** Membership verification (`B3`), loan eligibility verification (`C3`), and balance or amortization inquiries (`C8`) rely on manual staff verification against official cooperative records outside this system.
- **No Financial Transactions:** The system does not disburse loans, collect payments, post accounting entries, or modify official member ledgers.
- **No Internal Operations Suite:** Internal task tracking, project management, meetings, internal approvals, and interdepartmental internal tickets are out of scope.
- **Separate Authentication Boundaries:** Internal employee accounts and external member/public portals must remain strictly separated so external users cannot access internal queues, staff notes, or employee directories.

---

## 1.7 Regulatory Context, Assumptions, and Constraints

### Regulatory Alignment
System workflows, disclosures, and access controls must support compliance with:
- **Data Privacy Act of 2012 (Republic Act No. 10173)** and National Privacy Commission (NPC) issuances covering informed consent, data minimization, access control, breach accountability, and retention governance.
- **Cooperative Development Authority (CDA)** governance standards covering separation of duties, management/board policy authority, and auditable member service records.
- **Department of Education (DepEd) APDS** policies, including Net Take-Home Pay (NTHP) checks inside the Internal Staff Loan Calculator where applicable.
- **QPSTEMPC Board-Approved Policies** governing official loan products, interest rates, fees, SLA targets, approval authorities, and record retention periods.

### Assumptions and Constraints
1. **Configurable Policy Parameters:** Interest rates, loan ceilings, fee schedules, NTHP floors, SLA durations, attachment size caps, lockout counts, session idle timeouts, and data retention periods remain subject to formal Management or Board sign-off (TBD) and must be configurable rather than hardcoded.
2. **Manual Verification Turnaround:** Because the system does not connect directly to core member ledgers, verification speed depends on Membership Department (and authorized Satellite Office) staff availability.
3. **Provincial Connectivity:** Many Kamay-ari work in municipalities across Quezon Province with uneven mobile or broadband connectivity. Pages, forms, and attachment uploads should stay lightweight and tolerate brief connection drops.
4. **Scope Control:** Deferred modules (*For Future Development*) and excluded modules (`E1` to `E11`, `F3`, `F4`, `G3`, `G4`, `G6`) remain outside this deliverable unless added through formal written Management approval.

---

# Document 2 (Part A): Module Specifications (Communication and Member Support (A1–A13))

- **Project:** QPSTEMPC LINK (Member Communication and Support System)
- **Prepared for:** Quezon Public School Teachers and Employees Multi-Purpose Cooperative (QPSTEMPC)
- **Section:** Document 2 of 10 (Part A: Modules A1 through A13)  

---

## Module A1: Member Messaging Center

### 1. Module Identification
- **Module ID:** `A1`
- **Module Name:** Member Messaging Center
- **Category:** Communication and Member Support
- **Scope Status:** Included (Immediate Scope)

### 2. Description and Objectives
The Member Messaging Center is the primary communication portal through which Verified Kamay-ari, Unverified portal registrants, and Guest/Prospective Members initiate inquiries, exchange messages with QPSTEMPC staff, share supporting documents, and review the status and history of their conversations. Its objective is to replace fragmented, untraceable inquiries with a structured, secure, and transparent support channel.

### 3. User Roles
- **Guest / Prospective Member:** May submit general or membership inquiries through a guided public inquiry form with mandatory privacy consent; receives a reference number and follow-up path (exact guest reply/tracking flow TBD by management).
- **Cooperative Member (Unverified):** May create and reply to general and membership/verification inquiries and view their own conversation threads.
- **Cooperative Member (Verified; Kamay-ari):** May create and reply to conversations across all eligible member inquiry categories, attach permitted files, share Loan Estimator outputs, and view full personal conversation history.

### 4. Functional Requirements
- **MSG-FR-001:** The system shall allow authenticated members (Verified and Unverified) to initiate a new conversation by selecting one of the six confirmed primary inquiry categories (**Loans**, **Collection**, **Membership**, **Dormitel**, **Technical**, and **General Inquiries**) plus an applicable subcategory where defined, entering a subject and message, and optionally attaching approved files.
- **MSG-FR-002:** The system shall allow unauthenticated Guests / Prospective Members to submit eligible public inquiries (such as **General Inquiries**, **Membership** new-member inquiries, **Dormitel** general inquiries, or **Technical** portal access help, as configured) after providing basic contact details and accepting the current Data Privacy Notice.
- **MSG-FR-003:** The system shall restrict member-exclusive and account-specific inquiry topics (such as personal loan balances, collection/payment records, or share capital inquiries) to Verified Kamay-ari, while allowing Unverified accounts and Guests to submit general and verification-related inquiries.
- **MSG-FR-004:** The system shall assign every new conversation a unique, human-readable reference number and immediately display its initial status (`New`) to the submitter.
- **MSG-FR-005:** The system shall allow the conversation initiator to post follow-up replies, view staff responses in chronological order, and see clear timestamps and delivery/read indicators.
- **MSG-FR-006:** The system shall allow members to filter and search their own conversation list by status, category, reference number, or keyword.
- **MSG-FR-007:** The system shall strictly hide all staff Internal Notes (`A5`) and internal department transfer/escalation details from the member's view.

### 5. Detailed Workflows
1. **Authenticated Member New Inquiry:** Member signs in. Opens Member Messaging Center. Clicks **New Inquiry**. Selects inquiry category/subcategory. Optionally attaches permitted files or a saved Loan Estimator calculation. Enters subject and message. Submits. System validates required fields, assigns reference number, automatically routes to the mapped department (`A3`), sets status to `New`, and notifies the receiving department queue.
2. **Guest / Prospective Member Inquiry:** Visitor opens public inquiry page. Enters full name, contact information (email and/or mobile), inquiry topic (limited to general/membership categories), and message. Checks mandatory Data Privacy Notice consent. Submits. System records timestamped consent (`G5`), assigns reference number, routes to the mapped department, and shows confirmation instructions.
3. **Ongoing Exchange:** Member opens an active thread. Views staff reply. Types follow-up message and/or adds attachment. Submits. Conversation updates to active/unread for the assigned staff member.

### 6. Screen and Interface Descriptions
- **Conversation List View:** Shows reference number, subject, category, current status label, last updated date/time, and unread indicator, with search and status filter controls.
- **Conversation Detail View:** Displays conversation header (reference number, category, current status), chronological message timeline distinguishing Member vs. QPSTEMPC Staff messages, attachment download previews, and a reply composer.
- **New Inquiry Form / Guest Inquiry Form:** Clear guided form with category picker, subject, message body, attachment uploader, optional Loan Estimator reference picker (for authenticated members), and Data Privacy consent checkbox (for guests).

### 7. Business Rules
- `BR-001`: Only the member who owns a conversation may view or reply to it from the member portal.
- `BR-002`: Every guest inquiry must record explicit acceptance of the active Data Privacy Notice version before submission succeeds.
- `BR-003`: Empty messages without an attachment cannot be submitted.
- `BR-004`: Exact access restrictions separating Unverified vs. Verified member inquiry categories are configurable and **TBD by management**.

### 8. Data Fields and Information Requirements
- Conversation Reference Number, Submitter Type (Verified Member / Unverified Member / Guest), Submitter Name & Contact Details, Inquiry Category & Subcategory, Subject, Message Content, Timestamp, Current Status, Attached Files Metadata, Linked Loan Estimate Summary (optional), Privacy Consent Version & Timestamp (for guests).

### 9. Notifications
- Confirmation notice with reference number upon inquiry submission.
- In-app notification (and optional email notification, per preferences) whenever QPSTEMPC staff post a reply or mark a conversation `Resolved` or `Waiting on Member`.

### 10. Error and Exception Handling
- Missing required fields or unselected category: inline field validation messages before submission.
- Duplicate rapid clicks on Submit: system prevents duplicate conversation creation and retains the single submitted thread.
- Network interruption while sending: clear retry prompt without discarding typed text.
- Unsupported attachment type or oversized file: immediate rejection with clear explanation of allowed formats/limits.

### 11. Access Restrictions
- Members can never view another member's conversations.
- Guests cannot browse existing conversations; access to any guest follow-up view must require secure verification (exact mechanism TBD).
- Internal staff notes, staff-only labels, and internal assignment metadata are strictly excluded from all member-facing outputs.

### 12. Reports and Outputs
- Member inquiry counts and category distribution feed into the Inquiry Volume Report (`RPT-FR-001`).

### 13. Acceptance Criteria
- Verified, Unverified, and Guest users can each submit inquiries according to their allowed categories and receive a unique reference number.
- Members can view replies, download their own/staff-shared attachments, and never see any Internal Notes or another member's thread.

---

## Module A2: Staff Shared Inbox

### 1. Module Identification
- **Module ID:** `A2`
- **Module Name:** Staff Shared Inbox
- **Category:** Communication and Member Support
- **Scope Status:** Included (Immediate Scope)

### 2. Description and Objectives
The Staff Shared Inbox is the central operational workspace where QPSTEMPC department personnel monitor incoming member and guest inquiries routed to their department, filter queues by status or urgency, claim unassigned cases, respond to Kamay-ari, and coordinate resolutions efficiently.

### 3. User Roles
- **Regular Employee / Department Staff:** Views and works only conversations routed to their official department (or an actively authorized temporary cross-department assignment).
- **Department Head:** Views all conversations across their department (unassigned, assigned to any team member, escalated, and incoming referrals), monitors queue load, and reassigns as needed.
- **Authorized Management / Executive:** Read-only oversight across departments (subject to confidentiality restrictions; final scope TBD by management).

### 4. Functional Requirements
- **MSG-FR-008:** The system shall present a department-scoped Shared Inbox organized into clear operational views: Unassigned Queue, Assigned to Me, All Department Conversations, Waiting on Member, Escalated / SLA At-Risk, Pending Referrals, and Resolved/Closed.
- **MSG-FR-009:** The system shall allow staff to search and filter their accessible inbox by reference number, member name, Member ID, category, label, status, assigned staff, SLA state, and date range.
- **MSG-FR-010:** The system shall display live unread counters and visual priority/SLA indicators on each conversation entry.
- **MSG-FR-011:** The system shall display the selected conversation thread alongside a collapsible Member Profile & Communication Records side panel (`A12`) and quick tools for Saved Replies (`A6`), Labels (`A7`), Internal Notes (`A5`), and Assignment/Referral (`A4`, `A11`).
- **MSG-FR-012:** The system shall prevent two staff members from unknowingly sending conflicting replies simultaneously by clearly displaying current assignment ownership and recent thread activity.

### 5. Detailed Workflows
1. Staff member signs in and opens Staff Shared Inbox. System loads only threads belonging to their official department (plus any active temporary cross-department assignment).
2. Staff switches to **Unassigned Queue**. Reviews subject, category, SLA indicator, and member verification status. Clicks to open and claim (`A4`).
3. Staff replies using free text or Saved Reply (`A6`), adds attachment if needed (`A8`), optionally adds an Internal Note (`A5`), and updates status (`In Progress`, `Waiting on Member`, or `Resolved`).

### 6. Screen and Interface Descriptions
- **Three-Pane Operational Layout:** Left pane for queue tabs and filters; middle pane for chronological conversation list and active thread composer; right pane for Member Profile, Conversation Details (status, owner, SLA, labels), and Internal Notes toggle.
- **Distinct Composer Modes:** Clear visual separation between **Reply to Member** and **Add Internal Note (Staff Only)** so staff never accidentally send an internal remark to a Kamay-ari.

### 7. Business Rules
- `BR-005`: Staff from other departments are completely blocked from viewing any conversation routed to a department they do not belong to (unless granted active, time-bound temporary cross-department access authorized by the concerned Department Head).
- `BR-006`: Management / Executive read-only cross-department visibility shall never permit modifying, replying to, or altering department conversations unless explicitly authorized by management policy (TBD).

### 8. Data Fields and Information Requirements
- Queue Counts, Conversation Reference Number, Submitter Name & Verification Badge, Routed Department, Assigned Staff Name, Category/Subcategory, Labels, Status, Priority, SLA Due Indicator, Last Activity Timestamp, Unread State.

### 9. Notifications
- Real-time/in-app queue badge updates when new inquiries arrive in the department or when a member replies to an assigned thread.

### 10. Error and Exception Handling
- Attempt to open a conversation URL belonging to another department: access denied notice; event logged in Audit Trail (`F6`).
- Attempt to reply to a conversation that was just referred to another department: blocked with clear notice indicating the new owning department.

### 11. Access Restrictions
- Strictly enforced per-department isolation for all frontline staff and Department Heads.
- Read-only enforcement for Authorized Management oversight views.

### 12. Reports and Outputs
- Feeds Staff Workload, Backlog Aging, Inquiry Volume, and SLA Compliance reports (`RPT-FR-001` through `RPT-FR-004`).

### 13. Acceptance Criteria
- A Loans Officer sees only Loans conversations and cannot view Membership, Collection, or Accounting conversations by search, filter, or direct link.
- A Department Head can filter all conversations within their department by assignee and SLA status.

---

## Module A3: Department Routing

### 1. Module Identification
- **Module ID:** `A3`
- **Module Name:** Department Routing
- **Category:** Communication and Member Support
- **Scope Status:** Included (Immediate Scope)

### 2. Description and Objectives
Department Routing automatically directs every incoming member or guest inquiry to the responsible QPSTEMPC department based on the inquiry category/topic selected by the submitter. All 12 cooperative departments are eligible routing destinations depending on the nature of the concern.

### 3. User Roles
- **Member / Guest:** Selects the inquiry category/subcategory when creating a conversation (never selects internal employee names).
- **System Administrator (with Management authorization):** Configures and maintains the mapping between inquiry categories/subcategories and the 12 official departments.
- **Department Head / Staff:** Receives automatically routed conversations in their department's Shared Inbox.

### 4. Functional Requirements
- **MSG-FR-013:** The system shall organize member and guest inquiries under six confirmed primary inquiry categories, **Loans**, **Collection**, **Membership**, **Dormitel**, **Technical**, and **General Inquiries**, with optional subcategories beneath them (including the confirmed subcategories for Membership `B7` and Loans `C8`), and maintain a configurable routing table mapping every active category and subcategory to one of QPSTEMPC's 12 official departments (*Marketing, Loans, Collection, Accounting, Membership, HR/Compliance, MIS, Satellite Office, Credit Risk, Research and Innovation, Maintenance, Supplies*). *(Note: The **Dormitel** inquiry category handles Dormitel-related questions inside Member Messaging, while online Dormitel Reservation and Booking `D1` remains deferred for future development.)*
- **MSG-FR-014:** Upon conversation submission, the system shall automatically assign the owning department based on the selected category/subcategory and place the conversation into that department's Unassigned Queue.
- **MSG-FR-015:** The system shall support configurable default department mappings for each primary category, including **Loans**. Loans Department, **Collection**. Collection Department, **Membership**. Membership Department, and configurable mappings for **Dormitel**, **Technical**, and **General Inquiries** (exact final target departments for Dormitel, Technical, and General Inquiries **TBD by management**, with referrals available across all 12 departments).
- **MSG-FR-016:** The system shall record the initial routed department and routing rule applied in the conversation's history for accountability.

### 5. Detailed Workflows
1. Authorized administrator configures category-to-department mapping across the six primary categories (**Loans**, **Collection**, **Membership**, **Dormitel**, **Technical**, **General Inquiries**) and their subcategories (for example: Loans / Loan Eligibility maps to Loans; Membership / Account Verification Follow-up maps to Membership; Collection maps to Collection; Technical maps to the configured technical support department; Dormitel maps to the configured Dormitel handling department; General Inquiries maps to the configured triage department).
2. Member/Guest selects a primary category (and subcategory, where applicable) and submits the inquiry.
3. System resolves owning department automatically. Isolates visibility to that department. Logs routing event. Notifies department queue.

### 6. Screen and Interface Descriptions
- **Routing Configuration View (System Administration):** Table listing Primary Inquiry Category (**Loans, Collection, Membership, Dormitel, Technical, General Inquiries**), Subcategory, Eligible Audience (Guest / Unverified / Verified), Target Department, Default Priority/SLA Profile, and Active/Inactive toggle.

### 7. Business Rules
- `BR-007`: All 12 departments must be eligible routing and referral targets; member-facing inquiry intake uses the six confirmed primary categories (**Loans**, **Collection**, **Membership**, **Dormitel**, **Technical**, and **General Inquiries**).
- `BR-008`: Routing rules must always resolve to an active department; deactivating a category or subcategory must not break historical conversations previously routed under it.

### 8. Data Fields and Information Requirements
- Primary Inquiry Category (`Loans`, `Collection`, `Membership`, `Dormitel`, `Technical`, `General Inquiries`), Subcategory Name (optional), Audience Eligibility, Assigned Department (from controlled 12-department list), Default Priority, Active Status, Effective Date.

### 9. Notifications
- Notifies the target department's Shared Inbox queue immediately upon automatic routing.

### 10. Error and Exception Handling
- If a category's routing target is temporarily unavailable or unmapped, system routes safely to the designated fallback triage department and alerts System Administration.

### 11. Access Restrictions
- Only authorized System Administrators (per management policy) may modify routing rules; all routing changes are recorded in Audit Trails (`F6`).

### 12. Reports and Outputs
- Inquiry Volume by Department and Category (`RPT-FR-001`), plus misrouting/referral frequency insights.

### 13. Acceptance Criteria
- Submitting an inquiry under each configured category routes it immediately to the correct department and blocks visibility from the other 11 departments.

---

## Module A4: Conversation Assignment and Reassignment

### 1. Module Identification
- **Module ID:** `A4`
- **Module Name:** Conversation Assignment and Reassignment
- **Category:** Communication and Member Support
- **Scope Status:** Included (Immediate Scope)

### 2. Description and Objectives
Ensures every member inquiry has clear individual staff ownership within the handling department while supporting flexible self-claiming, supervisory assignment, and smooth reassignment when workload shifts or staff are on leave.

### 3. User Roles
- **Regular Employee / Department Staff:** May self-claim unassigned conversations in their department's queue and reassign their assigned conversations to another eligible colleague within the same department (exact peer-reassignment permissions TBD by management).
- **Department Head:** May assign unassigned threads to any staff member in their department, reassign threads between team members, or return a thread to the Unassigned Queue.

### 4. Functional Requirements
- **MSG-FR-017:** The system shall allow any eligible staff member within the owning department to **self-claim** an unassigned conversation with a single action, automatically transitioning its status from `New` to `Assigned`.
- **MSG-FR-018:** The system shall allow a Department Head (and authorized staff) to assign or reassign a conversation to another active staff member belonging to the same department (or holding active temporary cross-department authorization for that department).
- **MSG-FR-019:** When reassigning a conversation, the system shall offer an optional handoff note field; providing a handoff note shall **not** be mandatory.
- **MSG-FR-020:** The system shall record every claim, assignment, unassignment, and reassignment event (who performed it, previous owner, new owner, optional handoff note, and timestamp) in the conversation timeline (staff-only) and Audit Trail.

### 5. Detailed Workflows
1. **Self-Claim:** Staff opens unassigned thread. Clicks **Claim Conversation**. System confirms no colleague claimed it a moment earlier. Assigns to staff member. Updates status to `Assigned`.
2. **Reassignment:** Staff or Department Head opens assigned thread. Clicks **Reassign**. Selects active colleague from the same department (or active temporary helper). Optionally enters a brief handoff note. Confirms. Ownership transfers immediately and the new assignee is notified.

### 6. Screen and Interface Descriptions
- **Assignment Control in Thread Header:** Displays current assignee name (or *Unassigned*), quick **Claim** button, and **Reassign** selector showing active department personnel and current open workload count.

### 7. Business Rules
- `BR-009`: Staff may self-claim unassigned conversations within their department.
- `BR-010`: A handoff note is optional (not mandatory) when reassigning a conversation.
- `BR-011`: Conversations cannot be assigned to deactivated/suspended employee accounts or to employees outside the owning department without active temporary cross-department authorization.

### 8. Data Fields and Information Requirements
- Current Assignee, Previous Assignee, Assigned By, Assignment Timestamp, Optional Handoff Note, Active Workload Indicator.

### 9. Notifications
- Newly assigned staff member receives an in-app (and optional email) notification when a conversation is assigned or reassigned to them.

### 10. Error and Exception Handling
- **Simultaneous Self-Claim:** If two staff members click **Claim** at the same instant, the first succeeds and the second receives a clear message indicating who claimed the thread.

### 11. Access Restrictions
- Only staff within the owning department (or authorized temporary helpers) may be selected as assignees; cross-department ownership changes must follow the formal Department Referral workflow (`A11`).

### 12. Reports and Outputs
- Feeds Staff Workload and Backlog Aging report (`RPT-FR-004`).

### 13. Acceptance Criteria
- Staff can self-claim an unassigned conversation; reassignment succeeds with or without a handoff note; simultaneous self-claim prevents double assignment.

---

## Module A5: Internal Notes

### 1. Module Identification
- **Module ID:** `A5`
- **Module Name:** Internal Notes
- **Category:** Communication and Member Support
- **Scope Status:** Included (Immediate Scope)

### 2. Description and Objectives
Provides a private, staff-only commentary space directly inside a conversation thread so employees and Department Heads can record verification remarks, policy checks, and coordination context without exposing internal discussions to the Kamay-ari.

### 3. User Roles
- **Regular Employee / Department Staff (Owning Department):** May read and add Internal Notes on conversations in their department.
- **Department Head (Owning Department):** May read and add Internal Notes on all conversations in their department.
- **Authorized Management / Executive:** Read-only visibility where permitted by confidentiality rules (TBD by management).
- **Members / Guests & Other Departments:** Completely blocked from viewing Internal Notes.

### 4. Functional Requirements
- **MSG-FR-021:** The system shall allow authorized staff to post Internal Notes interleaved chronologically within a conversation thread (or in a dedicated internal notes panel), visually distinguished from member-visible replies.
- **MSG-FR-022:** The system shall guarantee that Internal Notes are never transmitted in member notifications, member portal screens, or member-facing exports.
- **MSG-FR-023:** The system shall display the author's name, role/department, and timestamp on each Internal Note, and preserve notes as part of the permanent internal conversation record (no silent deletion).
- **MSG-FR-024:** When a conversation is formally referred to another department (`A11`), Internal Notes shall remain accessible to the newly receiving department to preserve operational context (subject to any confidentiality restrictions finalized by management; TBD).

### 5. Detailed Workflows
1. Staff switches composer mode to **Internal Note (Staff Only)**. Visual banner/highlight confirms message will not be visible to the member. Enters note (e.g., *"Checked official ledger; verified member standing active as of current month"*). Clicks **Save Internal Note**. Note appears in staff view only.

### 6. Screen and Interface Descriptions
- **Distinct Visual Styling:** Internal Notes appear in a clearly shaded/labeled staff-only container tagged **"Internal Note; Not Visible to Member"** to eliminate accidental member disclosure.

### 7. Business Rules
- `BR-012`: Staff outside the owning department are strictly blocked from viewing Internal Notes.
- `BR-013`: Internal Notes are never visible to Verified Members, Unverified Members, or Guests under any circumstance.

### 8. Data Fields and Information Requirements
- Note Author, Author Department, Timestamp, Note Text, Associated Conversation Reference Number.

### 9. Notifications
- Optional mention/alert to the assigned staff member or Department Head when an Internal Note is added by a supervisor (configurable).

### 10. Error and Exception Handling
- Attempting to save a blank Internal Note triggers an inline prompt.

### 11. Access Restrictions
- Strictly confined to owning department staff, owning Department Head, and authorized read-only Management/Compliance reviewers.

### 12. Reports and Outputs
- Internal Notes are excluded from member exports; accessible in authorized internal case audit reviews.

### 13. Acceptance Criteria
- Posting an Internal Note displays immediately to authorized department staff, triggers no member notification, and is completely absent from the member's view and from unauthorized departments.

---

## Module A6: Saved Replies

### 1. Module Identification
- **Module ID:** `A6`
- **Module Name:** Saved Replies
- **Category:** Communication and Member Support
- **Scope Status:** Included (Immediate Scope)

### 2. Description and Objectives
Provides a curated library of approved, reusable response templates, both cooperative-wide and department-specific, so staff can answer recurring member inquiries quickly, politely, and accurately in line with QPSTEMPC messaging standards.

### 3. User Roles
- **Regular Employee / Department Staff:** Searches, previews, inserts, and customizes approved Saved Replies (cooperative-wide + own department) into member replies before sending.
- **Department Head:** Creates, edits, categorizes, and archives Saved Replies for their own department.
- **Authorized Administrators / Management:** Creates, edits, and retires cooperative-wide Saved Replies (and manages department libraries when authorized).

### 4. Functional Requirements
- **MSG-FR-025:** The system shall support two Saved Reply scopes: **Cooperative-Wide** (usable by all departments) and **Department-Specific** (usable only by staff within that department).
- **MSG-FR-026:** The system shall allow staff to search Saved Replies by title, keyword, or category directly from the reply composer and insert the text into the draft reply for review/personalization prior to sending.
- **MSG-FR-027:** The system shall support safe dynamic placeholders (such as member name or conversation reference number) that automatically populate when inserted into a reply.
- **MSG-FR-028:** The system shall allow Department Heads and authorized administrators to create, edit, deactivate, or retire Saved Replies without altering previously sent messages.

### 5. Detailed Workflows
1. **Managing Templates:** Department Head opens Saved Replies Library. Creates new template (Title, Category, Body, Scope = Own Department). Saves. Immediately available to department staff.
2. **Using Templates:** Staff clicks **Saved Replies** in reply composer. Searches *"verification requirements"*. Previews text. Clicks **Insert**. Personalizes details if needed. Clicks **Send Reply**.

### 6. Screen and Interface Descriptions
- **Quick Picker Popover (Inside Composer):** Search bar, scope filter (*All Available / Cooperative-Wide / My Department*), template list with preview snippet, and **Insert** button.
- **Saved Replies Management Screen:** Filterable table of templates showing Title, Scope/Department, Category, Last Updated By/Date, Status, and Create/Edit/Archive controls.

### 7. Business Rules
- `BR-014`: Inserting a Saved Reply must never auto-send without staff review and explicit Send confirmation.
- `BR-015`: Department Heads may manage only their own department's Saved Replies; regular frontline staff have read/use access only.

### 8. Data Fields and Information Requirements
- Reply Title, Scope (Cooperative-Wide / Department), Owning Department, Category/Tag, Template Body, Placeholder Tokens, Active Status, Created/Updated By & Timestamp.

### 9. Notifications
- None required for routine use; creation/changes logged in Audit Trail.

### 10. Error and Exception Handling
- If a placeholder field (such as Member ID for a guest inquiry) is empty, the system leaves a visible prompt or omits properly rather than sending broken placeholder text.

### 11. Access Restrictions
- Department-specific Saved Replies are visible only to staff in that department and authorized administrators/management.

### 12. Reports and Outputs
- Optional usage count per Saved Reply to help Department Heads identify common inquiries and refine FAQs.

### 13. Acceptance Criteria
- Department Head creates a department Saved Reply; staff in that department can search and insert it; staff in another department cannot see it; cooperative-wide replies appear for all departments.

---

## Module A7: Conversation Labels

### 1. Module Identification
- **Module ID:** `A7`
- **Module Name:** Conversation Labels
- **Category:** Communication and Member Support
- **Scope Status:** Included (Immediate Scope)

### 2. Description and Objectives
Allows staff to tag conversations with standardized, staff-only labels (such as *Urgent Follow-Up*, *Incomplete Docs*, *VIP / Senior Member*, *Policy Clarification*, *Reopened*) for rapid queue filtering and trend visibility without altering the primary inquiry category.

### 3. User Roles
- **Regular Employee / Department Staff:** Applies and removes existing active labels on conversations assigned to them (or within their department).
- **Department Head:** Creates, edits, and retires department-specific labels; applies/removes labels on department conversations.
- **Authorized Administrators:** Creates, edits, and retires cooperative-wide labels and administers label governance.

### 4. Functional Requirements
- **MSG-FR-029:** The system shall allow assigned staff to attach one or more active Conversation Labels to a conversation and remove labels as the case evolves.
- **MSG-FR-030:** The system shall restrict creating, renaming, changing colors/metadata, and retiring labels exclusively to authorized administrators and Department Heads.
- **MSG-FR-031:** The system shall allow inbox filtering and operational reporting by Conversation Label.
- **MSG-FR-032:** Retiring a label shall prevent new assignments while preserving the label on historical conversations for accurate records.

### 5. Detailed Workflows
1. **Label Administration:** Department Head or Administrator creates label (Name, Scope, Description, Active status). Saves.
2. **Label Application:** Assigned staff clicks **Labels** in conversation header. Selects one or more existing labels. Labels appear immediately on the staff inbox row and thread detail.

### 6. Screen and Interface Descriptions
- **Label Picker (Thread Header):** Searchable multi-select dropdown of active labels available to the department.
- **Label Management View:** List of cooperative-wide and department labels with status toggle, usage count, and Create/Edit/Retire controls.

### 7. Business Rules
- `BR-016`: Conversation Labels are strictly internal and must never be visible to members or guests.
- `BR-017`: Regular staff cannot create arbitrary free-text labels; they may only select from approved active labels.

### 8. Data Fields and Information Requirements
- Label Name, Scope (Cooperative-Wide / Department), Owning Department, Description, Active/Retired Status, Created/Modified By & Timestamp.

### 9. Notifications
- None required; label governance changes logged in Audit Trail.

### 10. Error and Exception Handling
- Duplicate label names within the same scope are rejected with a clear validation message.

### 11. Access Restrictions
- Label creation/editing/retiring restricted to Department Heads (for their department) and authorized Administrators.

### 12. Reports and Outputs
- Label filters available within Inquiry Volume and Backlog views.

### 13. Acceptance Criteria
- Regular staff can apply and remove approved labels but cannot create or edit label definitions; Department Heads and Administrators can create and retire labels; members never see labels.

---

## Module A8: Attachments and File Sharing

### 1. Module Identification
- **Module ID:** `A8`
- **Module Name:** Attachments and File Sharing
- **Category:** Communication and Member Support
- **Scope Status:** Included (Immediate Scope)

### 2. Description and Objectives
Enables Kamay-ari and QPSTEMPC staff to securely exchange supporting files, such as identification documents, forms, screenshots, or official cooperative reference sheets, directly within a conversation while enforcing file format, size, and access restrictions.

### 3. User Roles
- **Verified Member, Unverified Member, Guest (where permitted):** Uploads approved file formats with inquiries/replies and downloads attachments shared with them in their own conversation.
- **Assigned Department Staff & Department Head:** Uploads approved files in staff replies and previews/downloads attachments belonging to their department's conversations.
- **Authorized Management / Compliance:** Read-only access subject to confidentiality restrictions; all sensitive file downloads audited.

### 4. Functional Requirements
- **MSG-FR-033:** The system shall support uploading and downloading approved document and image formats, including `JPG`, `JPEG`, `PNG`, `PDF`, `DOC`, `DOCX`, `XLS`, `XLSX`, and other management-approved file types.
- **MSG-FR-034:** The system shall enforce a configurable maximum file size per attachment and per message (exact numeric limits and additional security restrictions **TBD by management**).
- **MSG-FR-035:** The system shall validate file integrity and block disallowed or potentially hazardous file types (such as executable scripts or unapproved archives) before storing or exposing files.
- **MSG-FR-036:** The system shall allow safe in-browser preview for common images and PDFs where appropriate, alongside secure download for all permitted file types.
- **MSG-FR-037:** The system shall record every download or view of sensitive member attachments in the Audit Trail (`F6`).

### 5. Detailed Workflows
1. User clicks **Attach File** in inquiry or reply composer. Selects file(s). System checks allowed format and configured size limit. Displays staged file name and size with remove option. User sends message. File is securely linked to that conversation message only.
2. Authorized recipient opens conversation. Clicks attachment to preview or download. System verifies user has permission to access that specific conversation. Serves file and logs access event.

### 6. Screen and Interface Descriptions
- **Attachment Dropzone / Picker:** Displays permitted formats and configured maximum file size clearly beneath the button, plus upload progress indicator and remove button before sending.
- **Attachment Card (Inside Thread):** Shows original filename, file type icon, file size, uploader, timestamp, and Preview/Download button.

### 7. Business Rules
- `BR-018`: Approved formats include `JPG`, `JPEG`, `PNG`, `PDF`, `DOC`, `DOCX`, `XLS`, `XLSX`, and additional formats approved by management.
- `BR-019`: Maximum file size, maximum files per message, and malware/quarantine handling rules are configurable and **TBD by management**.
- `BR-020`: Attachments must never be publicly accessible via guessable or unauthenticated direct links.

### 8. Data Fields and Information Requirements
- Original File Name, File Type/Category, File Size, Uploader Role/Identity, Upload Timestamp, Associated Conversation & Message Reference, Security/Verification Status.

### 9. Notifications
- Included within standard new-message notifications (indicating attachment count).

### 10. Error and Exception Handling
- Disallowed file format: rejected immediately with list of accepted formats.
- Oversized file: rejected with clear statement of the configured maximum limit.
- Failed/corrupted upload: displays clear retry message without losing message text.

### 11. Access Restrictions
- Strictly tied to conversation ownership and department isolation: only the owning member/guest (for their own thread) and authorized personnel with access to that conversation may open or download its attachments.

### 12. Reports and Outputs
- Sensitive attachment access records appear in Audit Trails (`F6`).

### 13. Acceptance Criteria
- Approved formats upload and download properly for authorized participants; disallowed formats and oversized files are rejected; unauthorized staff from other departments cannot access an attachment even with a direct link.

---

## Module A9: Conversation History

### 1. Module Identification
- **Module ID:** `A9`
- **Module Name:** Conversation History
- **Category:** Communication and Member Support
- **Scope Status:** Included (Immediate Scope)

### 2. Description and Objectives
Preserves a complete, chronological, and searchable record of every member inquiry, including status changes, replies, attachments, referrals, and outcomes, so Kamay-ari have continuity across visits and QPSTEMPC maintains dependable institutional records.

### 3. User Roles
- **Member (Verified / Unverified):** Views complete history of their own past and active conversations.
- **Department Staff & Department Head:** Views history of conversations belonging to their department and historical inquiry summaries for a member within their authorized access scope.
- **Authorized Management / Compliance:** Read-only access to archived history for oversight, dispute resolution, and compliance review.

### 4. Functional Requirements
- **MSG-FR-038:** The system shall support the confirmed conversation status lifecycle: `New` -> `Assigned` -> `In Progress` -> `Waiting on Member` -> `Resolved` -> `Closed`.
- **MSG-FR-039:** When a member posts a reply to a conversation in `Resolved` status, the system shall automatically reopen the existing conversation and notify the assigned staff member (or department queue if the previous assignee is inactive).
- **MSG-FR-040:** When a member attempts to reply to a conversation in `Closed` status, the system shall enforce the configured cooperative rule (either prompting creation of a new linked inquiry or reopening within a defined grace window; **final behavior TBD by management**).
- **MSG-FR-041:** The system shall permanently preserve conversation messages, timestamps, attachments, and status transitions (subject to approved cooperative data retention schedules; TBD).
- **MSG-FR-042:** The system shall allow authorized staff and members to search historical conversations by reference number, keyword, category, status, and date range.

### 5. Detailed Workflows
1. **Standard Progression:** `New` (routed) -> `Assigned` (claimed/assigned) -> `In Progress` (staff working) <-> `Waiting on Member` (awaiting member clarification/document) -> `Resolved` (staff confirms answer provided; member satisfaction prompt triggered per `D5`) -> `Closed` (auto-closed after configured inactivity period or manually closed by authorized staff; exact auto-close window TBD).
2. **Reopen on Resolved:** Member replies to a `Resolved` conversation. Status transitions back to `In Progress` (or `Assigned`). System logs reopen event. Notifies assignee/department.

### 6. Screen and Interface Descriptions
- **Timeline View:** Displays clear status-change markers (e.g., *"Marked Resolved on [Date/Time]"*, *"Reopened by Member on [Date/Time]"*) inline alongside messages.
- **Archive & History Search:** Filter controls for Date Range, Status (`Resolved`, `Closed`, `All`), Category, and Reference Number.

### 7. Business Rules
- `BR-021`: Conversation history cannot be altered or permanently deleted by regular staff or members.
- `BR-022`: Replying to a `Resolved` conversation automatically reopens that same conversation.
- `BR-023`: Handling of replies to `Closed` conversations (auto-create linked follow-up inquiry vs. time-limited reopen) and auto-close duration after `Resolved` are **TBD by management**.

### 8. Data Fields and Information Requirements
- Conversation Status, Status Change History (Old Status, New Status, Actor, Timestamp), Reopen Count, Resolved Timestamp, Closed Timestamp, Complete Message & Attachment Archive.

### 9. Notifications
- Notifies assigned staff (and Department Head if reassigned/escalated) whenever a `Resolved` conversation is reopened by a member.

### 10. Error and Exception Handling
- If the original assignee has been deactivated when a member reopens a `Resolved` thread, the system automatically returns the thread to the owning department's Unassigned Queue and notifies the Department Head.

### 11. Access Restrictions
- Historical records enforce the exact same department isolation and member ownership rules as active conversations.

### 12. Reports and Outputs
- Feeds Inquiry Volume, Resolution Time, Reopen Rate, and Audit Review outputs.

### 13. Acceptance Criteria
- Every status transition is recorded accurately; replying to a `Resolved` thread reopens it and alerts the handling department; deactivated-assignee reopens safely fall back to the department queue.

---

## Module A10: SLA and Response Monitoring

### 1. Module Identification
- **Module ID:** `A10`
- **Module Name:** SLA and Response Monitoring
- **Category:** Communication and Member Support
- **Scope Status:** Included (Immediate Scope)

### 2. Description and Objectives
Tracks response and resolution timeliness against cooperative service targets so no Kamay-ari inquiry goes unanswered, giving staff early warnings before deadlines lapse and providing Department Heads and Management transparent visibility into service standards.

### 3. User Roles
- **System Administrator (with Management approval):** Configures SLA policies per department and priority level (including business hours/holiday calendars if enabled; TBD).
- **Department Staff:** Sees SLA countdown/warning indicators on assigned and queue conversations.
- **Department Head:** Monitors department SLA compliance, receives at-risk warnings and breach alerts, and intervenes on overdue threads.
- **Authorized Management / Executive:** Views cross-department SLA performance dashboards and breach reports.

### 4. Functional Requirements
- **MSG-FR-043:** The system shall allow configuring separate **First Response** and **Resolution** SLA targets by **Department** and **Priority Level** (actual target hours/days **TBD by management**).
- **MSG-FR-044:** The system shall automatically compute SLA due timestamps when a conversation is created, pause the resolution SLA clock while status is `Waiting on Member` (configurable; **pause rules TBD by management**), and resume when the member replies.
- **MSG-FR-045:** The system shall display clear SLA status indicators (`On Track`, `Approaching Due / Warning`, `Overdue / Breached`) inside the Staff Shared Inbox.
- **MSG-FR-046:** The system shall automatically issue **SLA Warning** alerts before a target lapses and **SLA Breach** alerts when a target is exceeded, notifying both the assigned staff member and the owning Department Head.

### 5. Detailed Workflows
1. Conversation enters department queue. System applies that department + priority's configured First Response and Resolution targets.
2. Staff posts first substantive reply. First Response SLA is recorded as `Met` (or `Breached`).
3. If conversation approaches warning threshold (e.g., configured percentage of time elapsed) without reply or resolution, the system flags `Warning` and alerts assigned staff + Department Head.
4. If the target passes without resolution, the system flags `Breached`, triggers Escalation alert (`A11`), and logs breach for SLA reporting.

### 6. Screen and Interface Descriptions
- **Inbox SLA Indicators:** Clear color-and-text status indicators showing remaining time or overdue duration (never relying on color alone).
- **SLA Configuration Screen (System Administration):** Editable matrix of Department × Priority × First Response Target × Resolution Target × Warning Threshold.

### 7. Business Rules
- `BR-024`: All SLA target figures, business-hour/holiday calculation rules, and warning percentages are configurable and **TBD by management**.
- `BR-025`: Staff cannot manually reset or erase an SLA breach record; SLA timestamps are system-computed for integrity.

### 8. Data Fields and Information Requirements
- Priority Level, First Response Target, Resolution Target, First Response Timestamp, SLA Paused Duration, Warning Triggered Timestamp, Breach Flag & Breach Timestamp, Net Elapsed Handling Time.

### 9. Notifications
- SLA Warning: Assigned Staff + Owning Department Head.
- SLA Breach: Assigned Staff + Owning Department Head (and visible to Management oversight).

### 10. Error and Exception Handling
- If a conversation is referred to another department (`A11`), SLA tracking behavior (continuing original clock vs. resetting receiving department's first-response clock) must follow a consistent configurable policy (**final rule TBD by management**).

### 11. Access Restrictions
- SLA metrics and breach flags are strictly staff-facing and never exposed to members or guests.

### 12. Reports and Outputs
- Feeds SLA Response & Resolution Performance Report (`RPT-FR-002`) and Escalations & SLA Breaches Report (`RPT-FR-003`).

### 13. Acceptance Criteria
- Changing a department's SLA target applies to new conversations without corrupting historical records; approaching deadlines trigger warning notifications to staff and Department Head; overdue items accurately register in breach reports.

---

## Module A11: Escalation and Referral

### 1. Module Identification
- **Module ID:** `A11`
- **Module Name:** Escalation and Referral
- **Category:** Communication and Member Support
- **Scope Status:** Included (Immediate Scope)

### 2. Description and Objectives
Distinguishes clearly between **Escalation** (raising urgency and supervisory/management oversight within or above a department when an issue is complex, sensitive, or overdue) and **Department Referral** (formally transferring operational ownership to another QPSTEMPC department with mandatory acceptance and full history preservation).

### 3. User Roles
- **Department Staff:** May escalate a complex/urgent conversation to their Department Head and initiate a formal Department Referral to another eligible department.
- **Department Head:** Reviews escalations within their department, may escalate further to Management, and **acknowledges/accepts** (or declines with reason) incoming referrals routed to their department.
- **Authorized Management / Executive:** Maintains oversight visibility over all escalated cases across departments.

### 4. Functional Requirements
- **MSG-FR-047:** The system shall support both **automatic SLA-triggered escalations** and **manual staff/supervisor escalations** with an escalation level, reason, and timestamp.
- **MSG-FR-048:** Escalated cases shall notify the assigned staff member and Department Head immediately and surface in Management's escalated cases oversight view.
- **MSG-FR-049:** The system shall allow authorized staff to initiate a **Department Referral** selecting a target department (from the 12 departments) and entering a referral summary/context.
- **MSG-FR-050:** A Department Referral shall place the conversation into a **Pending Referral Acceptance** state until the receiving department explicitly **acknowledges/accepts** the referral (or returns/declines it with a mandatory reason).
- **MSG-FR-051:** Upon acceptance by the receiving department, operational ownership shall transfer completely to the receiving department while preserving the complete conversation history, attachments, and referral trail; visibility for the sending department shall then follow strict department isolation rules.

### 5. Detailed Workflows
1. **Escalation Flow:** Staff/system flags escalation (e.g., SLA breach or member dispute). Selects escalation reason. Conversation flagged `Escalated`. Alerts assigned staff & Department Head. Appears in Management Escalation Oversight view. Department Head/Management monitors until resolved and de-escalated.
2. **Department Referral Flow:** Loans Officer determines an inquiry is actually a payment posting concern belonging to Accounting. Clicks **Refer to Another Department**. Selects **Accounting** and adds context. Referral status becomes `Pending Acceptance`. Accounting Department Head (or authorized Accounting staff) receives alert. Reviews summary. Clicks **Accept Referral**. Ownership transfers properly to Accounting's queue (complete history preserved; original Loans staff lose ongoing access per department isolation).
3. **Declined Referral Exception:** Receiving department determines the case does not belong to them. Clicks **Return / Decline Referral** with a mandatory explanation. Ownership returns properly to the sending department with notification.

### 6. Screen and Interface Descriptions
- **Referral Modal:** Target department selector (12 departments), referral reason/notes field, and clear warning that ownership transfers upon acceptance.
- **Pending Referrals Queue Tab:** Dedicated inbox view highlighting incoming referrals awaiting acknowledgment with **Accept Referral** and **Return to Sender** actions.
- **Escalations Oversight View:** Filterable list of all active escalations showing department, escalation trigger (SLA vs. Manual), age, assignee, and status.

### 7. Business Rules
- `BR-026`: Every Department Referral requires explicit acknowledgment/acceptance by the receiving department before operational ownership transfers.
- `BR-027`: Accepted referrals preserve the complete prior conversation history, attachments, and referral audit records.
- `BR-028`: Returning/declining a referral requires a documented reason.
- `BR-029`: Authorized Management has oversight of all escalated cases across departments.

### 8. Data Fields and Information Requirements
- Escalation Flag, Escalation Trigger (Automatic SLA / Manual), Escalation Reason, Escalated By & Timestamp, Referral ID, Sending Department, Receiving Department, Referral Notes, Referral Status (`Pending Acceptance`, `Accepted`, `Returned`), Accepted/Returned By & Timestamp, Return Reason.

### 9. Notifications
- Escalation: Assigned Staff, Department Head, and Management oversight queue.
- Incoming Referral: Receiving Department Head / authorized intake staff.
- Accepted or Returned Referral: Sending staff member / sending Department Head.

### 10. Error and Exception Handling
- Unacknowledged referrals exceeding a configurable reminder window notify the receiving Department Head (exact reminder threshold TBD by management).
- Referring a conversation to the same department that already owns it is blocked (staff are directed to use internal Reassignment `A4` instead).

### 11. Access Restrictions
- Once a referral is accepted, staff in the sending department are blocked from continuing to view or reply to the thread, preserving strict department isolation (only a non-sensitive summary audit line that the ticket was referred out may remain visible in transfer logs; final visibility rule TBD by management).

### 12. Reports and Outputs
- Feeds Escalations and SLA Breaches Report (`RPT-FR-003`) and Referral Volume / Turnaround tracking.

### 13. Acceptance Criteria
- A referral stays in `Pending Acceptance` until acknowledged by the receiving department; accepting transfers full history and enforces department isolation against the sender; declining returns ownership properly with a logged reason.

---

## Module A12: Member Profiles and Communication Records

### 1. Module Identification
- **Module ID:** `A12`
- **Module Name:** Member Profiles and Communication Records
- **Category:** Communication and Member Support
- **Scope Status:** Included (Immediate Scope)

### 2. Description and Objectives
Gives handling staff a clear, structured side-by-side summary of the Kamay-ari (or Guest) they are assisting, showing identity, affiliation, verification status, and authorized communication history, while enforcing role-based masking on sensitive personal fields.

### 3. User Roles
- **Department Staff & Department Head:** Views member profile details alongside conversations routed to their department, with sensitive fields masked/restricted according to role.
- **Membership Department Staff:** Views necessary verification details when conducting Membership Verification (`B3`) or reviewing profile update requests (`B6`).
- **Authorized Management / Compliance:** Read-only access according to confidentiality rules.

### 4. Functional Requirements
- **MSG-FR-052:** Alongside every conversation, the system shall display a Member Profile panel containing: Full Name, Member ID / Number (if known), Branch / Satellite Office, School / Agency, Contact Details (email and mobile), Verification Status (`Verified`, `Unverified`, or `Guest`), and Past Conversations summary.
- **MSG-FR-053:** The system shall enforce role-based field masking or hiding for sensitive member details (such as full date of birth, full residential address, or full contact numbers for roles that do not require them; exact field-by-role masking matrix **TBD by management**).
- **MSG-FR-054:** The Past Conversations list within the member record shall strictly respect department isolation (showing staff full threads only for conversations their department is authorized to view, without exposing confidential threads from other departments).
- **MSG-FR-055:** The system shall clearly distinguish between Verified Kamay-ari, Unverified portal users, and Guest submitters so staff never share account-sensitive guidance with an unverified requester.

### 5. Detailed Workflows
1. Staff opens a conversation. Member Profile side panel loads automatically showing identity, affiliation, verification badge, and authorized prior communication count.
2. Staff clicks an authorized past conversation link to check prior context before replying.
3. If the requester is `Unverified` or `Guest` and asks for account-specific information, staff sees a clear visual warning prompting verification before disclosing member-specific details.

### 6. Screen and Interface Descriptions
- **Right-Hand Context Panel (Inside Staff Inbox):** Clear profile header with verification status badge, grouped contact & affiliation details (with masked indicators where restricted), and a compact list of authorized past conversations.

### 7. Business Rules
- `BR-030`: Sensitive member fields must be masked or hidden according to role permissions in compliance with RA 10173 data minimization.
- `BR-031`: Viewing a member's Communication Records must never bypass department isolation on conversations belonging to other departments.

### 8. Data Fields and Information Requirements
- Full Name, Member ID/Number, Verification Status & Verified Date, Branch/Satellite Office, School/Agency, Email Address, Mobile Number, Date of Birth (masked by role), Residential Address (masked by role), Authorized Past Conversations List.

### 9. Notifications
- Visual warning indicator when a member has a pending verification request or pending verified-field profile update.

### 10. Error and Exception Handling
- Guest submitters without a registered portal account display a concise "Guest Contact Record" view showing only details provided in their inquiry plus prior guest inquiries matched safely if authorized (exact guest matching rule TBD).

### 11. Access Restrictions
- Frontline staff cannot edit official verified member details from the inbox panel; profile updates follow `B6` and verification follows `B3`.

### 12. Reports and Outputs
- Supports member communication lookup and verification audit checks.

### 13. Acceptance Criteria
- Staff sees all required profile fields alongside an open conversation; sensitive fields are masked for restricted roles; past conversations from unrelated departments are never exposed.

---

## Module A13: Notifications

### 1. Module Identification
- **Module ID:** `A13`
- **Module Name:** Notifications
- **Category:** Communication and Member Support
- **Scope Status:** Included (Immediate Scope: In-App; Email Recommended; SMS Future Enhancement)

### 2. Description and Objectives
Keeps Kamay-ari and QPSTEMPC personnel promptly informed of new messages, assignments, referrals, escalations, SLA alerts, verification decisions, and important announcements, without exposing confidential message content over insecure channels.

### 3. User Roles
- **All Authenticated Members (Verified / Unverified):** Receive member-relevant notifications and manage their personal notification preferences.
- **All Authenticated Internal Staff (Staff, Department Heads, Management, Compliance, SysAdmin):** Receive role-relevant operational notifications and manage personal preference options within policy limits (mandatory security/escalation alerts cannot be muted).

### 4. Functional Requirements
- **MSG-FR-056:** The system shall provide **In-App Notifications** (immediate mandatory scope) with an unread badge count, chronological notification drawer/center, direct link to the triggering record, and mark-as-read / mark-all-as-read actions.
- **MSG-FR-057:** The system shall support **Email Notifications** (recommended additional channel) for key events such as new staff replies to members, account verification outcomes, conversation assignments, referrals, and SLA escalations.
- **MSG-FR-058:** **SMS Notifications** shall be documented strictly as a **Future Enhancement** subject to cost evaluation and formal management approval (not required in immediate delivery).
- **MSG-FR-059:** Email notifications shall avoid transmitting sensitive personal data, full attachment contents, or confidential inquiry bodies, providing only a brief neutral summary and a secure link to sign in and view the update.
- **MSG-FR-060:** Users shall be able to adjust optional notification preferences (for example, toggling non-critical email alerts), while mandatory security, account verification, and SLA escalation alerts remain always active.

### 5. Detailed Workflows
1. Triggering event occurs (e.g., staff replies to member; conversation assigned to Loans Officer; SLA warning fired).
2. System resolves recipient(s) by role and checks notification preferences.
3. System creates In-App notification immediately and dispatches Email notification (when enabled and permitted).
4. Recipient clicks notification. Navigated directly to the relevant conversation, verification item, or announcement, and notification marks as read.

### 6. Screen and Interface Descriptions
- **Notification Bell & Dropdown Drawer:** Unread counter badge, filter (*All / Unread*), icon-coded event rows with timestamp, **Mark All Read**, and **View All Notifications** link.
- **Notification Preferences Section (Inside Member/User Profile):** Simple toggle controls per notification category and channel.

### 7. Business Rules
- `BR-032`: Immediate scope requires In-App notifications; Email notifications are recommended; SMS is deferred for future development subject to cost and management approval.
- `BR-033`: External email notifications must never expose Internal Notes, masked sensitive data, or full member document contents.

### 8. Data Fields and Information Requirements
- Notification ID, Recipient User/Member, Event Type, Brief Title & Neutral Summary, Target Record Reference, Channel (`In-App`, `Email`), Read Status & Timestamp, Delivery Status.

### 9. Notifications
- Self-governing module serving Modules `A1`–`A12`, `B2`–`B7`, `C3`, `C8`, `D4`, `D5`, and `F8`.

### 10. Error and Exception Handling
- If an external email dispatch fails temporarily, the In-App notification still succeeds immediately, and the failed email delivery is logged for operational monitoring without interrupting the user's primary action.

### 11. Access Restrictions
- Users can only view and manage their own notifications; clicking a notification still enforces full live authorization checks (for example, if a conversation was referred out after the alert was created, access is properly denied).

### 12. Reports and Outputs
- Notification delivery error counts surfaced in Activity Monitoring (`F7`).

### 13. Acceptance Criteria
- All triggering events generate timely In-App notifications with working deep links; optional email notifications omit confidential details; SMS is not active in immediate scope.

---

# Document 2 (Part B): Module Specifications (Membership, Loan Services, Announcements & Feedback)

- **Project:** QPSTEMPC LINK (Member Communication and Support System)
- **Prepared for:** Quezon Public School Teachers and Employees Multi-Purpose Cooperative (QPSTEMPC)
- **Section:** Document 2 of 10 (Part B: Modules B2, B3, B6, B7, C1, C2, C3, C8, D4, D5 + Future Development Reference)  

---

## Module B2: Member Account Creation

### 1. Module Identification
- **Module ID:** `B2`
- **Module Name:** Member Account Creation
- **Category:** Membership Services
- **Scope Status:** Included (Immediate Scope)

### 2. Description and Objectives
Allows existing Kamay-ari (and individuals seeking portal access) to create a personal QPSTEMPC LINK portal account so they can communicate securely with the cooperative, track inquiries, submit verification requests, and access member services once verified.

### 3. User Roles
- **Guest / Prospective Registrant:** Completes the online account registration form and account activation verification.
- **Membership Department Staff:** Reviews newly created unverified accounts when submitted for Membership Verification (`B3`).

### 4. Functional Requirements
- **MEM-FR-001:** The system shall provide a self-service Member Account Creation form collecting: Full Name, Email Address, Mobile Number, Member ID (optional / if known), Date of Birth, Branch / Satellite Office (selected from controlled reference list), School / Agency, and Account Password *(final mandatory vs. optional field rules TBD by management)*.
- **MEM-FR-002:** The system shall enforce strong password creation rules (minimum length and character complexity; exact thresholds TBD by management) with password confirmation matching.
- **MEM-FR-003:** The system shall require explicit, affirmative acceptance of QPSTEMPC's current **Data Privacy Notice** and **Terms of Use** before account creation can proceed, recording the notice version and timestamp (`G5`).
- **MEM-FR-004:** The system shall require account verification (such as email confirmation link or one-time verification code) before activating the new portal account.
- **MEM-FR-005:** Upon activation, every newly created portal account shall start in **Unverified Member** status until manually verified by authorized Membership personnel (`B3`).
- **MEM-FR-006:** The system shall prevent duplicate accounts using the same registered email address (and flag potential duplicate Member ID claims for Membership review without exposing existing member records to the registrant).

### 5. Detailed Workflows
1. Visitor opens **Create Member Account**. Completes personal, contact, and affiliation fields. Sets password. Reads and checks mandatory Data Privacy Notice and Terms of Use consent boxes. Clicks **Register**.
2. System validates required fields, password strength, and uniqueness. Creates pending account. Sends account activation verification notice.
3. Registrant completes account confirmation. Account activates in `Unverified` state. User signs in and is prompted to proceed with Membership Verification (`B3`).

### 6. Screen and Interface Descriptions
- **Account Creation Form:** Clearly grouped sections (*Personal Information*, *Cooperative Affiliation*, *Account Security*, *Privacy & Terms Consent*), inline validation cues, password strength guide, and accessible links to full Data Privacy Notice and Terms of Use.
- **Account Activation Confirmation Screen:** Clear next-step guidance explaining how to confirm the account and what features are available while awaiting Membership Verification.

### 7. Business Rules
- `BR-034`: Account activation cannot bypass explicit acceptance of the Data Privacy Notice and Terms of Use.
- `BR-035`: Self-registration never grants automatic `Verified` Kamay-ari status; verification always requires authorized manual staff review (`B3`).
- `BR-036`: Final list of required vs. optional registration fields is **TBD by management**.

### 8. Data Fields and Information Requirements
- Full Name, Email Address, Mobile Number, Member ID (if known), Date of Birth, Branch / Satellite Office, School / Agency, Password (protected), Privacy Notice Version Accepted, Terms Version Accepted, Consent Timestamp, Account Activation Status, Verification Status (`Unverified` initial).

### 9. Notifications
- Account activation confirmation notice upon registration.
- Welcome notice upon activation reminding the user how to submit for Membership Verification.

### 10. Error and Exception Handling
- Duplicate email registration: displays a neutral message indicating an account cannot be created with that email and offering password recovery, without revealing private member details.
- Expired activation link/code: provides a clear "Resend Verification" option with rate limiting.

### 11. Access Restrictions
- Publicly accessible to unauthenticated visitors; authenticated staff accounts use separate internal login and provisioning (`F1`).

### 12. Reports and Outputs
- Feeds new account counts into Member Verification Queue and Activity Monitoring (`F7`).

### 13. Acceptance Criteria
- A registrant cannot register without accepting the Privacy Notice and Terms of Use; confirmed accounts start as `Unverified`; duplicate email registrations are safely blocked.

---

## Module B3: Membership Verification

### 1. Module Identification
- **Module ID:** `B3`
- **Module Name:** Membership Verification
- **Category:** Membership Services
- **Scope Status:** Included (Immediate Scope)

### 2. Description and Objectives
Confirms that a portal account belongs to a bona fide Kamay-ari of QPSTEMPC before granting access to member-specific portal information and inquiry categories. Because QPSTEMPC LINK operates as a standalone reference, verification is conducted manually by authorized cooperative personnel against official cooperative records.

### 3. User Roles
- **Cooperative Member (Unverified):** Submits or updates verification details, uploads optional/requested supporting identification or proof of membership, and monitors verification status.
- **Membership Department Staff:** Primary authority to review pending verification requests against official cooperative records, request additional documents, and approve or decline verification.
- **Authorized Satellite Office Personnel:** May assist with reviewing or processing verification requests when explicitly authorized by Management / Membership Department.
- **Department Head (Membership) & Authorized Management:** Monitors verification queue volume, turnaround times, and disputed verifications.

### 4. Functional Requirements
- **MEM-FR-007:** The system shall allow Unverified portal users to submit a Membership Verification request providing identifying cooperative details (such as Member ID, school/agency, branch/satellite office) and uploading supporting documents (such as a valid ID or proof of membership) when requested or necessary.
- **MEM-FR-008:** The system shall present a dedicated **Verification Review Queue** for authorized Membership Department staff (and authorized Satellite Office personnel) filterable by status (`Pending Review`, `Additional Info Requested`, `Verified`, `Declined`), submission date, and branch/satellite office.
- **MEM-FR-009:** Reviewers shall be able to **Approve Verification** (recording the verified Member ID and verification note), **Request Additional Supporting Documents** (with a clear message to the member), or **Decline Verification** (requiring a clear reason visible to the registrant).
- **MEM-FR-010:** Upon approval, the member's portal status shall immediately transition from `Unverified` to `Verified`, unlocking all member-specific features and inquiry categories.
- **MEM-FR-011:** Every verification action (submission, document request, approval, rejection, or revocation) shall be logged in the immutable Audit Trail (`F6`) with reviewer identity and timestamp.

### 5. Detailed Workflows
1. Unverified user signs in. Opens **Verify Membership**. Reviews pre-filled details, supplies Member ID (if known) and optional supporting ID/proof. Clicks **Submit for Verification**.
2. Request enters the Membership Verification Queue (`Pending Review`).
3. Membership Officer checks the registrant's details offline against official QPSTEMPC member records.
- **Approve Path:** Officer confirms valid standing. Enters/confirms official Member ID. Clicks **Approve**. Account upgrades to `Verified`. Member notified.
- **Clarification Path:** Information is incomplete or unclear. Officer clicks **Request Supporting Document / Clarification**. Member notified and allowed to upload ID/proof. Returns to `Pending Review`.
- **Decline Path:** Registrant cannot be matched as an active Kamay-ari. Officer selects/enters clear decline reason. Clicks **Decline**. Member notified with guidance on how to inquire about new membership (`B7`).

### 6. Screen and Interface Descriptions
- **Member Verification Status Banner & Form:** Clear status badge (`Unverified`, `Under Review`, `Action Needed`, `Verified`, `Declined`), checklist of requested documents, secure uploader, and resubmission controls.
- **Staff Verification Queue & Review Drawer:** Table of pending requests with date submitted, name, branch/satellite office, school/agency, and document indicator; opening a row displays submitted details, secure document preview, reviewer remarks, and Approve / Request Info / Decline controls.

### 7. Business Rules
- `BR-037`: Membership Department is the primary authority for membership verification approval or rejection; Satellite Office personnel may assist only when explicitly authorized.
- `BR-038`: Unverified accounts may access public content, submit verification requests, and make general inquiries; Verified accounts unlock member-specific services and inquiry categories *(exact feature restriction boundary TBD by management)*.
- `BR-039`: Declining a verification request or requesting additional documents requires a clear reviewer explanation.

### 8. Data Fields and Information Requirements
- Verification Request ID, Portal Account Reference, Submitted Member ID, Branch/Satellite Office, School/Agency, Uploaded Proof Documents (optional/as requested), Verification Status, Reviewer Name & Department, Decision Date/Time, Reviewer Remarks / Decline Reason.

### 9. Notifications
- Member notified upon submission confirmation, document/clarification request, approval, or decline.
- Membership Department queue notified of new or resubmitted verification requests.

### 10. Error and Exception Handling
- If a Member ID entered during approval is already bound to another Verified portal account, the system blocks duplicate binding and alerts the reviewer to investigate potential duplicate registration.

### 11. Access Restrictions
- Only authorized Membership Department personnel and explicitly authorized Satellite Office staff may open verification supporting documents or record verification decisions.
- Regular staff in other departments (such as Maintenance, Supplies, or Marketing) cannot access verification ID uploads.

### 12. Reports and Outputs
- Feeds Member Verification Queue and Turnaround Report (`RPT-FR-005`).

### 13. Acceptance Criteria
- Unverified member submits verification request; authorized Membership Officer approves after review; member status upgrades immediately to `Verified`; all verification decisions and document views appear in the Audit Trail.

---

## Module B6: Member Profile

### 1. Module Identification
- **Module ID:** `B6`
- **Module Name:** Member Profile
- **Category:** Membership Services
- **Scope Status:** Included (Immediate Scope)

### 2. Description and Objectives
Gives Kamay-ari a self-service screen to maintain their personal contact details, security credentials, and communication preferences, while protecting verified cooperative identity records through mandatory staff verification and full audit logging.

### 3. User Roles
- **Cooperative Member (Verified & Unverified):** Views own profile, updates self-editable fields, submits change requests for verified fields, changes password, and updates notification preferences.
- **Membership Department Staff:** Reviews and approves/declines member requests to amend verified identity fields.

### 4. Functional Requirements
- **MEM-FR-012:** The system shall allow members to update their **Mobile Number**, **Email Address**, **Residential Address**, **Account Password**, and **Notification Preferences** directly from their Member Profile.
- **MEM-FR-013:** Changing an email address or password shall require identity confirmation (current password entry and, for email changes, confirmation via the new email address; MFA prompt if enabled).
- **MEM-FR-014:** For **Verified** members, official verified fields, including **Full Legal Name**, **Member ID**, **Membership Verification Status**, and official cooperative affiliation records, shall be displayed as read-only and may only be changed by submitting a **Verified Field Update Request** (with optional supporting document) subject to Membership Department staff verification and approval.
- **MEM-FR-015:** The system shall record **every profile modification** (self-service updates and staff-approved verified field changes, showing old value, new value, actor, and timestamp) in the immutable Audit Trail (`F6`).

### 5. Detailed Workflows
1. **Self-Service Contact Update:** Member opens Member Profile. Edits Mobile Number or Residential Address. Clicks **Save Changes**. System validates format. Saves immediately. Logs before/after change in Audit Trail. Shows confirmation banner.
2. **Verified Field Update Request:** Verified member needs a legal name correction (e.g., change of civil status). Clicks **Request Update to Verified Information**. Specifies requested change and attaches supporting proof (e.g., marriage certificate / valid ID). Request routes to Membership Department for review. Membership Officer verifies against official records and clicks **Approve** or **Decline**. If approved, profile updates and both decision and change are audited.

### 6. Screen and Interface Descriptions
- **Member Profile Screen:** Tabbed or clearly sectioned layout: *Personal & Contact Details*, *Verified Cooperative Information (Read-Only + Request Update button)*, *Password & Security (including MFA settings if enabled)*, *Notification Preferences*, and *Privacy Consent History*.

### 7. Business Rules
- `BR-040`: Members may directly edit mobile number, email address, residential address, password, and notification preferences.
- `BR-041`: Changes to verified legal name, Member ID, membership status, and official records always require Membership Department verification and approval.
- `BR-042`: Every profile change must be captured in the immutable Audit Trail.

### 8. Data Fields and Information Requirements
- Full Legal Name (locked when verified), Member ID (locked when verified), Verification Status (staff-controlled), Branch/Satellite Office, School/Agency, Mobile Number, Email Address, Residential Address, Notification Preference Flags, Pending Update Request Details & Supporting Attachment.

### 9. Notifications
- Security notification sent to the member whenever their email address or password is changed.
- Notification sent to the member when a Verified Field Update Request is approved or declined.

### 10. Error and Exception Handling
- Invalid mobile or email format, or an incorrect current password, shows an inline validation error without clearing valid fields.
- A duplicate email already registered to another account is rejected without exposing account details.

### 11. Access Restrictions
- Members can view and edit only their own profile; only authorized Membership staff may approve verified-field changes.

### 12. Reports and Outputs
- Profile update history available for Compliance and Audit Trail reviews (`F6`).

### 13. Acceptance Criteria
- Member updates contact fields directly and sees audit entry recorded; member cannot directly overwrite verified Full Name or Member ID without staff approval.

---

## Module B7: Membership Inquiries

### 1. Module Identification
- **Module ID:** `B7`
- **Module Name:** Membership Inquiries
- **Category:** Membership Services
- **Scope Status:** Included (Immediate Scope)

### 2. Description and Objectives
Provides structured inquiry categories tailored to cooperative membership concerns, covering both prospective members seeking joining requirements and existing Kamay-ari checking verification, records, or share capital/dividend questions, and routes them properly to the right department.

### 3. User Roles
- **Guest / Prospective Member:** Submits *New Membership Requirements* and *General Membership Inquiry* topics.
- **Unverified Member:** Submits *Account Verification Follow-up*, *General Membership Inquiry*, and *New Membership Requirements*.
- **Verified Kamay-ari:** Submits all 7 membership inquiry categories.
- **Membership Department Staff (Default) & Authorized Satellite Office / Marketing Staff:** Receives, processes, and resolves routed membership inquiries inside the Staff Shared Inbox (`A2`).

### 4. Functional Requirements
- **MEM-FR-016:** The system shall provide the following confirmed Membership Inquiry categories:
  1. New Membership Requirements
  2. Account Verification Follow-up
  3. Membership Record Update
  4. General Membership Inquiry
  5. Share Capital and Dividends Inquiry
  6. Membership Status
  7. Other Membership Concerns
- **MEM-FR-017:** The system shall route all Membership Inquiry categories by default to the **Membership Department**, while supporting configurable routing or authorized referral to **Satellite Office** or **Marketing** where appropriate (for example, promotional/new-member outreach to Marketing or local branch follow-ups to Satellite Office).
- **MEM-FR-018:** Categories involving personal cooperative balances or verified standing (such as *Share Capital and Dividends Inquiry*, *Membership Record Update*, and *Membership Status*) shall require a **Verified** account (or display a verification prompt to Unverified users/Guests).
- **MEM-FR-019:** Membership Inquiries shall inherit full Member Messaging Center (`A1`–`A13`) capabilities including attachments, Internal Notes, Saved Replies, SLA monitoring, and department referrals.

### 5. Detailed Workflows
1. Member or Guest selects **Membership Inquiries**. Chooses one of the 7 eligible categories. Enters inquiry message and optional supporting file. Submits. Automatically routed to Membership Department (or configured Satellite Office / Marketing rule). Handled through standard Shared Inbox workflow (`A2`–`A11`).

### 6. Screen and Interface Descriptions
- **Membership Inquiry Category Selector:** Displays plain-language descriptions beside each of the 7 categories (plus helpful links to relevant Help/FAQ articles `G1` before submission to reduce repetitive questions).

### 7. Business Rules
- `BR-043`: Default routing destination for all Membership Inquiries is the **Membership Department**, with authorized routing/referral to **Satellite Office** or **Marketing** as configured.
- `BR-044`: Account-sensitive membership inquiries (e.g., share capital/dividends) shall not be answered with specific member balances unless the requester is verified.

### 8. Data Fields and Information Requirements
- Membership Inquiry Category (from the 7 confirmed categories), Submitter Verification Status, Branch/Satellite Office, Message & Supporting Attachments, Assigned Department & Handler.

### 9. Notifications
- Standard conversation notifications (`A13`) to the Membership queue and the submitting member.

### 10. Error and Exception Handling
- If an Unverified user selects a Verified-only category (e.g., *Share Capital and Dividends Inquiry*), the interface explains why verification is needed and provides a direct link to complete Membership Verification (`B3`).

### 11. Access Restrictions
- Strictly governed by department isolation (`A2`) and role-based member field masking (`A12`).

### 12. Reports and Outputs
- Category-level breakdown inside the Inquiry Volume Report (`RPT-FR-001`).

### 13. Acceptance Criteria
- All 7 confirmed categories are available according to user verification level, route by default to Membership Department, and support referral to Satellite Office or Marketing when needed.

---

## Module C1: Loan Calculator

### 1. Module Identification
- **Module ID:** `C1`
- **Module Name:** Loan Calculator *(Public/Member Loan Estimator & Internal Staff Loan Calculator)*
- **Category:** Loan Services
- **Scope Status:** Included (Immediate Scope)

### 2. Description and Objectives
Provides two calculation tools backed by one configurable cooperative policy catalog:
1. **Public / Member Loan Estimator:** A straightforward, indicative planning tool allowing Kamay-ari and visitors to explore estimated monthly amortizations and repayment schedules before contacting the Loans Department.
2. **Internal Staff Loan Calculator:** A detailed operational assessment tool enabling authorized Loans personnel to evaluate full loan scenarios, including deductions, insurance, share capital retention/build-up, renewal offsets, and Net Take-Home Pay (NTHP) / DepEd APDS compliance checks, and produce printable assessment summaries.

### 3. User Roles
- **Guest / Unverified Member / Verified Kamay-ari:** Uses the **Public / Member Loan Estimator**; Verified members may save/attach an estimate when submitting a Loan Inquiry (`C8`).
- **Authorized Loans Department Personnel (and Credit Risk / Management as authorized):** Uses the **Internal Staff Loan Calculator** and generates printable/exportable assessment summaries.
- **Loans Department / Credit Risk / Management:** Governs product formulas and policy parameters under the confirmed multi-step approval process (`C2`).

### 4. Functional Requirements
- **LOAN-FR-001:** The system shall provide a **Public / Member Loan Estimator** that allows selecting an active published loan product, entering a desired loan amount and repayment term within configured product bounds, and viewing indicative monthly amortization, total interest, total repayment, and an indicative repayment schedule.
- **LOAN-FR-002:** Every Public / Member Loan Estimator screen, result panel, and shared estimate shall prominently display a mandatory **Non-Binding Disclaimer** clearly stating that figures are indicative estimates only and that final eligibility, deductions, approval, and net release remain subject to official Loans Department evaluation and QPSTEMPC policy.
- **LOAN-FR-003:** The system shall provide a separate **Internal Staff Loan Calculator** accessible only to authorized internal personnel, supporting full loan assessment computation factors:
  - Principal amount and repayment term
  - Configurable interest computation methods per product, including **straight-line / add-on** and **diminishing balance**
  - Full period-by-period **amortization schedule**
  - Interest and applicable service/filing fees
  - **MRI / credit life insurance**, where applicable
  - **Share capital retention / build-up**, where applicable
  - **Outstanding loan balance offsets** for loan renewal / reloan scenarios
  - **Net Take-Home Pay (NTHP)** and **DepEd APDS** compliance threshold checks, where applicable
- **LOAN-FR-004:** All interest rates, loan limits, repayment term ranges, fee schedules, MRI rules, share capital retention percentages, and NTHP/APDS thresholds shall be **fully configurable** by authorized governance roles, never hardcoded, with exact official policy values **TBD pending Board-approved QPSTEMPC Loan Policy**. *(Complete mathematical formulas for all six calculation methods, age-to-term caps, itemized proceeds deductions vs. separate Over-the-Counter charges, dual-scenario EIR transparency, isolated Public Estimator charge rules, and the 25-product **Reference Computation Baseline (Subject to Final Management & Board Validation)** are specified in **Document 2 Appendix: `02D_APPENDIX_LOAN_CALCULATOR_COMPUTATION_BASELINE.md`**.)*
- **LOAN-FR-005:** The Internal Staff Loan Calculator shall allow authorized Loans staff to save assessment snapshots for internal reference and generate a printable assessment summary (showing inputs, itemized deductions, estimated net release, amortization table, and NTHP check result).
- **LOAN-FR-006:** Verified Kamay-ari shall be able to carry over or attach a generated Public/Member Loan Estimator summary directly into a new Loan Inquiry (`C8`), subject to privacy and access controls.

### 5. Detailed Workflows
1. **Public / Member Loan Estimator Flow:** User opens Loan Estimator. Selects an active loan product. Enters desired principal and term. Clicks **Calculate Estimate**. System validates inputs against product min/max limits. Displays estimated monthly payment, repayment schedule, and prominent non-binding disclaimer. Verified member optionally clicks **Ask Loans Department About This Estimate** to attach it to a Loan Inquiry (`C8`).
2. **Internal Staff Loan Calculator Flow:** Loans Officer opens Internal Loan Calculator. Selects configured loan product. Enters borrower assessment details (gross amount, term, existing loan offset if renewal, monthly net pay for NTHP/APDS check, applicable insurance/share capital flags). System computes itemized deductions, estimated net proceeds, NTHP/APDS pass/warning indicator, and amortization schedule. Officer reviews and optionally saves or prints the assessment worksheet.

### 6. Screen and Interface Descriptions
- **Public / Member Loan Estimator Screen:** Two-column layout (Inputs on left, Indicative Summary & Schedule on right), clear non-binding notice banner above results, and call-to-action to view documentary requirements (`C2`) or submit a Loan Inquiry (`C8`).
- **Internal Staff Loan Calculator Screen:** Structured worksheet with Product Selector, Borrower & Pay Input Panel, Itemized Deductions & Net Proceeds Ledger, NTHP/APDS Compliance Indicator, Full Amortization Schedule tab, and Print / Save Assessment actions.

### 7. Business Rules
- `BR-045`: Exact interest rates, loan amounts, terms, fees, MRI formulas, share capital retention/build-up rules, and NTHP/APDS thresholds are **TBD by Management and Board-Approved QPSTEMPC Loan Policy** and must be fully configurable *(refer to Appendix `02D` for the Reference Computation Baseline subject to final Management & Board validation)*.
- `BR-046`: Public/Member estimator outputs must never be presented as loan approval, pre-approval, or guaranteed net release.
- `BR-047`: Internal Staff Loan Calculator outputs remain internal assessment aids governed by the computation methods, OTC separation, and policy rules in Appendix `02D`; official loan booking and disbursement occur outside this system.

### 8. Data Fields and Information Requirements
- Selected Loan Product, Interest Computation Method (`Straight-Line / Add-On`, `Diminishing Balance`, or other configured method), Principal Amount, Term (Months), Configured Interest Rate, Applicable Fees, MRI/Insurance Amount, Share Capital Retention/Build-Up, Existing Loan Balance Offset, Estimated Net Proceeds, Monthly Amortization, Amortization Schedule Rows, Monthly Net Pay & NTHP/APDS Check Outcome, Non-Binding Disclaimer Text.

### 9. Notifications
- Internal notification to Loans Department / Credit Risk / Management when a policy parameter change awaits review or approval (`C2`).

### 10. Error and Exception Handling
- Inputs outside the product minimum or maximum limit or term trigger an inline validation message stating the allowed range.
- An NTHP/APDS threshold shortfall inside the Internal Calculator displays a policy warning showing the exact shortfall amount so the Loans Officer can adjust the amount or term or advise the member.
- If no active loan products are configured yet, the screen displays a notice directing visitors to contact the Loans Department.

### 11. Access Restrictions
- Public/Member Estimator is open to Guests and Members (estimate attachment to inquiries limited to authenticated/verified members as configured).
- Internal Staff Loan Calculator is strictly restricted to authorized Loans Department staff, Credit Risk, and Authorized Management; unauthorized departments and external members are blocked.

### 12. Reports and Outputs
- Non-identifying calculator usage summaries (e.g., most frequently estimated products and volume of estimates) feed the Loan Inquiry Trends & Calculator Usage Report (`RPT-FR-006`).
- Printable internal assessment summary worksheet for Loans staff.

### 13. Acceptance Criteria
- Changing a loan product's configured rate or computation method updates new calculations immediately without altering historical saved assessments; public estimates always display the non-binding disclaimer; internal calculator accurately applies itemized deductions, renewal offsets, and NTHP/APDS checks using configured policy parameters.

---

## Module C2: Loan Product Information

### 1. Module Identification
- **Module ID:** `C2`
- **Module Name:** Loan Product Information
- **Category:** Loan Services
- **Scope Status:** Included (Immediate Scope)

### 2. Description and Objectives
Publishes clear, official, and up-to-date information on QPSTEMPC's cooperative loan products so Kamay-ari and prospective members can review product purposes, general eligibility rules, indicative terms, applicable rates, documentary checklists, and branch/satellite office filing instructions, governed by a strict four-role separation of duties.

### 3. User Roles
- **Guest / Unverified Member / Verified Kamay-ari:** Browses published active loan product pages and checklists.
- **Loans Department (Authorized Staff / Department Head):** Drafts and maintains loan product descriptions, checklists, and proposed policy parameters.
- **Credit Risk:** Reviews relevant eligibility criteria and computation rules before management approval.
- **Authorized Management:** Approves publication and policy/rate updates before they become live.
- **System Administrator:** Handles authorized system-level configuration support but does **not** hold policy or publication approval authority.

### 4. Functional Requirements
- **LOAN-FR-007:** The system shall maintain a configurable catalog of QPSTEMPC loan products, displaying for each active product: Product Name, Description/Purpose, Eligibility Requirements Summary, Indicative Term Range, Applicable Rates *(as approved by Management/Board)*, Documentary Requirements Checklist, and Branch/Satellite Office Filing Instructions.
- **LOAN-FR-008:** The system shall enforce a multi-stage governance workflow for all product and calculator policy changes: `Draft (Loans Department)` -> `Risk & Computation Review (Credit Risk)` -> `Approval & Publication (Authorized Management)`.
- **LOAN-FR-009:** Draft or pending-review changes shall never appear to members or affect live Loan Calculator computations until formally approved by Authorized Management.
- **LOAN-FR-010:** The system shall preserve version history of approved product parameter changes (effective date, drafter, Credit Risk reviewer, Management approver) in the immutable Audit Trail (`F6`).
- **LOAN-FR-011:** Each published loan product page shall provide direct actions to **Estimate This Loan (`C1`)**, **Check Eligibility (`C3`)**, and **Ask Loans Department (`C8`)**.

### 5. Detailed Workflows
1. **Product Update Governance:** Loans Department prepares a new loan product or edits rates/requirements. Submits for review. Credit Risk reviews eligibility and computation rules and clicks **Endorse / Return with Comments**. Upon endorsement, routes to Authorized Management. Management clicks **Approve & Publish** (or **Return to Loans**). Updated product goes live on the portal and in the Loan Calculator (`C1`).
2. **Member Browsing:** Visitor/Kamay-ari opens **Loan Products**. Browses product cards. Opens a product detail page. Reads checklist and filing instructions. Launches Loan Estimator or Loan Inquiry.

### 6. Screen and Interface Descriptions
- **Public / Portal Loan Products Directory:** Clear cards per active product with quick highlights (purpose, term range, key eligibility note) and **View Details** button.
- **Product Detail View:** Full overview, structured documentary checklist, branch/satellite office application instructions, effective policy notice, and quick links to Estimator / Eligibility / Inquiry.
- **Governance Management View (Internal):** Status tabs (`Published`, `Draft`, `Pending Credit Risk Review`, `Pending Management Approval`, `Archived`), side-by-side change comparison before approval, and mandatory review remarks.

### 7. Business Rules
- `BR-048`: Loans Department drafts, Credit Risk reviews eligibility/computation rules, and Management approves publication; System Administrators do not hold policy approval authority.
- `BR-049`: Official product names, rates, terms, and checklists are **configurable and subject to Board-approved QPSTEMPC Loan Policy (TBD)**.

### 8. Data Fields and Information Requirements
- Product Code & Name, Product Description, Target Borrower / Eligibility Summary, Indicative Term Range, Approved Rate & Computation Method Reference, Documentary Requirements List, Filing Instructions, Governance Status (`Draft`, `Pending Credit Risk`, `Pending Management Approval`, `Published`, `Archived`), Effective Date, Drafter / Reviewer / Approver Audit Metadata.

### 9. Notifications
- Notifies Credit Risk when Loans submits a product update; notifies Management upon Credit Risk endorsement; notifies Loans if returned for revision or upon publication.

### 10. Error and Exception Handling
- Attempting to publish a product without both Credit Risk review and Management approval is strictly blocked by the system.
- Archiving a product hides it from new public estimates/inquiries while keeping historical inquiry/assessment references readable.

### 11. Access Restrictions
- Public/Members see only `Published` products; internal drafts and review comments are restricted to Loans, Credit Risk, Management, and Compliance reviewers.

### 12. Reports and Outputs
- Versioned policy change log available in Audit Trails (`F6`).

### 13. Acceptance Criteria
- A product edit drafted by Loans cannot go live until reviewed by Credit Risk and approved by Management; System Administrator cannot self-approve a policy change.

---

## Module C3: Loan Eligibility Inquiry

### 1. Module Identification
- **Module ID:** `C3`
- **Module Name:** Loan Eligibility Inquiry
- **Category:** Loan Services
- **Scope Status:** Included (Immediate Scope)

### 2. Description and Objectives
Helps Kamay-ari understand whether they may qualify for a QPSTEMPC loan product before visiting an office, combining a **non-binding guided self-check** with a **structured eligibility inquiry form** routed directly to the Loans Department for manual verification against official cooperative records.

### 3. User Roles
- **Verified Kamay-ari (and Guests/Unverified Members for general self-check):** Uses the non-binding eligibility self-check; authenticated/verified members submit structured eligibility inquiries to Loans.
- **Loans Department Staff:** Reviews structured eligibility inquiries against official cooperative records and replies through the Member Messaging workflow (`C8` / `A2`).
- **Credit Risk & Management:** Governs the self-check criteria aligned with official loan policy.

### 4. Functional Requirements
- **LOAN-FR-012:** The system shall provide a **Non-Binding Eligibility Self-Check** allowing a user to select a loan product and answer basic configurable pre-screening questions (such as membership standing, employment/payroll category, approximate tenure, or co-maker readiness; exact criteria **TBD per Board-approved Loan Policy**) to receive an indicative readiness summary and checklist of required documents.
- **LOAN-FR-013:** The self-check result shall clearly and prominently state that indicative results are **for guidance only** and do **not** constitute official eligibility verification or loan approval.
- **LOAN-FR-014:** The system shall provide a **Structured Loan Eligibility Inquiry Form** enabling a Kamay-ari to request manual eligibility verification from the Loans Department, optionally carrying over their self-check answers and a Loan Estimator summary (`C1`).
- **LOAN-FR-015:** Submitting a Structured Eligibility Inquiry shall create a tracked conversation routed automatically to the **Loans Department** (`C8` / `A3`) so a Loans Officer can manually verify official records offline and reply securely.

### 5. Detailed Workflows
1. **Indicative Self-Check:** Member opens **Check Loan Eligibility**. Selects product. Answers general screening questions. Views indicative outcome (*Likely Meets General Criteria* or *May Need Additional Review / Requirements*) + mandatory non-binding notice + documentary checklist.
2. **Formal Eligibility Inquiry:** Member clicks **Request Official Eligibility Check from Loans**. Confirms member affiliation details, target loan product, desired amount/term, and optional comments. Submits. Creates a `Loan Eligibility` conversation routed to Loans Department. Loans Officer manually checks official cooperative records and replies with guidance.

### 6. Screen and Interface Descriptions
- **Step-by-Step Self-Check Card:** Step-by-step question flow, progress indicator, clear indicative summary box with non-binding disclaimer, and direct button to submit a structured inquiry to Loans.
- **Structured Eligibility Inquiry Form:** Pre-fills Verified member's name, Member ID, branch/satellite office, and school/agency, plus product selector, desired amount/term, and notes field.

### 7. Business Rules
- `BR-050`: Indicative self-check outcomes must always be clearly distinguished from official Loans Department verification and formal loan approval.
- `BR-051`: Exact eligibility thresholds (tenure, share capital multiples, net pay ratios, co-maker counts) are **configurable and TBD per Board-approved Loan Policy**.

### 8. Data Fields and Information Requirements
- Selected Loan Product, Self-Check Responses (configurable criteria), Indicative Outcome Label, Member Identity & Affiliation (for formal inquiry), Desired Loan Amount & Term, Optional Linked Calculator Estimate, Generated Conversation Reference Number.

### 9. Notifications
- Standard confirmation and reply notifications via `A13` when a formal eligibility inquiry is submitted and answered.

### 10. Error and Exception Handling
- If an Unverified member attempts to submit a formal account-specific eligibility check, the system advises them that official account verification requires a `Verified` account (`B3`) while still allowing them to submit a general product eligibility question.

### 11. Access Restrictions
- Formal eligibility inquiry threads are isolated strictly to the Loans Department (and authorized referrals/oversight per `A2`/`A11`).

### 12. Reports and Outputs
- Tracked under Loan Inquiry Trends (`RPT-FR-006`).

### 13. Acceptance Criteria
- Both the non-binding self-check and the structured Loans Department inquiry work end-to-end; non-binding disclaimers appear on every self-check outcome; formal inquiries route automatically to Loans Department.

---

## Module C8: Loan Inquiry Management

### 1. Module Identification
- **Module ID:** `C8`
- **Module Name:** Loan Inquiry Management
- **Category:** Loan Services
- **Scope Status:** Included (Immediate Scope)

### 2. Description and Objectives
Organizes all loan-related member questions into structured categories routed by default to the **Loans Department**, while supporting direct authorized referrals to **Collection**, **Accounting**, and **Credit Risk** and allowing Kamay-ari to attach their Loan Calculator estimates for faster, more accurate responses.

### 3. User Roles
- **Verified Kamay-ari:** Submits inquiries across all 7 loan inquiry categories and optionally attaches saved/generated Loan Estimator outputs.
- **Unverified Member / Guest:** May submit general *Loan Products and Requirements* inquiries (account-specific categories restricted to Verified members per `BR-004`).
- **Loans Department Staff & Head:** Primary receiving team handling loan inquiries inside the Staff Shared Inbox (`A2`).
- **Collection, Accounting, and Credit Risk Departments:** Authorized referral destinations when an inquiry involves repayment/delinquency, payment posting/remittance reconciliation, or credit-risk policy review.

### 4. Functional Requirements
- **LOAN-FR-016:** The system shall support the following confirmed Loan Inquiry categories:
  1. Loan Products and Requirements
  2. Loan Eligibility
  3. Amortization and Balance Inquiry
  4. Loan Renewal / Reloan
  5. Co-Maker Requirements
  6. Payment / Salary Deduction Concerns
  7. Other Loan Concerns
- **LOAN-FR-017:** All Loan Inquiry categories shall route by default to the **Loans Department** (`A3`), with authorized department referral workflows (`A11`) to **Collection**, **Accounting**, and **Credit Risk** whenever specialized resolution is required.
- **LOAN-FR-018:** The system shall allow authenticated/verified members to attach or share a saved/generated **Loan Estimator summary (`C1`)** directly into a Loan Inquiry thread, visible only to the member and authorized handling staff within the owning department.
- **LOAN-FR-019:** Loan Inquiry Management shall utilize all core support controls, Saved Replies (`A6`), Labels (`A7`), Attachments (`A8`), Internal Notes (`A5`), SLA Monitoring (`A10`), and Escalations (`A11`).

### 5. Detailed Workflows
1. Member opens **New Inquiry > Loan Services**. Selects one of the 7 loan categories. Optionally attaches a generated Loan Estimator calculation and/or supporting document (e.g., pay slip screenshot for clarification). Submits. Routes to Loans Department inbox.
2. Loans Officer claims thread (`A4`). Reviews member's profile, attached estimate, and offline cooperative ledger. Replies to member or, if the issue is a salary deduction posting discrepancy, initiates a formal **Department Referral (`A11`)** to **Accounting** or **Collection** (which accepts ownership with full history preserved).

### 6. Screen and Interface Descriptions
- **Loan Inquiry Composer:** Displays the 7 loan categories, an optional **"Attach a Loan Estimate"** selector for saved/recent estimates, file upload dropzone, and clear verification warning for account-sensitive topics.
- **Staff View of Attached Estimate:** Read-only summary card inside the conversation showing product, amount, term, indicative monthly amortization, and timestamp of the member's estimate.

### 7. Business Rules
- `BR-052`: Default routing for all Loan Inquiries is the **Loans Department**, with authorized referrals to **Collection**, **Accounting**, and **Credit Risk**.
- `BR-053`: Attached calculator estimates follow strict conversation privacy and department isolation controls.
- `BR-054`: Account-specific loan balance, amortization, and deduction inquiries must only be answered with member-specific figures after verifying the requester's Verified Kamay-ari status.

### 8. Data Fields and Information Requirements
- Loan Inquiry Category (from 7 confirmed categories), Attached Loan Estimate Summary (optional), Supporting Attachments, Owning Department, Referral History (Loans -> Collection / Accounting / Credit Risk), Conversation Status & SLA Metrics.

### 9. Notifications
- Standard notifications (`A13`) for Loans queue intake, member replies, referrals, and SLA alerts.

### 10. Error and Exception Handling
- If an attached calculator estimate was created under an older archived loan product policy, the staff view clearly displays the estimate's creation date and flags that current product terms may have changed.

### 11. Access Restrictions
- Strictly isolated to the Loans Department (or accepted referral department: Collection, Accounting, or Credit Risk); other departments cannot view loan conversations or attached financial documents.

### 12. Reports and Outputs
- Feeds Loan Inquiry Trends and Non-Identifying Calculator Usage Summary (`RPT-FR-006`) and Department SLA Reports (`RPT-FR-002`).

### 13. Acceptance Criteria
- All 7 categories route to Loans Department by default; members can attach an estimate card to their inquiry; Loans staff can formally refer a thread to Collection, Accounting, or Credit Risk with full acceptance tracking.

---

## Module D4: Member Announcements

### 1. Module Identification
- **Module ID:** `D4`
- **Module Name:** Member Announcements *(Portal & Public Advisories)*
- **Category:** Other Member Services
- **Scope Status:** Included (Immediate Scope)

### 2. Description and Objectives
Provides an official, centrally governed news and advisory board on the public website and inside the Member Portal so QPSTEMPC can share timely cooperative updates, such as office hour advisories, general assembly schedules, dividend notices, and service updates, under clear management approval controls.

### 3. User Roles
- **Guest / Public Visitor:** Views published **Public** announcements.
- **Cooperative Member (Unverified / Verified):** Views published **Public** announcements; Verified/Registered members additionally view **Registered-Member-Only** announcements.
- **Marketing Department:** Prepares, drafts, categorizes, and schedules announcement proposals.
- **General Manager / Authorized Management:** Reviews, approves, returns for revision, or unpublishes official announcements before publication.
- **System Administrator:** Manages publishing permissions and technical administration, but does **not** automatically hold announcement content approval authority.

### 4. Functional Requirements
- **SVC-FR-001:** The system shall allow Marketing Department personnel to draft announcements containing Title, Category, Audience (`Public; All Visitors` or `Registered Members Only`), Body Content, Optional Attachments/Images, Priority/Pinned flag (for urgent advisories), Scheduled Publication Date/Time, and Expiry Date/Time.
- **SVC-FR-002:** The system shall enforce a strict approval workflow: `Draft (Marketing)` -> `Pending Management Approval` -> `Approved / Scheduled` -> `Published` -> `Expired / Archived`.
- **SVC-FR-003:** Only the **General Manager or explicitly authorized Management personnel** may approve an announcement for publication; neither Marketing nor System Administrators may bypass approval.
- **SVC-FR-004:** Pinned urgent advisories shall display prominently at the top of the Member Portal and/or public announcements banner until unpinned or expired.
- **SVC-FR-005:** Scheduled announcements shall automatically appear at their approved publication date/time and automatically move to archived status after their expiry date/time (preserving historical archive visibility as configured).

### 5. Detailed Workflows
1. Marketing Officer creates announcement draft (e.g., *"Holiday Schedule & Lucena Main Office Hours"*, Audience = Public, Pinned = Yes, Expiry Date set). Clicks **Submit for Management Approval**.
2. General Manager / Authorized Management receives pending approval notification. Previews exact public/member rendering. Clicks **Approve & Schedule/Publish** (or **Return with Revision Notes**).
3. Upon approval and arrival of publish date, announcement goes live automatically for its target audience and logs the approval record in the Audit Trail (`F6`).

### 6. Screen and Interface Descriptions
- **Public / Portal Announcements Feed:** Pinned urgent banner at top, category filter chips, chronological list of active advisories, search bar, and clear detail view with attachment downloads.
- **Announcement Management Console (Marketing & Management):** Status tabs (`Drafts`, `Pending Approval`, `Scheduled`, `Published`, `Expired/Archived`), rich-text editor, audience selector, schedule/expiry date pickers, preview mode, and Management Approve/Return controls.

### 7. Business Rules
- `BR-055`: Marketing prepares announcements; General Manager or authorized Management must approve before publication.
- `BR-056`: System Administrators may manage role/publishing permissions but do not automatically hold content approval authority.
- `BR-057`: Member Announcements are passive portal and public advisories (with optional standard in-app awareness notice) supporting Public and Registered-Member-Only audiences, categories, scheduled publication, expiry dates, and pinned urgent advisories.

### 8. Data Fields and Information Requirements
- Announcement Title, Category, Audience Scope (`Public`, `Registered Members Only`), Summary & Full Body, Optional Attachments, Pinned/Urgent Flag, Scheduled Publish Timestamp, Expiry Timestamp, Workflow Status, Author (Marketing), Approver (Management), Approval Timestamp & Remarks.

### 9. Notifications
- Notifies Authorized Management when an announcement is submitted for approval; notifies Marketing when approved or returned for revision.
- Optional in-app highlight badge for newly posted pinned urgent advisories.

### 10. Error and Exception Handling
- Expiry date earlier than scheduled publish date: blocked with inline validation error.
- Attempting to publish directly from Draft without Management approval: blocked.

### 11. Access Restrictions
- `Registered Members Only` announcements are strictly hidden from unauthenticated Guests.
- Approval controls are accessible exclusively to General Manager / Authorized Management roles.

### 12. Reports and Outputs
- Publication and approval audit history tracked in Audit Trails (`F6`).

### 13. Acceptance Criteria
- Marketing drafts an announcement and cannot publish it directly; Management approves and it appears strictly to the selected audience during its scheduled window; System Administrator cannot approve content unless explicitly granted Management authority.

---

## Module D5: Surveys and Feedback

### 1. Module Identification
- **Module ID:** `D5`
- **Module Name:** Surveys and Feedback
- **Category:** Other Member Services
- **Scope Status:** Included (Immediate Scope)

### 2. Description and Objectives
Captures actionable Kamay-ari service feedback through two complementary channels, **post-conversation satisfaction ratings** (immediately after an inquiry is resolved) and **general member feedback / short cooperative surveys**, to help Management, Research and Innovation, and Department Heads continuously improve member service quality.

### 3. User Roles
- **Cooperative Member (Verified / Unverified) & Guest (where enabled):** Submits post-conversation satisfaction ratings and participates in general member feedback or surveys (anonymously where permitted).
- **Authorized Management & Research and Innovation:** Views aggregated satisfaction scores, survey summaries, and authorized feedback insights.
- **Designated Department Personnel / Department Heads:** Views relevant satisfaction summaries for their own department (with identifiable member comments restricted to authorized personnel).

### 4. Functional Requirements
- **SVC-FR-006:** When a conversation transitions to `Resolved` (or `Closed`), the system shall present the participating member a concise, optional **Post-Conversation Satisfaction Prompt** (rating scale such as 1–5 stars + optional short comment).
- **SVC-FR-007:** The system shall provide a **General Member Feedback & Surveys** area where members can submit general service feedback or respond to short management-approved cooperative surveys.
- **SVC-FR-008:** The system shall support **Anonymous Submissions** on general feedback and designated surveys, ensuring that anonymous responses do not display submitter identity to reviewers.
- **SVC-FR-009:** The system shall restrict access to **identifiable member comments** strictly to authorized personnel (Management, Research and Innovation, and designated reviewers per management policy; exact access and anonymity rules **TBD by management**).
- **SVC-FR-010:** The system shall prevent duplicate ratings on the same resolved conversation (while permitting a fresh rating if the conversation is reopened and resolved again, per configurable rule; TBD).

### 5. Detailed Workflows
1. **Post-Conversation Feedback:** Staff marks conversation `Resolved`. Member sees non-intrusive rating prompt inside the thread. Selects rating and optional comment. Submits. Thank-you message displayed; score recorded toward department satisfaction metrics.
2. **General Feedback / Survey:** Member opens **Feedback & Surveys**. Chooses an active survey or General Service Feedback form. Selects whether to submit anonymously (where enabled). Answers questions. Submits. Confirmation displayed.

### 6. Screen and Interface Descriptions
- **Inline Thread Rating Card:** Appears neatly at the bottom of a `Resolved` conversation with star/score buttons, optional comment box, and Submit/Dismiss actions.
- **Member Feedback & Surveys Page:** List of active cooperative surveys + general feedback form with clear anonymity notice stating whether identity is recorded or withheld.
- **Feedback Analytics View (Internal):** Summary scorecards, rating distribution, department filter (scoped by role), and controlled comment list.

### 7. Business Rules
- `BR-058`: Post-conversation feedback is optional and never blocks a member from reopening a resolved conversation or viewing their history.
- `BR-059`: Identifiable feedback comments must be restricted to authorized personnel; anonymous submissions must never reveal submitter identity.
- `BR-060`: Survey retention periods, exact anonymity thresholds (e.g., minimum responses before showing department breakdowns), and detailed reviewer access rules are **TBD by management**.

### 8. Data Fields and Information Requirements
- Feedback Type (`Post-Conversation`, `General Feedback`, `Survey Response`), Linked Conversation & Department (for post-conversation), Rating Score, Comment / Question Answers, Anonymity Flag, Submitter Reference (omitted when anonymous), Submission Timestamp.

### 9. Notifications
- Optional alert to Department Head / Management when a very low satisfaction rating is submitted (configurable; TBD by management).

### 10. Error and Exception Handling
- Attempting to submit an empty survey with mandatory questions triggers clear inline field highlights; duplicate submission attempts on a one-response-per-member survey are safely blocked.

### 11. Access Restrictions
- Department Heads may view only their own department's satisfaction results; Authorized Management and Research and Innovation view authorized cross-department summaries; identifiable comments strictly limited to authorized roles.

### 12. Reports and Outputs
- Feeds Member Satisfaction Ratings and Survey Summaries Report (`RPT-FR-007`).

### 13. Acceptance Criteria
- Resolved conversations prompt for optional satisfaction feedback; anonymous general feedback conceals member identity; Department Heads see only their own department's results while Management and Research & Innovation see authorized summaries.

---

## Appendix to Document 2 (Part B): Deferred Scope; For Future Development Only

> **Scope Boundary Notice:** The 11 modules listed below are **explicitly NOT part of the immediate deliverable**. They are documented here solely to help JNova IT Solutions understand QPSTEMPC's longer-term roadmap and avoid design choices that would block future expansion.

| Future Module ID | Module Name | Intended Future Capability (High-Level Only) |
| :---: | :--- | :--- |
| `B1` | Membership Registration | Online application workflow for brand-new prospective cooperative members |
| `B4` | Member Information Management | Full back-office member master-data administration |
| `B5` | Membership Status | Lifecycle management of active, inactive, associate, and terminated member states |
| `B8` | Member Records and Document Submission | Dedicated digital repository for ongoing member KYC and compliance filings |
| `C4` | Loan Application | End-to-end online loan application submission workflow |
| `C5` | Loan Application Tracking | Real-time stage-by-stage tracking of submitted loan applications |
| `C6` | Loan Requirements and Document Submission | Structured digital checklist and upload portal for loan underwriting packets |
| `C7` | Loan Status Notifications | Automated borrower alerts on underwriting, approval, and loan release milestones |
| `D1` | Dormitel Reservation and Booking | Online room availability, booking, walk-in desk management, and confirmation slips |
| `D2` | Online Member Services Hub | Centralized transactional self-service launcher for future cooperative services |
| `D3` | Remittance or Payment Confirmation | Online upload and staff confirmation of member remittance/payment proofs |
| *(Enhancement)* | SMS Notifications | Outbound SMS alerts subject to cost review and formal Management approval |

---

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

---

# Document 2 (Appendix): Loan Calculator Computation Rules, Formulas, and Reference Product Baseline

- **Project:** QPSTEMPC LINK (Member Communication and Support System)
- **Prepared for:** Quezon Public School Teachers and Employees Multi-Purpose Cooperative (QPSTEMPC)
- **Section:** Document 2 of 10 (Appendix to Module `C1` Loan Calculator and Module `C2` Loan Product Information)
- **Baseline Status:** **Reference Computation Baseline (Subject to Final Management & Board Validation)**

---

## Governance Note on Baseline Figures

All formulas, calculation methods, policy thresholds, fee rules, age-to-term limits, and the 25-product loan catalog in this Appendix serve as QPSTEMPC's **Reference Computation Baseline (Subject to Final Management & Board Validation)**.

- **Implementation Requirement:** Every computation method, fee rule, policy check, and public/internal separation rule documented below must be implemented as configurable parameters controlled through the Module `C2` approval workflow (Loans Department Draft -> Credit Risk Review -> Authorized Management Approval). Interest rates, loan caps, fee amounts, share capital percentages, and policy floors must not be hardcoded.
- **Policy Validation (`TBD-09`):** All numeric values and product entries listed here are reference baseline figures that require formal verification and sign-off against the official Board-approved QPSTEMPC Loan Policy prior to production rollout.

---

## 2D.1 Separation Between the Two Loan Calculation Tools

Module `C1` provides two separate calculators backed by one governed product catalog and shared mathematical engine:

1. **Internal Staff Loan Calculator** (Restricted to authorized Loans Department staff, Credit Risk, and Authorized Management)
   - Evaluates complete borrower scenarios using borrower age, borrower category, monthly net pay, existing share capital, existing loan payoffs (for renewals or reloans), and product-specific inputs (such as vehicle price/down payment or bonus base amounts).
   - Computes itemized release deductions, separate Over-the-Counter (OTC) charges, estimated net release proceeds, net cash after OTC charges, period-by-period amortization schedules, dual-scenario Effective Interest Rate (EIR) figures, DepEd APDS and GAA Net Take-Home Pay (NTHP) checks, share-capital offset guidance, reassessment timing estimates, and alternative loan suggestions.
   - Supports authorized staff deduction overrides (retaining the original system-computed amount alongside the override), custom ad-hoc deduction lines, side-by-side multi-term comparisons, and printable assessment worksheets.

2. **Public / Member Loan Estimator** (Open to Guests, Unverified Members, and Verified Kamay-ari)
   - Works strictly as a context-free estimator accepting only Selected Loan Product, Requested Loan Amount, Repayment Term, and an indicative start date.
   - Does not collect or apply monthly net pay, borrower age, existing share capital, or existing loan balances.
   - Displays indicative monthly amortization, indicative net proceeds under simplified public charge rules, an indicative repayment schedule, side-by-side term comparisons, and a mandatory non-binding disclosure notice.

---

## 2D.2 Statutory Ceilings and General Cooperative Loan Rules
*(Reference Computation Baseline, Subject to Final Management & Board Validation)*

### 2D.2.1 DepEd APDS and GAA Reference Ceilings

For loans processed under the Department of Education Automatic Payroll Deduction System (DepEd APDS), the reference baseline reflects **DepEd Order No. 020, s. 2026** and the annual General Appropriations Act (GAA) Net Take-Home Pay rule (configurable for future issuances):

| Statutory Parameter | Reference Baseline Value | Applicability |
| :--- | :---: | :--- |
| Maximum APDS Repayment Term | **84 months (7 years)** | All APDS loan products, all borrower categories |
| Mandatory GAA Net Take-Home Pay (NTHP) Floor | **₱5,000.00 / month** | Non-waivable residual monthly net pay after APDS amortization |
| Maximum Upfront Service / Other Charge Ceiling | **6.00% of Gross Loan** | APDS loan products |
| Maximum Annual Diminishing Interest Rate (Up to 12 Months) | **7.500% per annum** | APDS loans with term `<= 12` months |
| Maximum Annual Diminishing Interest Rate (13 to 24 Months) | **9.000% per annum** | APDS loans with term `13 to 24` months |
| Maximum Annual Diminishing Interest Rate (25 to 84 Months) | **9.660% per annum** | APDS loans with term `25 to 84` months |
| Operational Compliance Notices | Mandatory | No loan splitting to bypass ceilings; written Authority to Deduct and borrower loan-literacy briefing required prior to release |

### 2D.2.2 General Cooperative Policy Parameters
*(Reference Computation Baseline, Subject to Final Management & Board Validation)*

| Policy Parameter | Reference Baseline Value | Operational Meaning |
| :--- | :---: | :--- |
| Regular Loan Minimum Net Proceeds | **₱15,000.00** | Default minimum net release proceeds for Regular Loans (unless overridden per product) |
| Other Loan Minimum Net Proceeds | **₱3,000.00** | Default minimum net release proceeds for non-regular loans (Savings Deposit is exempt) |
| APDS Minimum Net Proceeds Floor | **₱5,000.00** | Product-level minimum net release proceeds for Regular Loan - APDS |
| Global Maximum Suggested Loan Cap | **₱3,000,000.00** | System-wide ceiling applied to suggested maximum loanable amounts |
| Initial Share Capital Retention Rate (New Member) | **2.00% of Gross Loan** | Applied when borrower existing share capital is `₱0.00` on applicable products |
| Initial Share Capital Minimum Deduction (New Member) | **₱3,800.00** | Floor for new-member share capital retention (greater of `2.00%` or `₱3,800.00`) |
| Regular Share Capital Build-Up Rate (Existing Member) | **2.00% of Gross Loan** | Default ongoing share capital retention for existing members on Regular Loans |
| Regular Share Capital Maximum Rate Cap | **6.00% of Gross Loan** | Upper limit on product-level regular share capital retention rate |
| High-Loan Share Capital Threshold | **₱500,000.00** | Gross loan threshold requiring minimum share capital standing |
| Minimum Required Share Capital at High-Loan Threshold | **₱50,000.00** | Required share capital when gross loan `>= ₱500,000.00`; shortfall is deducted if existing share capital is below this level |
| Default Share Capital Offset Retained Minimum | **₱35,000.00** | Minimum share capital that must remain intact when evaluating offset guidance |
| Default Maximum Borrower Age for Offset Guidance | **55 years old** | Maximum age at which share-capital offset guidance is displayed |
| Global Credit Life Insurance / MRI Rate | **0.60% of Gross Loan** | Charged once regardless of loan term and collected separately Over the Counter (OTC) |
| Global Car Loan Service Fee Add-On | **6.00% of Gross Loan** | Applied alongside the Car Loan product service fee (`5.00%`) |
| Default Processing / Notarial Fee | **₱500.00** | Default fallback amount when a fixed or threshold processing fee applies |
| Default Bonus Additional Deduction | **₱50.00** | Fixed additional deduction applied to eligible Bonus Loans |
| Default Suggested Loanable Allowance Buffer | **₱500.00** | Safety buffer subtracted from computed suggested loanable amount on applicable products |

---

## 2D.3 Rounding, Reconciliation, and Rate Lookup Rules

1. **Currency Rounding:** All monetary outputs (monthly payments, monthly interest, monthly principal, itemized deductions, net proceeds, and totals) round to two decimal places (`₱0.01`) using standard half-up rounding.
2. **Schedule Reconciliation:** For amortizing products, summary Total Interest and Total Repayment are summed directly from the rounded rows of the amortization schedule. On the final installment, principal adjusts to clear the exact remaining balance to `₱0.00` so the schedule and summary totals always match to the centavo.
3. **Installment Dates:** Scheduled due dates advance one calendar month per period from the selected start date (defaulting to the current date if not specified).
4. **Effective Annual Rate Resolution:** The engine resolves the annual interest rate in this order:
   - First, the product's term-specific annual rate for the selected number of months (if configured);
   - Otherwise, the product's default annual interest rate;
   - For **APDS Diminishing** products, if the resolved rate exceeds the DepEd APDS statutory cap for that term (`7.500%` for `<= 12m`, `9.000%` for `13 to 24m`, `9.660%` for `25 to 84m`), the system records a compliance warning and caps the computation rate at the statutory ceiling.

---

## 2D.4 Mathematical Formulas for the Six Calculation Methods
*(Reference Computation Baseline)*

Variables used below:
- `P` = Gross Loan Amount (in Philippine Pesos)
- `n` = Repayment Term in months
- `R` = Effective Annual Interest Rate as a percentage (for example, `9.66` for `9.66%`)
- `r` = Monthly Interest Rate = `(R / 100) / 12`
- `S_fixed` = Fixed Monthly Surcharge (in `₱`, default `₱0.00`)
- `S_pct` = Percentage Monthly Surcharge = `round(P * (Monthly Surcharge % / 100))`
- `S_total` = Total Monthly Surcharge = `S_fixed + S_pct` (applies to amortizing loans only)

### Method 1: APDS Diminishing Balance
Used by DepEd APDS loan products (such as *Regular Loan - APDS*). Annual rate `R` is validated and capped against DepEd DO 020, s. 2026 ceilings.

- **Monthly Amortization:**
  - If `r = 0`: `Monthly Amortization = round(P / n)`
  - If `r > 0`:
    ```
    Monthly Amortization = round( P * [ r * (1 + r)^n ] / [ (1 + r)^n - 1 ] )
    ```
- **Monthly Schedule Loop (for each month `t = 1` to `n`):**
  - `Interest_t = round(Remaining Balance * r)`
  - For months `t = 1` to `n - 1`: `Principal_t = round(Monthly Amortization - Interest_t)` and `Payment_t = round(Principal_t + Interest_t)`
  - For final month `t = n`: `Principal_n = Remaining Balance` and `Payment_n = round(Principal_n + Interest_n)`
  - `Ending Balance_t = max(0, round(Remaining Balance - Principal_t))`
- **Summary Totals:**
  - `Total Monthly Payment = round(Monthly Amortization + S_total)`
  - `Total Interest = sum of Interest_t for t = 1..n`
  - `Total Repayment = (sum of Payment_t for t = 1..n) + round(S_total * n)`

### Method 2: Standard Diminishing Balance
Uses the exact diminishing-balance formula and monthly schedule loop from Method 1, without applying DepEd APDS interest-rate or upfront-charge caps.

### Method 3: Tiered Share-Capital Diminishing Balance (Regular Loan - DP)
Uses the diminishing-balance formula from Method 1 with a two-tier annual rate based on the member's existing share capital:
- **Tier 1 Rate** (Reference Baseline: `8.00% p.a.`): Applies when `Existing Share Capital > 0` and `P <= Existing Share Capital`.
- **Tier 2 Rate** (Reference Baseline: `12.00% p.a.`): Applies when `Existing Share Capital = 0` or `P > Existing Share Capital`.

### Method 4: Flat Rate / Add-On Interest
Used by non-APDS amortizing loans (such as *Regular Loan - VSATM*, *Regular Loan - PDC*, *Emergency Loan*, *Housing Loan*, *Car Loan*, and *Motorcycle Loan*).

```
Total Interest       = round( P * (R / 100) * (n / 12) )
Monthly Amortization = round( (P + Total Interest) / n )
Total Monthly Payment = round( Monthly Amortization + S_total )
```

- **Monthly Schedule Loop (`t = 1` to `n`):**
  - Base monthly principal = `round(P / n)`; base monthly interest = `round(Total Interest / n)`.
  - For months `1` to `n - 1`: `Principal_t = base monthly principal`, `Interest_t = base monthly interest`.
  - For final month `n`: `Principal_n = Remaining Balance`, `Interest_n = max(0, round(Total Interest - Cumulative Interest Paid))`, `Payment_n = round(Principal_n + Interest_n)`.

### Method 5: Lump-Sum Maturity Loan
Used by bonus, payroll, and allowance advance loans. Monthly Amortization is `₱0.00` (no monthly installment schedule).

- **Standard Lump-Sum (Maturity Interest):**
  ```
  Total Interest            = round( P * (R / 100) * (n / 12) )
  Total Payable at Maturity = round( P + Total Interest + Bonus Additional Deduction )
  ```
- **Date-Based Advance Interest (Pro-Rated to Cycle End Date):**
  - Used by bonus and allowance products with a scheduled payout cycle end date (for example, May 15 for Midyear Bonus, November 15 for Year-End Bonus / Cash Gift, April 15 for Clothing, June 15 for Chalk Allowance, December 15 for SRI / PEI).
  - If the cycle end date for the current year has already passed relative to the loan start date, the end date rolls forward to the following calendar year.
  - `Days = calendar days from Start Date to Resolved End Date` (minimum `1` day).
  ```
  Upfront Advance Interest  = round( P * (R / 100) * (Days / 365) )   [deducted from proceeds]
  Total Payable at Maturity = round( P + Bonus Additional Deduction )
  ```
  *(Advance interest deducted at release is not charged again at maturity.)*

### Method 6: Non-Amortizing / No Amortization
Used by *Special Benefit Loan* and *Savings Deposit*. Monthly Amortization is `₱0.00` (no monthly schedule).

```
Total Interest = round( P * (R / 100) * (n / 12) )
Total Payable  = round( P + Total Interest )
```

### Special Rule: 10-Month Upfront Advance Interest (Share Capital Loan)
When the **10-month term** is selected on *Share Capital Loan* (or any product enabled for 10-month advance interest):
- **Upfront Advance Interest:** `round(P * (R / 100))` is deducted upfront from loan release proceeds (for example, `8.00%` of gross loan).
- **Monthly Installments:** Principal-only repayment of `round(P / 10)` per month (final month clears any centavo remainder), plus any applicable monthly surcharge.
- **Scheduled Monthly Interest:** `₱0.00` on every monthly row so interest is not double-charged.

---

## 2D.5 Gross Amount Rules, Age-Based Term Caps, and Suggested Loanable Amounts

### 2D.5.1 Gross Loan Amount Input Rules

| Input Rule | Behavior | Example Products |
| :--- | :--- | :--- |
| User-Entered | Staff or member enters desired gross loan amount | Regular Loans, Share Capital Loan, Emergency, Housing, Motorcycle |
| Fixed Amount | Locked to the product's fixed gross amount | Chalk Allowance (`₱5,000`), Cash Gift (`₱5,000`), Clothing (`₱7,000`), PEI (`₱5,000`), SRI (`₱20,000`) |
| Vehicle / Car Financing | `Gross Loan = max(0, round(Vehicle Unit Price - Down Payment))`, default Down Payment `20%` (configurable `0% to 90%`) | Car Loan |
| Bonus + Cash Gift | `Gross Loan = Base Bonus Amount + Cash Gift Component` (Cash Gift default `₱5,000.00`) | Year-End Bonus + Cash Gift Loan |
| Bonus / PBB Entry | Staff enters eligible bonus or PBB gross amount with applicable bonus deduction | Extra/Extreme/Midyear/Year-End Bonus Loans, PBB Loan |

### 2D.5.2 Borrower Age and Eligible Term Limits (Internal Calculator)

1. **Minimum Age:** Borrowers under **18 years old** are ineligible; no terms are offered and a blocking validation message is shown.
2. **Age-Based Term Cap** (Applies to *Regular Loan - APDS*, *Regular Loan - VSATM*, and *Regular Loan - PDC*):

| Borrower Age (Years) | Maximum Eligible Term |
| :---: | :---: |
| 18 to 53 | Up to 84 months (subject to product and category rules) |
| 54 | Up to 72 months |
| 55 | Up to 60 months |
| 56 | Up to 48 months |
| 57 | Up to 36 months |
| 58 | Up to 24 months |
| 59 and above | Up to 12 months |

3. **Additional Term Rules:**
   - **72- and 84-Month Regular Loan Minimum:** Terms of 72 or 84 months on Regular Loans require a Gross Loan Amount of at least **₱100,000.00**.
   - **Share Capital Loan Cap:** Maximum term is strictly **60 months** (and always includes the 10-month advance-interest term).
   - **Extended Terms Above 84 Months (96, 108, 120 Months):**
     - APDS products are capped at **84 months** for all borrower categories.
     - *Savings Deposit* allows 1 to 120 months for all members.
     - All other products offering terms above 84 months (such as *Housing Loan*, *Regular Loan - VSATM*, and *Regular Loan - PDC*) restrict terms above 84 months to **Employee** and **Officer** borrower categories.

### 2D.5.3 Suggested Maximum Loanable Amount Formulas (Internal Calculator)

1. **APDS Capacity Rule (*Regular Loan - APDS*):**
   - `Available Monthly Capacity = Monthly Net Pay - ₱5,000.00 (GAA Floor) - S_fixed`
   - If `Available Monthly Capacity <= 0`, suggested amount is `₱0.00`.
   - Otherwise:
     ```
     If r > 0:  Factor = [ r * (1 + r)^n ] / [ (1 + r)^n - 1 ] + (Monthly Surcharge % / 100)
     If r = 0:  Factor = (1 / n) + (Monthly Surcharge % / 100)

     Raw Capacity      = Available Monthly Capacity / Factor
     Floored Capacity  = floor(Raw Capacity / 1,000) * 1,000
     Suggested Maximum = max(0, Floored Capacity - Product Allowance)
     ```
   - Bounded by the product maximum (if set) and the Global Maximum Cap (`₱3,000,000.00`).

2. **Share-Capital Multiplier Rule (*Regular Loan - DP*, *Share Capital Loan*):**
   - `Multiplier Cap = floor((Existing Share Capital * Multiplier) / 100) * 100`, using **3.0x** for *Regular Loan - DP* and **0.9x (90%)** for *Share Capital Loan*, minus any configured product allowance, bounded by the product maximum and Global Maximum Cap.

3. **Payment-Backed Suggestions Rule (*Regular Loan - VSATM*, *Regular Loan - PDC*, *Share Capital Loan*):**
   - Uses `(Monthly Net Pay - S_fixed)` divided by the product's per-peso monthly payment factor:
     - Flat Rate: `[1 + (R / 100) * (n / 12)] / n + (Monthly Surcharge % / 100)`
     - 10-Month Advance Interest: `(1 / 10) + (Monthly Surcharge % / 100)`
     - Diminishing Balance: standard PMT factor + `(Monthly Surcharge % / 100)`
   - Rounded down to the nearest `₱1,000.00`, minus product allowance (`₱500.00`), capped at the product maximum and Global Maximum Cap (and for *Share Capital Loan*, also capped at `0.9x` existing share capital).

4. **Fixed Cap / General Product Ceiling Rule (*Emergency*, *Fast*, *Loyalty*, *Hardship*, *Bonus*, *Allowance*, *Housing*, *Car*, *Motorcycle*, *Savings Deposit*):**
   - Uses the product's configured maximum or fixed amount rather than estimating from monthly net pay alone.

---

## 2D.6 Proceeds-Deducted Charges vs. Separate Over-the-Counter (OTC) Charges

The calculator separates charges deducted from loan proceeds from charges collected separately over the counter. OTC items must **not** be subtracted from loan proceeds or counted twice.

### 2D.6.1 Channel 1: Deducted from Loan Proceeds (Release and Payoff Items)

| Charge Item | Computation Rule (Reference Baseline) |
| :--- | :--- |
| **1. Service / Upfront Charge** | **Standard Percentage:** `round(P * Service Fee % / 100)` (APDS capped at `6.00%`).<br>**Fixed Service Fee:** Configured fixed amount (if set).<br>**Car Loan Dual Service Fee:** Product Car Service Fee (`5.00%` of gross) plus Global Car Service Fee (`6.00%` of gross). |
| **2. Processing / Notarial Fee** | **None:** `₱0.00`.<br>**Fixed:** Configured fixed amount (default `₱500.00`).<br>**Threshold:** `₱0.00` when `P < Threshold`; configured above-threshold fee (`₱500.00` baseline) when `P >= Threshold` (reference threshold `₱50,000.00`). |
| **3. Share Capital Retention / Build-Up** | Depends on product rule:<br>- **None:** `₱0.00`.<br>- **Fixed Rate:** `round(P * Product Retention % / 100)` (e.g., `1.00%` for Emergency, Fast, Loyalty, Motorcycle).<br>- **Regular Loan / Share Capital Loan:**<br>&nbsp;&nbsp;1. *New Member (`Existing Share Capital = ₱0`)*: `max(round(P * 2.00%), ₱3,800.00)`.<br>&nbsp;&nbsp;2. *High-Loan Standing (`P >= ₱500,000` and `Existing Share Capital < ₱50,000`)*: Exact shortfall `round(₱50,000.00 - Existing Share Capital)` (not capped by the `6.00%` regular build-up cap).<br>&nbsp;&nbsp;3. *Existing Member on Regular Loan*: `round(P * min(Product Retention %, 6.00%))` (baseline `2.00%`). Existing members on Share Capital Loan who already satisfy the high-loan rule incur `₱0.00` build-up. |
| **4. Upfront Advance Interest** | - **10-Month Share Capital Loan:** `round(P * (R / 100))`.<br>- **Date-Based Lump-Sum Loans:** `round(P * (R / 100) * (Days / 365))`. |
| **5. Outstanding Loan Payoffs (Renewals)** | Either itemized multi-loan payoff rows (summing `Principal + Accrued Interest + Penalty + Other Charges` per existing loan) or a single consolidated existing loan balance payoff. |
| **6. Staff Overrides and Custom Deductions (Internal Only)** | Authorized Loans staff may override any computed deduction (both the original system figure and the override remain visible) and add custom release or payoff lines with descriptions. |

### 2D.6.2 Channel 2: Collected Separately Over the Counter (Not Deducted from Proceeds)

| OTC Charge | Computation Rule (Reference Baseline) |
| :--- | :--- |
| **1. Filing Fee (OTC)** | - **None:** `₱0.00`.<br>- **Fixed:** Configured fixed amount (`₱1,000.00` for Housing, Car, and Motorcycle Loans).<br>- **Threshold (Default):** **`₱50.00`** when `P <= ₱50,000.00`; **`₱100.00`** when `P > ₱50,000.00`. |
| **2. Credit Life Insurance / MRI (OTC)** | - Fixed **`0.60%` of Gross Loan Amount** (`round(P * 0.006)`), charged once regardless of repayment term.<br>- Applies when product rule is **Always** (Regular APDS/VSATM/PDC, Housing, Car, Motorcycle) or **Above Minimum** with `P >= ₱20,000.00` (Regular Loan - DP, Share Capital Loan). |

### 2D.6.3 Net Proceeds and Net Cash Summary Formulas

```
Total Proceeds Deductions = Total Release Deductions + Total Outstanding Payoffs
Estimated Net Proceeds    = round( Gross Loan Amount - Total Proceeds Deductions )
Total OTC Charges         = Filing Fee (OTC) + Credit Life Insurance / MRI (OTC)
Net Cash After OTC        = round( Estimated Net Proceeds - Total OTC Charges )
```

---

## 2D.7 Dual-Scenario Effective Interest Rate (EIR / IRR) Transparency

For amortizing loans in the Internal Staff Loan Calculator, the system calculates Effective Interest Rate (EIR) metrics to support management review and DepEd DO 020, s. 2026 transparency. It solves for the monthly internal rate of return `r_m` where the present value of scheduled monthly payments equals the initial net cash flow `CF_0`:

```
CF_0 - Sum[ Payment_t / (1 + r_m)^t  for t = 1..n ] = 0
```

From `r_m`, the worksheet displays:
- **Monthly IRR:** `r_m * 100%`
- **Nominal Annualized IRR:** `(12 * r_m) * 100%`
- **Effective Annual Rate (EAR):** `((1 + r_m)^12 - 1) * 100%`

Because regulatory treatment of separate OTC charges and member equity retention requires formal legal confirmation, two scenarios are displayed side by side:

| Scenario | Upfront Cash Flow Base (`CF_0`) | Purpose |
| :--- | :--- | :--- |
| **Scenario A (Proceeds Financing Charges Only)** | `Gross Loan - Proceeds-Deducted Financing Charges` (Service Fee, Processing Fee, Advance Interest; excludes OTC Filing Fee, OTC MRI, Share Capital Build-Up, and Renewal Payoffs) | Reflects financing charges withheld directly from proceeds |
| **Scenario B (All Mandatory Borrowing Costs)** | `Gross Loan - (Scenario A Charges + OTC Filing Fee + OTC MRI + Share Capital Build-Up)` (excludes Renewal Payoffs of prior loans) | Conservative upper-bound view including OTC charges and equity retention |

Both scenarios are displayed for transparency only. Final legal interpretation of statutory EIR inclusions remains **Pending Management / Legal Confirmation** and must not trigger an automated hard block.

---

## 2D.8 Internal Policy Checks and Counseling Guidance

### 2D.8.1 Policy Checks

| Check | Trigger Condition and Result |
| :--- | :--- |
| Borrower Minimum Age | **Block** if borrower age `< 18` years. |
| Age-Based Term Cap | **Block / Warning** if selected term exceeds the age cap table (§2D.5.2) on applicable Regular Loans. |
| Extended Term Category | **Block** if term `> 84` months on non-Savings Deposit products for non-Employee/Officer borrowers, or `> 84` months on any APDS product. |
| Product Amount Bounds | **Warning / Block** if Gross Loan `< Product Min` or `> Product Max` (or exceeds `₱3,000,000` global cap where applicable). |
| Regular Loan 72/84-Month Minimum | **Warning / Block** if Regular Loan term is `72` or `84` months and Gross Loan `< ₱100,000.00`. |
| DepEd APDS Rate and Fee Ceilings | **Compliance Flag** if an APDS product's rate exceeds `7.500% / 9.000% / 9.660%` or upfront service charge exceeds `6.00%`. |
| GAA Net Take-Home Pay (NTHP) | `Remaining Net Pay = Monthly Net Pay - Total Monthly Payment`. **Block / Warning** if `Remaining Net Pay < ₱5,000.00`, showing the exact monthly shortfall. |
| Minimum Net Proceeds | **Warning** if `Estimated Net Proceeds < Product Minimum Net Proceeds` (defaults: `₱5,000` APDS, `₱15,000` Regular Loans, `₱3,000` Other Loans; Savings Deposit exempt). |
| Non-Positive Net Proceeds | **Block / Alert** if `Estimated Net Proceeds <= ₱0.00` (for example, when renewal payoffs exceed gross loan). |

### 2D.8.2 Regular Loan Reassessment Timing Estimate

When a Regular Loan yields net proceeds below the product minimum (common during early renewals), the calculator estimates how many months of payments are needed before reapplying:

```
Shortfall                  = Minimum Net Proceeds - Estimated Net Proceeds
Monthly Paydown Proxy      = max( ₱500.00, round(Total Monthly Payment * 0.72) )
Estimated Months to Wait   = max( 1, ceiling(Shortfall / Monthly Paydown Proxy) )
```

### 2D.8.3 Share-Capital Offset Guidance

Shown only when **Offset Guidance** is enabled for the selected product and borrower age is **55 years old or younger** (configurable):
- **Retained Share Capital Minimum:** `₱50,000.00` if `Gross Loan >= ₱500,000.00`; otherwise `₱35,000.00`.
- **Indicative Available Offset:** `max(0, round(Existing Share Capital - Retained Share Capital Minimum))`.

### 2D.8.4 Alternative Product Suggestions and Emergency Loan Note

1. **Alternative Suggestions:** Evaluates active amortizing APDS and Suggestions products against the borrower's monthly net pay, age/term rules, and minimum net proceeds floor to list workable alternatives.
2. **Renewal Exclusion:** When calculating a renewal (`Existing Loan Payoff > ₱0.00` or `Net Proceeds <= ₱0.00`), *Share Capital Loan* is excluded from alternative suggestions.
3. **Emergency Loan Consideration:** When monthly net pay is at the `₱5,000.00` floor or net proceeds are `<= ₱0.00`, the panel displays an advisory noting *Emergency Loan* (`₱5,000.00 to ₱20,000.00` indicative short-term relief) as a possible option (omitted if Emergency Loan is already selected with non-positive proceeds).

### 2D.8.5 Side-by-Side Multi-Term Comparison

Both calculators produce a multi-term comparison table across eligible terms for the chosen product and loan amount, showing Term, Effective Annual Rate, Monthly Payment, Total Interest, Total Deductions, Estimated Net Proceeds, and Total Repayment. The Internal Calculator also includes Remaining Net Pay and NTHP Pass/Fail status.

---

## 2D.9 Public / Member Loan Estimator Isolation Rules

To keep external loan estimates simple, non-binding, and separate from internal underwriting:

1. **Inputs:** Accepts only Loan Product, Requested Loan Amount, Repayment Term, and indicative Start Date. Monthly net pay, borrower age, existing share capital, and existing loan balances are never requested or defaulted.
2. **Public Charge Rules:**
   - **Regular Loan - APDS:** Includes Service / Upfront Charge only (`6.00%`).
   - **Regular Loan - VSATM:** Includes Service Fee (`6.00%`), Filing Fee, Insurance (`0.60%`), Processing/Fixed Fee, and indicative Share Capital Retention at `10.00%` of gross loan.
   - **All Other Products:** Includes proceeds-deducted release charges (service fee, processing fee, advance interest as applicable), excluding borrower-specific share capital standing and separate OTC charges.
3. **Public Checks:** Enforces only product min/max bounds, global cap, minimum net proceeds floor, and DepEd APDS rate/upfront-charge ceilings. NTHP, age caps, share-capital shortfall, and renewal offset checks do not run publicly.
4. **Shared Amortization Math:** Uses the same amortization formulas (§2D.4) and centavo-reconciled schedule rules as the Internal Calculator.
5. **Mandatory Disclosure Text:** Every public estimate, term comparison, schedule, and attached Loan Inquiry estimate (`C8`) must display:
   > *"Please note that applicable loan charges and fees will be applied. Your final loan proceeds and repayment terms will be determined upon actual loan assessment and approval."*

---

## 2D.10 Reference Loan Product Catalog (25 Products)
*(Reference Computation Baseline, Subject to Final Management & Board Validation under `TBD-09`)*

### Category 1: Regular Loans

| # | Product Name | Calculation Method | Amount Range (Min - Max) | Allowed Terms (Months) | Reference Annual Rate(s) | Upfront Release Charges | OTC Charges (Paid Separately) | Share Capital Rule | Key Flags |
| :---: | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **Regular Loan - APDS** | APDS Diminishing | `₱10,000` - No Fixed Cap (capacity-driven) | `12, 24, 36, 48, 60, 72, 84` (def: 60) | `12m`: **7.50%**<br>`24m`: **9.00%**<br>`36-84m`: **9.66%** | Service Fee: `6.00%`<br>Processing: `₱500` if `>= ₱50k` | Filing: `₱50` (`<= ₱50k`) / `₱100` (`> ₱50k`)<br>MRI: `0.60%` (Always) | Regular Loan (`2.00%` build-up; new-member and `>= ₱500k` rules) | DepEd APDS; `₱5,000` GAA NTHP floor; Min Net `₱5,000`; Age term cap; `72/84m` needs `>= ₱100k`; Renewal and Offset eligible |
| 2 | **Regular Loan - VSATM** | Flat Rate / Add-On | `₱10,000` - `₱250,000` | `12-120` (12m steps; def: 60) | **12.00%** p.a. | Service Fee: `6.00%`<br>Processing: `₱500` if `>= ₱50k` | Filing: `₱50` / `₱100`<br>MRI: `0.60%` (Always) | Regular Loan (`2.00%` + new-member / `>= ₱500k` rules) | Fixed Monthly Surcharge `₱200.00`; Age term cap; `> 84m` Employee/Officer only; `₱500` capacity buffer; Renewal and Offset eligible |
| 3 | **Regular Loan - PDC** | Flat Rate / Add-On | `₱10,000` - No Fixed Cap | `12-120` (12m steps; def: 60) | **12.00%** p.a. | Service Fee: `6.00%`<br>Processing: `₱500` if `>= ₱50k` | Filing: `₱50` / `₱100`<br>MRI: `0.60%` (Always) | Regular Loan (`2.00%` + new-member / `>= ₱500k` rules) | Fixed Monthly Surcharge `₱200.00`; Age term cap; `> 84m` Employee/Officer only; `₱500` capacity buffer; Renewal and Offset eligible |
| 4 | **Regular Loan - DP** | Tiered Share-Capital Diminishing | `₱10,000` - `₱250,000` | `10, 12` (def: 10) | Tier 1 (`<= SC`): **8.00%**<br>Tier 2 (`> SC`): **12.00%** | Service Fee: `6.00%`<br>Processing: `₱500` if `>= ₱50k` | Filing: `₱50` / `₱100`<br>MRI: `0.60%` if `>= ₱20,000` | Regular Loan (`2.00%` + new-member / `>= ₱500k` rules) | Suggested limit up to `3.0x` Existing Share Capital; Renewal and Offset eligible |

### Category 2: Member Equity Loans

| # | Product Name | Calculation Method | Amount Range (Min - Max) | Allowed Terms (Months) | Reference Annual Rate(s) | Upfront Release Charges | OTC Charges (Paid Separately) | Share Capital Rule | Key Flags |
| :---: | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 5 | **Share Capital Loan** | Flat Rate (`10m` = Advance Interest) | `₱5,000` - `₱1,000,000` | `10, 12, 24, 36, 48, 60` (def: 24) | **8.00%** p.a. | Service Fee: `6.00%`<br>Processing: `₱500` if `>= ₱50k`<br>`10m`: `8.00%` upfront advance interest | Filing: `₱50` / `₱100`<br>MRI: `0.60%` if `>= ₱20,000` | Share Capital Loan (new-member and `>= ₱500k` shortfall; `0%` regular build-up) | Suggested limit up to `0.9x` Existing Share Capital; Min Net `₱15,000`; Max term `60m`; Renewal and Offset eligible (excluded from renewal alternatives) |
| 6 | **Savings Deposit** | No Amortization | `₱500` - No Fixed Cap | `1, 3, 6, 12, 18, 24-120` (def: 12) | **0.00%** p.a. | None (`0%`) | Filing: `₱50` / `₱100`<br>MRI: None | None | Exempt from minimum net proceeds check; up to `120m` for all members; Non-renewable |

### Category 3: Special and Short-Term Loans

| # | Product Name | Calculation Method | Amount Range (Min - Max) | Allowed Terms (Months) | Reference Annual Rate(s) | Upfront Release Charges | OTC Charges (Paid Separately) | Share Capital Rule | Key Flags |
| :---: | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 7 | **Emergency Loan** | Flat Rate / Add-On | `₱5,000` - `₱50,000` | `1-6, 10, 12, 18, 24-120` (def: 10) | **10.00%** p.a. | Service Fee: `6.00%` | Filing: `₱50` / `₱100`<br>MRI: None | Fixed Rate (`1.00%`) | `> 84m` Employee/Officer only; Renewal eligible; Referenced in low-NTHP counseling advisory |
| 8 | **Fast Loan** | Flat Rate / Add-On | `₱5,000` - `₱50,000` | `1-6, 10, 12, 18, 24-120` (def: 12) | **12.00%** p.a. | Service Fee: `3.00%` | Filing: `₱50` / `₱100`<br>MRI: None | Fixed Rate (`1.00%`) | `> 84m` Employee/Officer only; Renewal eligible |
| 9 | **Loyalty Loan** | Flat Rate / Add-On | `₱5,000` - `₱100,000` | `1-6, 10, 12, 18, 24-120` (def: 24) | **10.00%** p.a. | Service Fee: `6.00%` | Filing: `₱50` / `₱100`<br>MRI: None | Fixed Rate (`1.00%`) | `> 84m` Employee/Officer only; Renewal eligible |
| 10 | **Hardship Loan** | Flat Rate / Add-On | `₱5,000` - `₱50,000` | `1-6, 10, 12, 18, 24-120` (def: 12) | **8.00%** p.a. | Service Fee: `6.00%` | Filing: `₱50` / `₱100`<br>MRI: None | None | `> 84m` Employee/Officer only; Renewal eligible |

### Category 4: Bonus and Payroll Loans

| # | Product Name | Calculation Method | Amount Range (Min - Max) | Allowed Terms (Months) | Reference Annual Rate(s) | Upfront Release Charges | OTC Charges (Paid Separately) | Share Capital Rule | Key Flags |
| :---: | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 11 | **Extra Bonus Loan** | Lump Sum | `₱5,000` - `₱80,000` | `6` | **3.00%** p.a. | Service Fee: `3.00%` | Filing: `₱50` / `₱100`<br>MRI: None | None | Bonus input mode; `₱50` bonus deduction; Renewal eligible |
| 12 | **Extreme Bonus Loan** | Lump Sum | `₱5,000` - `₱80,000` | `6` | **3.00%** p.a. | Service Fee: `3.00%` | Filing: `₱50` / `₱100`<br>MRI: None | None | Bonus input mode; `₱50` bonus deduction; No fixed cycle end date; Renewal eligible |
| 13 | **Midyear Bonus Loan** | Lump Sum (Date-Based Advance Interest) | `₱5,000` - `₱80,000` | `6` | **3.00%** p.a. (pro-rated to May 15) | Service Fee: `3.00%`<br>Date-Based Advance Interest (`days / 365`) | Filing: `₱50` / `₱100`<br>MRI: None | None | Cycle end date: **May 15**; `₱50` bonus deduction; Renewal eligible |
| 14 | **Year-End Bonus Loan** | Lump Sum (Date-Based Advance Interest) | `₱5,000` - `₱80,000` | `6` | **3.00%** p.a. (pro-rated to Nov 15) | Service Fee: `3.00%`<br>Date-Based Advance Interest (`days / 365`) | Filing: `₱50` / `₱100`<br>MRI: None | None | Cycle end date: **November 15**; `₱50` bonus deduction; Renewal eligible |
| 15 | **Year-End Bonus + Cash Gift Loan** | Lump Sum (Date-Based Advance Interest) | `₱5,000` - `₱85,000` | `6` | **3.00%** p.a. (pro-rated to Nov 15) | Service Fee: `3.00%`<br>Date-Based Advance Interest (`days / 365`) | Filing: `₱50` / `₱100`<br>MRI: None | None | Gross = Base Bonus + `₱5,000` Cash Gift; Cycle end date: **November 15**; `₱50` bonus deduction; Renewal eligible |

### Category 5: Allowance and Benefit Loans

| # | Product Name | Calculation Method | Amount Range (Min - Max) | Allowed Terms (Months) | Reference Annual Rate(s) | Upfront Release Charges | OTC Charges (Paid Separately) | Share Capital Rule | Key Flags |
| :---: | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 16 | **Chalk Allowance Loan** | Lump Sum (Date-Based Advance Interest) | Fixed **`₱5,000`** | `6` | **8.00%** p.a. (pro-rated to Jun 15) | Service Fee: `3.00%`<br>Date-Based Advance Interest (`days / 365`) | Filing: `₱50`<br>MRI: None | None | Fixed gross amount; Cycle end date: **June 15**; Non-renewable |
| 17 | **Cash Gift Loan** | Lump Sum (Date-Based Advance Interest) | Fixed **`₱5,000`** | `6` | **8.00%** p.a. (pro-rated to Nov 15) | Service Fee: `3.00%`<br>Date-Based Advance Interest (`days / 365`) | Filing: `₱50`<br>MRI: None | None | Fixed gross amount; Cycle end date: **November 15**; Non-renewable |
| 18 | **Clothing Loan** | Lump Sum (Date-Based Advance Interest) | Fixed **`₱7,000`** | `6` | **8.00%** p.a. (pro-rated to Apr 15) | Service Fee: `3.00%`<br>Date-Based Advance Interest (`days / 365`) | Filing: `₱50`<br>MRI: None | None | Fixed gross amount; Cycle end date: **April 15**; Non-renewable |
| 19 | **SRI Loan** | Lump Sum (Date-Based Advance Interest) | Fixed **`₱20,000`** | `6` | **10.00%** p.a. (pro-rated to Dec 15) | Service Fee: `3.00%`<br>Date-Based Advance Interest (`days / 365`) | Filing: `₱50`<br>MRI: None | None | Fixed gross amount (Service Recognition Incentive); Cycle end date: **December 15**; Non-renewable |
| 20 | **PBB Loan** | Lump Sum | `₱5,000` - No Fixed Cap | `1-6, 10, 12, 18, 24-120` (def: 6) | **10.00%** p.a. | Service Fee: `6.00%` | Filing: `₱50` / `₱100`<br>MRI: None | None | Performance-Based Bonus advance; No fixed maximum limit; Non-renewable |
| 21 | **Special Benefit Loan** | No Amortization | `₱5,000` - `₱50,000` | `1-6, 10, 12, 18, 24-120` (def: 12) | **10.00%** p.a. | Service Fee: `6.00%` | Filing: `₱50` / `₱100`<br>MRI: None | None | User-entered gross amount; Non-amortizing one-time interest; Non-renewable |
| 22 | **PEI Loan** | Lump Sum (Date-Based Advance Interest) | Fixed **`₱5,000`** | `6` | **8.00%** p.a. (pro-rated to Dec 15) | Service Fee: `3.00%`<br>Date-Based Advance Interest (`days / 365`) | Filing: `₱50`<br>MRI: None | None | Fixed gross amount (Productivity Enhancement Incentive); Cycle end date: **December 15**; Non-renewable |

### Category 6: Asset and Major Loans

| # | Product Name | Calculation Method | Amount Range (Min - Max) | Allowed Terms (Months) | Reference Annual Rate(s) | Upfront Release Charges | OTC Charges (Paid Separately) | Share Capital Rule | Key Flags |
| :---: | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 23 | **Housing Loan** | Flat Rate / Add-On | `₱100,000` - `₱3,000,000` | `12-120` (12m steps; def: 60) | **10.50%** p.a. | Service Fee: `7.00%` | Filing: Fixed `₱1,000`<br>MRI: `0.60%` (Always) | Regular Loan (`2.00%` + new-member / `>= ₱500k` rules) | `> 84m` Employee/Officer only; Offset eligible; Non-renewable |
| 24 | **Car Loan** | Flat Rate / Add-On | `₱100,000` - `₱3,000,000` | `24, 36, 48, 60, 72, 84` (def: 60) | **10.50%** p.a. | Product Service Fee: `5.00%` + Global Car Service Fee: `6.00%` | Filing: Fixed `₱1,000`<br>MRI: `0.60%` (Always) | Regular Loan (`2.00%` + new-member / `>= ₱500k` rules) | Gross = Unit Price minus Down Payment (default `20%`, configurable `0%-90%`); Offset eligible; Non-renewable |
| 25 | **Motorcycle Loan** | Flat Rate / Add-On | `₱20,000` - `₱150,000` | `12, 24, 36` (def: 36) | **11.00%** p.a. | Service Fee: `7.00%`<br>Processing: `₱500` if `>= ₱50k` | Filing: Fixed `₱1,000`<br>MRI: `0.60%` (Always) | Fixed Rate (`1.00%`) | Non-renewable |

---

## 2D.11 Verification Checklist for UAT (`TC-021` to `TC-024`)

Before signing off on the Loan Calculator engine during UAT, the Loans and Credit Risk teams will confirm:

1. **Schedule Reconciliation:** For every amortizing method (APDS Diminishing, Standard Diminishing, Tiered DP, Flat Rate, and 10-Month Advance Interest), total monthly principal equals the Gross Loan Amount to the centavo, the final ending balance is `₱0.00`, and summary totals match the sum of schedule rows.
2. **No Double-Charging of Advance Interest:** On 10-Month Share Capital Loans and Date-Based Advance-Interest Bonus/Allowance Loans, advance interest deducted from proceeds is never added again to monthly payments or maturity principal.
3. **OTC Separation:** Filing Fees and Credit Life Insurance / MRI (`0.60%`) appear strictly in the Over-the-Counter section and are never deducted from Estimated Net Proceeds; Net Cash After OTC equals `Estimated Net Proceeds - Total OTC Charges`.
4. **Public Estimator Isolation:** The Public / Member Loan Estimator never asks for or applies personal net pay, age, share capital, or existing balances, uses the simplified public charge rules, and always shows the mandatory non-binding disclosure.
5. **Policy Configurability:** Authorized Loans, Credit Risk, and Management reviewers (`C2`) can revise product rates, terms, limits, fees, or general rules through the approval workflow without code changes, with approved updates applying only to new calculations.

---

# Document 3: User Roles and Permission Matrix

- **Project:** QPSTEMPC LINK (Member Communication and Support System)
- **Prepared for:** Quezon Public School Teachers and Employees Multi-Purpose Cooperative (QPSTEMPC)
- **Section:** Document 3 of 10  

---

## 3.1 Role Architecture Principles

QPSTEMPC LINK enforces four core access governance principles across all modules:

1. **Strict External vs. Internal Segregation:** Cooperative members and public visitors interact exclusively through the public website and Member Portal. Internal QPSTEMPC personnel authenticate separately and operate inside the internal staff workspace. No external user can ever view internal queues, staff directories, Internal Notes, Conversation Labels, or SLA metrics.
2. **Department-Level Isolation:** Every internal employee belongs to **one official department** out of QPSTEMPC's 12 departments (*Marketing, Loans, Collection, Accounting, Membership, HR/Compliance, MIS, Satellite Office, Credit Risk, Research and Innovation, Maintenance, Supplies*). Once a member conversation is routed to a department, staff in all other 11 departments are **completely blocked** from viewing that conversation, its attachments, and its Internal Notes.
3. **Time-Bound Temporary Cross-Department Assistance:** Authorized operational support across departments is permitted **only** when formally granted by the **concerned Department Head** with explicit **start and end dates**, automatically revoking upon expiration and logged in the immutable Audit Trail.
4. **Separation of Duties:** Operational execution, risk/compliance review, executive policy/content approval, and technical system administration are strictly separated so no single role can both draft and self-approve official public statements or loan policies, and no role, including System Administrators, can alter or delete Audit Trails.

---

## 3.2 User Role Definitions

| Role Code | Role Name | Audience Type | Organizational Scope & Primary Responsibilities |
| :---: | :--- | :---: | :--- |
| **R1** | **Guest / Prospective Member** | External (Unauthenticated) | Browses public website, FAQs, public announcements, published Loan Products, non-binding Public Loan Estimator, and non-binding Eligibility Self-Check; submits general/membership inquiries with mandatory Data Privacy consent; initiates Member Account Creation. |
| **R2** | **Cooperative Member (Unverified)** | External (Authenticated) | Signed-in registrant awaiting manual Membership Verification; manages own basic profile and password; submits Membership Verification requests and supporting documents; submits general and membership/verification inquiries; views public announcements and own conversation history. *(Exact feature boundary vs. Verified TBD by management.)* |
| **R3** | **Cooperative Member (Verified) (Kamay-ari)** | External (Authenticated) | Confirmed cooperative member; accesses full Member Messaging Center across all inquiry categories (including account-specific Membership and Loan inquiries), attaches Loan Estimator outputs to inquiries, submits structured Loan Eligibility Inquiries, views Member-Only Announcements, manages self-editable profile fields (and requests staff-verified updates for legal identity fields), and submits conversation/general feedback. |
| **R4** | **Regular Employee / Department Staff** | Internal | Frontline officer belonging to one official department (stationed at Main Office or a Satellite Office). Self-claims and answers conversations in their department's Shared Inbox, posts Internal Notes, uses Saved Replies, applies existing Labels, initiates Department Referrals and Escalations, reads Cooperative-Wide + own-department Knowledge Base articles. Department-specific privileges apply (e.g., Membership staff perform Membership Verification; Loans staff use Internal Loan Calculator and draft loan products; Marketing drafts announcements and public website/FAQ updates). |
| **R5** | **Department Head** | Internal | Head of one of QPSTEMPC's 12 departments. Holds full operational visibility over their own department's Shared Inbox, assigns/reassigns team workload, receives SLA warnings/breaches and escalations, accepts or returns incoming Department Referrals, authorizes time-bound temporary cross-department assistance into their department, manages their department's Saved Replies, Labels, and Department Knowledge Base guides, and views/exports department-scoped operational reports. |
| **R6** | **Authorized Management / Executive** | Internal | General Manager and formally authorized executive personnel. Holds read-only cross-department oversight (subject to confidentiality restrictions; final rules TBD by management), oversees escalated cases, approves publication of Member Announcements (`D4`), Public Website/FAQ updates (`G1`), Cooperative-Wide Knowledge Base policies (`G2`), Loan Product/Calculator policy updates (`C2`), and Data Privacy Notices (`G5`), accesses cross-department operational reports, and reviews immutable Audit Trails and feedback summaries. |
| **R7** | **Compliance / Audit Reviewer** | Internal | HR/Compliance and designated internal audit / Data Protection personnel. Holds read-only access to immutable Audit Trails (`F6`), Activity Monitoring (`F7`), Data Privacy Notice governance & member consent records (`G5`), role/permission reviews, and authorized compliance/feedback oversight. Authorizes employee provisioning/deactivation requests executed by System Administration. |
| **R8** | **System Administrator** | Internal | Technical custodian responsible for system operation. Provisions, modifies, suspends, and deactivates employee accounts **only upon HR/Compliance or Management authorization**; maintains role permissions, controlled reference lists (12 departments and branches/satellite offices), inquiry routing tables, SLA/security/file parameters, and maintenance notices; views Audit Trails (strictly read-only, never edit/delete). **Does not automatically hold approval authority** for announcements, public website content, or loan policies. |

### Specialized Departmental Roles Within `R4` / `R5`
Because QPSTEMPC's 12 departments carry distinct operational responsibilities, the system distinguishes departmental functional capabilities rather than giving every department identical tools:

| Department | Specialized Functional Authority (In Addition to Standard Department Inbox) |
| :--- | :--- |
| **Membership** | Primary authority to review, request documents for, approve, or decline Membership Verifications (`B3`) and Verified Member Profile update requests (`B6`). |
| **Satellite Office** | Authorized personnel may assist with Membership Verification (`B3`) and receive authorized location-specific inquiries when formally approved. |
| **Loans** | Access to Internal Staff Loan Calculator (`C1`), drafting/maintaining Loan Product Information (`C2`), and default handling of Loan Eligibility (`C3`) and Loan Inquiries (`C8`). |
| **Credit Risk** | Reviews and endorses/returns Loan Product eligibility and computation rules (`C2`) prior to Management approval; handles referred credit-risk inquiries (`C8`/`A11`). |
| **Collection & Accounting** | Authorized referral destinations for loan payment, delinquency, and salary-deduction posting inquiries (`C8`/`A11`). |
| **Marketing** | Drafts Member Announcements (`D4`) and Public Website / Help & FAQ updates (`G1`) for Management approval; handles general/promotional member inquiries. |
| **Research and Innovation** | Authorized access to member survey and feedback results (`D5`) to analyze cooperative service trends (with identifiable comments strictly controlled). |
| **HR/Compliance** | Authorizes employee account lifecycle changes (`F1`), reviews Audit Trails (`F6`) and Activity Monitoring (`F7`), and drafts/oversees Data Privacy Notices & Consent compliance (`G5`). |
| **MIS, Maintenance, Supplies** | Eligible routing and referral destinations for technical, facility, or supply-related inquiries routed under `A3`/`A11`. |

---

## 3.3 Functional Permission Matrix

**Legend:**
- **Full** = Create, View, Update, and Execute authorized actions within scope
- **Own** = Access strictly limited to user's own account/records
- **Dept** = Access strictly limited to user's official department (or active temporary cross-department grant)
- **Dept-Role** = Available only to staff in the specific authorized department (e.g., Membership, Loans, Marketing, Credit Risk, Research & Innovation)
- **Read-Only** = View-only without ability to edit, reply, or alter records
- **Draft** = Prepare and submit for approval; cannot publish directly
- **Review** = Formal review/endorsement step prior to approval
- **Approve** = Formal approval and publication authority
- **Config** = Technical/reference configuration only (no business policy approval)
- **None** = Completely blocked

| Module / Capability | R1 Guest | R2 Unverified Member | R3 Verified Member | R4 Dept Staff | R5 Dept Head | R6 Management | R7 Compliance / Audit | R8 System Admin |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **A1. Member Messaging Center** | General/Mem Submit | Own (Limited) | Own (All) | None | None | None | None | None |
| **A2. Staff Shared Inbox** | None | None | None | Dept | Dept | Read-Only* | None** | None** |
| **A3. Department Routing Rules** | None | None | None | None | Read-Only | Approve/Read | Read-Only | Config |
| **A4. Claim & Reassign Conversations** | None | None | None | Dept (Self-Claim) | Dept (Full) | None | None | None |
| **A5. Internal Notes** | None | None | None | Dept (Create/Read) | Dept (Create/Read) | Read-Only* | Read-Only* | None |
| **A6. Saved Replies** | None | None | None | Use (Coop + Dept) | Manage (Own Dept) | Manage (Coop) | Read-Only | Config (Coop) |
| **A7. Conversation Labels** | None | None | None | Apply Existing | Create/Retire (Dept) | Read-Only | Read-Only | Create/Retire (Coop) |
| **A8. Attachments & File Sharing** | Own Inquiry | Own Threads | Own Threads | Dept Threads | Dept Threads | Read-Only* | Audit Read* | Config Limits |
| **A9. Conversation History** | None*** | Own | Own | Dept | Dept | Read-Only* | Read-Only* | None |
| **A10. SLA Monitoring** | None | None | None | Dept (View) | Dept (Monitor) | Cross-Dept Read | Read-Only | Config Targets |
| **A11. Escalations** | None | None | None | Dept (Initiate) | Dept (Manage) | Cross-Dept Oversight | Read-Only | None |
| **A11. Department Referrals** | None | None | None | Dept (Initiate) | Dept (Accept/Return) | Read-Only | Read-Only | None |
| **A12. Member Profile Panel (Staff)** | None | None | None | Dept (Masked) | Dept (Masked) | Read-Only (Masked*) | Audit Read* | None |
| **A13. Notifications** | Submit Confirm | Own | Own | Own | Own + Dept Alerts | Own + Approvals | Own + Alerts | Own + Alerts |
| **B2. Member Account Creation** | Full | None | None | None | None | None | None | None |
| **B3. Membership Verification** | None | Own Submit | Own Status | Dept-Role (Mem/Sat*) | Dept-Role (Mem) | Read-Only | Audit Read | None |
| **B6. Member Profile** | None | Own (Basic) | Own (Verified Locked) | Dept-Role (Approve Req) | Dept-Role (Mem) | Read-Only | Audit Read | None |
| **B7. Membership Inquiries** | General/New | Limited | All 7 Categories | Dept (Mem/Auth) | Dept (Mem/Auth) | Read-Only* | None | None |
| **C1. Public / Member Loan Estimator** | Calculate | Calculate | Calculate + Attach | Read-Only | Read-Only | Read-Only | Read-Only | Read-Only |
| **C1. Internal Staff Loan Calculator** | None | None | None | Dept-Role (Loans) | Dept-Role (Loans/CR) | Read-Only | Read-Only | None |
| **C2. Loan Product Info (View)** | Published | Published | Published | Published | Published | All | All | Published |
| **C2. Loan Product Policy Governance** | None | None | None | Draft (Loans) / Review (CR) | Draft (Loans) / Review (CR) | Approve & Publish | Read-Only | Config Only (No Approve) |
| **C3. Loan Eligibility Inquiry** | Self-Check | Self-Check + Gen | Self-Check + Formal | Dept (Loans) | Dept (Loans) | Read-Only* | None | None |
| **C8. Loan Inquiry Management** | General Only | Limited | All 7 Categories | Dept (Loans/Ref) | Dept (Loans/Ref) | Read-Only* | None | None |
| **D4. Member Announcements** | Public Read | Public/Reg Read* | Public + Member Read | Draft (Marketing) | Draft (Marketing) | Approve & Publish | Read-Only | Permissions Only (No Approve) |
| **D5. Surveys & Feedback (Submit)** | Where Enabled | Full | Full | None | None | None | None | None |
| **D5. Surveys & Feedback (Results)** | None | None | None | Dept-Role (R&I*) | Own Dept Summary* | Cross-Dept Summary* | Read-Only* | None |
| **F1. Employee Accounts** | None | None | None | Own Security Only | Dept Roster + Temp Grant | Authorize / Read | Authorize / Read | Provision (Upon Auth) |
| **F2. User Roles & Permissions** | None | None | None | None | Read-Only (Dept) | Authorize / Read | Review / Audit | Config (Upon Auth) |
| **F5. System Administration** | None | None | None | None | None | Approve Policy / Read | Read-Only | Config (Upon Auth) |
| **F6. Audit Trails** | None | None | None | None | None | Read-Only (Immutable) | Read-Only (Immutable) | Read-Only (Immutable) |
| **F7. Activity Monitoring** | None | None | None | None | Dept Scope | Cross-Dept Scope | Security/Gov Scope | Technical/Health Scope |
| **F8. System Notifications** | Maint Banner | Maint Banner | Maint Banner | Maint Banner | Dept/SLA Alerts | Approvals/Escalations | Security Alerts | Config & Security Alerts |
| **G1. Public Website & FAQ Content** | Public Read | Public Read | Public Read | Draft (Marketing) | Draft (Marketing) | Approve & Publish | Read-Only | Permissions Only (No Approve) |
| **G2. Internal Knowledge Base** | None | None | None | Read (Coop + Dept) | Approve (Own Dept) | Approve (Coop-Wide) | Read-Only | None |
| **G5. Data Privacy Notice & Consent** | Read + Consent | Read + Own History | Read + Own History | Read Notice Only | Read Notice Only | Approve + Read Logs | Draft/Review + Logs | Config Retention Only |
| **Doc 7. Operational Reports** | None | None | None | None | Own Dept Only | Cross-Dept Summaries | Compliance Extracts | None |

### Matrix Footnotes & Pending Confirmations (TBD)
- `*` Subject to confidentiality restrictions and exact field-level masking rules (**TBD by management**).
- `**` System Administrators and Compliance Reviewers do not participate in routine member conversations; any inspection of sensitive conversation records requires compliance/audit authorization under separation of duties (**final rules TBD by management**).
- `***` Guest follow-up visibility on their own submitted inquiry requires a verified reference mechanism (**final behavior TBD by management**).
- Temporary cross-department assistance expands an `R4` employee's `Dept` scope solely to the authorized target department for the exact Start–End date window approved by the concerned `R5` Department Head.

---

# Document 4: End-to-End Business Workflows

- **Project:** QPSTEMPC LINK (Member Communication and Support System)
- **Prepared for:** Quezon Public School Teachers and Employees Multi-Purpose Cooperative (QPSTEMPC)
- **Section:** Document 4 of 10  

---

## 4.1 Workflow Overview

This document details the complete operational lifecycles of QPSTEMPC LINK's core business transactions from initiation through resolution, including normal paths, reassignments, department referrals, reopenings, rejections, escalations, and exception paths.

---

## 4.2 Workflow 1: Member / Guest Inquiry Lifecycle (Routing, Self-Claim, Resolution & Reopen)

```
┌───────────────────────────┐
│  Member or Guest Submits  │
│  Inquiry + Category       │
│  (Guest: Privacy Consent) │
└─────────────┬─────────────┘
              │ Auto-Route by Category (A3)
              ▼
┌───────────────────────────┐
│   Status: NEW             │  ◄── Isolated to 1 of 12 Departments
│   (Department Unassigned) │      (Other 11 Depts Blocked)
└─────────────┬─────────────┘
              │ Staff Self-Claims OR Dept Head Assigns (A4)
              ▼
┌───────────────────────────┐
│   Status: ASSIGNED        │ ──► Optional Reassignment (Handoff Note Optional)
└─────────────┬─────────────┘
              │ Staff Begins Working / Replies
              ▼
┌───────────────────────────┐      Needs Info/Doc      ┌──────────────────────────┐
│   Status: IN PROGRESS     │ ───────────────────────► │ Status: WAITING ON       │
│   (Internal Notes Hidden) │ ◄─────────────────────── │ MEMBER (SLA Pause TBD)   │
└─────────────┬─────────────┘       Member Replies     └──────────────────────────┘
              │ Staff Provides Complete Answer
              ▼
┌───────────────────────────┐      Member Replies      ┌──────────────────────────┐
│   Status: RESOLVED        │ ───────────────────────► │ Auto-Reopens Existing    │
│   (Feedback Prompt D5)    │                          │ Thread (IN PROGRESS)     │
└─────────────┬─────────────┘                          └──────────────────────────┘
              │ Configured Closure Window / Authorized Closure (TBD)
              ▼
┌───────────────────────────┐      Member Replies
│   Status: CLOSED          │ ──► New Linked Inquiry or Reopen Rule (TBD)
│   (History Preserved)     │
└───────────────────────────┘
```

### Step-by-Step Normal Flow
1. **Initiation:** A Verified Kamay-ari, Unverified Member, or Guest selects an eligible inquiry category, enters a subject and message, optionally attaches approved files (`A8`) or a Loan Estimator calculation (`C1`), and submits (Guests must check explicit Data Privacy Notice acceptance `G5`).
2. **Routing & Isolation:** The system generates a unique reference number, sets status to `New`, applies the configured department SLA targets (`A10`), places the thread in the mapped department's Unassigned Queue (`A3`), and blocks visibility from the other 11 departments.
3. **Self-Claim / Assignment:** An active employee in the owning department self-claims the thread (or the Department Head assigns it), moving status to `Assigned` (`A4`).
4. **Investigation & Response:** The assigned staff member reviews the Member Profile side panel (`A12`; with sensitive fields masked by role), checks official cooperative records offline as needed, records optional staff-only **Internal Notes (`A5`)**, optionally inserts a **Saved Reply (`A6`)** or applies **Conversation Labels (`A7`)**, and sends a reply. Status moves to `In Progress` (or `Waiting on Member` if additional member clarification or documentation is required).
5. **Resolution & Feedback:** Once the concern is answered, staff marks the conversation `Resolved`. The Kamay-ari is notified (`A13`) and shown an optional post-conversation satisfaction prompt (`D5`).
6. **Closure & Archiving:** After the configured closure period (or authorized manual closure; exact rule TBD), the conversation transitions to `Closed` and remains preserved in Conversation History (`A9`).

### Exception & Alternate Scenarios
- **Simultaneous Self-Claim:** If two staff members attempt to claim the same `New` inquiry simultaneously, only the first claim succeeds; the second receives a prompt naming the current assignee.
- **Reassignment Within Department:** Either the assigned staff member or the Department Head reassigns the thread to an active colleague in the same department (or active temporary cross-department helper). Providing a handoff note is optional.
- **Member Replies to `Resolved` Thread:** The system automatically reopens the existing thread to `In Progress`, notifies the assigned staff member, and records the reopen timestamp. If the original assignee is now deactivated, the thread returns to the owning department's Unassigned Queue and alerts the Department Head.
- **Member Replies to `Closed` Thread:** Handled according to the finalized cooperative closure rule (create a new linked inquiry vs. allow reopen within a defined window; **TBD by management**).

---

## 4.3 Workflow 2: Department Referral & SLA Escalation Lifecycle

```
                         ┌──────────────────────────────┐
                         │  Active Dept Conversation    │
                         └──────┬────────────────┬──────┘
                                │                │
          Needs Another Dept    │                │  SLA Warning / Breach OR
          (e.g., Loans -> Acct) │                │  Manual Escalation Trigger
                                ▼                ▼
┌────────────────────────────────────┐    ┌────────────────────────────────────┐
│  Referral Initiated (A11)          │    │  Case Flagged ESCALATED (A10/A11)  │
│  Status: PENDING REFERRAL ACCEPT   │    │  Alerts: Assignee + Dept Head      │
└───────────────┬────────────────────┘    │  Oversight: Authorized Management  │
                │                         └─────────────────┬──────────────────┘
       ┌────────┴────────┐                                  │
       │                 │                                  ▼
   [Accept]          [Return w/ Reason]        ┌───────────────────────────────┐
       │                 │                     │ Dept Head / Mgmt Intervention │
       ▼                 ▼                     │ Reassign / Prioritize / Solve │
┌────────────────┐ ┌──────────────────────┐    └───────────────────────────────┘
│ Ownership      │ │ Ownership Remains    │
│ Transfers to   │ │ With Sending Dept;   │
│ Receiving Dept │ │ Sender Notified With │
│ Full History   │ │ Return Explanation   │
│ Preserved;     │ └──────────────────────┘
│ Sender Blocked │
└────────────────┘
```

### Step-by-Step Referral Flow
1. Handling staff determines an inquiry belongs to another department (for example, a loan payment posting inquiry routed to **Loans** actually requires **Accounting** or **Collection**).
2. Staff clicks **Refer to Another Department**, chooses the receiving department from the 12-department list, enters referral context, and submits.
3. The referral enters `Pending Acceptance` and alerts the receiving department's Department Head / intake staff. Ownership does **not** disappear into a void while awaiting acknowledgment.
4. **Acceptance Path:** Receiving department reviews the referral and clicks **Accept Referral**. Operational ownership transfers to the receiving department's queue, preserving complete message history, attachments, and referral records. Sending department staff lose ongoing access per strict department isolation.
5. **Return / Declined Path:** If the receiving department determines the referral was misdirected, they click **Return Referral** and enter a mandatory explanation. Ownership remains with the sending department, which receives an immediate alert.

### Step-by-Step SLA Escalation Flow
1. As an active thread nears its configured First Response or Resolution target (`A10`), the system flags `SLA Warning` and notifies the assigned staff member and Department Head.
2. If the deadline passes without completion, or if staff/Department Head manually escalates an urgent/complex matter, the conversation is marked `Escalated`, notifies the assigned staff member and Department Head, and immediately appears on Authorized Management's cross-department Escalation Oversight view.
3. Every escalation, referral, acceptance, and return is recorded in the immutable Audit Trail (`F6`).

---

## 4.4 Workflow 3: Member Account Creation, Manual Verification & Verified Profile Updates

```
┌───────────────────────────┐
│  Registrant Creates       │
│  Portal Account (B2)      │
│  + Mandatory Privacy &    │
│    Terms Consent (G5)     │
└─────────────┬─────────────┘
              │ Email / Account Confirmation
              ▼
┌───────────────────────────┐
│  Active: UNVERIFIED       │  ──► Can View Public Info, Submit General
│  Member Account           │      Inquiries, Submit Verification Request
└─────────────┬─────────────┘
              │ Submits Member ID + Optional Proof (B3)
              ▼
┌───────────────────────────┐
│  Membership Verification  │  ◄── Reviewed Manually Against Official
│  Queue (Pending Review)   │      QPSTEMPC Records by Membership Dept
└──────┬──────┬──────┬──────┘      (Authorized Satellite Office May Assist)
       │      │      │
 [Approve] [Request] [Decline w/ Reason]
       │    [More]          │
       │    [Info]          ▼
       │      │     ┌─────────────────────────┐
       │      │     │ Remains UNVERIFIED;     │
       │      │     │ Decline Reason Shown +  │
       │      │     │ Guidance to Inquire     │
       │      ▼     └─────────────────────────┘
       │  ┌─────────────────────────┐
       │  │ Member Uploads ID/Proof │──► Returns to Pending Review
       │  └─────────────────────────┘
       ▼
┌───────────────────────────┐      Verified Field Edit Request (B6)
│  Status: VERIFIED         │ ──────────────────────────────────────────┐
│  Kamay-ari Account        │                                           ▼
│  (Full Member Access)     │                               ┌───────────────────────┐
└───────────────────────────┘                               │ Membership Reviews &  │
                                                            │ Approves / Declines   │
                                                            │ (All Changes Audited) │
                                                            └───────────────────────┘
```

### Step-by-Step Flow
1. Registrant completes Account Creation (`B2`), explicitly accepts Data Privacy Notice and Terms of Use (`G5`), and completes activation verification. Account starts in `Unverified` status.
2. Registrant submits a **Membership Verification (`B3`)** request (providing Member ID if known, affiliation details, and optional supporting ID/proof).
3. Membership Department staff (or authorized Satellite Office staff assisting under approval) manually checks official QPSTEMPC member records outside the system:
   - **Approved:** Account immediately becomes `Verified`; member receives notification and unlocks member-only announcements, full inquiry categories, and estimate sharing.
   - **Additional Info Requested:** Reviewer specifies required supporting document (valid ID / proof of membership); member uploads and resubmits.
   - **Declined:** Reviewer enters mandatory reason; member remains `Unverified` and receives guidance on submitting a Membership Inquiry (`B7`).
4. Once `Verified`, the Kamay-ari may self-edit contact info, address, password, and notification preferences (`B6`), while any edit to verified legal name, Member ID, or official status must route through a **Verified Field Update Request** reviewed by Membership staff. Every profile change is logged in the Audit Trail (`F6`).

---

## 4.5 Workflow 4: Loan Product Governance, Loan Estimation & Eligibility Inquiry

### Part A: Loan Product & Calculator Policy Governance (`C2` -> `C1`)
```
┌────────────────────┐    Submit    ┌────────────────────┐   Endorse   ┌────────────────────┐
│  Loans Department  │ ───────────► │    Credit Risk     │ ──────────► │     Authorized     │
│  Drafts Product,   │              │  Reviews Policy,   │             │     Management     │
│  Checklist & Rules │ ◄─────────── │  Eligibility &     │ ◄────────── │  Approves & Pubs   │
└────────────────────┘   Return w/  │  Computation Rules │  Return w/  └─────────┬──────────┘
                         Comments   └────────────────────┘  Comments             │
                                                                                 ▼
                                                                   ┌─────────────────────────┐
                                                                   │ Live on Portal Products │
                                                                   │ & Loan Calculators (C1) │
                                                                   └─────────────────────────┘
```
*(Note: System Administration provides authorized technical configuration support only and cannot approve policy or publication.)*

### Part B: Member Loan Exploration to Loans Department Inquiry (`C2` -> `C1` -> `C3` -> `C8`)
1. Member browses published **Loan Product Information (`C2`)** to review eligibility summaries, indicative terms, rates, and documentary requirements.
2. Member runs the **Public / Member Loan Estimator (`C1`)**, viewing indicative monthly amortization, repayment schedule, and the mandatory non-binding disclaimer.
3. Member runs the **Non-Binding Eligibility Self-Check (`C3`)** to see general readiness and required documents.
4. Member chooses to submit a **Structured Loan Eligibility Inquiry (`C3`)** or **Loan Inquiry (`C8`)**, optionally attaching their generated Loan Estimator summary.
5. Inquiry routes automatically to the **Loans Department** (`A3`). A Loans Officer evaluates official borrower records offline, optionally uses the **Internal Staff Loan Calculator (`C1`)** (with itemized deductions, MRI, share capital retention/build-up, renewal offsets, and NTHP/APDS checks), and responds securely, or refers payment/posting/risk matters to **Collection**, **Accounting**, or **Credit Risk** (`A11`).

---

## 4.6 Workflow 5: Content & Announcement Approval Governance (`D4`, `G1`, `G2`, `G5`)

| Content Type | Preparing Role | Review / Approval Authority | System Admin Role |
| :--- | :--- | :--- | :--- |
| **Member Announcements (`D4`)** | Marketing Department | General Manager or Authorized Management | Permissions / Technical Support Only (No Content Approval) |
| **Public Website & Help/FAQ (`G1`)** | Marketing or Designated Content Owners | Authorized Management | Permissions / Technical Support Only (No Content Approval) |
| **Internal Knowledge Base; Dept Guide (`G2`)** | Authorized Department Staff / Head | Concerned Department Head | Technical Support Only |
| **Internal Knowledge Base; Coop-Wide (`G2`)** | Authorized Staff / Dept Head / Compliance | Authorized Management | Technical Support Only |
| **Data Privacy Notice (`G5`)** | HR/Compliance | Authorized Management *(marks Material Change if re-consent required)* | Retention Parameter Config Only |

1. Preparer creates or edits content in `Draft` status and previews it.
2. Preparer submits content for approval. Status transitions to `Pending Approval` and notifies the designated Approver (`F8`).
3. Approver reviews changes:
   - **Approved:** Content transitions to `Published` (or `Scheduled` for future publication date) and logs approval in Audit Trails (`F6`).
   - **Returned for Revision:** Approver enters revision comments; content returns to `Draft` and notifies preparer.
4. For `Member Announcements`, expired items automatically archive at their configured expiry timestamp. For `Material` Data Privacy Notice updates, returning members are prompted for re-consent at next sign-in.

---

## 4.7 Workflow 6: Employee Provisioning & Time-Bound Temporary Cross-Department Access (`F1`, `F2`)

1. **Provisioning:** HR/Compliance or Management formally authorizes a new employee account (or role/department change). System Administrator creates/updates the Employee Account (`F1`) recording the authorization note, single official department (1 of 12), physical branch/satellite office, and role tier (`F2`). Employee completes mandatory password setup and MFA enrollment upon first sign-in.
2. **Temporary Cross-Department Assistance:** Concerned Department Head authorizes a colleague from another department to assist their team, specifying **Start Date**, **End Date**, and reason. System grants scoped inbox/knowledge access to that target department only during the authorized window. System notifies Department Head prior to expiration and automatically revokes access when the End Date passes.
3. **Offboarding / Suspension:** Upon HR/Compliance or Management authorization, System Administrator suspends or deactivates the employee account. All active sessions terminate immediately. Any open conversations assigned to that employee are flagged for the Department Head to reassign. Historical messages, notes, and audit logs remain permanently intact.

---

# Document 5: User Interface and Screen Specifications

- **Project:** QPSTEMPC LINK (Member Communication and Support System)
- **Prepared for:** Quezon Public School Teachers and Employees Multi-Purpose Cooperative (QPSTEMPC)
- **Section:** Document 5 of 10  

---

## 5.1 General Interface & Usability Standards

Regardless of visual styling or technical implementation chosen by JNova IT Solutions, every screen in QPSTEMPC LINK must uphold five usability standards:

1. **Clear Portal Separation:** Public/Member screens reflect QPSTEMPC's cooperative identity and plain Kamay-ari terminology; Internal Staff screens use a focused operational layout that clearly marks internal-only areas (especially Internal Notes).
2. **Responsive Accessibility:** Every member-facing screen must work reliably on smartphones as well as desktop computers, reflecting the high mobile usage of teachers and cooperative members across Quezon Province.
3. **No Technical Jargon or System Diagnostics:** End users must never see internal system error codes, database messages, or developer telemetry.
4. **Consistent Feedback Patterns:** Every form provides inline field-level validation before submission, clear progress feedback during loading/saving, and unambiguous confirmation messages upon completion.
5. **Clear Policy Disclaimers:** Non-binding disclaimers on the Public Loan Estimator (`C1`), Eligibility Self-Check (`C3`), and Data Privacy consent prompts (`G5`) must be legible, prominent, and never hidden inside collapsed tooltips.

---

## 5.2 Public & Member Portal Screens

### Screen 5.2.1: Public Portal Home, Announcements & Help/FAQ (`G1`, `D4`)
- **Screen Purpose:** Official public entry point introducing QPSTEMPC services, posted public advisories, cooperative office hours/contacts, Help/FAQ search, and member entry actions.
- **Intended User:** Guest / Prospective Member, Unverified Member, Verified Kamay-ari.
- **Available Information:** Pinned urgent public announcement banner (if active), cooperative overview, published Public Announcements list, Help/FAQ search & categorized articles, Main Office & Satellite Office contact details, Data Privacy Notice link, and quick links to Loan Products & Loan Estimator.
- **Buttons and Actions:** *Sign In*, *Create Member Account*, *Submit Guest Inquiry*, *Browse Loan Products*, *Try Loan Estimator*, *Search Help/FAQ*, *View All Announcements*.
- **Navigation:** Top header navigation (*Home, Announcements, Loan Products, Loan Estimator, Help/FAQ, Contact / Inquire, Sign In / Member Portal*).
- **Empty / Loading / Error States:** Standard loading placeholders while loading announcements; *"No active public announcements at this time"* when empty; plain-language retry notice if content fails to load.

### Screen 5.2.2: Member Account Creation & Activation (`B2`, `G5`)
- **Screen Purpose:** Enables Kamay-ari and registrants to create a new portal account with informed privacy consent.
- **Intended User:** Guest / Prospective Registrant.
- **Form Fields:** Full Name, Email Address, Mobile Number, Member ID (optional / if known), Date of Birth, Branch / Satellite Office (dropdown from controlled list), School / Agency, Password, Confirm Password, Data Privacy Notice Consent checkbox (unchecked by default), Terms of Use checkbox (unchecked by default).
- **Buttons and Actions:** *Create Account*, *View Full Data Privacy Notice*, *View Terms of Use*, *Back to Sign In*, *Resend Activation Code/Link*.
- **Validation Rules:** Required fields completed (final mandatory list TBD by management); valid email & mobile format; strong password rules satisfied and confirmation matched; both consent checkboxes explicitly checked.
- **Loading / Error / Success States:** Button disables with *"Creating account..."* during submission; inline field highlights for missing/invalid entries; neutral message on duplicate email; confirmation screen instructing user to verify email/account to activate.

### Screen 5.2.3: Member Sign-In, MFA & Privacy Re-Consent Gate (`B2`, `G5`)
- **Screen Purpose:** Authenticates members, handles configurable Member MFA prompts, and presents mandatory Data Privacy Notice re-consent whenever a Material Change has been published.
- **Intended User:** Unverified Member, Verified Kamay-ari.
- **Form Fields:** Registered Email/Identifier, Password, MFA Verification Code (when required), Forgot Password recovery flow; Material Privacy Update Re-Consent checkbox (when triggered).
- **Buttons and Actions:** *Sign In*, *Forgot Password*, *Verify Code*, *Accept Updated Privacy Notice & Continue*.
- **Validation & Error States:** Neutral *"Invalid credentials"* message (never revealing whether an email exists); clear lockout message after configured failed attempts without exposing internal lockout formulas.

### Screen 5.2.4: Member Dashboard & Membership Verification (`B3`, `D4`)
- **Screen Purpose:** Authenticated home view displaying the member's verification status, active conversations summary, pinned member announcements, and quick service shortcuts.
- **Intended User:** Unverified Member, Verified Kamay-ari.
- **Available Information:** Verification status banner (`Unverified`, `Pending Verification`, `Additional Info Needed`, `Verified`, `Declined`), recent conversations summary with unread counts, published Member-Only + Public Announcements, quick actions (*New Inquiry*, *Loan Estimator*, *Check Loan Eligibility*, *My Profile*, *Feedback & Surveys*).
- **Verification Form Fields (when Unverified / Action Needed):** Member ID (if known), Branch/Satellite Office, School/Agency, optional Supporting Document uploader (valid ID / proof of membership), submission notes.
- **Empty / Success States:** Standard empty state when member has no inquiries yet with prominent **Start an Inquiry** action; clear confirmation banner upon verification submission.

### Screen 5.2.5: Member Messaging Center & Inquiry Composer (`A1`, `A8`, `A9`, `B7`, `C8`, `D5`)
- **Screen Purpose:** Enables members (and Guests via the public inquiry screen) to submit inquiries, exchange messages/attachments, view status history, and submit post-conversation satisfaction ratings.
- **Intended User:** Verified Kamay-ari, Unverified Member, Guest (public inquiry form only).
- **Available Information:** Filterable conversation list (Reference Number, Subject, Category, Status badge, Last Updated, Unread indicator); conversation detail timeline showing member/staff messages, attachment cards, status markers, and optional attached Loan Estimator summary; post-resolution feedback prompt (`D5`).
- **Form Fields:** Primary Inquiry Category (**Loans, Collection, Membership, Dormitel, Technical, General Inquiries**) & Subcategory (scoped by Verified/Unverified/Guest status), Subject, Message Body, Attachment Uploader (displaying approved formats and configured size limit), Optional Linked Loan Estimate Picker (for Loan Inquiries), Guest Name/Email/Mobile + Data Privacy Consent checkbox (for Guest Inquiry form).
- **Buttons and Actions:** *New Inquiry*, *Attach File*, *Attach Loan Estimate*, *Send Message*, *Download / Preview Attachment*, *Submit Satisfaction Rating*.
- **Validation & States:** Blocks blank message without attachment; blocks disallowed file types or oversized files with explicit message; prevents double-submission; empty state prompts member to start an inquiry; clear notice on `Resolved` threads that replying will reopen the conversation; clear status message on `Closed` threads per finalized closure rule (TBD).

### Screen 5.2.6: Member Profile & Security (`B6`, `G5`)
- **Screen Purpose:** Allows members to update self-editable contact/security preferences and submit verification requests for changes to verified cooperative identity fields.
- **Intended User:** Unverified Member, Verified Kamay-ari.
- **Form Fields:**
  - *Self-Editable:* Mobile Number, Email Address, Residential Address, Password Change (Current + New + Confirm), Notification Preferences (In-App / Email toggles), MFA Configuration (where enabled).
  - *Read-Only When Verified (with "Request Update" modal):* Full Legal Name, Member ID, Verification Status, Official Branch/Satellite Office & School/Agency.
  - *Privacy History:* Read-only list of Data Privacy Notice versions accepted and timestamps.
- **Success / Error States:** Clear confirmation toast on saved changes; inline confirmation when Verified Field Update Request is queued for Membership Department review.

### Screen 5.2.7: Loan Product Information, Public Loan Estimator & Eligibility Inquiry (`C1`, `C2`, `C3`)
- **Screen Purpose:** Allows Kamay-ari and visitors to explore published loan products, calculate indicative loan estimates, complete a non-binding eligibility self-check, and launch a formal Loans Department inquiry.
- **Intended User:** Guest, Unverified Member, Verified Kamay-ari.
- **Available Information:** Published product cards & detail pages (purpose, eligibility summary, indicative terms, approved rates, documentary requirements checklist, branch filing instructions); Loan Estimator summary (indicative monthly payment, total interest, total payable, period-by-period schedule, mandatory Non-Binding Disclaimer); Eligibility Self-Check outcome & checklist.
- **Form Fields:** Product Selector, Desired Loan Amount, Repayment Term; Self-Check screening questions; Structured Eligibility Inquiry fields (product, desired amount/term, notes, optional attached estimate).
- **Buttons and Actions:** *Calculate Estimate*, *View Amortization Schedule*, *Check Eligibility*, *Submit Formal Eligibility Inquiry to Loans*, *Ask Loans Department About This Estimate*.
- **Validation & States:** Validates amount and term strictly within configured product bounds; displays prominent non-binding disclaimer on every estimate and self-check result; standard empty state if no active products are published.

### Screen 5.2.8: Member Surveys & Feedback (`D5`)
- **Screen Purpose:** Allows members to submit general feedback or complete active cooperative surveys, with clear anonymity options where permitted.
- **Intended User:** Verified Kamay-ari, Unverified Member, Guest (where enabled).
- **Form Fields:** Survey selection or General Feedback category, Rating/Answers, Optional Comments, Submit Anonymously toggle (where permitted) with plain-language explanation of anonymity rules.
- **Success / Error States:** Prevents duplicate submission on one-per-member surveys; displays clear thank-you confirmation.

---

## 5.3 Internal Staff Workspace Screens

### Screen 5.3.1: Staff Sign-In & Mandatory MFA Verification (`F1`, `SEC-FR-001`)
- **Screen Purpose:** Dedicated internal authentication entry point strictly separate from the Member Portal.
- **Intended User:** All Internal Staff (`R4`–`R8`).
- **Form Fields:** Official Email / Employee Code, Password, Mandatory MFA Verification Code (and first-login Password Setup + MFA Enrollment wizard for newly provisioned accounts).
- **Validation & Error States:** Account lockout enforcement after configured failed attempts; expired session prompts re-authentication.

### Screen 5.3.2: Staff Shared Inbox & Conversation Workspace (`A2`–`A12`, `G2`)
- **Screen Purpose:** Primary daily workspace for handling department-routed member inquiries with strict department isolation.
- **Intended User:** Department Staff (`R4`), Department Head (`R5`), Authorized Management (`R6`; Read-Only Oversight).
- **Available Information:**
  - *Left Pane:* Department queue selector (*Unassigned*, *Assigned to Me*, *All Department*, *Waiting on Member*, *Escalated / At-Risk*, *Pending Referrals*, *Resolved / Closed*), search & filter controls (Reference, Member, Category, Label, Assignee, SLA Status).
  - *Center Pane:* Conversation header (Reference, Subject, Category, Status selector, Assignee/Claim control, Labels, SLA badge, Escalate & Refer buttons), chronological message timeline (Member messages, Staff replies, distinctly shaded **Internal Notes**, Attachment cards, Attached Loan Estimator card), dual-mode composer (**Reply to Member** vs. **Internal Note; Staff Only**) with **Saved Replies** picker and **Quick Knowledge Base** lookup drawer.
  - *Right Pane:* Member Profile & Communication Records panel (`A12`; Full Name, Member ID, Branch/Satellite Office, School/Agency, Contact Details with role-based field masking, Verification badge, and authorized department-scoped Past Conversations).
- **Buttons and Actions:** *Claim Conversation*, *Reassign* (optional handoff note), *Send Reply*, *Save Internal Note*, *Insert Saved Reply*, *Attach File*, *Apply/Remove Labels*, *Change Status*, *Escalate*, *Refer to Department*, *Accept Referral*, *Return Referral*.
- **Empty / Loading / Error States:** Standard *"No unassigned inquiries in your department queue"* empty state; clear visual confirmation when switching between Member Reply and Internal Note mode; immediate conflict notice if another colleague claimed a conversation first; strict *"Access Restricted"* screen if attempting to open another department's thread.

### Screen 5.3.3: Membership Verification & Profile Update Queue (`B3`, `B6`)
- **Screen Purpose:** Dedicated processing queue for Membership Department staff (and authorized Satellite Office personnel) to verify member portal accounts and review verified-field profile update requests.
- **Intended User:** Membership Department Staff & Head (and authorized Satellite Office personnel).
- **Available Information:** Filterable tabs (*Pending Verification*, *Additional Info Requested*, *Verified Field Update Requests*, *Completed*); review panel showing registrant details, submitted Member ID, branch/satellite office, school/agency, and secure preview/download of uploaded proof documents.
- **Buttons and Actions:** *Approve Verification*, *Request Supporting Document / Clarification*, *Decline Verification* (reason mandatory), *Approve Profile Update*, *Decline Profile Update* (reason mandatory).
- **Validation & States:** Blocks approving a Member ID already bound to another Verified account; requires written reason for Decline or Request Info actions.

### Screen 5.3.4: Internal Staff Loan Calculator & Loan Product Governance (`C1`, `C2`)
- **Screen Purpose:** Operational loan assessment worksheet for Loans personnel plus governed draft/review/approval management for loan products and calculator parameters.
- **Intended User:** Loans Department Staff & Head, Credit Risk (`C2` review), Authorized Management (`C2` approval).
- **Available Information & Form Fields:**
  - *Calculator Tab:* Product selector, Principal, Term, Interest Method (preloaded from approved product policy), Deductions breakdown (Service/Filing Fee, MRI/Insurance, Share Capital Retention/Build-Up, Existing Loan Renewal Offset), Monthly Net Pay input, NTHP/APDS Compliance Check banner, Estimated Net Release, Period-by-Period Amortization Table.
  - *Product Governance Tab:* Status tabs (*Published*, *Draft*, *Pending Credit Risk Review*, *Pending Management Approval*, *Archived*), structured editor for product descriptions, checklists, rates, limits, and computation parameters, side-by-side comparison for reviewers/approvers.
- **Buttons and Actions:** *Calculate Assessment*, *Save Assessment*, *Print Assessment Summary*, *Submit Product for Credit Risk Review*, *Endorse to Management*, *Approve & Publish*, *Return with Comments*.
- **Validation & States:** Flags NTHP/APDS shortfalls prominently without hiding computed figures; prevents publishing without Credit Risk review and Management approval.

### Screen 5.3.5: Content, Announcements & Knowledge Base Management (`D4`, `G1`, `G2`, `A6`, `A7`)
- **Screen Purpose:** Governed authoring, review, and approval workspace for Member Announcements, Public Website/FAQ pages, Internal Knowledge Base articles, Saved Replies, and Conversation Labels.
- **Intended User:** Marketing (`D4`, `G1` drafts), Department Heads (`G2` dept guides, `A6`/`A7` dept libraries), Authorized Management (`D4`, `G1`, `G2` coop-wide approvals), System Admin (technical permissions/coop-wide label/reply config).
- **Available Information:** Workflow status tabs (*Draft*, *Pending Approval*, *Scheduled*, *Published*, *Expired/Archived*), preview mode showing exact member/public presentation, approval history log.
- **Buttons and Actions:** *Create Draft*, *Preview*, *Submit for Approval*, *Approve & Publish*, *Return for Revision* (reason required), *Unpublish / Archive*.
- **Validation & States:** Validates expiry timestamp > publish timestamp; hides Approve button from roles without approval authority (including System Admins).

### Screen 5.3.6: Operational Reports & Analytics Workspace (`Document 7`)
- **Screen Purpose:** Displays the 7 confirmed operational reports with role-scoped filtering, summary indicators, and export controls.
- **Intended User:** Department Head (own department only), Authorized Management (cross-department summaries), Research & Innovation (authorized feedback summaries).
- **Available Information:** Report selector tabs (Inquiry Volume, SLA Performance, Escalations & Breaches, Staff Workload & Backlog Aging, Verification Queue & Turnaround, Loan Inquiry Trends & Calculator Usage, Member Satisfaction & Surveys), Date Range, Department (locked for Department Heads), Category, and Status filters.
- **Buttons and Actions:** *Apply Filters*, *Reset*, *Print Summary*, *Export Spreadsheet*.
- **Empty / Loading / Error States:** Clear *"No records match the selected date range and filters"* state; loading indicator during report aggregation; strict omission of unauthorized departments or restricted personal details.

### Screen 5.3.7: System Administration, Audit Trails, Activity Monitoring & Privacy Governance (`F1`, `F2`, `F5`–`F8`, `G5`)
- **Screen Purpose:** Centralized administrative and governance workspace separated by authority (Account Provisioning, Roles/Permissions, Reference Lists & Settings, Activity Monitoring, Immutable Audit Trails, and Data Privacy Notice Management).
- **Intended User:** System Administrator (`F1`, `F2`, `F5`, `F7`, `F8`, read-only `F6`), Compliance/Audit Reviewer (`F6`, `F7`, `G5`, read-only `F1`/`F2`/`F5`), Authorized Management (`F6`, `F7`, `G5` approval).
- **Available Information & Actions:**
  - *Employee Accounts:* Create/Edit/Suspend/Deactivate (requires authorization note), manage time-bound Temporary Cross-Department Assistance grants, unlock accounts, force session termination.
  - *System Settings:* Controlled reference lists (12 departments, branches/satellite offices), inquiry routing matrix, SLA targets, attachment formats/size limits, security thresholds, retention schedules, Scheduled Maintenance Banner manager.
  - *Activity Monitoring:* Live role-scoped operational health cards, locked accounts list, expiring temporary grants, pending approvals.
  - *Audit Trails:* Read-only filterable ledger with expandable before/after change view and logged Export action (no Edit or Delete controls).
  - *Data Privacy Governance:* Versioned Privacy Notices, Material Change flag, Management Approval controls, and read-only Consent Compliance Log.

---

# Document 6: Business Rules and Validation Catalog

- **Project:** QPSTEMPC LINK (Member Communication and Support System)
- **Prepared for:** Quezon Public School Teachers and Employees Multi-Purpose Cooperative (QPSTEMPC)
- **Section:** Document 6 of 10  

---

## 6.1 How to Read This Catalog

Every organizational policy, operational guardrail, and validation rule governing QPSTEMPC LINK is cataloged below with a unique identifier (`BR-001` through `BR-084`). Each rule explicitly states its **Governance Status**:

- **Confirmed:** Formally validated by QPSTEMPC stakeholders as an immediate requirement.
- **Confirmed Rule (Values TBD:** The functional rule is confirmed, while exact numeric thresholds, policy rates, or detailed field lists remain configurable and pending formal Management, Board, or Compliance sign-off.
- **Pending Management Approval (TBD):** Specific behavioral or policy choice awaiting formal management confirmation before production configuration.

---

## 6.2 Communication, Routing, Inbox & SLA Rules

| Rule ID | Rule Statement | Related Modules | Governance Status |
| :---: | :--- | :---: | :--- |
| `BR-001` | Only the authenticated member who initiated a conversation may view or reply to it in the Member Portal. | `A1`, `A9` | Confirmed |
| `BR-002` | Unverified portal accounts and non-member Guests/Prospective Members may submit general and membership inquiries; every Guest inquiry requires explicit acceptance of the active Data Privacy Notice prior to submission. | `A1`, `B7`, `G5` | Confirmed |
| `BR-003` | A message cannot be submitted without either text content or at least one approved file attachment. | `A1`, `A2`, `A8` | Confirmed |
| `BR-004` | Exact feature and inquiry-category access boundaries between Unverified Members and Verified Kamay-ari shall be configurable. | `A1`, `B3`, `B7`, `C8` | Confirmed Rule (Values TBD) |
| `BR-005` | Once a conversation is routed to one of the 12 departments, staff in all other 11 departments are completely blocked from viewing that conversation, its attachments, and its Internal Notes (unless holding an active, Department-Head-authorized temporary cross-department assignment). | `A2`, `A3`, `A5`, `F1` | Confirmed |
| `BR-006` | Authorized Management / Executive roles hold read-only cross-department oversight, subject to appropriate confidentiality restrictions. Final executive authorization and confidentiality exceptions require Management confirmation. | `A2`, `A11`, `F2` | Confirmed Rule (Details TBD) |
| `BR-007` | Member and guest inquiries are organized under six confirmed primary categories, **Loans**, **Collection**, **Membership**, **Dormitel**, **Technical**, and **General Inquiries**, while all 12 QPSTEMPC departments (*Marketing, Loans, Collection, Accounting, Membership, HR/Compliance, MIS, Satellite Office, Credit Risk, Research and Innovation, Maintenance, Supplies*) remain eligible routing and referral destinations. *(Dormitel inquiry support is included in immediate scope; full Dormitel Reservation and Booking `D1` remains deferred for future development.)* | `A1`, `A3`, `F5` | Confirmed |
| `BR-008` | Every active primary inquiry category and subcategory must map to an active department (exact default routing assignments for Dormitel, Technical, and General Inquiries are configurable and **TBD by management**); deactivating a category or department reference must never break historical conversations. | `A3`, `F5` | Confirmed Rule (Details TBD) |
| `BR-009` | Frontline staff within the owning department may self-claim unassigned conversations without requiring prior supervisory assignment. | `A4` | Confirmed |
| `BR-010` | Providing a handoff note during internal conversation reassignment is optional, not mandatory. | `A4` | Confirmed |
| `BR-011` | Conversations cannot be assigned to suspended/deactivated staff or to employees outside the owning department without active temporary cross-department authorization. | `A4`, `F1` | Confirmed |
| `BR-012` | Internal Notes are strictly blocked from staff outside the owning department (subject to authorized read-only oversight). | `A5`, `A2` | Confirmed |
| `BR-013` | Internal Notes must never be displayed to Members or Guests, nor included in member notifications or member exports. | `A5`, `A13` | Confirmed |
| `BR-014` | Inserting a Saved Reply places editable text into the staff reply composer and never auto-sends without staff review. | `A6` | Confirmed |
| `BR-015` | Saved Replies support both cooperative-wide and department-specific libraries; Department Heads or authorized administrators manage their department's replies, while frontline staff have read/use rights only. | `A6` | Confirmed |
| `BR-016` | Conversation Labels are internal-only and never visible to members or guests. | `A7` | Confirmed |
| `BR-017` | Assigned staff may apply existing active labels; creating, editing, and retiring labels is restricted strictly to authorized administrators and Department Heads. | `A7` | Confirmed |
| `BR-018` | Attachments must support `JPG`, `JPEG`, `PNG`, `PDF`, `DOC`, `DOCX`, `XLS`, `XLSX`, and other management-approved file formats while blocking hazardous/executable file types. | `A8` | Confirmed |
| `BR-019` | Maximum attachment file size, maximum files per message, and additional upload security restrictions must be configurable. | `A8`, `F5` | Confirmed Rule (Values TBD) |
| `BR-020` | Attachments must never be reachable via public or unauthenticated URLs; every preview or download requires live conversation access verification and audit logging. | `A8`, `F6` | Confirmed |
| `BR-021` | Conversation messages, attachments, and status history are permanently preserved (subject to approved cooperative retention policy) and cannot be deleted by staff or members. | `A9`, `G5` | Confirmed |
| `BR-022` | Standard conversation lifecycle is `New` -> `Assigned` -> `In Progress` -> `Waiting on Member` -> `Resolved` -> `Closed`; member replies to `Resolved` threads automatically reopen the existing conversation. | `A9` | Confirmed |
| `BR-023` | Exact handling when a member replies to a `Closed` conversation (create new linked inquiry vs. reopen existing thread) and automatic `Resolved` -> `Closed` inactivity period require Management confirmation. | `A9` | Pending Management Approval (TBD) |
| `BR-024` | SLA first-response and resolution targets must be configurable per department and priority level; exact response/resolution durations, business-hour rules, and `Waiting on Member` pause rules require Management confirmation. | `A10`, `F5` | Confirmed Rule (Values TBD) |
| `BR-025` | SLA timestamps and breach flags are system-calculated and cannot be manually erased by staff. | `A10`, `F6` | Confirmed |
| `BR-026` | Department referrals must transfer operational ownership to the receiving department **only after** the receiving department explicitly acknowledges/accepts the referral. | `A11` | Confirmed |
| `BR-027` | Accepted referrals preserve the complete conversation history, attachments, and referral trail for the receiving department. | `A11`, `A9` | Confirmed |
| `BR-028` | Returning/declining a department referral requires a mandatory documented explanation. | `A11` | Confirmed |
| `BR-029` | SLA warnings and overdue escalations notify both the assigned staff member and the owning Department Head; Authorized Management retains oversight of escalated cases. | `A10`, `A11`, `F8` | Confirmed |
| `BR-030` | Staff Member Profile side panels display full name, Member ID, branch/satellite office, school/agency, contact details, verification status, and authorized past conversations, with sensitive member fields masked or hidden according to role. Exact field-by-role masking matrix requires Management confirmation. | `A12`, `F2` | Confirmed Rule (Details TBD) |
| `BR-031` | Viewing a member's past conversations inside the Member Profile panel must never expose conversations belonging to departments the viewing employee is not authorized to access. | `A12`, `A2` | Confirmed |
| `BR-032` | Immediate notification scope requires In-App notifications; Email notifications are recommended; SMS notifications are deferred as a Future Enhancement subject to cost and management approval. | `A13` | Confirmed |
| `BR-033` | External email notifications must contain only neutral summaries and sign-in links, never confidential message bodies, Internal Notes, or attachment contents. | `A13` | Confirmed |

---

## 6.3 Membership, Verification, Profile & Inquiry Rules

| Rule ID | Rule Statement | Related Modules | Governance Status |
| :---: | :--- | :---: | :--- |
| `BR-034` | Member Account Creation requires password creation, account activation verification, and explicit acceptance of QPSTEMPC's Data Privacy Notice and Terms of Use before activation. | `B2`, `G5` | Confirmed |
| `BR-035` | Newly activated portal accounts always begin as `Unverified`; self-registration never automatically confers `Verified` Kamay-ari status. | `B2`, `B3` | Confirmed |
| `BR-036` | Account registration collects full name, email, mobile number, Member ID (if known), date of birth, branch/satellite office, and school/agency; final mandatory vs. optional field rules require Management confirmation. | `B2` | Confirmed Rule (Details TBD) |
| `BR-037` | Membership Verification is performed manually by Membership Department staff against official cooperative records; authorized Satellite Office personnel may assist subject to approval; supporting ID/proof of membership may be requested when necessary. | `B3` | Confirmed |
| `BR-038` | Unverified accounts may access public information, submit verification requests, and make general inquiries; Verified accounts unlock member-specific services and information (exact restriction list TBD by management). | `B3` | Confirmed Rule (Details TBD) |
| `BR-039` | Declining a verification request or requesting additional supporting documents requires a documented reviewer explanation visible to the member. | `B3` | Confirmed |
| `BR-040` | Members may directly update their mobile number, email address, residential address, password, and notification preferences. | `B6` | Confirmed |
| `BR-041` | Changes to verified identity information, including full legal name, Member ID, membership status, and official records, must undergo Membership Department staff verification and approval. | `B6` | Confirmed |
| `BR-042` | Every member profile change (both self-service and staff-approved) must be permanently recorded in the Audit Trail. | `B6`, `F6` | Confirmed |
| `BR-043` | Membership Inquiries support 7 confirmed categories (*New Membership Requirements, Account Verification Follow-up, Membership Record Update, General Membership Inquiry, Share Capital and Dividends Inquiry, Membership Status, Other Membership Concerns*) routed by default to Membership Department, with authorized routing/referral to Satellite Office or Marketing. | `B7`, `A3` | Confirmed |
| `BR-044` | Account-specific membership balances or official record statuses must never be disclosed to Unverified or Guest submitters without prior verification. | `B7`, `B3` | Confirmed |

---

## 6.4 Loan Calculator, Product Governance & Loan Inquiry Rules

| Rule ID | Rule Statement | Related Modules | Governance Status |
| :---: | :--- | :---: | :--- |
| `BR-045` | Exact loan product names, interest rates, loan limits, repayment term ranges, fees, MRI/insurance rules, share capital retention/build-up rules, and DepEd APDS / NTHP thresholds must be configurable and governed exclusively by Management and Board-approved QPSTEMPC Loan Policy (never hardcoded). Document 2 Appendix (`02D`) provides the **Reference Computation Baseline (Subject to Final Management & Board Validation)**. | `C1`, `C2`, `C3` | Confirmed Rule (Baseline Provided, Final Values TBD) |
| `BR-046` | The Public/Member Loan Estimator must display a prominent non-binding disclaimer on every estimate noting that final eligibility, deductions, approval, and release amounts remain subject to official Loans Department evaluation, and must remain strictly isolated from borrower net pay, age, share capital, and renewal balance inputs (per Appendix `02D` §2D.9). | `C1` | Confirmed |
| `BR-047` | The Internal Staff Loan Calculator supports all six configurable computation methods (APDS Diminishing, Standard Diminishing, Tiered Share-Capital Diminishing, Flat Rate/Add-On, Lump Sum, and No Amortization), advance-interest rules, itemized release deductions strictly separated from Over-the-Counter (OTC) Filing Fee and MRI (`0.60%`), share capital retention/shortfall rules, renewal payoffs, dual-scenario EIR transparency, and DepEd APDS / GAA NTHP checks (detailed in Appendix `02D`). | `C1` | Confirmed |
| `BR-048` | Loan Product Information and calculator policy updates follow strict governance: **Loans Department** drafts and maintains, **Credit Risk** reviews eligibility and computation rules, **Authorized Management** approves publication, and **System Administration** handles technical configuration without policy approval authority. | `C2`, `C1`, `F2` | Confirmed |
| `BR-049` | Draft or pending-review loan product changes must never appear publicly or alter live calculations until Management approval is completed. | `C2`, `C1` | Confirmed |
| `BR-050` | Loan Eligibility Inquiry must provide both a non-binding self-check and a structured inquiry routed to Loans Department for manual verification, clearly distinguishing indicative self-check results from official loan approval. | `C3` | Confirmed |
| `BR-051` | Exact eligibility pre-screening criteria and thresholds are configurable and governed by Board-approved QPSTEMPC Loan Policy. | `C3` | Confirmed Rule (Values TBD) |
| `BR-052` | Loan Inquiry Management supports 7 confirmed categories (*Loan Products and Requirements, Loan Eligibility, Amortization and Balance Inquiry, Loan Renewal / Reloan, Co-Maker Requirements, Payment / Salary Deduction Concerns, Other Loan Concerns*) routed by default to Loans Department, with authorized referrals to Collection, Accounting, and Credit Risk. | `C8`, `A3`, `A11` | Confirmed |
| `BR-053` | Members may attach saved/generated Loan Estimator outputs when submitting a Loan Inquiry, governed by full conversation privacy and department isolation controls. | `C8`, `C1`, `A2` | Confirmed |
| `BR-054` | Account-specific loan balances, amortization figures, or salary deduction records must only be discussed with Verified Kamay-ari. | `C8`, `B3` | Confirmed |

---

## 6.5 Announcements, Surveys & Content Governance Rules

| Rule ID | Rule Statement | Related Modules | Governance Status |
| :---: | :--- | :---: | :--- |
| `BR-055` | Marketing Department prepares Member Announcements; General Manager or Authorized Management must approve official announcements before publication. | `D4` | Confirmed |
| `BR-056` | System Administrators may manage publishing permissions but do not automatically hold content approval authority for Announcements or Public Website/FAQ updates. | `D4`, `G1`, `F2` | Confirmed |
| `BR-057` | Member Announcements are passive portal and public advisories supporting Public and Registered-Member-Only audiences, categories, scheduled publication, expiry dates, and pinned urgent advisories. | `D4` | Confirmed |
| `BR-058` | Post-conversation satisfaction feedback is optional and must never prevent a member from viewing or reopening a resolved conversation. | `D5`, `A9` | Confirmed |
| `BR-059` | Anonymous feedback/survey submissions must never expose submitter identity; identifiable member comments must be restricted exclusively to authorized personnel (Management, Research and Innovation, and designated department personnel). | `D5` | Confirmed |
| `BR-060` | Exact survey retention periods, anonymity disclosure thresholds, and detailed feedback access permissions require Management confirmation. | `D5` | Pending Management Approval (TBD) |
| `BR-073` | Public Website and Help/FAQ updates follow the announcement approval workflow: Marketing or designated content owners prepare content, and Authorized Management approves publication. | `G1` | Confirmed |
| `BR-074` | Public portal pages must consistently reflect official QPSTEMPC identity and terminology. | `G1` | Confirmed |
| `BR-075` | Internal Knowledge Base supports both Cooperative-Wide and Department-Restricted articles; department-restricted guides are strictly inaccessible to other departments and to external members/guests. | `G2` | Confirmed |
| `BR-076` | Department Heads approve department-specific Knowledge Base guides; Authorized Management approves Cooperative-Wide policies and official procedures. | `G2` | Confirmed |
| `BR-077` | Internal Knowledge Base articles must never appear in Public Website or Public Help/FAQ searches. | `G2`, `G1` | Confirmed |

---

## 6.6 Administration, Audit, Security & Privacy Rules

| Rule ID | Rule Statement | Related Modules | Governance Status |
| :---: | :--- | :---: | :--- |
| `BR-061` | System Administrators may provision, modify, suspend, or deactivate employee accounts only upon proper HR/Compliance or Management authorization. | `F1` | Confirmed |
| `BR-062` | Each employee holds exactly one official department at a time; Satellite Office is maintained separately as a physical workplace location. | `F1`, `F5` | Confirmed |
| `BR-063` | Temporary cross-department assignments require concerned Department Head authorization with mandatory Start and End dates and automatic expiration. | `F1`, `A2` | Confirmed |
| `BR-064` | Internal employee roles and external member/guest roles must remain strictly segregated across authentication and authorization boundaries. | `F2` | Confirmed |
| `BR-065` | Final granular authorization rules and executive confidentiality restrictions require Management confirmation. | `F2`, `A2` | Pending Management Approval (TBD) |
| `BR-066` | The 12 official departments and QPSTEMPC branches/satellite offices are maintained as controlled reference lists inside System Administration rather than standalone management modules (`F3`/`F4` excluded). | `F5`, `F1` | Confirmed |
| `BR-067` | All operational thresholds (SLA durations, file size caps, lockout counts, session idle timeouts, retention periods) must be configurable rather than hardcoded. | `F5` | Confirmed Rule (Values TBD) |
| `BR-068` | Audit Trails are strictly immutable; no role, including System Administrators, may edit, overwrite, hide, or delete audit records. | `F6` | Confirmed |
| `BR-069` | Audit Trail retention durations and archival rules require Management and regulatory (CDA / NPC) confirmation. | `F6`, `G5` | Pending Management Approval (TBD) |
| `BR-070` | Activity Monitoring and Operational Reports must strictly enforce role and department boundaries (Department Heads access only their own department; Management accesses cross-department summaries with sensitive member details restricted). | `F7`, `Doc 7` | Confirmed |
| `BR-071` | Critical security alerts, account lockouts, and SLA breach escalations cannot be silenced through personal notification preferences. | `F8`, `A13` | Confirmed |
| `BR-072` | Exact reminder intervals for unactioned approvals and advance lead times for scheduled maintenance notices require Management confirmation. | `F8` | Pending Management Approval (TBD) |
| `BR-078` | Data Privacy Notice and Terms of Use consent checkboxes must never be pre-checked; consent must always be an explicit, affirmative user action recorded with notice version and timestamp. | `G5`, `B2`, `A1` | Confirmed |
| `BR-079` | Historical Data Privacy Notice versions and member/guest consent timestamps must remain preserved for RA 10173 compliance proof. | `G5` | Confirmed |
| `BR-080` | Exact data retention periods, disposal workflows, material re-consent grace procedures, and final RA 10173 / NPC compliance interpretations require Management and Compliance review. | `G5` | Pending Management Approval (TBD) |
| `BR-081` | All internal staff accounts must require Multi-Factor Authentication (MFA), account lockout protection, strong password rules, and idle session timeouts. | `F1`, `Doc 8` | Confirmed |
| `BR-082` | Member MFA must be configurable, with mandatory MFA for sensitive member activities subject to Management approval. | `B6`, `Doc 8` | Confirmed Rule (Details TBD) |
| `BR-083` | QPSTEMPC LINK operates strictly as a standalone functional reference and must not perform unauthorized data exchange with QPSTEMPC's other operational systems. | `Doc 1`, `Doc 9` | Confirmed |
| `BR-084` | No excluded or future-development module may be added to immediate scope without separate formal written approval from QPSTEMPC Management. | `Doc 1` | Confirmed |

---

# Document 7: Reports and Analytics Requirements

- **Project:** QPSTEMPC LINK (Member Communication and Support System)
- **Prepared for:** Quezon Public School Teachers and Employees Multi-Purpose Cooperative (QPSTEMPC)
- **Section:** Document 7 of 10  

---

## 7.1 Reporting Scope and Access Boundaries

Because all Internal Operations modules (Category E) are excluded from immediate scope, reporting and analytics in QPSTEMPC LINK focus exclusively on **member communication, inquiry service levels, membership verification, loan inquiry/calculator demand, and member feedback** across the included modules.

### Mandatory Reporting Governance Rules
- **Department Isolation:** A **Department Head** (`R5`) may view, filter, print, and export reports **strictly for their own official department**. They shall never see another department's inquiry metrics, staff workloads, or satisfaction breakdowns.
- **Executive Oversight:** **Authorized Management / Executive** (`R6`) may view and export cross-department summaries and comparative trends across all 12 departments.
- **Privacy & Data Minimization:** Operational reports shall present aggregated counts, turnaround metrics, and non-identifying trends by default. Sensitive personal member details (and raw confidential message contents or Internal Notes) must never be exposed in standard management reports or spreadsheet exports.
- **Research & Innovation Access:** Authorized **Research and Innovation** personnel may access member satisfaction and survey summary outputs (`RPT-FR-007`), with identifiable member comments restricted strictly to authorized reviewers.
- **Export Auditability:** Every report export (especially audit, verification, or identifiable feedback extracts) shall be recorded in the immutable Audit Trail (`F6`).
- **No Unconfirmed Performance Benchmarks:** The system must not hardcode arbitrary KPI benchmarks (such as "95% SLA target" or "4-hour response goal"); any target threshold lines displayed in reports must be drawn from Management-approved configurable settings (**actual targets TBD by management**).

---

## 7.2 Confirmed Operational Reports Catalog

| Report ID | Report Name | Authorized Roles | Primary Business Purpose |
| :---: | :--- | :--- | :--- |
| `RPT-FR-001` | **Inquiry Volume by Department, Category, and Status** | Dept Head (Own Dept), Management (All) | Track incoming, active, resolved, and closed member/guest inquiry demand across categories and time periods |
| `RPT-FR-002` | **SLA Response and Resolution Performance** | Dept Head (Own Dept), Management (All) | Measure first-response and resolution timeliness against configured department/priority SLA targets |
| `RPT-FR-003` | **Escalations and SLA Breaches** | Dept Head (Own Dept), Management (All), Compliance (Read-Only) | Monitor overdue threads, automatic/manual escalations, and unresolved high-risk bottlenecks |
| `RPT-FR-004` | **Staff Workload and Backlog Aging** | Dept Head (Own Dept), Management (Summary) | Balance open inquiry load across department staff and identify aging unassigned or stalled conversations |
| `RPT-FR-005` | **Member Verification Queue and Turnaround** | Membership Dept Head, Authorized Satellite Office Lead*, Management, Compliance | Track pending verifications, approval vs. decline volumes, document follow-up rates, and processing turnaround times |
| `RPT-FR-006` | **Loan Inquiry Trends and Non-Identifying Calculator Usage Summary** | Loans Dept Head, Credit Risk (Read-Only*), Management | Understand member demand across the 7 loan inquiry categories and aggregated, non-identifying Public/Member Loan Estimator product interest |
| `RPT-FR-007` | **Member Satisfaction Ratings and Survey Summaries** | Dept Head (Own Dept), Research & Innovation, Management | Evaluate post-conversation satisfaction scores and general member survey responses while protecting respondent anonymity |

*\*Exact granular access for Satellite Office Lead and Credit Risk on operational summaries subject to final Management authorization confirmation (TBD).*

---

## 7.3 Detailed Report Specifications

### RPT-FR-001: Inquiry Volume by Department, Category, and Status
- **Description:** Summarizes total inquiries received, active, resolved, closed, and reopened over a selected reporting period.
- **Indicators:** Total New Inquiries, Breakdown by Department (Management view), Breakdown by Primary Inquiry Category (**Loans, Collection, Membership, Dormitel, Technical, General Inquiries**) & Subcategory (including Membership and Loan subcategories), Breakdown by Submitter Type (Verified Member / Unverified Member / Guest), Breakdown by Status (`New`, `Assigned`, `In Progress`, `Waiting on Member`, `Resolved`, `Closed`), Reopen Count, Referral In/Out Count.
- **Filters:** Date Range, Department (locked for Department Head), Inquiry Category / Subcategory, Submitter Type, Status, Conversation Label.
- **Outputs:** On-screen summary cards & breakdown tables, Printable Summary, Spreadsheet Export.

### RPT-FR-002: SLA Response and Resolution Performance
- **Description:** Tracks how consistently inquiries meet configured First Response and Resolution SLA targets (`A10`).
- **Indicators:** Total SLA-Tracked Inquiries, First Response Met Count & Rate (%), Resolution Met Count & Rate (%), Average & Median First Response Time, Average & Median Resolution Time (excluding configured pause windows if enabled; TBD), Breakdown by Department and Priority.
- **Filters:** Date Range, Department (locked for Department Head), Priority Level, Inquiry Category.
- **Outputs:** Comparative performance summary table, Printable Summary, Spreadsheet Export.

### RPT-FR-003: Escalations and SLA Breaches
- **Description:** Lists and summarizes all conversations that breached First Response or Resolution SLAs or were manually escalated (`A11`).
- **Indicators:** Total SLA Breaches (First Response vs. Resolution), Manual Escalations Count, Currently Open Escalated Cases, Average Time to Resolve After Escalation, Referral Delays (unacknowledged referrals exceeding reminder threshold), Case Listing (Reference Number, Department, Category, Priority, Trigger Type, Age, Current Status; without exposing full confidential thread text or Internal Notes).
- **Filters:** Date Range, Department (locked for Department Head), Trigger Type (`Automatic SLA` / `Manual`), Current Status (`Open` / `Resolved`).
- **Outputs:** Executive escalation summary & non-sensitive case ledger, Printable Summary, Spreadsheet Export.

### RPT-FR-004: Staff Workload and Backlog Aging
- **Description:** Helps Department Heads balance inquiry assignments fairly across active staff and clear aging backlogs.
- **Indicators:** Open Inquiries per Staff Member (including active temporary cross-department helpers), Unassigned Queue Count, Backlog Aging Buckets (configurable age bands such as `< 1 day`, `1–3 days`, `4–7 days`, `> 7 days`; exact bands TBD by management), Resolved Count per Period, Average Handling Time.
- **Filters:** Date Range, Department (locked for Department Head), Staff Member (within own department), Status (`Unassigned`, `Assigned`, `In Progress`, `Waiting on Member`).
- **Outputs:** Team workload table, Aging summary breakdown, Printable Summary, Spreadsheet Export.

### RPT-FR-005: Member Verification Queue and Turnaround
- **Description:** Tracks operational throughput of manual Membership Verification (`B3`) and Verified Field Update Requests (`B6`).
- **Indicators:** Pending Verification Queue Count, Additional Info Requested Count, Verified Count, Declined Count (grouped by decline reason category), Average & Median Verification Turnaround Time, Breakdown by Branch / Satellite Office, Pending Verified-Profile Update Requests.
- **Filters:** Date Range, Branch / Satellite Office, Verification Status, Processing Team (`Membership` / `Authorized Satellite Office`).
- **Outputs:** Verification throughput summary, Printable Summary, Spreadsheet Export.

### RPT-FR-006: Loan Inquiry Trends and Non-Identifying Calculator Usage Summary
- **Description:** Combines inquiry demand across the 7 Loan Inquiry categories (`C8`) and Eligibility Inquiries (`C3`) with strictly aggregated, **non-identifying** usage trends from the Public/Member Loan Estimator (`C1`).
- **Indicators:** Loan Inquiry Count by Category (all 7 categories), Eligibility Inquiry Volume, Referral Volume from Loans to Collection / Accounting / Credit Risk, Non-Identifying Estimator Usage Counts by Loan Product, Indicative Principal & Term Distribution Ranges (aggregated buckets only; no individual member identities attached).
- **Filters:** Date Range, Loan Product, Loan Inquiry Category, Referral Destination Department.
- **Outputs:** Demand trend summary tables, Printable Summary, Spreadsheet Export.

### RPT-FR-007: Member Satisfaction Ratings and Survey Summaries
- **Description:** Aggregates post-conversation satisfaction ratings and general member survey responses (`D5`) while enforcing anonymity and comment access restrictions.
- **Indicators:** Response Count & Response Rate (for post-conversation prompts), Average Satisfaction Score, Score Distribution (e.g., 1 to 5 breakdown), Trend Over Time, Department Summary (scoped by role), Aggregated Survey Question Summaries.
- **Privacy Guardrail:** Anonymous responses never display member names, Member IDs, or conversation links that could unmask the respondent; identifiable comments appear only in restricted drill-downs accessible to explicitly authorized personnel (**exact threshold and reviewer rules TBD by management**).
- **Filters:** Date Range, Feedback Source (`Post-Conversation` / `General Feedback` / `Specific Survey`), Department (locked for Department Head), Rating Score.
- **Outputs:** Satisfaction scorecard, Survey response summary, Printable Summary, Spreadsheet Export (with anonymous protection enforced).

---

## 7.4 Export Standards

- **Supported Formats:** Every confirmed report (`RPT-FR-001` through `RPT-FR-007`) must support:
  1. **Printable Summary:** Formatted layout with QPSTEMPC header, report title, applied filter criteria, generation timestamp, and generating user's role/department.
  2. **Spreadsheet Export:** Structured tabular file suitable for cooperative management review and analysis, safely neutralizing any user-entered text that begins with spreadsheet formula characters (`=`, `+`, `-`, `@`) so exported files cannot trigger unintended spreadsheet behavior.
- **Scope Enforcement on Export:** Exports must obey the exact same role, department isolation, and field-masking rules as the on-screen report view.

---

# Document 8: Security, Privacy, and Audit Requirements

- **Project:** QPSTEMPC LINK (Member Communication and Support System)
- **Prepared for:** Quezon Public School Teachers and Employees Multi-Purpose Cooperative (QPSTEMPC)
- **Section:** Document 8 of 10  

---

## 8.1 Security & Privacy Objectives

Because QPSTEMPC LINK handles personal information of public school teachers and cooperative employees (**Kamay-ari**), sensitive identification documents, and confidential financial/loan inquiries, security and privacy protections must be built into every workflow. All controls described below align with the **Data Privacy Act of 2012 (Republic Act No. 10173)**, applicable **National Privacy Commission (NPC)** issuances, **Cooperative Development Authority (CDA)** internal control expectations, and **QPSTEMPC-approved policies**.

*(Exact numeric thresholds, such as lockout counts, password lengths, session idle durations, and retention periods, remain **TBD by management and Compliance review** and must be configurable rather than hardcoded.)*

---

## 8.2 Authentication Requirements

- **SEC-FR-001 (Separate Internal & External Authentication):** Internal staff authentication and external member portal authentication must operate on strictly separated access paths and session scopes.
- **SEC-FR-002 (Mandatory Staff Multi-Factor Authentication (MFA)):** Every internal employee account (`R4`–`R8`) must enroll in and complete **Multi-Factor Authentication (MFA)** in addition to a strong password before accessing the internal workspace.
- **SEC-FR-003 (Configurable Member MFA):** Member Portal accounts shall support configurable MFA, with the ability for Management to require MFA for sensitive member actions (such as changing email/password or viewing sensitive personal records; **exact triggers TBD by management**).
- **SEC-FR-004 (Strong Password Policy):** Both staff and member accounts shall enforce configurable strong password rules (minimum length, character complexity, password history/reuse restriction, and forced password change upon administrative reset; **exact parameters TBD by management**). Passwords must never be stored in readable form or revealed by any staff member or administrator.
- **SEC-FR-005 (Account Lockout & Brute-Force Protection):** Repeated failed sign-in attempts shall automatically lock the targeted account for a configurable duration (or until authorized unlock) and alert System Administration and HR/Compliance (`F8`) for staff accounts. Sign-in error messages must remain neutral and never confirm whether an unregistered email exists.
- **SEC-FR-006 (Safe Password Recovery):** Password recovery flows must require time-limited, single-use verification confirmation and immediately invalidate previously active sessions once a password is changed or reset.

---

## 8.3 Authorization, Department Isolation & Separation of Duties

- **SEC-FR-007 (System-Enforced Role Authorization):** Every screen, action, inquiry record, report, and attachment download must verify the signed-in user's live role, account status, and department permissions on every request, never relying solely on hidden interface buttons.
- **SEC-FR-008 (Strict 12-Department Isolation):** Once an inquiry is routed to one of QPSTEMPC's 12 departments (or transferred via an accepted Department Referral `A11`), employees in the other 11 departments must be completely prevented from viewing the conversation, its Internal Notes, its attachments, or its member-linked inquiry details.
- **SEC-FR-009 (Controlled Time-Bound Temporary Access):** Cross-department operational assistance is granted only via explicit authorization by the concerned **Department Head** with defined **Start Date** and **End Date**, automatically revoking upon expiration with full audit logging.
- **SEC-FR-010 (Enforced Separation of Duties):**
  - System Administrators provision/deactivate employee accounts **only** upon HR/Compliance or Management authorization (`F1`) and **cannot** unilaterally approve official Member Announcements (`D4`), Public Website/FAQ publications (`G1`), or Loan Product/Calculator policies (`C2`).
  - Marketing drafts public content (`D4`, `G1`) and Management approves; Loans drafts loan products (`C2`), Credit Risk reviews eligibility/computation rules, and Management approves.
  - No role, including System Administrators, can edit, conceal, or delete Audit Trail entries (`F6`).

---

## 8.4 Member Information Confidentiality & Field Masking

- **SEC-FR-011 (Role-Based Sensitive Field Masking):** Within Staff Member Profile panels (`A12`) and operational listings, sensitive member attributes (such as full Date of Birth, full Residential Address, or full contact identifiers where not required for the handling role) must be masked or hidden according to the user's role and department (**exact field-by-role masking matrix TBD by management**).
- **SEC-FR-012 (Verification Before Account Disclosure):** Staff interfaces must clearly highlight whether a requester is a `Verified Kamay-ari`, `Unverified Member`, or `Guest` so employees do not inadvertently disclose confidential cooperative details to unverified individuals.
- **SEC-FR-013 (Minimum-Disclosure Notifications):** External email notifications (`A13`) must never contain confidential member inquiry text, Internal Notes, masked personal fields, or attached documents, only a neutral alert and secure sign-in prompt.
- **SEC-FR-014 (Feedback Anonymity Protection):** When a member submits anonymous feedback or survey responses (`D5`), the system must strictly prevent reviewers from viewing or inferring the submitter's identity.

---

## 8.5 Conversation Privacy & File / Attachment Security

- **SEC-FR-015 (Internal Notes Isolation):** Staff Internal Notes (`A5`) and internal Conversation Labels (`A7`) must be structurally excluded from all member-facing views, member notifications, and member downloads.
- **SEC-FR-016 (Authorized-Only Attachment Access):** Uploaded files (`A8`, `B3`, `B6`) must never be exposed via public links. Every preview or download must check that the requester currently holds live permission to the parent conversation or verification record.
- **SEC-FR-017 (File Validation & Hazardous Content Blocking):** Uploads must validate file type against the approved list (`JPG`, `JPEG`, `PNG`, `PDF`, `DOC`, `DOCX`, `XLS`, `XLSX`, and other management-approved formats), enforce configured size caps, and reject executable or potentially harmful files before making them accessible (**malware scanning / quarantine procedures TBD by management**).
- **SEC-FR-018 (Protected Transmission & Storage):** All communication between users and QPSTEMPC LINK, as well as stored sensitive records (passwords, MFA enrollment secrets, and uploaded identification files), must be protected against unauthorized interception or disclosure in line with RA 10173 security standards.

---

## 8.6 Session Management & Employee Accountability

- **SEC-FR-019 (Idle Session Timeouts):** Staff and member sessions shall automatically expire after a configurable period of inactivity (**exact timeout durations TBD by management**), requiring re-authentication, especially important on shared branch or satellite office workstations.
- **SEC-FR-020 (Immediate Revocation on Offboarding or Password Change):** Suspending or deactivating an employee account (`F1`), changing a password, or revoking a compromised session (`F7`) must immediately terminate active sessions for that user.
- **SEC-FR-021 (Individual Named Accounts Only):** Shared or generic staff logins are prohibited; every message reply, Internal Note, verification decision, referral acceptance, approval, and file download must be permanently attributed to a unique named employee account.

---

## 8.7 Immutable Audit Trails & Data Privacy Governance (RA 10173)

- **SEC-FR-022 (Tamper-Evident Immutable Audit Logging):** All security, access, verification, profile-change, routing/referral/escalation, content/loan approval, sensitive file-access, and configuration events must be captured in an append-only, immutable Audit Trail (`F6`) accessible read-only to Authorized Management, HR/Compliance, and designated System Administrators.
- **SEC-FR-023 (Informed Consent & Versioned Notices):** Explicit, unchecked-by-default Data Privacy Notice acceptance (`G5`) must be captured with version number and timestamp upon Member Account Creation (`B2`) and Guest Inquiry Submission (`A1`), with structured re-consent triggered whenever Management publishes a Material Change.
- **SEC-FR-024 (Retention & Disposal Readiness):** The system must support configurable retention periods across conversations, guest inquiries, verification documents, surveys, login history, and audit trails so QPSTEMPC can enforce Board-approved retention and secure disposal schedules once finalized by Management and Compliance (**exact schedules TBD**).

---

# Document 9: Integration and External Dependencies

- **Project:** QPSTEMPC LINK (Member Communication and Support System)
- **Prepared for:** Quezon Public School Teachers and Employees Multi-Purpose Cooperative (QPSTEMPC)
- **Section:** Document 9 of 10  

---

## 9.1 System Integration Boundary (Standalone Functional Reference)

**Confirmed Integration Boundary:** **QPSTEMPC LINK** is defined strictly as a **standalone functional reference** for the cooperative's member communication and support system. It shall **not** exchange live member, loan, payroll, or accounting data with QPSTEMPC's existing internal systems or with JNova IT Solutions' separate application development tracks in the immediate scope.

This standalone boundary carries three direct operational implications that JNova IT Solutions must respect:

1. **Manual Record Cross-Checking:** Membership Verification (`B3`), Verified Member Profile updates (`B6`), Loan Eligibility verification (`C3`), and Account-Specific Loan/Membership balance inquiries (`B7`, `C8`) are verified manually by authorized QPSTEMPC personnel against official cooperative records held outside this system.
2. **Self-Contained Policy Configuration:** Loan Product Information (`C2`), Loan Calculator parameters (`C1`), inquiry routing tables (`A3`), and the controlled reference lists for QPSTEMPC's 12 departments and branches/satellite offices (`F5`) are maintained inside the system under QPSTEMPC governance rather than synced automatically from external software.
3. **No Financial Posting or Disbursement:** No action performed inside QPSTEMPC LINK posts accounting entries, deducts payroll, releases loan proceeds, or alters official member equity ledgers.

---

## 9.2 Business-Level External Service Dependencies

| Dependency Area | Scope Status | Business Purpose | Key Functional Expectations & Open Items |
| :--- | :---: | :--- | :--- |
| **Email Delivery Service** | **Recommended (Immediate Scope)** | Delivers account activation confirmations (`B2`), password recovery notices, and optional member/staff email notifications (`A13`, `F8`) | Must use an official QPSTEMPC sender identity; emails must carry neutral summaries only (never confidential inquiry contents or attachments); email delivery failures must never block in-app notifications. *Provider selection and official sender address TBD by QPSTEMPC.* |
| **Multi-Factor Authentication (MFA) Support** | **Confirmed (Staff Mandatory; Member Configurable)** | Provides second-factor verification codes for staff sign-ins (`F1`, `SEC-FR-002`) and optional/sensitive member actions (`SEC-FR-003`) | Must support standard time-based authenticator verification (and/or email verification where approved by management; *exact approved MFA factor methods TBD by management*). |
| **Attachment Security Screening** | **Recommended / TBD** | Screens uploaded member and staff files (`A8`, `B3`, `B6`) for malicious content prior to staff preview/download | Exact screening, quarantine, and release procedures *TBD by management and MIS/Compliance*. |
| **SMS Notification Gateway** | **For Future Development** | Outbound SMS alerts for members and urgent escalations (`A13`) | **Explicitly deferred** beyond immediate scope; subject to future cost analysis, telecom registration/sender ID approval, and formal Management authorization. |
| **QPSTEMPC Core Cooperative / Accounting / Separate JNova IT Solutions Systems** | **Excluded (Standalone Boundary)** | Core banking, loan booking, payroll/APDS remittance processing, and internal operations | **No live integration** in immediate scope. Any future exchange requires a separate approved project scope, data-sharing review, and privacy assessment. |

---

## 9.3 Regulatory, Organizational & Policy Dependencies

Before production launch and user acceptance sign-off, QPSTEMPC must supply and formally approve the following organizational inputs (tracked in the Open Decisions Register in Document 11):

1. **Board-Approved QPSTEMPC Loan Policy Package:** Official loan product catalog, interest rates, computation methods per product, minimum/maximum loan limits and terms, service/filing fees, MRI/insurance rules, share capital retention/build-up rules, and DepEd APDS / Net Take-Home Pay (NTHP) thresholds for configuring Modules `C1`, `C2`, and `C3`.
2. **Official Controlled Reference Lists:** Confirmed names/codes for QPSTEMPC's 12 departments, Main Office, and all active Branches / Satellite Offices, plus initial inquiry category-to-department routing assignments (`A3`, `F5`).
3. **Data Privacy Act (RA 10173) & NPC Compliance Package:** Legal/Compliance-approved Version 1.0 **Data Privacy Notice**, **Terms of Use**, Data Protection Officer contact details, sensitive field-by-role masking matrix, material re-consent rules, and approved data retention schedules (`G5`, `A12`, `F6`).
4. **Cooperative Governance & SLA Charter:** Confirmed SLA first-response and resolution targets per department/priority (`A10`), Closed-conversation reply behavior (`A9`), maximum attachment file size (`A8`), security thresholds (password strength, lockout counts, idle session timeouts), and final Management confidentiality boundaries (`A2`, `D5`).
5. **Initial Published Content:** Management-approved initial Public Website overview, office hours/contacts, Help/FAQ articles (`G1`), initial Member Announcements (`D4`), and initial Internal Knowledge Base guides (`G2`).
6. **Regulatory Alignment References:** Ongoing alignment with **Cooperative Development Authority (CDA)** governance standards, **DepEd APDS** payroll deduction rules (as reflected in staff loan assessments), and **National Privacy Commission (NPC)** issuances.

---

## 9.4 Operational Readiness Dependencies

- **Named User Onboarding Roster:** HR/Compliance-authorized initial employee roster mapping each staff member to their single official department, assigned physical branch/satellite office, and confirmed role tier (`R4`–`R8`).
- **Authorized Approver Designations:** Formal written list identifying which officers hold Management approval authority for Announcements (`D4`), Website/FAQ (`G1`), Cooperative-Wide Knowledge Base (`G2`), Loan Policies (`C2`), and Privacy Notices (`G5`), plus designated Department Heads for all 12 departments.
- **User Training & Change Management:** Brief role-specific orientation for Department Heads, frontline staff, Membership verification officers, Loans officers, Marketing content drafters, and Compliance reviewers prior to go-live.

---

# Document 10: Testing and Acceptance Criteria

- **Project:** QPSTEMPC LINK (Member Communication and Support System)
- **Prepared for:** Quezon Public School Teachers and Employees Multi-Purpose Cooperative (QPSTEMPC)
- **Section:** Document 10 of 10  

---

## 10.1 Functional Testing Strategy

Before QPSTEMPC formally accepts the delivered member communication and support system, every included module (`A1`–`A13`, `B2`, `B3`, `B6`, `B7`, `C1`–`C3`, `C8`, `D4`, `D5`, `F1`, `F2`, `F5`–`F8`, `G1`, `G2`, `G5`) and all seven operational reports (`RPT-FR-001` through `RPT-FR-007`) must pass structured Functional Testing and User Acceptance Testing (UAT).

Test scenarios below explicitly verify eight critical behavioral categories:
1. Normal end-to-end business transactions
2. Invalid and out-of-bounds inputs
3. Unauthorized cross-department, cross-member, and role-elevation attempts
4. Duplicate submissions and simultaneous staff actions
5. Incomplete requirements and missing mandatory consents/approvals
6. Failed transactions and external service interruptions (e.g., email outage)
7. Operational exceptions (reassignments, returned referrals, reopened threads, deactivated assignees)
8. Governance separation of duties and immutable audit logging

---

## 10.2 Functional Test Scenario Catalog

### Group 1: Communication, Routing, Inbox, Notes, Labels, Attachments & History (`A1`–`A9`, `A12`, `A13`)

| Test ID | Scenario Type | Modules | Test Description | Expected Result / Pass Criterion |
| :---: | :--- | :---: | :--- | :--- |
| `TC-001` | Normal | `A1, A3, A13` | Verified Kamay-ari submits inquiries across the six confirmed primary categories (**Loans, Collection, Membership, Dormitel, Technical, General Inquiries**) including a valid PDF attachment. | Unique reference number generated for each; status is `New`; each routes automatically to its configured department; member receives confirmation; receiving department queue receives In-App notification. |
| `TC-002` | Normal / Privacy | `A1, G5` | Unauthenticated Guest submits a general/membership inquiry after checking the Data Privacy Notice consent box. | Consent version and timestamp recorded; inquiry routed to mapped department; guest receives reference confirmation. |
| `TC-003` | Incomplete Req | `A1, G5` | Guest attempts to submit an inquiry without ticking the Data Privacy Notice consent box, or Authenticated Member submits a blank message without an attachment. | Submission is blocked with clear inline validation message; no conversation record is created. |
| `TC-004` | Unauthorized Access | `A2, A5, A8` | Loans Officer attempts to search, filter, or directly open a conversation, Internal Note, or attachment belonging to Membership Department. | Access is strictly denied with a neutral *"Access Restricted"* notice; no thread or file content is exposed; unauthorized attempt is logged in Audit Trails (`F6`). |
| `TC-005` | Duplicate / Concurrency | `A4` | Two Loans staff members click **Claim Conversation** on the same `New` inquiry simultaneously; also test rapid double-click on **New Inquiry Submit**. | Exactly one staff member claims the thread while the second sees who claimed it; rapid double-click creates only one conversation (no duplicates). |
| `TC-006` | Normal / Exception | `A4, A5` | Assigned staff posts an Internal Note and then reassigns the conversation to a colleague in the same department **without** entering a handoff note. | Internal Note is visible to department staff only (never to member or in member notifications); reassignment succeeds without requiring a handoff note and notifies the new assignee. |
| `TC-007` | Role Restriction | `A6, A7` | Regular frontline staff uses an approved department Saved Reply and applies an existing Label, then attempts to create a new Label or edit a Saved Reply template. | Applying existing Saved Reply (editable before sending) and existing Label succeeds; creating/editing Labels or Saved Reply definitions is blocked for frontline staff and permitted for Department Head / authorized Admin. |
| `TC-008` | Invalid Input | `A8` | Member or staff attempts to upload a disallowed executable file or an attachment exceeding the configured maximum file size. | Upload is immediately rejected with clear explanation of approved formats (`JPG, JPEG, PNG, PDF, DOC, DOCX, XLS, XLSX`, etc.) and configured size cap. |
| `TC-009` | Exception / Reopen | `A9, F1` | Member replies to a `Resolved` conversation whose original assignee has since been deactivated. | Existing conversation automatically reopens; system detects deactivated assignee, returns conversation to the owning department's Unassigned Queue, and notifies the Department Head. |
| `TC-010` | Privacy / Masking | `A12` | Frontline staff opens a routed conversation and inspects the Member Profile side panel. | Panel shows full name, Member ID, branch/satellite office, school/agency, verification badge, and department-scoped past conversations; restricted sensitive fields are masked by role; past threads from other departments are hidden. |
| `TC-011` | Failed Dependency | `A13` | External email delivery temporarily fails while staff sends a reply to a Kamay-ari. | Reply saves properly, In-App notification delivers immediately to the member, and email delivery failure is logged in operational monitoring without crashing the reply action. |

### Group 2: SLA Monitoring, Escalations & Department Referrals (`A10`, `A11`)

| Test ID | Scenario Type | Modules | Test Description | Expected Result / Pass Criterion |
| :---: | :--- | :---: | :--- | :--- |
| `TC-012` | Normal / SLA | `A10, F8` | Unanswered conversation reaches configured SLA warning threshold and later exceeds configured First Response or Resolution target. | Conversation displays `Warning` then `Overdue/Breached`; notifications fire automatically to assigned staff and owning Department Head; breach appears in Management escalation oversight and `RPT-FR-003`. |
| `TC-013` | Normal / Referral | `A11, A2` | Loans Officer refers a payment-posting inquiry to Accounting; Accounting Department Head acknowledges and clicks **Accept Referral**. | Referral stays in `Pending Acceptance` until acknowledged; upon acceptance, full history and attachments transfer to Accounting; Loans staff lose ongoing access per department isolation; referral event logged in Audit Trails. |
| `TC-014` | Exception / Referral | `A11` | Receiving department clicks **Return Referral** without entering a reason, then enters a valid reason and submits. | Blank return is blocked; providing a reason returns ownership to sending department and notifies sender with the documented explanation. |
| `TC-015` | Invalid Input | `A11` | Staff attempts to initiate a Department Referral targeting their own department. | Blocked with guidance to use internal Reassignment (`A4`) instead. |

### Group 3: Membership Account Creation, Verification, Profile & Inquiries (`B2`, `B3`, `B6`, `B7`)

| Test ID | Scenario Type | Modules | Test Description | Expected Result / Pass Criterion |
| :---: | :--- | :---: | :--- | :--- |
| `TC-016` | Normal / Incomplete | `B2, G5` | Registrant attempts account creation without accepting Data Privacy Notice/Terms, then completes required fields, accepts both notices, and confirms account. | Blocked until both checkboxes are affirmatively ticked; activated account starts strictly in `Unverified` status; timestamped consent version recorded. |
| `TC-017` | Duplicate Submission | `B2, B3` | Registrant tries to create a second account with an already-registered email; Membership Officer attempts to verify a second account with an already-bound Member ID. | Duplicate email registration blocked with neutral message; duplicate Member ID approval blocked with alert to reviewer. |
| `TC-018` | Normal & Exception | `B3` | Unverified user submits verification request; Membership Officer requests supporting ID; then user uploads ID; then Officer approves; test separate request declined with mandatory reason. | Clarification flow allows ID upload and resubmission; approval upgrades account immediately to `Verified`; decline requires written reason; unauthorized non-Membership/non-Satellite staff cannot view uploaded IDs. |
| `TC-019` | Normal / Governance | `B6, F6` | Verified Kamay-ari updates mobile number directly, then attempts to change verified Full Legal Name. | Mobile number updates immediately with before/after entry in Audit Trail; Full Legal Name is locked read-only and routes through a Verified Field Update Request requiring Membership staff approval. |
| `TC-020` | Normal / Restriction | `B7, B3` | Unverified user selects *Share Capital and Dividends Inquiry* vs. *Account Verification Follow-up*; Verified Kamay-ari submits across all 7 Membership Inquiry categories. | Unverified user is prompted to complete verification for account-sensitive categories while allowed general/verification topics; Verified Kamay-ari can submit all 7 categories routing by default to Membership Department. |

### Group 4: Loan Calculator, Loan Product Governance, Eligibility & Loan Inquiries (`C1`, `C2`, `C3`, `C8`)

| Test ID | Scenario Type | Modules | Test Description | Expected Result / Pass Criterion |
| :---: | :--- | :---: | :--- | :--- |
| `TC-021` | Normal / Policy | `C2, F2` | Loans drafts a new loan product/rate change; then attempts to publish directly; then Credit Risk reviews and endorses; then System Admin attempts to approve; then Authorized Management approves. | Direct publication by Loans and approval by System Admin are both blocked; product goes live on Portal and Calculator only after Credit Risk review AND Management approval, with full audit record. |
| `TC-022` | Normal / Invalid | `C1` | Guest uses Public Loan Estimator with valid inputs, then enters an amount/term outside configured product limits. | Valid inputs produce accurate indicative amortization/schedule with prominent Non-Binding Disclaimer; out-of-range inputs are blocked with clear allowed min/max guidance. |
| `TC-023` | Normal / Restriction | `C1` | Authorized Loans Officer runs Internal Staff Loan Calculator with both straight-line/add-on and diminishing-balance products, including fees, MRI, share capital retention, renewal offset, and NTHP/APDS check; Marketing staff attempts to access Internal Calculator. | Internal Calculator accurately computes itemized deductions, net release, amortization schedule, and flags NTHP/APDS shortfall warnings; Marketing staff and external members are blocked from Internal Calculator. |
| `TC-024` | Normal | `C3, C8, C1` | Verified Kamay-ari completes Non-Binding Eligibility Self-Check, submits a Structured Loan Eligibility Inquiry, and attaches a generated Loan Estimator output to a Loan Inquiry. | Self-check clearly displays non-binding guidance; structured inquiry routes automatically to Loans Department with attached estimate visible only to authorized Loans (or accepted referral) staff. |
| `TC-025` | Normal / Referral | `C8, A11` | Verified Kamay-ari submits a *Payment / Salary Deduction Concern* inquiry; Loans Officer reviews and refers to Collection or Accounting. | Routes to Loans by default; referral to Collection/Accounting follows mandatory acceptance and preserves full history. |

### Group 5: Announcements, Surveys, Content & Knowledge Base (`D4`, `D5`, `G1`, `G2`)

| Test ID | Scenario Type | Modules | Test Description | Expected Result / Pass Criterion |
| :---: | :--- | :---: | :--- | :--- |
| `TC-026` | Governance / Audience | `D4, F2` | Marketing drafts a Registered-Member-Only pinned announcement with future publish and expiry dates; System Admin attempts approval; Management approves. | System Admin cannot approve; after Management approval, announcement publishes automatically on schedule, is hidden from Guests, visible to logged-in members, and archives automatically upon expiry. |
| `TC-027` | Invalid Input | `D4` | Marketing enters an expiry date earlier than the scheduled publication date. | Rejected with clear inline validation error. |
| `TC-028` | Normal / Privacy | `D5, RPT-FR-007` | Member submits a post-conversation satisfaction rating after resolution and submits an anonymous general survey; Department Head from another department attempts to view results. | Post-conversation rating recorded once per resolution; anonymous survey never reveals member identity; Department Head sees only own department summary; Research & Innovation and Management see authorized summaries. |
| `TC-029` | Governance / Isolation | `G1, G2` | Marketing submits a Public Website/FAQ edit (Management approves); Loans Dept Head approves a Loans-only Knowledge Base guide; Management approves a Cooperative-Wide SOP. | Public FAQ updates only after Management approval; Loans-only KB guide is invisible to Marketing staff and all external users; Cooperative-Wide SOP is visible to all 12 departments only (never in Public FAQ). |

### Group 6: Employee Accounts, Temporary Access, Security, Privacy, Audit & Reports (`F1`, `F2`, `F5`–`F8`, `G5`, `Doc 7`, `Doc 8`)

| Test ID | Scenario Type | Modules | Test Description | Expected Result / Pass Criterion |
| :---: | :--- | :---: | :--- | :--- |
| `TC-030` | Normal / Exception | `F1, F2` | System Admin provisions employee with HR authorization note, single official department, and satellite office; employee signs in for first time; Dept Head grants 7-day temporary cross-department assistance. | Employee must set strong password and complete mandatory MFA; temporary cross-department access works strictly within Start–End dates and auto-revokes on expiration; employee cannot hold two official departments simultaneously. |
| `TC-031` | Security / Lockout | `F1, F8, SEC` | Repeated failed logins exceed configured threshold on a staff account; active staff session remains idle beyond configured timeout; SysAdmin deactivates an active employee. | Account locks automatically and triggers System Notification to SysAdmin and HR/Compliance; idle session expires requiring re-sign-in; deactivated account sessions terminate immediately. |
| `TC-032` | Immutability | `F6` | System Administrator, Management, and Compliance attempt to modify or delete an existing Audit Trail record; verify passwords/MFA secrets never appear in audit logs. | No edit or delete capability exists for any role including SysAdmin; all required actions appear accurately without exposing credentials. |
| `TC-033` | Privacy Re-Consent | `G5` | HR/Compliance prepares a Material Data Privacy Notice revision; then Management approves and publishes; then existing Verified member signs in. | Returning member is prompted to review summary of changes and affirmatively accept the new Privacy Notice version; new consent record is appended while preserving prior version acceptance history. |
| `TC-034` | Reporting Isolation | `Doc 7` | Loans Department Head runs and exports `RPT-FR-001` through `RPT-FR-004` and `RPT-FR-006`; Management runs cross-department reports. | Loans Department Head sees and exports strictly Loans metrics (unable to switch department filter); Management sees cross-department summaries without unnecessary sensitive member PII; spreadsheet exports neutralize spreadsheet formula characters. |
| `TC-035` | Scope Boundary | `Doc 1, Doc 9` | Verify no excluded modules (`E1`–`E11`, `F3`, `F4`, `G3`, `G4`, `G6`), no deferred transactional modules (`B1, B4, B5, B8, C4–C7, D1–D3`), and no unauthorized external core-system data exchanges exist in the immediate build. | System adheres strictly to confirmed immediate scope and standalone reference boundary. |

---

## 10.3 Formal User Acceptance Testing (UAT) Exit Criteria

The delivered system shall be accepted by QPSTEMPC Management only when **all** of the following exit criteria are formally verified and signed off:

1. **Critical Security and Isolation Sign-Off:** No unresolved defects in Department Isolation (`TC-004`, `TC-013`, `TC-029`, `TC-034`), Internal Notes Confidentiality (`TC-006`), Role-Based Masking (`TC-010`), Mandatory Staff MFA (`TC-030`), Audit Trail Immutability (`TC-032`), and Governance Separation of Duties (`TC-021`, `TC-026`, `TC-029`).
2. **Core Business Workflow Sign-Off:** All end-to-end flows in Document 4, including Member/Guest Inquiry, Referral Acceptance/Return, Membership Verification, Loan Estimator & Internal Calculator, Announcement/Content Approvals, and Data Privacy Consent/Re-Consent, pass with realistic cooperative test scenarios.
3. **Policy Configurability Verified:** All Management-controlled TBD parameters (loan rates/formulas, SLA targets, attachment size caps, security thresholds, retention settings, and controlled 12-department / branch reference lists) are proven editable by authorized personnel without requiring software code changes.
4. **Representative Cooperative Sign-Off:** Formal UAT sign-off completed by designated representatives from **Membership**, **Loans**, **Credit Risk**, **Marketing**, **HR/Compliance**, **MIS**, and **Authorized Management**.
5. **Documentation & Operational Handover:** Approved user guides for Kamay-ari and internal roles plus confirmation that all open TBD configuration values have been entered and verified prior to production launch.

---

# Document 11: Open Decisions Register, Module Dependencies, and Traceability Matrix

- **Project:** QPSTEMPC LINK (Member Communication and Support System)
- **Prepared for:** Quezon Public School Teachers and Employees Multi-Purpose Cooperative (QPSTEMPC)
- **Section:** Document 11 (Governance Control, Open Decisions, and Traceability)

---

## 11.1 Package Review Summary and Baseline Scope Notes

This package consolidates confirmed functional requirements across all 32 immediate-scope modules (`A1` to `A13`, `B2`, `B3`, `B6`, `B7`, `C1` to `C3`, `C8`, `D4`, `D5`, `F1`, `F2`, `F5` to `F8`, `G1`, `G2`, and `G5`), seven operational reports (`RPT-FR-001` to `RPT-FR-007`), and 35 functional acceptance scenarios (`TC-001` to `TC-035`).

Key scope alignments maintained across all documents:
- **Reference Lists vs. Standalone Admin Modules:** Standalone Department Management (`F3`) and Branch/Satellite Office Management (`F4`) are excluded. The 12 official departments and branch/satellite office locations are maintained instead as controlled reference lists inside System Administration (`F5`).
- **Operational Reporting Boundary:** Internal Operations Reports (`E11`) are out of scope. Document 7 covers only the seven member-support and communication reports tied to included modules.
- **Shared Inquiry Mechanics:** Core conversation behaviors (attachments, internal notes, SLA tracking, history, notifications, and referrals) are defined in `A1` to `A13` and inherited by Membership Inquiries (`B7`) and Loan Inquiries (`C8`).
- **Configurable Policy Values (`TBD`):** Open policy thresholds and governance rules are logged in Section 11.2 below. Complete Loan Calculator formulas and the 25-product schedule in Appendix `02D` are supplied as a **Reference Computation Baseline (Subject to Final Management & Board Validation)** under `TBD-09`.
- **Scope Separation:** Deferred items (*For Future Development*: `B1, B4, B5, B8, C4 to C7, D1 to D3`, and SMS notifications) and out-of-scope modules (`E1 to E11, F3, F4, G3, G4, G6`) are kept separate from immediate deliverables.

---

## 11.2 Open Business Decisions (TBD) Register

Each item below requires written confirmation from QPSTEMPC Management, the Board of Directors, or HR/Compliance prior to production configuration and UAT sign-off:

| TBD ID | Policy Decision Required | Affected Modules | Decision Owner |
| :---: | :--- | :---: | :--- |
| `TBD-01` | Final granular authorization rules and confidentiality restrictions for Management/Executive cross-department read-only oversight (including any restrictions on Internal Notes or sensitive attachments). | `A2`, `A5`, `A12`, `F2` | Authorized Management & Compliance |
| `TBD-02` | Maximum permitted file size per attachment, maximum files per message, and malware scanning/quarantine rules for uploaded files. | `A8`, `B3`, `F5` | Management & MIS / Compliance |
| `TBD-03` | Handling when a member replies to a `Closed` conversation (open a new linked inquiry vs. reopen within a grace period) and automatic `Resolved` -> `Closed` inactivity period. | `A9` | Management |
| `TBD-04` | Confirmed SLA first-response and resolution target durations per department and priority, business-hour/holiday calculation rules, `Waiting on Member` pause rule, and SLA handling after Department Referral acceptance. | `A10`, `A11` | Management & Department Heads |
| `TBD-05` | Confirmed default target department mappings for the **Dormitel**, **Technical**, and **General Inquiries** primary categories (plus fallback routing and post-referral transfer-log visibility for the sending department). | `A3`, `A11` | Management |
| `TBD-06` | Role-by-field masking matrix defining which sensitive member profile fields are masked or hidden for each internal role. | `A12`, `F2`, `Doc 8` | Management & HR/Compliance |
| `TBD-07` | Final Guest inquiry follow-up and reply viewing mechanism (how a Guest safely views staff replies without an account). | `A1`, `A9` | Management & MIS |
| `TBD-08` | Final mandatory vs. optional fields on Member Account Creation (`B2`) and exact feature/category access boundaries separating Unverified and Verified accounts (`B3`). | `B2`, `B3`, `B7`, `C8` | Management & Membership Dept |
| `TBD-09` | Final validation and Board sign-off on the **Reference Computation Baseline** in Appendix `02D` (`02D_APPENDIX_LOAN_CALCULATOR_COMPUTATION_BASELINE.md`): 25-product loan catalog, interest rates, computation methods per product, loan limits, age-to-term caps, fee tiers, OTC MRI rules, share capital retention/shortfall rules, dual-scenario EIR legal interpretation, eligibility pre-check criteria, and DepEd APDS / GAA NTHP thresholds. | `C1`, `C2`, `C3`, `App 02D` | Board of Directors, Loans & Credit Risk |
| `TBD-10` | Survey retention periods, anonymity disclosure rules/minimum response thresholds, low-rating alert triggers, and reviewer permissions for identifiable feedback comments. | `D5`, `RPT-FR-007` | Management & Research and Innovation |
| `TBD-11` | Security parameter values: password length/complexity/history rules, failed-login lockout threshold and duration, staff and member idle session timeout durations, and approved MFA factor methods. | `F1`, `F5`, `Doc 8` | Management, MIS & Compliance |
| `TBD-12` | Specific actions requiring mandatory Member MFA in the Member Portal. | `B6`, `Doc 8` | Management & Compliance |
| `TBD-13` | Approved data retention periods and secure disposal schedules for conversations, guest inquiries, verification documents, surveys, login history, and immutable Audit Trails (aligned with RA 10173, NPC, and CDA rules). | `F6`, `G5`, `Doc 8` | Management & HR/Compliance |
| `TBD-14` | Material Data Privacy Notice re-consent enforcement and grace period procedure for returning members, plus final RA 10173 / NPC compliance interpretations. | `G5`, `Doc 8` | HR/Compliance (DPO) & Management |
| `TBD-15` | Reminder intervals for unactioned referrals and pending governance approvals, plus advance notice lead times for Scheduled Maintenance Banners. | `A11`, `F8` | Management |
| `TBD-16` | Official email notification sender identity and approval of the Email Notification channel (plus future cost/approval review for SMS notifications). | `A13`, `Doc 9` | Management & MIS |
| `TBD-17` | Backlog aging date bands displayed in Staff Workload & Backlog Aging report (`RPT-FR-004`) and peer-to-peer reassignment limits inside departments (`A4`). | `A4`, `RPT-FR-004` | Management & Department Heads |

---

## 11.3 Inter-Module Dependency Map

```
  [F5 System Administration] --(12 Depts & Offices, Routing, SLAs, Limits)--> [F1 Employee Accounts] & [F2 Roles]
              |                                                                         |
              v                                                                         v
  [G5 Data Privacy & Consent] --(Mandatory Consent)--> [B2 Account Creation] --> [B3 Verification] --> [B6 Member Profile]
              |                                                                         |
              v                                                                         v
  [A1 Member Messaging] <--(7 Categories)-- [B7 Membership Inquiries]       [C2 Loan Products] --> [C1 Loan Calculator]
              |         <--(7 Categories)-- [C8 Loan Inquiries] <-----------'         |
              |         <--(Structured)---  [C3 Loan Eligibility] <-------------------'
              v
  [A3 Auto Routing] --> [A2 Staff Shared Inbox] <--> [A4 Claim/Reassign] + [A5 Notes] + [A6 Saved Replies] + [A7 Labels]
                                 |                   + [A8 Attachments] + [A12 Member Panel] + [G2 Internal KB]
                                 v
                    [A9 History] + [A10 SLA Monitoring] + [A11 Escalation & Referral] --> [D5 Satisfaction Feedback]
                                 |
                                 v
  [A13 Notifications] + [F8 System Notifications] + [F6 Immutable Audit Trails] + [F7 Activity Monitoring] + [Doc 7 Reports]

  [G1 Public Website & FAQ] + [D4 Member Announcements] --(Marketing Draft -> Management Approval)--> Public / Member Portal
```

All dependencies remain strictly within the 32 included modules; no immediate-scope module depends on any excluded (`E1 to E11`, `F3`, `F4`, `G3`, `G4`, `G6`) or deferred (`B1, B4, B5, B8, C4 to C7, D1 to D3`) module.

---

## 11.4 Requirements Traceability Matrix (RTM)

| Requirement IDs | Module | Primary Workflow (Doc 4) | Business Rules (Doc 6) | Acceptance Tests (Doc 10) |
| :--- | :--- | :--- | :--- | :--- |
| `MSG-FR-001` to `MSG-FR-007` | `A1` Member Messaging Center | Workflow 1 (§4.2) | `BR-001` to `BR-004`, `BR-013`, `BR-078` | `TC-001`, `TC-002`, `TC-003`, `TC-005` |
| `MSG-FR-008` to `MSG-FR-012` | `A2` Staff Shared Inbox | Workflow 1 (§4.2) | `BR-005`, `BR-006` | `TC-004`, `TC-005`, `TC-013` |
| `MSG-FR-013` to `MSG-FR-016` | `A3` Department Routing | Workflow 1 (§4.2) | `BR-007`, `BR-008`, `BR-066` | `TC-001`, `TC-002`, `TC-020`, `TC-025` |
| `MSG-FR-017` to `MSG-FR-020` | `A4` Assignment & Reassignment | Workflow 1 (§4.2) | `BR-009` to `BR-011` | `TC-005`, `TC-006`, `TC-009` |
| `MSG-FR-021` to `MSG-FR-024` | `A5` Internal Notes | Workflow 1 (§4.2) | `BR-005`, `BR-012`, `BR-013` | `TC-004`, `TC-006` |
| `MSG-FR-025` to `MSG-FR-028` | `A6` Saved Replies | Workflow 1 (§4.2) | `BR-014`, `BR-015` | `TC-007` |
| `MSG-FR-029` to `MSG-FR-032` | `A7` Conversation Labels | Workflow 1 (§4.2) | `BR-016`, `BR-017` | `TC-007` |
| `MSG-FR-033` to `MSG-FR-037` | `A8` Attachments & File Sharing | Workflow 1 (§4.2) | `BR-018` to `BR-020` | `TC-001`, `TC-004`, `TC-008` |
| `MSG-FR-038` to `MSG-FR-042` | `A9` Conversation History | Workflow 1 (§4.2) | `BR-021` to `BR-023` | `TC-009`, `TC-013` |
| `MSG-FR-043` to `MSG-FR-046` | `A10` SLA & Response Monitoring | Workflow 2 (§4.3) | `BR-024`, `BR-025`, `BR-029` | `TC-012`, `TC-034` |
| `MSG-FR-047` to `MSG-FR-051` | `A11` Escalation & Referral | Workflow 2 (§4.3) | `BR-026` to `BR-029` | `TC-012`, `TC-013`, `TC-014`, `TC-015`, `TC-025` |
| `MSG-FR-052` to `MSG-FR-055` | `A12` Member Profiles & Comms Records | Workflow 1 (§4.2) | `BR-030`, `BR-031` | `TC-010` |
| `MSG-FR-056` to `MSG-FR-060` | `A13` Notifications | Workflows 1 to 5 | `BR-032`, `BR-033`, `BR-071` | `TC-001`, `TC-011`, `TC-012` |
| `MEM-FR-001` to `MEM-FR-006` | `B2` Member Account Creation | Workflow 3 (§4.4) | `BR-034` to `BR-036`, `BR-078` | `TC-016`, `TC-017` |
| `MEM-FR-007` to `MEM-FR-011` | `B3` Membership Verification | Workflow 3 (§4.4) | `BR-037` to `BR-039`, `BR-044` | `TC-017`, `TC-018`, `TC-020` |
| `MEM-FR-012` to `MEM-FR-015` | `B6` Member Profile | Workflow 3 (§4.4) | `BR-040` to `BR-042`, `BR-082` | `TC-019` |
| `MEM-FR-016` to `MEM-FR-019` | `B7` Membership Inquiries | Workflow 1 (§4.2) | `BR-043`, `BR-044` | `TC-001`, `TC-020` |
| `LOAN-FR-001` to `LOAN-FR-006` | `C1` Loan Calculator (+ Appendix `02D` Baseline) | Workflow 4 (§4.5) | `BR-045` to `BR-047`, `BR-053` | `TC-022`, `TC-023`, `TC-024` |
| `LOAN-FR-007` to `LOAN-FR-011` | `C2` Loan Product Information | Workflow 4 (§4.5) | `BR-045`, `BR-048`, `BR-049` | `TC-021` |
| `LOAN-FR-012` to `LOAN-FR-015` | `C3` Loan Eligibility Inquiry | Workflow 4 (§4.5) | `BR-050`, `BR-051` | `TC-024` |
| `LOAN-FR-016` to `LOAN-FR-019` | `C8` Loan Inquiry Management | Workflows 1, 2, 4 | `BR-052` to `BR-054` | `TC-024`, `TC-025` |
| `SVC-FR-001` to `SVC-FR-005` | `D4` Member Announcements | Workflow 5 (§4.6) | `BR-055` to `BR-057` | `TC-026`, `TC-027` |
| `SVC-FR-006` to `SVC-FR-010` | `D5` Surveys & Feedback | Workflow 1 (§4.2) | `BR-058` to `BR-060` | `TC-028` |
| `ADM-FR-001` to `ADM-FR-006` | `F1` Employee Accounts | Workflow 6 (§4.7) | `BR-061` to `BR-063`, `BR-081` | `TC-009`, `TC-030`, `TC-031` |
| `ADM-FR-007` to `ADM-FR-010` | `F2` User Roles & Permissions | Workflow 6 (§4.7) | `BR-056`, `BR-064`, `BR-065` | `TC-021`, `TC-026`, `TC-030` |
| `ADM-FR-011` to `ADM-FR-014` | `F5` System Administration | Workflows 1 to 6 | `BR-066`, `BR-067` | `TC-008`, `TC-012`, `TC-030`, `TC-035` |
| `ADM-FR-015` to `ADM-FR-018` | `F6` Audit Trails | All Workflows | `BR-042`, `BR-068`, `BR-069` | `TC-004`, `TC-019`, `TC-021`, `TC-032` |
| `ADM-FR-019` to `ADM-FR-021` | `F7` Activity Monitoring | Workflows 2, 6 | `BR-070` | `TC-011`, `TC-031`, `TC-034` |
| `ADM-FR-022` to `ADM-FR-024` | `F8` System Notifications | Workflows 2, 5, 6 | `BR-071`, `BR-072` | `TC-012`, `TC-031` |
| `CNT-FR-001` to `CNT-FR-004` | `G1` Public Website & Help/FAQ | Workflow 5 (§4.6) | `BR-056`, `BR-073`, `BR-074`, `BR-077` | `TC-029` |
| `CNT-FR-005` to `CNT-FR-008` | `G2` Internal Knowledge Base | Workflow 5 (§4.6) | `BR-075` to `BR-077` | `TC-029` |
| `PRV-FR-001` to `PRV-FR-005` | `G5` Data Privacy & Consent Tracking | Workflows 1, 3, 5 | `BR-002`, `BR-034`, `BR-078` to `BR-080` | `TC-002`, `TC-003`, `TC-016`, `TC-033` |
| `RPT-FR-001` to `RPT-FR-007` | `Doc 7` Operational Reports | Reporting & Oversight | `BR-070` | `TC-028`, `TC-034` |
| `SEC-FR-001` to `SEC-FR-024` | `Doc 8` Security, Privacy & Audit | All Workflows | `BR-005`, `BR-012`, `BR-020`, `BR-030`, `BR-068`, `BR-081` to `BR-083` | `TC-004`, `TC-010`, `TC-030` to `TC-033`, `TC-035` |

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

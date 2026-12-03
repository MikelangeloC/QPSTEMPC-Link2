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

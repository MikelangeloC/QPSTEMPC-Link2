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

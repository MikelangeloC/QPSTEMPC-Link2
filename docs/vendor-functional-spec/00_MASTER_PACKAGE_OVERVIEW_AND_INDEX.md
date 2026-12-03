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

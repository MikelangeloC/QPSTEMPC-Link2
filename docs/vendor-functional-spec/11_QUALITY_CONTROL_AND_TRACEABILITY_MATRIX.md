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

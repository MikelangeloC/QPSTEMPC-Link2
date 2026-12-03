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

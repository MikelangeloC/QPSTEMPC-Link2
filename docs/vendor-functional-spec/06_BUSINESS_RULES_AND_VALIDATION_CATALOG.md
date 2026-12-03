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

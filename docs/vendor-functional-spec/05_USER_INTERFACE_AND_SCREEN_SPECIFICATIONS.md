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

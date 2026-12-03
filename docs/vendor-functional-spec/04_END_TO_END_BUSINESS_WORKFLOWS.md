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

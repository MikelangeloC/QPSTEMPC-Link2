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

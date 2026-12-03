# Document 2 (Part A): Module Specifications (Communication and Member Support (A1–A13))

- **Project:** QPSTEMPC LINK (Member Communication and Support System)
- **Prepared for:** Quezon Public School Teachers and Employees Multi-Purpose Cooperative (QPSTEMPC)
- **Section:** Document 2 of 10 (Part A: Modules A1 through A13)  

---

## Module A1: Member Messaging Center

### 1. Module Identification
- **Module ID:** `A1`
- **Module Name:** Member Messaging Center
- **Category:** Communication and Member Support
- **Scope Status:** Included (Immediate Scope)

### 2. Description and Objectives
The Member Messaging Center is the primary communication portal through which Verified Kamay-ari, Unverified portal registrants, and Guest/Prospective Members initiate inquiries, exchange messages with QPSTEMPC staff, share supporting documents, and review the status and history of their conversations. Its objective is to replace fragmented, untraceable inquiries with a structured, secure, and transparent support channel.

### 3. User Roles
- **Guest / Prospective Member:** May submit general or membership inquiries through a guided public inquiry form with mandatory privacy consent; receives a reference number and follow-up path (exact guest reply/tracking flow TBD by management).
- **Cooperative Member (Unverified):** May create and reply to general and membership/verification inquiries and view their own conversation threads.
- **Cooperative Member (Verified; Kamay-ari):** May create and reply to conversations across all eligible member inquiry categories, attach permitted files, share Loan Estimator outputs, and view full personal conversation history.

### 4. Functional Requirements
- **MSG-FR-001:** The system shall allow authenticated members (Verified and Unverified) to initiate a new conversation by selecting one of the six confirmed primary inquiry categories (**Loans**, **Collection**, **Membership**, **Dormitel**, **Technical**, and **General Inquiries**) plus an applicable subcategory where defined, entering a subject and message, and optionally attaching approved files.
- **MSG-FR-002:** The system shall allow unauthenticated Guests / Prospective Members to submit eligible public inquiries (such as **General Inquiries**, **Membership** new-member inquiries, **Dormitel** general inquiries, or **Technical** portal access help, as configured) after providing basic contact details and accepting the current Data Privacy Notice.
- **MSG-FR-003:** The system shall restrict member-exclusive and account-specific inquiry topics (such as personal loan balances, collection/payment records, or share capital inquiries) to Verified Kamay-ari, while allowing Unverified accounts and Guests to submit general and verification-related inquiries.
- **MSG-FR-004:** The system shall assign every new conversation a unique, human-readable reference number and immediately display its initial status (`New`) to the submitter.
- **MSG-FR-005:** The system shall allow the conversation initiator to post follow-up replies, view staff responses in chronological order, and see clear timestamps and delivery/read indicators.
- **MSG-FR-006:** The system shall allow members to filter and search their own conversation list by status, category, reference number, or keyword.
- **MSG-FR-007:** The system shall strictly hide all staff Internal Notes (`A5`) and internal department transfer/escalation details from the member's view.

### 5. Detailed Workflows
1. **Authenticated Member New Inquiry:** Member signs in. Opens Member Messaging Center. Clicks **New Inquiry**. Selects inquiry category/subcategory. Optionally attaches permitted files or a saved Loan Estimator calculation. Enters subject and message. Submits. System validates required fields, assigns reference number, automatically routes to the mapped department (`A3`), sets status to `New`, and notifies the receiving department queue.
2. **Guest / Prospective Member Inquiry:** Visitor opens public inquiry page. Enters full name, contact information (email and/or mobile), inquiry topic (limited to general/membership categories), and message. Checks mandatory Data Privacy Notice consent. Submits. System records timestamped consent (`G5`), assigns reference number, routes to the mapped department, and shows confirmation instructions.
3. **Ongoing Exchange:** Member opens an active thread. Views staff reply. Types follow-up message and/or adds attachment. Submits. Conversation updates to active/unread for the assigned staff member.

### 6. Screen and Interface Descriptions
- **Conversation List View:** Shows reference number, subject, category, current status label, last updated date/time, and unread indicator, with search and status filter controls.
- **Conversation Detail View:** Displays conversation header (reference number, category, current status), chronological message timeline distinguishing Member vs. QPSTEMPC Staff messages, attachment download previews, and a reply composer.
- **New Inquiry Form / Guest Inquiry Form:** Clear guided form with category picker, subject, message body, attachment uploader, optional Loan Estimator reference picker (for authenticated members), and Data Privacy consent checkbox (for guests).

### 7. Business Rules
- `BR-001`: Only the member who owns a conversation may view or reply to it from the member portal.
- `BR-002`: Every guest inquiry must record explicit acceptance of the active Data Privacy Notice version before submission succeeds.
- `BR-003`: Empty messages without an attachment cannot be submitted.
- `BR-004`: Exact access restrictions separating Unverified vs. Verified member inquiry categories are configurable and **TBD by management**.

### 8. Data Fields and Information Requirements
- Conversation Reference Number, Submitter Type (Verified Member / Unverified Member / Guest), Submitter Name & Contact Details, Inquiry Category & Subcategory, Subject, Message Content, Timestamp, Current Status, Attached Files Metadata, Linked Loan Estimate Summary (optional), Privacy Consent Version & Timestamp (for guests).

### 9. Notifications
- Confirmation notice with reference number upon inquiry submission.
- In-app notification (and optional email notification, per preferences) whenever QPSTEMPC staff post a reply or mark a conversation `Resolved` or `Waiting on Member`.

### 10. Error and Exception Handling
- Missing required fields or unselected category: inline field validation messages before submission.
- Duplicate rapid clicks on Submit: system prevents duplicate conversation creation and retains the single submitted thread.
- Network interruption while sending: clear retry prompt without discarding typed text.
- Unsupported attachment type or oversized file: immediate rejection with clear explanation of allowed formats/limits.

### 11. Access Restrictions
- Members can never view another member's conversations.
- Guests cannot browse existing conversations; access to any guest follow-up view must require secure verification (exact mechanism TBD).
- Internal staff notes, staff-only labels, and internal assignment metadata are strictly excluded from all member-facing outputs.

### 12. Reports and Outputs
- Member inquiry counts and category distribution feed into the Inquiry Volume Report (`RPT-FR-001`).

### 13. Acceptance Criteria
- Verified, Unverified, and Guest users can each submit inquiries according to their allowed categories and receive a unique reference number.
- Members can view replies, download their own/staff-shared attachments, and never see any Internal Notes or another member's thread.

---

## Module A2: Staff Shared Inbox

### 1. Module Identification
- **Module ID:** `A2`
- **Module Name:** Staff Shared Inbox
- **Category:** Communication and Member Support
- **Scope Status:** Included (Immediate Scope)

### 2. Description and Objectives
The Staff Shared Inbox is the central operational workspace where QPSTEMPC department personnel monitor incoming member and guest inquiries routed to their department, filter queues by status or urgency, claim unassigned cases, respond to Kamay-ari, and coordinate resolutions efficiently.

### 3. User Roles
- **Regular Employee / Department Staff:** Views and works only conversations routed to their official department (or an actively authorized temporary cross-department assignment).
- **Department Head:** Views all conversations across their department (unassigned, assigned to any team member, escalated, and incoming referrals), monitors queue load, and reassigns as needed.
- **Authorized Management / Executive:** Read-only oversight across departments (subject to confidentiality restrictions; final scope TBD by management).

### 4. Functional Requirements
- **MSG-FR-008:** The system shall present a department-scoped Shared Inbox organized into clear operational views: Unassigned Queue, Assigned to Me, All Department Conversations, Waiting on Member, Escalated / SLA At-Risk, Pending Referrals, and Resolved/Closed.
- **MSG-FR-009:** The system shall allow staff to search and filter their accessible inbox by reference number, member name, Member ID, category, label, status, assigned staff, SLA state, and date range.
- **MSG-FR-010:** The system shall display live unread counters and visual priority/SLA indicators on each conversation entry.
- **MSG-FR-011:** The system shall display the selected conversation thread alongside a collapsible Member Profile & Communication Records side panel (`A12`) and quick tools for Saved Replies (`A6`), Labels (`A7`), Internal Notes (`A5`), and Assignment/Referral (`A4`, `A11`).
- **MSG-FR-012:** The system shall prevent two staff members from unknowingly sending conflicting replies simultaneously by clearly displaying current assignment ownership and recent thread activity.

### 5. Detailed Workflows
1. Staff member signs in and opens Staff Shared Inbox. System loads only threads belonging to their official department (plus any active temporary cross-department assignment).
2. Staff switches to **Unassigned Queue**. Reviews subject, category, SLA indicator, and member verification status. Clicks to open and claim (`A4`).
3. Staff replies using free text or Saved Reply (`A6`), adds attachment if needed (`A8`), optionally adds an Internal Note (`A5`), and updates status (`In Progress`, `Waiting on Member`, or `Resolved`).

### 6. Screen and Interface Descriptions
- **Three-Pane Operational Layout:** Left pane for queue tabs and filters; middle pane for chronological conversation list and active thread composer; right pane for Member Profile, Conversation Details (status, owner, SLA, labels), and Internal Notes toggle.
- **Distinct Composer Modes:** Clear visual separation between **Reply to Member** and **Add Internal Note (Staff Only)** so staff never accidentally send an internal remark to a Kamay-ari.

### 7. Business Rules
- `BR-005`: Staff from other departments are completely blocked from viewing any conversation routed to a department they do not belong to (unless granted active, time-bound temporary cross-department access authorized by the concerned Department Head).
- `BR-006`: Management / Executive read-only cross-department visibility shall never permit modifying, replying to, or altering department conversations unless explicitly authorized by management policy (TBD).

### 8. Data Fields and Information Requirements
- Queue Counts, Conversation Reference Number, Submitter Name & Verification Badge, Routed Department, Assigned Staff Name, Category/Subcategory, Labels, Status, Priority, SLA Due Indicator, Last Activity Timestamp, Unread State.

### 9. Notifications
- Real-time/in-app queue badge updates when new inquiries arrive in the department or when a member replies to an assigned thread.

### 10. Error and Exception Handling
- Attempt to open a conversation URL belonging to another department: access denied notice; event logged in Audit Trail (`F6`).
- Attempt to reply to a conversation that was just referred to another department: blocked with clear notice indicating the new owning department.

### 11. Access Restrictions
- Strictly enforced per-department isolation for all frontline staff and Department Heads.
- Read-only enforcement for Authorized Management oversight views.

### 12. Reports and Outputs
- Feeds Staff Workload, Backlog Aging, Inquiry Volume, and SLA Compliance reports (`RPT-FR-001` through `RPT-FR-004`).

### 13. Acceptance Criteria
- A Loans Officer sees only Loans conversations and cannot view Membership, Collection, or Accounting conversations by search, filter, or direct link.
- A Department Head can filter all conversations within their department by assignee and SLA status.

---

## Module A3: Department Routing

### 1. Module Identification
- **Module ID:** `A3`
- **Module Name:** Department Routing
- **Category:** Communication and Member Support
- **Scope Status:** Included (Immediate Scope)

### 2. Description and Objectives
Department Routing automatically directs every incoming member or guest inquiry to the responsible QPSTEMPC department based on the inquiry category/topic selected by the submitter. All 12 cooperative departments are eligible routing destinations depending on the nature of the concern.

### 3. User Roles
- **Member / Guest:** Selects the inquiry category/subcategory when creating a conversation (never selects internal employee names).
- **System Administrator (with Management authorization):** Configures and maintains the mapping between inquiry categories/subcategories and the 12 official departments.
- **Department Head / Staff:** Receives automatically routed conversations in their department's Shared Inbox.

### 4. Functional Requirements
- **MSG-FR-013:** The system shall organize member and guest inquiries under six confirmed primary inquiry categories, **Loans**, **Collection**, **Membership**, **Dormitel**, **Technical**, and **General Inquiries**, with optional subcategories beneath them (including the confirmed subcategories for Membership `B7` and Loans `C8`), and maintain a configurable routing table mapping every active category and subcategory to one of QPSTEMPC's 12 official departments (*Marketing, Loans, Collection, Accounting, Membership, HR/Compliance, MIS, Satellite Office, Credit Risk, Research and Innovation, Maintenance, Supplies*). *(Note: The **Dormitel** inquiry category handles Dormitel-related questions inside Member Messaging, while online Dormitel Reservation and Booking `D1` remains deferred for future development.)*
- **MSG-FR-014:** Upon conversation submission, the system shall automatically assign the owning department based on the selected category/subcategory and place the conversation into that department's Unassigned Queue.
- **MSG-FR-015:** The system shall support configurable default department mappings for each primary category, including **Loans**. Loans Department, **Collection**. Collection Department, **Membership**. Membership Department, and configurable mappings for **Dormitel**, **Technical**, and **General Inquiries** (exact final target departments for Dormitel, Technical, and General Inquiries **TBD by management**, with referrals available across all 12 departments).
- **MSG-FR-016:** The system shall record the initial routed department and routing rule applied in the conversation's history for accountability.

### 5. Detailed Workflows
1. Authorized administrator configures category-to-department mapping across the six primary categories (**Loans**, **Collection**, **Membership**, **Dormitel**, **Technical**, **General Inquiries**) and their subcategories (for example: Loans / Loan Eligibility maps to Loans; Membership / Account Verification Follow-up maps to Membership; Collection maps to Collection; Technical maps to the configured technical support department; Dormitel maps to the configured Dormitel handling department; General Inquiries maps to the configured triage department).
2. Member/Guest selects a primary category (and subcategory, where applicable) and submits the inquiry.
3. System resolves owning department automatically. Isolates visibility to that department. Logs routing event. Notifies department queue.

### 6. Screen and Interface Descriptions
- **Routing Configuration View (System Administration):** Table listing Primary Inquiry Category (**Loans, Collection, Membership, Dormitel, Technical, General Inquiries**), Subcategory, Eligible Audience (Guest / Unverified / Verified), Target Department, Default Priority/SLA Profile, and Active/Inactive toggle.

### 7. Business Rules
- `BR-007`: All 12 departments must be eligible routing and referral targets; member-facing inquiry intake uses the six confirmed primary categories (**Loans**, **Collection**, **Membership**, **Dormitel**, **Technical**, and **General Inquiries**).
- `BR-008`: Routing rules must always resolve to an active department; deactivating a category or subcategory must not break historical conversations previously routed under it.

### 8. Data Fields and Information Requirements
- Primary Inquiry Category (`Loans`, `Collection`, `Membership`, `Dormitel`, `Technical`, `General Inquiries`), Subcategory Name (optional), Audience Eligibility, Assigned Department (from controlled 12-department list), Default Priority, Active Status, Effective Date.

### 9. Notifications
- Notifies the target department's Shared Inbox queue immediately upon automatic routing.

### 10. Error and Exception Handling
- If a category's routing target is temporarily unavailable or unmapped, system routes safely to the designated fallback triage department and alerts System Administration.

### 11. Access Restrictions
- Only authorized System Administrators (per management policy) may modify routing rules; all routing changes are recorded in Audit Trails (`F6`).

### 12. Reports and Outputs
- Inquiry Volume by Department and Category (`RPT-FR-001`), plus misrouting/referral frequency insights.

### 13. Acceptance Criteria
- Submitting an inquiry under each configured category routes it immediately to the correct department and blocks visibility from the other 11 departments.

---

## Module A4: Conversation Assignment and Reassignment

### 1. Module Identification
- **Module ID:** `A4`
- **Module Name:** Conversation Assignment and Reassignment
- **Category:** Communication and Member Support
- **Scope Status:** Included (Immediate Scope)

### 2. Description and Objectives
Ensures every member inquiry has clear individual staff ownership within the handling department while supporting flexible self-claiming, supervisory assignment, and smooth reassignment when workload shifts or staff are on leave.

### 3. User Roles
- **Regular Employee / Department Staff:** May self-claim unassigned conversations in their department's queue and reassign their assigned conversations to another eligible colleague within the same department (exact peer-reassignment permissions TBD by management).
- **Department Head:** May assign unassigned threads to any staff member in their department, reassign threads between team members, or return a thread to the Unassigned Queue.

### 4. Functional Requirements
- **MSG-FR-017:** The system shall allow any eligible staff member within the owning department to **self-claim** an unassigned conversation with a single action, automatically transitioning its status from `New` to `Assigned`.
- **MSG-FR-018:** The system shall allow a Department Head (and authorized staff) to assign or reassign a conversation to another active staff member belonging to the same department (or holding active temporary cross-department authorization for that department).
- **MSG-FR-019:** When reassigning a conversation, the system shall offer an optional handoff note field; providing a handoff note shall **not** be mandatory.
- **MSG-FR-020:** The system shall record every claim, assignment, unassignment, and reassignment event (who performed it, previous owner, new owner, optional handoff note, and timestamp) in the conversation timeline (staff-only) and Audit Trail.

### 5. Detailed Workflows
1. **Self-Claim:** Staff opens unassigned thread. Clicks **Claim Conversation**. System confirms no colleague claimed it a moment earlier. Assigns to staff member. Updates status to `Assigned`.
2. **Reassignment:** Staff or Department Head opens assigned thread. Clicks **Reassign**. Selects active colleague from the same department (or active temporary helper). Optionally enters a brief handoff note. Confirms. Ownership transfers immediately and the new assignee is notified.

### 6. Screen and Interface Descriptions
- **Assignment Control in Thread Header:** Displays current assignee name (or *Unassigned*), quick **Claim** button, and **Reassign** selector showing active department personnel and current open workload count.

### 7. Business Rules
- `BR-009`: Staff may self-claim unassigned conversations within their department.
- `BR-010`: A handoff note is optional (not mandatory) when reassigning a conversation.
- `BR-011`: Conversations cannot be assigned to deactivated/suspended employee accounts or to employees outside the owning department without active temporary cross-department authorization.

### 8. Data Fields and Information Requirements
- Current Assignee, Previous Assignee, Assigned By, Assignment Timestamp, Optional Handoff Note, Active Workload Indicator.

### 9. Notifications
- Newly assigned staff member receives an in-app (and optional email) notification when a conversation is assigned or reassigned to them.

### 10. Error and Exception Handling
- **Simultaneous Self-Claim:** If two staff members click **Claim** at the same instant, the first succeeds and the second receives a clear message indicating who claimed the thread.

### 11. Access Restrictions
- Only staff within the owning department (or authorized temporary helpers) may be selected as assignees; cross-department ownership changes must follow the formal Department Referral workflow (`A11`).

### 12. Reports and Outputs
- Feeds Staff Workload and Backlog Aging report (`RPT-FR-004`).

### 13. Acceptance Criteria
- Staff can self-claim an unassigned conversation; reassignment succeeds with or without a handoff note; simultaneous self-claim prevents double assignment.

---

## Module A5: Internal Notes

### 1. Module Identification
- **Module ID:** `A5`
- **Module Name:** Internal Notes
- **Category:** Communication and Member Support
- **Scope Status:** Included (Immediate Scope)

### 2. Description and Objectives
Provides a private, staff-only commentary space directly inside a conversation thread so employees and Department Heads can record verification remarks, policy checks, and coordination context without exposing internal discussions to the Kamay-ari.

### 3. User Roles
- **Regular Employee / Department Staff (Owning Department):** May read and add Internal Notes on conversations in their department.
- **Department Head (Owning Department):** May read and add Internal Notes on all conversations in their department.
- **Authorized Management / Executive:** Read-only visibility where permitted by confidentiality rules (TBD by management).
- **Members / Guests & Other Departments:** Completely blocked from viewing Internal Notes.

### 4. Functional Requirements
- **MSG-FR-021:** The system shall allow authorized staff to post Internal Notes interleaved chronologically within a conversation thread (or in a dedicated internal notes panel), visually distinguished from member-visible replies.
- **MSG-FR-022:** The system shall guarantee that Internal Notes are never transmitted in member notifications, member portal screens, or member-facing exports.
- **MSG-FR-023:** The system shall display the author's name, role/department, and timestamp on each Internal Note, and preserve notes as part of the permanent internal conversation record (no silent deletion).
- **MSG-FR-024:** When a conversation is formally referred to another department (`A11`), Internal Notes shall remain accessible to the newly receiving department to preserve operational context (subject to any confidentiality restrictions finalized by management; TBD).

### 5. Detailed Workflows
1. Staff switches composer mode to **Internal Note (Staff Only)**. Visual banner/highlight confirms message will not be visible to the member. Enters note (e.g., *"Checked official ledger; verified member standing active as of current month"*). Clicks **Save Internal Note**. Note appears in staff view only.

### 6. Screen and Interface Descriptions
- **Distinct Visual Styling:** Internal Notes appear in a clearly shaded/labeled staff-only container tagged **"Internal Note; Not Visible to Member"** to eliminate accidental member disclosure.

### 7. Business Rules
- `BR-012`: Staff outside the owning department are strictly blocked from viewing Internal Notes.
- `BR-013`: Internal Notes are never visible to Verified Members, Unverified Members, or Guests under any circumstance.

### 8. Data Fields and Information Requirements
- Note Author, Author Department, Timestamp, Note Text, Associated Conversation Reference Number.

### 9. Notifications
- Optional mention/alert to the assigned staff member or Department Head when an Internal Note is added by a supervisor (configurable).

### 10. Error and Exception Handling
- Attempting to save a blank Internal Note triggers an inline prompt.

### 11. Access Restrictions
- Strictly confined to owning department staff, owning Department Head, and authorized read-only Management/Compliance reviewers.

### 12. Reports and Outputs
- Internal Notes are excluded from member exports; accessible in authorized internal case audit reviews.

### 13. Acceptance Criteria
- Posting an Internal Note displays immediately to authorized department staff, triggers no member notification, and is completely absent from the member's view and from unauthorized departments.

---

## Module A6: Saved Replies

### 1. Module Identification
- **Module ID:** `A6`
- **Module Name:** Saved Replies
- **Category:** Communication and Member Support
- **Scope Status:** Included (Immediate Scope)

### 2. Description and Objectives
Provides a curated library of approved, reusable response templates, both cooperative-wide and department-specific, so staff can answer recurring member inquiries quickly, politely, and accurately in line with QPSTEMPC messaging standards.

### 3. User Roles
- **Regular Employee / Department Staff:** Searches, previews, inserts, and customizes approved Saved Replies (cooperative-wide + own department) into member replies before sending.
- **Department Head:** Creates, edits, categorizes, and archives Saved Replies for their own department.
- **Authorized Administrators / Management:** Creates, edits, and retires cooperative-wide Saved Replies (and manages department libraries when authorized).

### 4. Functional Requirements
- **MSG-FR-025:** The system shall support two Saved Reply scopes: **Cooperative-Wide** (usable by all departments) and **Department-Specific** (usable only by staff within that department).
- **MSG-FR-026:** The system shall allow staff to search Saved Replies by title, keyword, or category directly from the reply composer and insert the text into the draft reply for review/personalization prior to sending.
- **MSG-FR-027:** The system shall support safe dynamic placeholders (such as member name or conversation reference number) that automatically populate when inserted into a reply.
- **MSG-FR-028:** The system shall allow Department Heads and authorized administrators to create, edit, deactivate, or retire Saved Replies without altering previously sent messages.

### 5. Detailed Workflows
1. **Managing Templates:** Department Head opens Saved Replies Library. Creates new template (Title, Category, Body, Scope = Own Department). Saves. Immediately available to department staff.
2. **Using Templates:** Staff clicks **Saved Replies** in reply composer. Searches *"verification requirements"*. Previews text. Clicks **Insert**. Personalizes details if needed. Clicks **Send Reply**.

### 6. Screen and Interface Descriptions
- **Quick Picker Popover (Inside Composer):** Search bar, scope filter (*All Available / Cooperative-Wide / My Department*), template list with preview snippet, and **Insert** button.
- **Saved Replies Management Screen:** Filterable table of templates showing Title, Scope/Department, Category, Last Updated By/Date, Status, and Create/Edit/Archive controls.

### 7. Business Rules
- `BR-014`: Inserting a Saved Reply must never auto-send without staff review and explicit Send confirmation.
- `BR-015`: Department Heads may manage only their own department's Saved Replies; regular frontline staff have read/use access only.

### 8. Data Fields and Information Requirements
- Reply Title, Scope (Cooperative-Wide / Department), Owning Department, Category/Tag, Template Body, Placeholder Tokens, Active Status, Created/Updated By & Timestamp.

### 9. Notifications
- None required for routine use; creation/changes logged in Audit Trail.

### 10. Error and Exception Handling
- If a placeholder field (such as Member ID for a guest inquiry) is empty, the system leaves a visible prompt or omits properly rather than sending broken placeholder text.

### 11. Access Restrictions
- Department-specific Saved Replies are visible only to staff in that department and authorized administrators/management.

### 12. Reports and Outputs
- Optional usage count per Saved Reply to help Department Heads identify common inquiries and refine FAQs.

### 13. Acceptance Criteria
- Department Head creates a department Saved Reply; staff in that department can search and insert it; staff in another department cannot see it; cooperative-wide replies appear for all departments.

---

## Module A7: Conversation Labels

### 1. Module Identification
- **Module ID:** `A7`
- **Module Name:** Conversation Labels
- **Category:** Communication and Member Support
- **Scope Status:** Included (Immediate Scope)

### 2. Description and Objectives
Allows staff to tag conversations with standardized, staff-only labels (such as *Urgent Follow-Up*, *Incomplete Docs*, *VIP / Senior Member*, *Policy Clarification*, *Reopened*) for rapid queue filtering and trend visibility without altering the primary inquiry category.

### 3. User Roles
- **Regular Employee / Department Staff:** Applies and removes existing active labels on conversations assigned to them (or within their department).
- **Department Head:** Creates, edits, and retires department-specific labels; applies/removes labels on department conversations.
- **Authorized Administrators:** Creates, edits, and retires cooperative-wide labels and administers label governance.

### 4. Functional Requirements
- **MSG-FR-029:** The system shall allow assigned staff to attach one or more active Conversation Labels to a conversation and remove labels as the case evolves.
- **MSG-FR-030:** The system shall restrict creating, renaming, changing colors/metadata, and retiring labels exclusively to authorized administrators and Department Heads.
- **MSG-FR-031:** The system shall allow inbox filtering and operational reporting by Conversation Label.
- **MSG-FR-032:** Retiring a label shall prevent new assignments while preserving the label on historical conversations for accurate records.

### 5. Detailed Workflows
1. **Label Administration:** Department Head or Administrator creates label (Name, Scope, Description, Active status). Saves.
2. **Label Application:** Assigned staff clicks **Labels** in conversation header. Selects one or more existing labels. Labels appear immediately on the staff inbox row and thread detail.

### 6. Screen and Interface Descriptions
- **Label Picker (Thread Header):** Searchable multi-select dropdown of active labels available to the department.
- **Label Management View:** List of cooperative-wide and department labels with status toggle, usage count, and Create/Edit/Retire controls.

### 7. Business Rules
- `BR-016`: Conversation Labels are strictly internal and must never be visible to members or guests.
- `BR-017`: Regular staff cannot create arbitrary free-text labels; they may only select from approved active labels.

### 8. Data Fields and Information Requirements
- Label Name, Scope (Cooperative-Wide / Department), Owning Department, Description, Active/Retired Status, Created/Modified By & Timestamp.

### 9. Notifications
- None required; label governance changes logged in Audit Trail.

### 10. Error and Exception Handling
- Duplicate label names within the same scope are rejected with a clear validation message.

### 11. Access Restrictions
- Label creation/editing/retiring restricted to Department Heads (for their department) and authorized Administrators.

### 12. Reports and Outputs
- Label filters available within Inquiry Volume and Backlog views.

### 13. Acceptance Criteria
- Regular staff can apply and remove approved labels but cannot create or edit label definitions; Department Heads and Administrators can create and retire labels; members never see labels.

---

## Module A8: Attachments and File Sharing

### 1. Module Identification
- **Module ID:** `A8`
- **Module Name:** Attachments and File Sharing
- **Category:** Communication and Member Support
- **Scope Status:** Included (Immediate Scope)

### 2. Description and Objectives
Enables Kamay-ari and QPSTEMPC staff to securely exchange supporting files, such as identification documents, forms, screenshots, or official cooperative reference sheets, directly within a conversation while enforcing file format, size, and access restrictions.

### 3. User Roles
- **Verified Member, Unverified Member, Guest (where permitted):** Uploads approved file formats with inquiries/replies and downloads attachments shared with them in their own conversation.
- **Assigned Department Staff & Department Head:** Uploads approved files in staff replies and previews/downloads attachments belonging to their department's conversations.
- **Authorized Management / Compliance:** Read-only access subject to confidentiality restrictions; all sensitive file downloads audited.

### 4. Functional Requirements
- **MSG-FR-033:** The system shall support uploading and downloading approved document and image formats, including `JPG`, `JPEG`, `PNG`, `PDF`, `DOC`, `DOCX`, `XLS`, `XLSX`, and other management-approved file types.
- **MSG-FR-034:** The system shall enforce a configurable maximum file size per attachment and per message (exact numeric limits and additional security restrictions **TBD by management**).
- **MSG-FR-035:** The system shall validate file integrity and block disallowed or potentially hazardous file types (such as executable scripts or unapproved archives) before storing or exposing files.
- **MSG-FR-036:** The system shall allow safe in-browser preview for common images and PDFs where appropriate, alongside secure download for all permitted file types.
- **MSG-FR-037:** The system shall record every download or view of sensitive member attachments in the Audit Trail (`F6`).

### 5. Detailed Workflows
1. User clicks **Attach File** in inquiry or reply composer. Selects file(s). System checks allowed format and configured size limit. Displays staged file name and size with remove option. User sends message. File is securely linked to that conversation message only.
2. Authorized recipient opens conversation. Clicks attachment to preview or download. System verifies user has permission to access that specific conversation. Serves file and logs access event.

### 6. Screen and Interface Descriptions
- **Attachment Dropzone / Picker:** Displays permitted formats and configured maximum file size clearly beneath the button, plus upload progress indicator and remove button before sending.
- **Attachment Card (Inside Thread):** Shows original filename, file type icon, file size, uploader, timestamp, and Preview/Download button.

### 7. Business Rules
- `BR-018`: Approved formats include `JPG`, `JPEG`, `PNG`, `PDF`, `DOC`, `DOCX`, `XLS`, `XLSX`, and additional formats approved by management.
- `BR-019`: Maximum file size, maximum files per message, and malware/quarantine handling rules are configurable and **TBD by management**.
- `BR-020`: Attachments must never be publicly accessible via guessable or unauthenticated direct links.

### 8. Data Fields and Information Requirements
- Original File Name, File Type/Category, File Size, Uploader Role/Identity, Upload Timestamp, Associated Conversation & Message Reference, Security/Verification Status.

### 9. Notifications
- Included within standard new-message notifications (indicating attachment count).

### 10. Error and Exception Handling
- Disallowed file format: rejected immediately with list of accepted formats.
- Oversized file: rejected with clear statement of the configured maximum limit.
- Failed/corrupted upload: displays clear retry message without losing message text.

### 11. Access Restrictions
- Strictly tied to conversation ownership and department isolation: only the owning member/guest (for their own thread) and authorized personnel with access to that conversation may open or download its attachments.

### 12. Reports and Outputs
- Sensitive attachment access records appear in Audit Trails (`F6`).

### 13. Acceptance Criteria
- Approved formats upload and download properly for authorized participants; disallowed formats and oversized files are rejected; unauthorized staff from other departments cannot access an attachment even with a direct link.

---

## Module A9: Conversation History

### 1. Module Identification
- **Module ID:** `A9`
- **Module Name:** Conversation History
- **Category:** Communication and Member Support
- **Scope Status:** Included (Immediate Scope)

### 2. Description and Objectives
Preserves a complete, chronological, and searchable record of every member inquiry, including status changes, replies, attachments, referrals, and outcomes, so Kamay-ari have continuity across visits and QPSTEMPC maintains dependable institutional records.

### 3. User Roles
- **Member (Verified / Unverified):** Views complete history of their own past and active conversations.
- **Department Staff & Department Head:** Views history of conversations belonging to their department and historical inquiry summaries for a member within their authorized access scope.
- **Authorized Management / Compliance:** Read-only access to archived history for oversight, dispute resolution, and compliance review.

### 4. Functional Requirements
- **MSG-FR-038:** The system shall support the confirmed conversation status lifecycle: `New` -> `Assigned` -> `In Progress` -> `Waiting on Member` -> `Resolved` -> `Closed`.
- **MSG-FR-039:** When a member posts a reply to a conversation in `Resolved` status, the system shall automatically reopen the existing conversation and notify the assigned staff member (or department queue if the previous assignee is inactive).
- **MSG-FR-040:** When a member attempts to reply to a conversation in `Closed` status, the system shall enforce the configured cooperative rule (either prompting creation of a new linked inquiry or reopening within a defined grace window; **final behavior TBD by management**).
- **MSG-FR-041:** The system shall permanently preserve conversation messages, timestamps, attachments, and status transitions (subject to approved cooperative data retention schedules; TBD).
- **MSG-FR-042:** The system shall allow authorized staff and members to search historical conversations by reference number, keyword, category, status, and date range.

### 5. Detailed Workflows
1. **Standard Progression:** `New` (routed) -> `Assigned` (claimed/assigned) -> `In Progress` (staff working) <-> `Waiting on Member` (awaiting member clarification/document) -> `Resolved` (staff confirms answer provided; member satisfaction prompt triggered per `D5`) -> `Closed` (auto-closed after configured inactivity period or manually closed by authorized staff; exact auto-close window TBD).
2. **Reopen on Resolved:** Member replies to a `Resolved` conversation. Status transitions back to `In Progress` (or `Assigned`). System logs reopen event. Notifies assignee/department.

### 6. Screen and Interface Descriptions
- **Timeline View:** Displays clear status-change markers (e.g., *"Marked Resolved on [Date/Time]"*, *"Reopened by Member on [Date/Time]"*) inline alongside messages.
- **Archive & History Search:** Filter controls for Date Range, Status (`Resolved`, `Closed`, `All`), Category, and Reference Number.

### 7. Business Rules
- `BR-021`: Conversation history cannot be altered or permanently deleted by regular staff or members.
- `BR-022`: Replying to a `Resolved` conversation automatically reopens that same conversation.
- `BR-023`: Handling of replies to `Closed` conversations (auto-create linked follow-up inquiry vs. time-limited reopen) and auto-close duration after `Resolved` are **TBD by management**.

### 8. Data Fields and Information Requirements
- Conversation Status, Status Change History (Old Status, New Status, Actor, Timestamp), Reopen Count, Resolved Timestamp, Closed Timestamp, Complete Message & Attachment Archive.

### 9. Notifications
- Notifies assigned staff (and Department Head if reassigned/escalated) whenever a `Resolved` conversation is reopened by a member.

### 10. Error and Exception Handling
- If the original assignee has been deactivated when a member reopens a `Resolved` thread, the system automatically returns the thread to the owning department's Unassigned Queue and notifies the Department Head.

### 11. Access Restrictions
- Historical records enforce the exact same department isolation and member ownership rules as active conversations.

### 12. Reports and Outputs
- Feeds Inquiry Volume, Resolution Time, Reopen Rate, and Audit Review outputs.

### 13. Acceptance Criteria
- Every status transition is recorded accurately; replying to a `Resolved` thread reopens it and alerts the handling department; deactivated-assignee reopens safely fall back to the department queue.

---

## Module A10: SLA and Response Monitoring

### 1. Module Identification
- **Module ID:** `A10`
- **Module Name:** SLA and Response Monitoring
- **Category:** Communication and Member Support
- **Scope Status:** Included (Immediate Scope)

### 2. Description and Objectives
Tracks response and resolution timeliness against cooperative service targets so no Kamay-ari inquiry goes unanswered, giving staff early warnings before deadlines lapse and providing Department Heads and Management transparent visibility into service standards.

### 3. User Roles
- **System Administrator (with Management approval):** Configures SLA policies per department and priority level (including business hours/holiday calendars if enabled; TBD).
- **Department Staff:** Sees SLA countdown/warning indicators on assigned and queue conversations.
- **Department Head:** Monitors department SLA compliance, receives at-risk warnings and breach alerts, and intervenes on overdue threads.
- **Authorized Management / Executive:** Views cross-department SLA performance dashboards and breach reports.

### 4. Functional Requirements
- **MSG-FR-043:** The system shall allow configuring separate **First Response** and **Resolution** SLA targets by **Department** and **Priority Level** (actual target hours/days **TBD by management**).
- **MSG-FR-044:** The system shall automatically compute SLA due timestamps when a conversation is created, pause the resolution SLA clock while status is `Waiting on Member` (configurable; **pause rules TBD by management**), and resume when the member replies.
- **MSG-FR-045:** The system shall display clear SLA status indicators (`On Track`, `Approaching Due / Warning`, `Overdue / Breached`) inside the Staff Shared Inbox.
- **MSG-FR-046:** The system shall automatically issue **SLA Warning** alerts before a target lapses and **SLA Breach** alerts when a target is exceeded, notifying both the assigned staff member and the owning Department Head.

### 5. Detailed Workflows
1. Conversation enters department queue. System applies that department + priority's configured First Response and Resolution targets.
2. Staff posts first substantive reply. First Response SLA is recorded as `Met` (or `Breached`).
3. If conversation approaches warning threshold (e.g., configured percentage of time elapsed) without reply or resolution, the system flags `Warning` and alerts assigned staff + Department Head.
4. If the target passes without resolution, the system flags `Breached`, triggers Escalation alert (`A11`), and logs breach for SLA reporting.

### 6. Screen and Interface Descriptions
- **Inbox SLA Indicators:** Clear color-and-text status indicators showing remaining time or overdue duration (never relying on color alone).
- **SLA Configuration Screen (System Administration):** Editable matrix of Department × Priority × First Response Target × Resolution Target × Warning Threshold.

### 7. Business Rules
- `BR-024`: All SLA target figures, business-hour/holiday calculation rules, and warning percentages are configurable and **TBD by management**.
- `BR-025`: Staff cannot manually reset or erase an SLA breach record; SLA timestamps are system-computed for integrity.

### 8. Data Fields and Information Requirements
- Priority Level, First Response Target, Resolution Target, First Response Timestamp, SLA Paused Duration, Warning Triggered Timestamp, Breach Flag & Breach Timestamp, Net Elapsed Handling Time.

### 9. Notifications
- SLA Warning: Assigned Staff + Owning Department Head.
- SLA Breach: Assigned Staff + Owning Department Head (and visible to Management oversight).

### 10. Error and Exception Handling
- If a conversation is referred to another department (`A11`), SLA tracking behavior (continuing original clock vs. resetting receiving department's first-response clock) must follow a consistent configurable policy (**final rule TBD by management**).

### 11. Access Restrictions
- SLA metrics and breach flags are strictly staff-facing and never exposed to members or guests.

### 12. Reports and Outputs
- Feeds SLA Response & Resolution Performance Report (`RPT-FR-002`) and Escalations & SLA Breaches Report (`RPT-FR-003`).

### 13. Acceptance Criteria
- Changing a department's SLA target applies to new conversations without corrupting historical records; approaching deadlines trigger warning notifications to staff and Department Head; overdue items accurately register in breach reports.

---

## Module A11: Escalation and Referral

### 1. Module Identification
- **Module ID:** `A11`
- **Module Name:** Escalation and Referral
- **Category:** Communication and Member Support
- **Scope Status:** Included (Immediate Scope)

### 2. Description and Objectives
Distinguishes clearly between **Escalation** (raising urgency and supervisory/management oversight within or above a department when an issue is complex, sensitive, or overdue) and **Department Referral** (formally transferring operational ownership to another QPSTEMPC department with mandatory acceptance and full history preservation).

### 3. User Roles
- **Department Staff:** May escalate a complex/urgent conversation to their Department Head and initiate a formal Department Referral to another eligible department.
- **Department Head:** Reviews escalations within their department, may escalate further to Management, and **acknowledges/accepts** (or declines with reason) incoming referrals routed to their department.
- **Authorized Management / Executive:** Maintains oversight visibility over all escalated cases across departments.

### 4. Functional Requirements
- **MSG-FR-047:** The system shall support both **automatic SLA-triggered escalations** and **manual staff/supervisor escalations** with an escalation level, reason, and timestamp.
- **MSG-FR-048:** Escalated cases shall notify the assigned staff member and Department Head immediately and surface in Management's escalated cases oversight view.
- **MSG-FR-049:** The system shall allow authorized staff to initiate a **Department Referral** selecting a target department (from the 12 departments) and entering a referral summary/context.
- **MSG-FR-050:** A Department Referral shall place the conversation into a **Pending Referral Acceptance** state until the receiving department explicitly **acknowledges/accepts** the referral (or returns/declines it with a mandatory reason).
- **MSG-FR-051:** Upon acceptance by the receiving department, operational ownership shall transfer completely to the receiving department while preserving the complete conversation history, attachments, and referral trail; visibility for the sending department shall then follow strict department isolation rules.

### 5. Detailed Workflows
1. **Escalation Flow:** Staff/system flags escalation (e.g., SLA breach or member dispute). Selects escalation reason. Conversation flagged `Escalated`. Alerts assigned staff & Department Head. Appears in Management Escalation Oversight view. Department Head/Management monitors until resolved and de-escalated.
2. **Department Referral Flow:** Loans Officer determines an inquiry is actually a payment posting concern belonging to Accounting. Clicks **Refer to Another Department**. Selects **Accounting** and adds context. Referral status becomes `Pending Acceptance`. Accounting Department Head (or authorized Accounting staff) receives alert. Reviews summary. Clicks **Accept Referral**. Ownership transfers properly to Accounting's queue (complete history preserved; original Loans staff lose ongoing access per department isolation).
3. **Declined Referral Exception:** Receiving department determines the case does not belong to them. Clicks **Return / Decline Referral** with a mandatory explanation. Ownership returns properly to the sending department with notification.

### 6. Screen and Interface Descriptions
- **Referral Modal:** Target department selector (12 departments), referral reason/notes field, and clear warning that ownership transfers upon acceptance.
- **Pending Referrals Queue Tab:** Dedicated inbox view highlighting incoming referrals awaiting acknowledgment with **Accept Referral** and **Return to Sender** actions.
- **Escalations Oversight View:** Filterable list of all active escalations showing department, escalation trigger (SLA vs. Manual), age, assignee, and status.

### 7. Business Rules
- `BR-026`: Every Department Referral requires explicit acknowledgment/acceptance by the receiving department before operational ownership transfers.
- `BR-027`: Accepted referrals preserve the complete prior conversation history, attachments, and referral audit records.
- `BR-028`: Returning/declining a referral requires a documented reason.
- `BR-029`: Authorized Management has oversight of all escalated cases across departments.

### 8. Data Fields and Information Requirements
- Escalation Flag, Escalation Trigger (Automatic SLA / Manual), Escalation Reason, Escalated By & Timestamp, Referral ID, Sending Department, Receiving Department, Referral Notes, Referral Status (`Pending Acceptance`, `Accepted`, `Returned`), Accepted/Returned By & Timestamp, Return Reason.

### 9. Notifications
- Escalation: Assigned Staff, Department Head, and Management oversight queue.
- Incoming Referral: Receiving Department Head / authorized intake staff.
- Accepted or Returned Referral: Sending staff member / sending Department Head.

### 10. Error and Exception Handling
- Unacknowledged referrals exceeding a configurable reminder window notify the receiving Department Head (exact reminder threshold TBD by management).
- Referring a conversation to the same department that already owns it is blocked (staff are directed to use internal Reassignment `A4` instead).

### 11. Access Restrictions
- Once a referral is accepted, staff in the sending department are blocked from continuing to view or reply to the thread, preserving strict department isolation (only a non-sensitive summary audit line that the ticket was referred out may remain visible in transfer logs; final visibility rule TBD by management).

### 12. Reports and Outputs
- Feeds Escalations and SLA Breaches Report (`RPT-FR-003`) and Referral Volume / Turnaround tracking.

### 13. Acceptance Criteria
- A referral stays in `Pending Acceptance` until acknowledged by the receiving department; accepting transfers full history and enforces department isolation against the sender; declining returns ownership properly with a logged reason.

---

## Module A12: Member Profiles and Communication Records

### 1. Module Identification
- **Module ID:** `A12`
- **Module Name:** Member Profiles and Communication Records
- **Category:** Communication and Member Support
- **Scope Status:** Included (Immediate Scope)

### 2. Description and Objectives
Gives handling staff a clear, structured side-by-side summary of the Kamay-ari (or Guest) they are assisting, showing identity, affiliation, verification status, and authorized communication history, while enforcing role-based masking on sensitive personal fields.

### 3. User Roles
- **Department Staff & Department Head:** Views member profile details alongside conversations routed to their department, with sensitive fields masked/restricted according to role.
- **Membership Department Staff:** Views necessary verification details when conducting Membership Verification (`B3`) or reviewing profile update requests (`B6`).
- **Authorized Management / Compliance:** Read-only access according to confidentiality rules.

### 4. Functional Requirements
- **MSG-FR-052:** Alongside every conversation, the system shall display a Member Profile panel containing: Full Name, Member ID / Number (if known), Branch / Satellite Office, School / Agency, Contact Details (email and mobile), Verification Status (`Verified`, `Unverified`, or `Guest`), and Past Conversations summary.
- **MSG-FR-053:** The system shall enforce role-based field masking or hiding for sensitive member details (such as full date of birth, full residential address, or full contact numbers for roles that do not require them; exact field-by-role masking matrix **TBD by management**).
- **MSG-FR-054:** The Past Conversations list within the member record shall strictly respect department isolation (showing staff full threads only for conversations their department is authorized to view, without exposing confidential threads from other departments).
- **MSG-FR-055:** The system shall clearly distinguish between Verified Kamay-ari, Unverified portal users, and Guest submitters so staff never share account-sensitive guidance with an unverified requester.

### 5. Detailed Workflows
1. Staff opens a conversation. Member Profile side panel loads automatically showing identity, affiliation, verification badge, and authorized prior communication count.
2. Staff clicks an authorized past conversation link to check prior context before replying.
3. If the requester is `Unverified` or `Guest` and asks for account-specific information, staff sees a clear visual warning prompting verification before disclosing member-specific details.

### 6. Screen and Interface Descriptions
- **Right-Hand Context Panel (Inside Staff Inbox):** Clear profile header with verification status badge, grouped contact & affiliation details (with masked indicators where restricted), and a compact list of authorized past conversations.

### 7. Business Rules
- `BR-030`: Sensitive member fields must be masked or hidden according to role permissions in compliance with RA 10173 data minimization.
- `BR-031`: Viewing a member's Communication Records must never bypass department isolation on conversations belonging to other departments.

### 8. Data Fields and Information Requirements
- Full Name, Member ID/Number, Verification Status & Verified Date, Branch/Satellite Office, School/Agency, Email Address, Mobile Number, Date of Birth (masked by role), Residential Address (masked by role), Authorized Past Conversations List.

### 9. Notifications
- Visual warning indicator when a member has a pending verification request or pending verified-field profile update.

### 10. Error and Exception Handling
- Guest submitters without a registered portal account display a concise "Guest Contact Record" view showing only details provided in their inquiry plus prior guest inquiries matched safely if authorized (exact guest matching rule TBD).

### 11. Access Restrictions
- Frontline staff cannot edit official verified member details from the inbox panel; profile updates follow `B6` and verification follows `B3`.

### 12. Reports and Outputs
- Supports member communication lookup and verification audit checks.

### 13. Acceptance Criteria
- Staff sees all required profile fields alongside an open conversation; sensitive fields are masked for restricted roles; past conversations from unrelated departments are never exposed.

---

## Module A13: Notifications

### 1. Module Identification
- **Module ID:** `A13`
- **Module Name:** Notifications
- **Category:** Communication and Member Support
- **Scope Status:** Included (Immediate Scope: In-App; Email Recommended; SMS Future Enhancement)

### 2. Description and Objectives
Keeps Kamay-ari and QPSTEMPC personnel promptly informed of new messages, assignments, referrals, escalations, SLA alerts, verification decisions, and important announcements, without exposing confidential message content over insecure channels.

### 3. User Roles
- **All Authenticated Members (Verified / Unverified):** Receive member-relevant notifications and manage their personal notification preferences.
- **All Authenticated Internal Staff (Staff, Department Heads, Management, Compliance, SysAdmin):** Receive role-relevant operational notifications and manage personal preference options within policy limits (mandatory security/escalation alerts cannot be muted).

### 4. Functional Requirements
- **MSG-FR-056:** The system shall provide **In-App Notifications** (immediate mandatory scope) with an unread badge count, chronological notification drawer/center, direct link to the triggering record, and mark-as-read / mark-all-as-read actions.
- **MSG-FR-057:** The system shall support **Email Notifications** (recommended additional channel) for key events such as new staff replies to members, account verification outcomes, conversation assignments, referrals, and SLA escalations.
- **MSG-FR-058:** **SMS Notifications** shall be documented strictly as a **Future Enhancement** subject to cost evaluation and formal management approval (not required in immediate delivery).
- **MSG-FR-059:** Email notifications shall avoid transmitting sensitive personal data, full attachment contents, or confidential inquiry bodies, providing only a brief neutral summary and a secure link to sign in and view the update.
- **MSG-FR-060:** Users shall be able to adjust optional notification preferences (for example, toggling non-critical email alerts), while mandatory security, account verification, and SLA escalation alerts remain always active.

### 5. Detailed Workflows
1. Triggering event occurs (e.g., staff replies to member; conversation assigned to Loans Officer; SLA warning fired).
2. System resolves recipient(s) by role and checks notification preferences.
3. System creates In-App notification immediately and dispatches Email notification (when enabled and permitted).
4. Recipient clicks notification. Navigated directly to the relevant conversation, verification item, or announcement, and notification marks as read.

### 6. Screen and Interface Descriptions
- **Notification Bell & Dropdown Drawer:** Unread counter badge, filter (*All / Unread*), icon-coded event rows with timestamp, **Mark All Read**, and **View All Notifications** link.
- **Notification Preferences Section (Inside Member/User Profile):** Simple toggle controls per notification category and channel.

### 7. Business Rules
- `BR-032`: Immediate scope requires In-App notifications; Email notifications are recommended; SMS is deferred for future development subject to cost and management approval.
- `BR-033`: External email notifications must never expose Internal Notes, masked sensitive data, or full member document contents.

### 8. Data Fields and Information Requirements
- Notification ID, Recipient User/Member, Event Type, Brief Title & Neutral Summary, Target Record Reference, Channel (`In-App`, `Email`), Read Status & Timestamp, Delivery Status.

### 9. Notifications
- Self-governing module serving Modules `A1`–`A12`, `B2`–`B7`, `C3`, `C8`, `D4`, `D5`, and `F8`.

### 10. Error and Exception Handling
- If an external email dispatch fails temporarily, the In-App notification still succeeds immediately, and the failed email delivery is logged for operational monitoring without interrupting the user's primary action.

### 11. Access Restrictions
- Users can only view and manage their own notifications; clicking a notification still enforces full live authorization checks (for example, if a conversation was referred out after the alert was created, access is properly denied).

### 12. Reports and Outputs
- Notification delivery error counts surfaced in Activity Monitoring (`F7`).

### 13. Acceptance Criteria
- All triggering events generate timely In-App notifications with working deep links; optional email notifications omit confidential details; SMS is not active in immediate scope.

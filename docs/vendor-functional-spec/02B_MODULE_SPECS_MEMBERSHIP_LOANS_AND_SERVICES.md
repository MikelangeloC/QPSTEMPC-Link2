# Document 2 (Part B): Module Specifications (Membership, Loan Services, Announcements & Feedback)

- **Project:** QPSTEMPC LINK (Member Communication and Support System)
- **Prepared for:** Quezon Public School Teachers and Employees Multi-Purpose Cooperative (QPSTEMPC)
- **Section:** Document 2 of 10 (Part B: Modules B2, B3, B6, B7, C1, C2, C3, C8, D4, D5 + Future Development Reference)  

---

## Module B2: Member Account Creation

### 1. Module Identification
- **Module ID:** `B2`
- **Module Name:** Member Account Creation
- **Category:** Membership Services
- **Scope Status:** Included (Immediate Scope)

### 2. Description and Objectives
Allows existing Kamay-ari (and individuals seeking portal access) to create a personal QPSTEMPC LINK portal account so they can communicate securely with the cooperative, track inquiries, submit verification requests, and access member services once verified.

### 3. User Roles
- **Guest / Prospective Registrant:** Completes the online account registration form and account activation verification.
- **Membership Department Staff:** Reviews newly created unverified accounts when submitted for Membership Verification (`B3`).

### 4. Functional Requirements
- **MEM-FR-001:** The system shall provide a self-service Member Account Creation form collecting: Full Name, Email Address, Mobile Number, Member ID (optional / if known), Date of Birth, Branch / Satellite Office (selected from controlled reference list), School / Agency, and Account Password *(final mandatory vs. optional field rules TBD by management)*.
- **MEM-FR-002:** The system shall enforce strong password creation rules (minimum length and character complexity; exact thresholds TBD by management) with password confirmation matching.
- **MEM-FR-003:** The system shall require explicit, affirmative acceptance of QPSTEMPC's current **Data Privacy Notice** and **Terms of Use** before account creation can proceed, recording the notice version and timestamp (`G5`).
- **MEM-FR-004:** The system shall require account verification (such as email confirmation link or one-time verification code) before activating the new portal account.
- **MEM-FR-005:** Upon activation, every newly created portal account shall start in **Unverified Member** status until manually verified by authorized Membership personnel (`B3`).
- **MEM-FR-006:** The system shall prevent duplicate accounts using the same registered email address (and flag potential duplicate Member ID claims for Membership review without exposing existing member records to the registrant).

### 5. Detailed Workflows
1. Visitor opens **Create Member Account**. Completes personal, contact, and affiliation fields. Sets password. Reads and checks mandatory Data Privacy Notice and Terms of Use consent boxes. Clicks **Register**.
2. System validates required fields, password strength, and uniqueness. Creates pending account. Sends account activation verification notice.
3. Registrant completes account confirmation. Account activates in `Unverified` state. User signs in and is prompted to proceed with Membership Verification (`B3`).

### 6. Screen and Interface Descriptions
- **Account Creation Form:** Clearly grouped sections (*Personal Information*, *Cooperative Affiliation*, *Account Security*, *Privacy & Terms Consent*), inline validation cues, password strength guide, and accessible links to full Data Privacy Notice and Terms of Use.
- **Account Activation Confirmation Screen:** Clear next-step guidance explaining how to confirm the account and what features are available while awaiting Membership Verification.

### 7. Business Rules
- `BR-034`: Account activation cannot bypass explicit acceptance of the Data Privacy Notice and Terms of Use.
- `BR-035`: Self-registration never grants automatic `Verified` Kamay-ari status; verification always requires authorized manual staff review (`B3`).
- `BR-036`: Final list of required vs. optional registration fields is **TBD by management**.

### 8. Data Fields and Information Requirements
- Full Name, Email Address, Mobile Number, Member ID (if known), Date of Birth, Branch / Satellite Office, School / Agency, Password (protected), Privacy Notice Version Accepted, Terms Version Accepted, Consent Timestamp, Account Activation Status, Verification Status (`Unverified` initial).

### 9. Notifications
- Account activation confirmation notice upon registration.
- Welcome notice upon activation reminding the user how to submit for Membership Verification.

### 10. Error and Exception Handling
- Duplicate email registration: displays a neutral message indicating an account cannot be created with that email and offering password recovery, without revealing private member details.
- Expired activation link/code: provides a clear "Resend Verification" option with rate limiting.

### 11. Access Restrictions
- Publicly accessible to unauthenticated visitors; authenticated staff accounts use separate internal login and provisioning (`F1`).

### 12. Reports and Outputs
- Feeds new account counts into Member Verification Queue and Activity Monitoring (`F7`).

### 13. Acceptance Criteria
- A registrant cannot register without accepting the Privacy Notice and Terms of Use; confirmed accounts start as `Unverified`; duplicate email registrations are safely blocked.

---

## Module B3: Membership Verification

### 1. Module Identification
- **Module ID:** `B3`
- **Module Name:** Membership Verification
- **Category:** Membership Services
- **Scope Status:** Included (Immediate Scope)

### 2. Description and Objectives
Confirms that a portal account belongs to a bona fide Kamay-ari of QPSTEMPC before granting access to member-specific portal information and inquiry categories. Because QPSTEMPC LINK operates as a standalone reference, verification is conducted manually by authorized cooperative personnel against official cooperative records.

### 3. User Roles
- **Cooperative Member (Unverified):** Submits or updates verification details, uploads optional/requested supporting identification or proof of membership, and monitors verification status.
- **Membership Department Staff:** Primary authority to review pending verification requests against official cooperative records, request additional documents, and approve or decline verification.
- **Authorized Satellite Office Personnel:** May assist with reviewing or processing verification requests when explicitly authorized by Management / Membership Department.
- **Department Head (Membership) & Authorized Management:** Monitors verification queue volume, turnaround times, and disputed verifications.

### 4. Functional Requirements
- **MEM-FR-007:** The system shall allow Unverified portal users to submit a Membership Verification request providing identifying cooperative details (such as Member ID, school/agency, branch/satellite office) and uploading supporting documents (such as a valid ID or proof of membership) when requested or necessary.
- **MEM-FR-008:** The system shall present a dedicated **Verification Review Queue** for authorized Membership Department staff (and authorized Satellite Office personnel) filterable by status (`Pending Review`, `Additional Info Requested`, `Verified`, `Declined`), submission date, and branch/satellite office.
- **MEM-FR-009:** Reviewers shall be able to **Approve Verification** (recording the verified Member ID and verification note), **Request Additional Supporting Documents** (with a clear message to the member), or **Decline Verification** (requiring a clear reason visible to the registrant).
- **MEM-FR-010:** Upon approval, the member's portal status shall immediately transition from `Unverified` to `Verified`, unlocking all member-specific features and inquiry categories.
- **MEM-FR-011:** Every verification action (submission, document request, approval, rejection, or revocation) shall be logged in the immutable Audit Trail (`F6`) with reviewer identity and timestamp.

### 5. Detailed Workflows
1. Unverified user signs in. Opens **Verify Membership**. Reviews pre-filled details, supplies Member ID (if known) and optional supporting ID/proof. Clicks **Submit for Verification**.
2. Request enters the Membership Verification Queue (`Pending Review`).
3. Membership Officer checks the registrant's details offline against official QPSTEMPC member records.
- **Approve Path:** Officer confirms valid standing. Enters/confirms official Member ID. Clicks **Approve**. Account upgrades to `Verified`. Member notified.
- **Clarification Path:** Information is incomplete or unclear. Officer clicks **Request Supporting Document / Clarification**. Member notified and allowed to upload ID/proof. Returns to `Pending Review`.
- **Decline Path:** Registrant cannot be matched as an active Kamay-ari. Officer selects/enters clear decline reason. Clicks **Decline**. Member notified with guidance on how to inquire about new membership (`B7`).

### 6. Screen and Interface Descriptions
- **Member Verification Status Banner & Form:** Clear status badge (`Unverified`, `Under Review`, `Action Needed`, `Verified`, `Declined`), checklist of requested documents, secure uploader, and resubmission controls.
- **Staff Verification Queue & Review Drawer:** Table of pending requests with date submitted, name, branch/satellite office, school/agency, and document indicator; opening a row displays submitted details, secure document preview, reviewer remarks, and Approve / Request Info / Decline controls.

### 7. Business Rules
- `BR-037`: Membership Department is the primary authority for membership verification approval or rejection; Satellite Office personnel may assist only when explicitly authorized.
- `BR-038`: Unverified accounts may access public content, submit verification requests, and make general inquiries; Verified accounts unlock member-specific services and inquiry categories *(exact feature restriction boundary TBD by management)*.
- `BR-039`: Declining a verification request or requesting additional documents requires a clear reviewer explanation.

### 8. Data Fields and Information Requirements
- Verification Request ID, Portal Account Reference, Submitted Member ID, Branch/Satellite Office, School/Agency, Uploaded Proof Documents (optional/as requested), Verification Status, Reviewer Name & Department, Decision Date/Time, Reviewer Remarks / Decline Reason.

### 9. Notifications
- Member notified upon submission confirmation, document/clarification request, approval, or decline.
- Membership Department queue notified of new or resubmitted verification requests.

### 10. Error and Exception Handling
- If a Member ID entered during approval is already bound to another Verified portal account, the system blocks duplicate binding and alerts the reviewer to investigate potential duplicate registration.

### 11. Access Restrictions
- Only authorized Membership Department personnel and explicitly authorized Satellite Office staff may open verification supporting documents or record verification decisions.
- Regular staff in other departments (such as Maintenance, Supplies, or Marketing) cannot access verification ID uploads.

### 12. Reports and Outputs
- Feeds Member Verification Queue and Turnaround Report (`RPT-FR-005`).

### 13. Acceptance Criteria
- Unverified member submits verification request; authorized Membership Officer approves after review; member status upgrades immediately to `Verified`; all verification decisions and document views appear in the Audit Trail.

---

## Module B6: Member Profile

### 1. Module Identification
- **Module ID:** `B6`
- **Module Name:** Member Profile
- **Category:** Membership Services
- **Scope Status:** Included (Immediate Scope)

### 2. Description and Objectives
Gives Kamay-ari a self-service screen to maintain their personal contact details, security credentials, and communication preferences, while protecting verified cooperative identity records through mandatory staff verification and full audit logging.

### 3. User Roles
- **Cooperative Member (Verified & Unverified):** Views own profile, updates self-editable fields, submits change requests for verified fields, changes password, and updates notification preferences.
- **Membership Department Staff:** Reviews and approves/declines member requests to amend verified identity fields.

### 4. Functional Requirements
- **MEM-FR-012:** The system shall allow members to update their **Mobile Number**, **Email Address**, **Residential Address**, **Account Password**, and **Notification Preferences** directly from their Member Profile.
- **MEM-FR-013:** Changing an email address or password shall require identity confirmation (current password entry and, for email changes, confirmation via the new email address; MFA prompt if enabled).
- **MEM-FR-014:** For **Verified** members, official verified fields, including **Full Legal Name**, **Member ID**, **Membership Verification Status**, and official cooperative affiliation records, shall be displayed as read-only and may only be changed by submitting a **Verified Field Update Request** (with optional supporting document) subject to Membership Department staff verification and approval.
- **MEM-FR-015:** The system shall record **every profile modification** (self-service updates and staff-approved verified field changes, showing old value, new value, actor, and timestamp) in the immutable Audit Trail (`F6`).

### 5. Detailed Workflows
1. **Self-Service Contact Update:** Member opens Member Profile. Edits Mobile Number or Residential Address. Clicks **Save Changes**. System validates format. Saves immediately. Logs before/after change in Audit Trail. Shows confirmation banner.
2. **Verified Field Update Request:** Verified member needs a legal name correction (e.g., change of civil status). Clicks **Request Update to Verified Information**. Specifies requested change and attaches supporting proof (e.g., marriage certificate / valid ID). Request routes to Membership Department for review. Membership Officer verifies against official records and clicks **Approve** or **Decline**. If approved, profile updates and both decision and change are audited.

### 6. Screen and Interface Descriptions
- **Member Profile Screen:** Tabbed or clearly sectioned layout: *Personal & Contact Details*, *Verified Cooperative Information (Read-Only + Request Update button)*, *Password & Security (including MFA settings if enabled)*, *Notification Preferences*, and *Privacy Consent History*.

### 7. Business Rules
- `BR-040`: Members may directly edit mobile number, email address, residential address, password, and notification preferences.
- `BR-041`: Changes to verified legal name, Member ID, membership status, and official records always require Membership Department verification and approval.
- `BR-042`: Every profile change must be captured in the immutable Audit Trail.

### 8. Data Fields and Information Requirements
- Full Legal Name (locked when verified), Member ID (locked when verified), Verification Status (staff-controlled), Branch/Satellite Office, School/Agency, Mobile Number, Email Address, Residential Address, Notification Preference Flags, Pending Update Request Details & Supporting Attachment.

### 9. Notifications
- Security notification sent to the member whenever their email address or password is changed.
- Notification sent to the member when a Verified Field Update Request is approved or declined.

### 10. Error and Exception Handling
- Invalid mobile or email format, or an incorrect current password, shows an inline validation error without clearing valid fields.
- A duplicate email already registered to another account is rejected without exposing account details.

### 11. Access Restrictions
- Members can view and edit only their own profile; only authorized Membership staff may approve verified-field changes.

### 12. Reports and Outputs
- Profile update history available for Compliance and Audit Trail reviews (`F6`).

### 13. Acceptance Criteria
- Member updates contact fields directly and sees audit entry recorded; member cannot directly overwrite verified Full Name or Member ID without staff approval.

---

## Module B7: Membership Inquiries

### 1. Module Identification
- **Module ID:** `B7`
- **Module Name:** Membership Inquiries
- **Category:** Membership Services
- **Scope Status:** Included (Immediate Scope)

### 2. Description and Objectives
Provides structured inquiry categories tailored to cooperative membership concerns, covering both prospective members seeking joining requirements and existing Kamay-ari checking verification, records, or share capital/dividend questions, and routes them properly to the right department.

### 3. User Roles
- **Guest / Prospective Member:** Submits *New Membership Requirements* and *General Membership Inquiry* topics.
- **Unverified Member:** Submits *Account Verification Follow-up*, *General Membership Inquiry*, and *New Membership Requirements*.
- **Verified Kamay-ari:** Submits all 7 membership inquiry categories.
- **Membership Department Staff (Default) & Authorized Satellite Office / Marketing Staff:** Receives, processes, and resolves routed membership inquiries inside the Staff Shared Inbox (`A2`).

### 4. Functional Requirements
- **MEM-FR-016:** The system shall provide the following confirmed Membership Inquiry categories:
  1. New Membership Requirements
  2. Account Verification Follow-up
  3. Membership Record Update
  4. General Membership Inquiry
  5. Share Capital and Dividends Inquiry
  6. Membership Status
  7. Other Membership Concerns
- **MEM-FR-017:** The system shall route all Membership Inquiry categories by default to the **Membership Department**, while supporting configurable routing or authorized referral to **Satellite Office** or **Marketing** where appropriate (for example, promotional/new-member outreach to Marketing or local branch follow-ups to Satellite Office).
- **MEM-FR-018:** Categories involving personal cooperative balances or verified standing (such as *Share Capital and Dividends Inquiry*, *Membership Record Update*, and *Membership Status*) shall require a **Verified** account (or display a verification prompt to Unverified users/Guests).
- **MEM-FR-019:** Membership Inquiries shall inherit full Member Messaging Center (`A1`–`A13`) capabilities including attachments, Internal Notes, Saved Replies, SLA monitoring, and department referrals.

### 5. Detailed Workflows
1. Member or Guest selects **Membership Inquiries**. Chooses one of the 7 eligible categories. Enters inquiry message and optional supporting file. Submits. Automatically routed to Membership Department (or configured Satellite Office / Marketing rule). Handled through standard Shared Inbox workflow (`A2`–`A11`).

### 6. Screen and Interface Descriptions
- **Membership Inquiry Category Selector:** Displays plain-language descriptions beside each of the 7 categories (plus helpful links to relevant Help/FAQ articles `G1` before submission to reduce repetitive questions).

### 7. Business Rules
- `BR-043`: Default routing destination for all Membership Inquiries is the **Membership Department**, with authorized routing/referral to **Satellite Office** or **Marketing** as configured.
- `BR-044`: Account-sensitive membership inquiries (e.g., share capital/dividends) shall not be answered with specific member balances unless the requester is verified.

### 8. Data Fields and Information Requirements
- Membership Inquiry Category (from the 7 confirmed categories), Submitter Verification Status, Branch/Satellite Office, Message & Supporting Attachments, Assigned Department & Handler.

### 9. Notifications
- Standard conversation notifications (`A13`) to the Membership queue and the submitting member.

### 10. Error and Exception Handling
- If an Unverified user selects a Verified-only category (e.g., *Share Capital and Dividends Inquiry*), the interface explains why verification is needed and provides a direct link to complete Membership Verification (`B3`).

### 11. Access Restrictions
- Strictly governed by department isolation (`A2`) and role-based member field masking (`A12`).

### 12. Reports and Outputs
- Category-level breakdown inside the Inquiry Volume Report (`RPT-FR-001`).

### 13. Acceptance Criteria
- All 7 confirmed categories are available according to user verification level, route by default to Membership Department, and support referral to Satellite Office or Marketing when needed.

---

## Module C1: Loan Calculator

### 1. Module Identification
- **Module ID:** `C1`
- **Module Name:** Loan Calculator *(Public/Member Loan Estimator & Internal Staff Loan Calculator)*
- **Category:** Loan Services
- **Scope Status:** Included (Immediate Scope)

### 2. Description and Objectives
Provides two calculation tools backed by one configurable cooperative policy catalog:
1. **Public / Member Loan Estimator:** A straightforward, indicative planning tool allowing Kamay-ari and visitors to explore estimated monthly amortizations and repayment schedules before contacting the Loans Department.
2. **Internal Staff Loan Calculator:** A detailed operational assessment tool enabling authorized Loans personnel to evaluate full loan scenarios, including deductions, insurance, share capital retention/build-up, renewal offsets, and Net Take-Home Pay (NTHP) / DepEd APDS compliance checks, and produce printable assessment summaries.

### 3. User Roles
- **Guest / Unverified Member / Verified Kamay-ari:** Uses the **Public / Member Loan Estimator**; Verified members may save/attach an estimate when submitting a Loan Inquiry (`C8`).
- **Authorized Loans Department Personnel (and Credit Risk / Management as authorized):** Uses the **Internal Staff Loan Calculator** and generates printable/exportable assessment summaries.
- **Loans Department / Credit Risk / Management:** Governs product formulas and policy parameters under the confirmed multi-step approval process (`C2`).

### 4. Functional Requirements
- **LOAN-FR-001:** The system shall provide a **Public / Member Loan Estimator** that allows selecting an active published loan product, entering a desired loan amount and repayment term within configured product bounds, and viewing indicative monthly amortization, total interest, total repayment, and an indicative repayment schedule.
- **LOAN-FR-002:** Every Public / Member Loan Estimator screen, result panel, and shared estimate shall prominently display a mandatory **Non-Binding Disclaimer** clearly stating that figures are indicative estimates only and that final eligibility, deductions, approval, and net release remain subject to official Loans Department evaluation and QPSTEMPC policy.
- **LOAN-FR-003:** The system shall provide a separate **Internal Staff Loan Calculator** accessible only to authorized internal personnel, supporting full loan assessment computation factors:
  - Principal amount and repayment term
  - Configurable interest computation methods per product, including **straight-line / add-on** and **diminishing balance**
  - Full period-by-period **amortization schedule**
  - Interest and applicable service/filing fees
  - **MRI / credit life insurance**, where applicable
  - **Share capital retention / build-up**, where applicable
  - **Outstanding loan balance offsets** for loan renewal / reloan scenarios
  - **Net Take-Home Pay (NTHP)** and **DepEd APDS** compliance threshold checks, where applicable
- **LOAN-FR-004:** All interest rates, loan limits, repayment term ranges, fee schedules, MRI rules, share capital retention percentages, and NTHP/APDS thresholds shall be **fully configurable** by authorized governance roles, never hardcoded, with exact official policy values **TBD pending Board-approved QPSTEMPC Loan Policy**. *(Complete mathematical formulas for all six calculation methods, age-to-term caps, itemized proceeds deductions vs. separate Over-the-Counter charges, dual-scenario EIR transparency, isolated Public Estimator charge rules, and the 25-product **Reference Computation Baseline (Subject to Final Management & Board Validation)** are specified in **Document 2 Appendix: `02D_APPENDIX_LOAN_CALCULATOR_COMPUTATION_BASELINE.md`**.)*
- **LOAN-FR-005:** The Internal Staff Loan Calculator shall allow authorized Loans staff to save assessment snapshots for internal reference and generate a printable assessment summary (showing inputs, itemized deductions, estimated net release, amortization table, and NTHP check result).
- **LOAN-FR-006:** Verified Kamay-ari shall be able to carry over or attach a generated Public/Member Loan Estimator summary directly into a new Loan Inquiry (`C8`), subject to privacy and access controls.

### 5. Detailed Workflows
1. **Public / Member Loan Estimator Flow:** User opens Loan Estimator. Selects an active loan product. Enters desired principal and term. Clicks **Calculate Estimate**. System validates inputs against product min/max limits. Displays estimated monthly payment, repayment schedule, and prominent non-binding disclaimer. Verified member optionally clicks **Ask Loans Department About This Estimate** to attach it to a Loan Inquiry (`C8`).
2. **Internal Staff Loan Calculator Flow:** Loans Officer opens Internal Loan Calculator. Selects configured loan product. Enters borrower assessment details (gross amount, term, existing loan offset if renewal, monthly net pay for NTHP/APDS check, applicable insurance/share capital flags). System computes itemized deductions, estimated net proceeds, NTHP/APDS pass/warning indicator, and amortization schedule. Officer reviews and optionally saves or prints the assessment worksheet.

### 6. Screen and Interface Descriptions
- **Public / Member Loan Estimator Screen:** Two-column layout (Inputs on left, Indicative Summary & Schedule on right), clear non-binding notice banner above results, and call-to-action to view documentary requirements (`C2`) or submit a Loan Inquiry (`C8`).
- **Internal Staff Loan Calculator Screen:** Structured worksheet with Product Selector, Borrower & Pay Input Panel, Itemized Deductions & Net Proceeds Ledger, NTHP/APDS Compliance Indicator, Full Amortization Schedule tab, and Print / Save Assessment actions.

### 7. Business Rules
- `BR-045`: Exact interest rates, loan amounts, terms, fees, MRI formulas, share capital retention/build-up rules, and NTHP/APDS thresholds are **TBD by Management and Board-Approved QPSTEMPC Loan Policy** and must be fully configurable *(refer to Appendix `02D` for the Reference Computation Baseline subject to final Management & Board validation)*.
- `BR-046`: Public/Member estimator outputs must never be presented as loan approval, pre-approval, or guaranteed net release.
- `BR-047`: Internal Staff Loan Calculator outputs remain internal assessment aids governed by the computation methods, OTC separation, and policy rules in Appendix `02D`; official loan booking and disbursement occur outside this system.

### 8. Data Fields and Information Requirements
- Selected Loan Product, Interest Computation Method (`Straight-Line / Add-On`, `Diminishing Balance`, or other configured method), Principal Amount, Term (Months), Configured Interest Rate, Applicable Fees, MRI/Insurance Amount, Share Capital Retention/Build-Up, Existing Loan Balance Offset, Estimated Net Proceeds, Monthly Amortization, Amortization Schedule Rows, Monthly Net Pay & NTHP/APDS Check Outcome, Non-Binding Disclaimer Text.

### 9. Notifications
- Internal notification to Loans Department / Credit Risk / Management when a policy parameter change awaits review or approval (`C2`).

### 10. Error and Exception Handling
- Inputs outside the product minimum or maximum limit or term trigger an inline validation message stating the allowed range.
- An NTHP/APDS threshold shortfall inside the Internal Calculator displays a policy warning showing the exact shortfall amount so the Loans Officer can adjust the amount or term or advise the member.
- If no active loan products are configured yet, the screen displays a notice directing visitors to contact the Loans Department.

### 11. Access Restrictions
- Public/Member Estimator is open to Guests and Members (estimate attachment to inquiries limited to authenticated/verified members as configured).
- Internal Staff Loan Calculator is strictly restricted to authorized Loans Department staff, Credit Risk, and Authorized Management; unauthorized departments and external members are blocked.

### 12. Reports and Outputs
- Non-identifying calculator usage summaries (e.g., most frequently estimated products and volume of estimates) feed the Loan Inquiry Trends & Calculator Usage Report (`RPT-FR-006`).
- Printable internal assessment summary worksheet for Loans staff.

### 13. Acceptance Criteria
- Changing a loan product's configured rate or computation method updates new calculations immediately without altering historical saved assessments; public estimates always display the non-binding disclaimer; internal calculator accurately applies itemized deductions, renewal offsets, and NTHP/APDS checks using configured policy parameters.

---

## Module C2: Loan Product Information

### 1. Module Identification
- **Module ID:** `C2`
- **Module Name:** Loan Product Information
- **Category:** Loan Services
- **Scope Status:** Included (Immediate Scope)

### 2. Description and Objectives
Publishes clear, official, and up-to-date information on QPSTEMPC's cooperative loan products so Kamay-ari and prospective members can review product purposes, general eligibility rules, indicative terms, applicable rates, documentary checklists, and branch/satellite office filing instructions, governed by a strict four-role separation of duties.

### 3. User Roles
- **Guest / Unverified Member / Verified Kamay-ari:** Browses published active loan product pages and checklists.
- **Loans Department (Authorized Staff / Department Head):** Drafts and maintains loan product descriptions, checklists, and proposed policy parameters.
- **Credit Risk:** Reviews relevant eligibility criteria and computation rules before management approval.
- **Authorized Management:** Approves publication and policy/rate updates before they become live.
- **System Administrator:** Handles authorized system-level configuration support but does **not** hold policy or publication approval authority.

### 4. Functional Requirements
- **LOAN-FR-007:** The system shall maintain a configurable catalog of QPSTEMPC loan products, displaying for each active product: Product Name, Description/Purpose, Eligibility Requirements Summary, Indicative Term Range, Applicable Rates *(as approved by Management/Board)*, Documentary Requirements Checklist, and Branch/Satellite Office Filing Instructions.
- **LOAN-FR-008:** The system shall enforce a multi-stage governance workflow for all product and calculator policy changes: `Draft (Loans Department)` -> `Risk & Computation Review (Credit Risk)` -> `Approval & Publication (Authorized Management)`.
- **LOAN-FR-009:** Draft or pending-review changes shall never appear to members or affect live Loan Calculator computations until formally approved by Authorized Management.
- **LOAN-FR-010:** The system shall preserve version history of approved product parameter changes (effective date, drafter, Credit Risk reviewer, Management approver) in the immutable Audit Trail (`F6`).
- **LOAN-FR-011:** Each published loan product page shall provide direct actions to **Estimate This Loan (`C1`)**, **Check Eligibility (`C3`)**, and **Ask Loans Department (`C8`)**.

### 5. Detailed Workflows
1. **Product Update Governance:** Loans Department prepares a new loan product or edits rates/requirements. Submits for review. Credit Risk reviews eligibility and computation rules and clicks **Endorse / Return with Comments**. Upon endorsement, routes to Authorized Management. Management clicks **Approve & Publish** (or **Return to Loans**). Updated product goes live on the portal and in the Loan Calculator (`C1`).
2. **Member Browsing:** Visitor/Kamay-ari opens **Loan Products**. Browses product cards. Opens a product detail page. Reads checklist and filing instructions. Launches Loan Estimator or Loan Inquiry.

### 6. Screen and Interface Descriptions
- **Public / Portal Loan Products Directory:** Clear cards per active product with quick highlights (purpose, term range, key eligibility note) and **View Details** button.
- **Product Detail View:** Full overview, structured documentary checklist, branch/satellite office application instructions, effective policy notice, and quick links to Estimator / Eligibility / Inquiry.
- **Governance Management View (Internal):** Status tabs (`Published`, `Draft`, `Pending Credit Risk Review`, `Pending Management Approval`, `Archived`), side-by-side change comparison before approval, and mandatory review remarks.

### 7. Business Rules
- `BR-048`: Loans Department drafts, Credit Risk reviews eligibility/computation rules, and Management approves publication; System Administrators do not hold policy approval authority.
- `BR-049`: Official product names, rates, terms, and checklists are **configurable and subject to Board-approved QPSTEMPC Loan Policy (TBD)**.

### 8. Data Fields and Information Requirements
- Product Code & Name, Product Description, Target Borrower / Eligibility Summary, Indicative Term Range, Approved Rate & Computation Method Reference, Documentary Requirements List, Filing Instructions, Governance Status (`Draft`, `Pending Credit Risk`, `Pending Management Approval`, `Published`, `Archived`), Effective Date, Drafter / Reviewer / Approver Audit Metadata.

### 9. Notifications
- Notifies Credit Risk when Loans submits a product update; notifies Management upon Credit Risk endorsement; notifies Loans if returned for revision or upon publication.

### 10. Error and Exception Handling
- Attempting to publish a product without both Credit Risk review and Management approval is strictly blocked by the system.
- Archiving a product hides it from new public estimates/inquiries while keeping historical inquiry/assessment references readable.

### 11. Access Restrictions
- Public/Members see only `Published` products; internal drafts and review comments are restricted to Loans, Credit Risk, Management, and Compliance reviewers.

### 12. Reports and Outputs
- Versioned policy change log available in Audit Trails (`F6`).

### 13. Acceptance Criteria
- A product edit drafted by Loans cannot go live until reviewed by Credit Risk and approved by Management; System Administrator cannot self-approve a policy change.

---

## Module C3: Loan Eligibility Inquiry

### 1. Module Identification
- **Module ID:** `C3`
- **Module Name:** Loan Eligibility Inquiry
- **Category:** Loan Services
- **Scope Status:** Included (Immediate Scope)

### 2. Description and Objectives
Helps Kamay-ari understand whether they may qualify for a QPSTEMPC loan product before visiting an office, combining a **non-binding guided self-check** with a **structured eligibility inquiry form** routed directly to the Loans Department for manual verification against official cooperative records.

### 3. User Roles
- **Verified Kamay-ari (and Guests/Unverified Members for general self-check):** Uses the non-binding eligibility self-check; authenticated/verified members submit structured eligibility inquiries to Loans.
- **Loans Department Staff:** Reviews structured eligibility inquiries against official cooperative records and replies through the Member Messaging workflow (`C8` / `A2`).
- **Credit Risk & Management:** Governs the self-check criteria aligned with official loan policy.

### 4. Functional Requirements
- **LOAN-FR-012:** The system shall provide a **Non-Binding Eligibility Self-Check** allowing a user to select a loan product and answer basic configurable pre-screening questions (such as membership standing, employment/payroll category, approximate tenure, or co-maker readiness; exact criteria **TBD per Board-approved Loan Policy**) to receive an indicative readiness summary and checklist of required documents.
- **LOAN-FR-013:** The self-check result shall clearly and prominently state that indicative results are **for guidance only** and do **not** constitute official eligibility verification or loan approval.
- **LOAN-FR-014:** The system shall provide a **Structured Loan Eligibility Inquiry Form** enabling a Kamay-ari to request manual eligibility verification from the Loans Department, optionally carrying over their self-check answers and a Loan Estimator summary (`C1`).
- **LOAN-FR-015:** Submitting a Structured Eligibility Inquiry shall create a tracked conversation routed automatically to the **Loans Department** (`C8` / `A3`) so a Loans Officer can manually verify official records offline and reply securely.

### 5. Detailed Workflows
1. **Indicative Self-Check:** Member opens **Check Loan Eligibility**. Selects product. Answers general screening questions. Views indicative outcome (*Likely Meets General Criteria* or *May Need Additional Review / Requirements*) + mandatory non-binding notice + documentary checklist.
2. **Formal Eligibility Inquiry:** Member clicks **Request Official Eligibility Check from Loans**. Confirms member affiliation details, target loan product, desired amount/term, and optional comments. Submits. Creates a `Loan Eligibility` conversation routed to Loans Department. Loans Officer manually checks official cooperative records and replies with guidance.

### 6. Screen and Interface Descriptions
- **Step-by-Step Self-Check Card:** Step-by-step question flow, progress indicator, clear indicative summary box with non-binding disclaimer, and direct button to submit a structured inquiry to Loans.
- **Structured Eligibility Inquiry Form:** Pre-fills Verified member's name, Member ID, branch/satellite office, and school/agency, plus product selector, desired amount/term, and notes field.

### 7. Business Rules
- `BR-050`: Indicative self-check outcomes must always be clearly distinguished from official Loans Department verification and formal loan approval.
- `BR-051`: Exact eligibility thresholds (tenure, share capital multiples, net pay ratios, co-maker counts) are **configurable and TBD per Board-approved Loan Policy**.

### 8. Data Fields and Information Requirements
- Selected Loan Product, Self-Check Responses (configurable criteria), Indicative Outcome Label, Member Identity & Affiliation (for formal inquiry), Desired Loan Amount & Term, Optional Linked Calculator Estimate, Generated Conversation Reference Number.

### 9. Notifications
- Standard confirmation and reply notifications via `A13` when a formal eligibility inquiry is submitted and answered.

### 10. Error and Exception Handling
- If an Unverified member attempts to submit a formal account-specific eligibility check, the system advises them that official account verification requires a `Verified` account (`B3`) while still allowing them to submit a general product eligibility question.

### 11. Access Restrictions
- Formal eligibility inquiry threads are isolated strictly to the Loans Department (and authorized referrals/oversight per `A2`/`A11`).

### 12. Reports and Outputs
- Tracked under Loan Inquiry Trends (`RPT-FR-006`).

### 13. Acceptance Criteria
- Both the non-binding self-check and the structured Loans Department inquiry work end-to-end; non-binding disclaimers appear on every self-check outcome; formal inquiries route automatically to Loans Department.

---

## Module C8: Loan Inquiry Management

### 1. Module Identification
- **Module ID:** `C8`
- **Module Name:** Loan Inquiry Management
- **Category:** Loan Services
- **Scope Status:** Included (Immediate Scope)

### 2. Description and Objectives
Organizes all loan-related member questions into structured categories routed by default to the **Loans Department**, while supporting direct authorized referrals to **Collection**, **Accounting**, and **Credit Risk** and allowing Kamay-ari to attach their Loan Calculator estimates for faster, more accurate responses.

### 3. User Roles
- **Verified Kamay-ari:** Submits inquiries across all 7 loan inquiry categories and optionally attaches saved/generated Loan Estimator outputs.
- **Unverified Member / Guest:** May submit general *Loan Products and Requirements* inquiries (account-specific categories restricted to Verified members per `BR-004`).
- **Loans Department Staff & Head:** Primary receiving team handling loan inquiries inside the Staff Shared Inbox (`A2`).
- **Collection, Accounting, and Credit Risk Departments:** Authorized referral destinations when an inquiry involves repayment/delinquency, payment posting/remittance reconciliation, or credit-risk policy review.

### 4. Functional Requirements
- **LOAN-FR-016:** The system shall support the following confirmed Loan Inquiry categories:
  1. Loan Products and Requirements
  2. Loan Eligibility
  3. Amortization and Balance Inquiry
  4. Loan Renewal / Reloan
  5. Co-Maker Requirements
  6. Payment / Salary Deduction Concerns
  7. Other Loan Concerns
- **LOAN-FR-017:** All Loan Inquiry categories shall route by default to the **Loans Department** (`A3`), with authorized department referral workflows (`A11`) to **Collection**, **Accounting**, and **Credit Risk** whenever specialized resolution is required.
- **LOAN-FR-018:** The system shall allow authenticated/verified members to attach or share a saved/generated **Loan Estimator summary (`C1`)** directly into a Loan Inquiry thread, visible only to the member and authorized handling staff within the owning department.
- **LOAN-FR-019:** Loan Inquiry Management shall utilize all core support controls, Saved Replies (`A6`), Labels (`A7`), Attachments (`A8`), Internal Notes (`A5`), SLA Monitoring (`A10`), and Escalations (`A11`).

### 5. Detailed Workflows
1. Member opens **New Inquiry > Loan Services**. Selects one of the 7 loan categories. Optionally attaches a generated Loan Estimator calculation and/or supporting document (e.g., pay slip screenshot for clarification). Submits. Routes to Loans Department inbox.
2. Loans Officer claims thread (`A4`). Reviews member's profile, attached estimate, and offline cooperative ledger. Replies to member or, if the issue is a salary deduction posting discrepancy, initiates a formal **Department Referral (`A11`)** to **Accounting** or **Collection** (which accepts ownership with full history preserved).

### 6. Screen and Interface Descriptions
- **Loan Inquiry Composer:** Displays the 7 loan categories, an optional **"Attach a Loan Estimate"** selector for saved/recent estimates, file upload dropzone, and clear verification warning for account-sensitive topics.
- **Staff View of Attached Estimate:** Read-only summary card inside the conversation showing product, amount, term, indicative monthly amortization, and timestamp of the member's estimate.

### 7. Business Rules
- `BR-052`: Default routing for all Loan Inquiries is the **Loans Department**, with authorized referrals to **Collection**, **Accounting**, and **Credit Risk**.
- `BR-053`: Attached calculator estimates follow strict conversation privacy and department isolation controls.
- `BR-054`: Account-specific loan balance, amortization, and deduction inquiries must only be answered with member-specific figures after verifying the requester's Verified Kamay-ari status.

### 8. Data Fields and Information Requirements
- Loan Inquiry Category (from 7 confirmed categories), Attached Loan Estimate Summary (optional), Supporting Attachments, Owning Department, Referral History (Loans -> Collection / Accounting / Credit Risk), Conversation Status & SLA Metrics.

### 9. Notifications
- Standard notifications (`A13`) for Loans queue intake, member replies, referrals, and SLA alerts.

### 10. Error and Exception Handling
- If an attached calculator estimate was created under an older archived loan product policy, the staff view clearly displays the estimate's creation date and flags that current product terms may have changed.

### 11. Access Restrictions
- Strictly isolated to the Loans Department (or accepted referral department: Collection, Accounting, or Credit Risk); other departments cannot view loan conversations or attached financial documents.

### 12. Reports and Outputs
- Feeds Loan Inquiry Trends and Non-Identifying Calculator Usage Summary (`RPT-FR-006`) and Department SLA Reports (`RPT-FR-002`).

### 13. Acceptance Criteria
- All 7 categories route to Loans Department by default; members can attach an estimate card to their inquiry; Loans staff can formally refer a thread to Collection, Accounting, or Credit Risk with full acceptance tracking.

---

## Module D4: Member Announcements

### 1. Module Identification
- **Module ID:** `D4`
- **Module Name:** Member Announcements *(Portal & Public Advisories)*
- **Category:** Other Member Services
- **Scope Status:** Included (Immediate Scope)

### 2. Description and Objectives
Provides an official, centrally governed news and advisory board on the public website and inside the Member Portal so QPSTEMPC can share timely cooperative updates, such as office hour advisories, general assembly schedules, dividend notices, and service updates, under clear management approval controls.

### 3. User Roles
- **Guest / Public Visitor:** Views published **Public** announcements.
- **Cooperative Member (Unverified / Verified):** Views published **Public** announcements; Verified/Registered members additionally view **Registered-Member-Only** announcements.
- **Marketing Department:** Prepares, drafts, categorizes, and schedules announcement proposals.
- **General Manager / Authorized Management:** Reviews, approves, returns for revision, or unpublishes official announcements before publication.
- **System Administrator:** Manages publishing permissions and technical administration, but does **not** automatically hold announcement content approval authority.

### 4. Functional Requirements
- **SVC-FR-001:** The system shall allow Marketing Department personnel to draft announcements containing Title, Category, Audience (`Public; All Visitors` or `Registered Members Only`), Body Content, Optional Attachments/Images, Priority/Pinned flag (for urgent advisories), Scheduled Publication Date/Time, and Expiry Date/Time.
- **SVC-FR-002:** The system shall enforce a strict approval workflow: `Draft (Marketing)` -> `Pending Management Approval` -> `Approved / Scheduled` -> `Published` -> `Expired / Archived`.
- **SVC-FR-003:** Only the **General Manager or explicitly authorized Management personnel** may approve an announcement for publication; neither Marketing nor System Administrators may bypass approval.
- **SVC-FR-004:** Pinned urgent advisories shall display prominently at the top of the Member Portal and/or public announcements banner until unpinned or expired.
- **SVC-FR-005:** Scheduled announcements shall automatically appear at their approved publication date/time and automatically move to archived status after their expiry date/time (preserving historical archive visibility as configured).

### 5. Detailed Workflows
1. Marketing Officer creates announcement draft (e.g., *"Holiday Schedule & Lucena Main Office Hours"*, Audience = Public, Pinned = Yes, Expiry Date set). Clicks **Submit for Management Approval**.
2. General Manager / Authorized Management receives pending approval notification. Previews exact public/member rendering. Clicks **Approve & Schedule/Publish** (or **Return with Revision Notes**).
3. Upon approval and arrival of publish date, announcement goes live automatically for its target audience and logs the approval record in the Audit Trail (`F6`).

### 6. Screen and Interface Descriptions
- **Public / Portal Announcements Feed:** Pinned urgent banner at top, category filter chips, chronological list of active advisories, search bar, and clear detail view with attachment downloads.
- **Announcement Management Console (Marketing & Management):** Status tabs (`Drafts`, `Pending Approval`, `Scheduled`, `Published`, `Expired/Archived`), rich-text editor, audience selector, schedule/expiry date pickers, preview mode, and Management Approve/Return controls.

### 7. Business Rules
- `BR-055`: Marketing prepares announcements; General Manager or authorized Management must approve before publication.
- `BR-056`: System Administrators may manage role/publishing permissions but do not automatically hold content approval authority.
- `BR-057`: Member Announcements are passive portal and public advisories (with optional standard in-app awareness notice) supporting Public and Registered-Member-Only audiences, categories, scheduled publication, expiry dates, and pinned urgent advisories.

### 8. Data Fields and Information Requirements
- Announcement Title, Category, Audience Scope (`Public`, `Registered Members Only`), Summary & Full Body, Optional Attachments, Pinned/Urgent Flag, Scheduled Publish Timestamp, Expiry Timestamp, Workflow Status, Author (Marketing), Approver (Management), Approval Timestamp & Remarks.

### 9. Notifications
- Notifies Authorized Management when an announcement is submitted for approval; notifies Marketing when approved or returned for revision.
- Optional in-app highlight badge for newly posted pinned urgent advisories.

### 10. Error and Exception Handling
- Expiry date earlier than scheduled publish date: blocked with inline validation error.
- Attempting to publish directly from Draft without Management approval: blocked.

### 11. Access Restrictions
- `Registered Members Only` announcements are strictly hidden from unauthenticated Guests.
- Approval controls are accessible exclusively to General Manager / Authorized Management roles.

### 12. Reports and Outputs
- Publication and approval audit history tracked in Audit Trails (`F6`).

### 13. Acceptance Criteria
- Marketing drafts an announcement and cannot publish it directly; Management approves and it appears strictly to the selected audience during its scheduled window; System Administrator cannot approve content unless explicitly granted Management authority.

---

## Module D5: Surveys and Feedback

### 1. Module Identification
- **Module ID:** `D5`
- **Module Name:** Surveys and Feedback
- **Category:** Other Member Services
- **Scope Status:** Included (Immediate Scope)

### 2. Description and Objectives
Captures actionable Kamay-ari service feedback through two complementary channels, **post-conversation satisfaction ratings** (immediately after an inquiry is resolved) and **general member feedback / short cooperative surveys**, to help Management, Research and Innovation, and Department Heads continuously improve member service quality.

### 3. User Roles
- **Cooperative Member (Verified / Unverified) & Guest (where enabled):** Submits post-conversation satisfaction ratings and participates in general member feedback or surveys (anonymously where permitted).
- **Authorized Management & Research and Innovation:** Views aggregated satisfaction scores, survey summaries, and authorized feedback insights.
- **Designated Department Personnel / Department Heads:** Views relevant satisfaction summaries for their own department (with identifiable member comments restricted to authorized personnel).

### 4. Functional Requirements
- **SVC-FR-006:** When a conversation transitions to `Resolved` (or `Closed`), the system shall present the participating member a concise, optional **Post-Conversation Satisfaction Prompt** (rating scale such as 1–5 stars + optional short comment).
- **SVC-FR-007:** The system shall provide a **General Member Feedback & Surveys** area where members can submit general service feedback or respond to short management-approved cooperative surveys.
- **SVC-FR-008:** The system shall support **Anonymous Submissions** on general feedback and designated surveys, ensuring that anonymous responses do not display submitter identity to reviewers.
- **SVC-FR-009:** The system shall restrict access to **identifiable member comments** strictly to authorized personnel (Management, Research and Innovation, and designated reviewers per management policy; exact access and anonymity rules **TBD by management**).
- **SVC-FR-010:** The system shall prevent duplicate ratings on the same resolved conversation (while permitting a fresh rating if the conversation is reopened and resolved again, per configurable rule; TBD).

### 5. Detailed Workflows
1. **Post-Conversation Feedback:** Staff marks conversation `Resolved`. Member sees non-intrusive rating prompt inside the thread. Selects rating and optional comment. Submits. Thank-you message displayed; score recorded toward department satisfaction metrics.
2. **General Feedback / Survey:** Member opens **Feedback & Surveys**. Chooses an active survey or General Service Feedback form. Selects whether to submit anonymously (where enabled). Answers questions. Submits. Confirmation displayed.

### 6. Screen and Interface Descriptions
- **Inline Thread Rating Card:** Appears neatly at the bottom of a `Resolved` conversation with star/score buttons, optional comment box, and Submit/Dismiss actions.
- **Member Feedback & Surveys Page:** List of active cooperative surveys + general feedback form with clear anonymity notice stating whether identity is recorded or withheld.
- **Feedback Analytics View (Internal):** Summary scorecards, rating distribution, department filter (scoped by role), and controlled comment list.

### 7. Business Rules
- `BR-058`: Post-conversation feedback is optional and never blocks a member from reopening a resolved conversation or viewing their history.
- `BR-059`: Identifiable feedback comments must be restricted to authorized personnel; anonymous submissions must never reveal submitter identity.
- `BR-060`: Survey retention periods, exact anonymity thresholds (e.g., minimum responses before showing department breakdowns), and detailed reviewer access rules are **TBD by management**.

### 8. Data Fields and Information Requirements
- Feedback Type (`Post-Conversation`, `General Feedback`, `Survey Response`), Linked Conversation & Department (for post-conversation), Rating Score, Comment / Question Answers, Anonymity Flag, Submitter Reference (omitted when anonymous), Submission Timestamp.

### 9. Notifications
- Optional alert to Department Head / Management when a very low satisfaction rating is submitted (configurable; TBD by management).

### 10. Error and Exception Handling
- Attempting to submit an empty survey with mandatory questions triggers clear inline field highlights; duplicate submission attempts on a one-response-per-member survey are safely blocked.

### 11. Access Restrictions
- Department Heads may view only their own department's satisfaction results; Authorized Management and Research and Innovation view authorized cross-department summaries; identifiable comments strictly limited to authorized roles.

### 12. Reports and Outputs
- Feeds Member Satisfaction Ratings and Survey Summaries Report (`RPT-FR-007`).

### 13. Acceptance Criteria
- Resolved conversations prompt for optional satisfaction feedback; anonymous general feedback conceals member identity; Department Heads see only their own department's results while Management and Research & Innovation see authorized summaries.

---

## Appendix to Document 2 (Part B): Deferred Scope; For Future Development Only

> **Scope Boundary Notice:** The 11 modules listed below are **explicitly NOT part of the immediate deliverable**. They are documented here solely to help JNova IT Solutions understand QPSTEMPC's longer-term roadmap and avoid design choices that would block future expansion.

| Future Module ID | Module Name | Intended Future Capability (High-Level Only) |
| :---: | :--- | :--- |
| `B1` | Membership Registration | Online application workflow for brand-new prospective cooperative members |
| `B4` | Member Information Management | Full back-office member master-data administration |
| `B5` | Membership Status | Lifecycle management of active, inactive, associate, and terminated member states |
| `B8` | Member Records and Document Submission | Dedicated digital repository for ongoing member KYC and compliance filings |
| `C4` | Loan Application | End-to-end online loan application submission workflow |
| `C5` | Loan Application Tracking | Real-time stage-by-stage tracking of submitted loan applications |
| `C6` | Loan Requirements and Document Submission | Structured digital checklist and upload portal for loan underwriting packets |
| `C7` | Loan Status Notifications | Automated borrower alerts on underwriting, approval, and loan release milestones |
| `D1` | Dormitel Reservation and Booking | Online room availability, booking, walk-in desk management, and confirmation slips |
| `D2` | Online Member Services Hub | Centralized transactional self-service launcher for future cooperative services |
| `D3` | Remittance or Payment Confirmation | Online upload and staff confirmation of member remittance/payment proofs |
| *(Enhancement)* | SMS Notifications | Outbound SMS alerts subject to cost review and formal Management approval |

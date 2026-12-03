# Document 7: Reports and Analytics Requirements

- **Project:** QPSTEMPC LINK (Member Communication and Support System)
- **Prepared for:** Quezon Public School Teachers and Employees Multi-Purpose Cooperative (QPSTEMPC)
- **Section:** Document 7 of 10  

---

## 7.1 Reporting Scope and Access Boundaries

Because all Internal Operations modules (Category E) are excluded from immediate scope, reporting and analytics in QPSTEMPC LINK focus exclusively on **member communication, inquiry service levels, membership verification, loan inquiry/calculator demand, and member feedback** across the included modules.

### Mandatory Reporting Governance Rules
- **Department Isolation:** A **Department Head** (`R5`) may view, filter, print, and export reports **strictly for their own official department**. They shall never see another department's inquiry metrics, staff workloads, or satisfaction breakdowns.
- **Executive Oversight:** **Authorized Management / Executive** (`R6`) may view and export cross-department summaries and comparative trends across all 12 departments.
- **Privacy & Data Minimization:** Operational reports shall present aggregated counts, turnaround metrics, and non-identifying trends by default. Sensitive personal member details (and raw confidential message contents or Internal Notes) must never be exposed in standard management reports or spreadsheet exports.
- **Research & Innovation Access:** Authorized **Research and Innovation** personnel may access member satisfaction and survey summary outputs (`RPT-FR-007`), with identifiable member comments restricted strictly to authorized reviewers.
- **Export Auditability:** Every report export (especially audit, verification, or identifiable feedback extracts) shall be recorded in the immutable Audit Trail (`F6`).
- **No Unconfirmed Performance Benchmarks:** The system must not hardcode arbitrary KPI benchmarks (such as "95% SLA target" or "4-hour response goal"); any target threshold lines displayed in reports must be drawn from Management-approved configurable settings (**actual targets TBD by management**).

---

## 7.2 Confirmed Operational Reports Catalog

| Report ID | Report Name | Authorized Roles | Primary Business Purpose |
| :---: | :--- | :--- | :--- |
| `RPT-FR-001` | **Inquiry Volume by Department, Category, and Status** | Dept Head (Own Dept), Management (All) | Track incoming, active, resolved, and closed member/guest inquiry demand across categories and time periods |
| `RPT-FR-002` | **SLA Response and Resolution Performance** | Dept Head (Own Dept), Management (All) | Measure first-response and resolution timeliness against configured department/priority SLA targets |
| `RPT-FR-003` | **Escalations and SLA Breaches** | Dept Head (Own Dept), Management (All), Compliance (Read-Only) | Monitor overdue threads, automatic/manual escalations, and unresolved high-risk bottlenecks |
| `RPT-FR-004` | **Staff Workload and Backlog Aging** | Dept Head (Own Dept), Management (Summary) | Balance open inquiry load across department staff and identify aging unassigned or stalled conversations |
| `RPT-FR-005` | **Member Verification Queue and Turnaround** | Membership Dept Head, Authorized Satellite Office Lead*, Management, Compliance | Track pending verifications, approval vs. decline volumes, document follow-up rates, and processing turnaround times |
| `RPT-FR-006` | **Loan Inquiry Trends and Non-Identifying Calculator Usage Summary** | Loans Dept Head, Credit Risk (Read-Only*), Management | Understand member demand across the 7 loan inquiry categories and aggregated, non-identifying Public/Member Loan Estimator product interest |
| `RPT-FR-007` | **Member Satisfaction Ratings and Survey Summaries** | Dept Head (Own Dept), Research & Innovation, Management | Evaluate post-conversation satisfaction scores and general member survey responses while protecting respondent anonymity |

*\*Exact granular access for Satellite Office Lead and Credit Risk on operational summaries subject to final Management authorization confirmation (TBD).*

---

## 7.3 Detailed Report Specifications

### RPT-FR-001: Inquiry Volume by Department, Category, and Status
- **Description:** Summarizes total inquiries received, active, resolved, closed, and reopened over a selected reporting period.
- **Indicators:** Total New Inquiries, Breakdown by Department (Management view), Breakdown by Primary Inquiry Category (**Loans, Collection, Membership, Dormitel, Technical, General Inquiries**) & Subcategory (including Membership and Loan subcategories), Breakdown by Submitter Type (Verified Member / Unverified Member / Guest), Breakdown by Status (`New`, `Assigned`, `In Progress`, `Waiting on Member`, `Resolved`, `Closed`), Reopen Count, Referral In/Out Count.
- **Filters:** Date Range, Department (locked for Department Head), Inquiry Category / Subcategory, Submitter Type, Status, Conversation Label.
- **Outputs:** On-screen summary cards & breakdown tables, Printable Summary, Spreadsheet Export.

### RPT-FR-002: SLA Response and Resolution Performance
- **Description:** Tracks how consistently inquiries meet configured First Response and Resolution SLA targets (`A10`).
- **Indicators:** Total SLA-Tracked Inquiries, First Response Met Count & Rate (%), Resolution Met Count & Rate (%), Average & Median First Response Time, Average & Median Resolution Time (excluding configured pause windows if enabled; TBD), Breakdown by Department and Priority.
- **Filters:** Date Range, Department (locked for Department Head), Priority Level, Inquiry Category.
- **Outputs:** Comparative performance summary table, Printable Summary, Spreadsheet Export.

### RPT-FR-003: Escalations and SLA Breaches
- **Description:** Lists and summarizes all conversations that breached First Response or Resolution SLAs or were manually escalated (`A11`).
- **Indicators:** Total SLA Breaches (First Response vs. Resolution), Manual Escalations Count, Currently Open Escalated Cases, Average Time to Resolve After Escalation, Referral Delays (unacknowledged referrals exceeding reminder threshold), Case Listing (Reference Number, Department, Category, Priority, Trigger Type, Age, Current Status; without exposing full confidential thread text or Internal Notes).
- **Filters:** Date Range, Department (locked for Department Head), Trigger Type (`Automatic SLA` / `Manual`), Current Status (`Open` / `Resolved`).
- **Outputs:** Executive escalation summary & non-sensitive case ledger, Printable Summary, Spreadsheet Export.

### RPT-FR-004: Staff Workload and Backlog Aging
- **Description:** Helps Department Heads balance inquiry assignments fairly across active staff and clear aging backlogs.
- **Indicators:** Open Inquiries per Staff Member (including active temporary cross-department helpers), Unassigned Queue Count, Backlog Aging Buckets (configurable age bands such as `< 1 day`, `1–3 days`, `4–7 days`, `> 7 days`; exact bands TBD by management), Resolved Count per Period, Average Handling Time.
- **Filters:** Date Range, Department (locked for Department Head), Staff Member (within own department), Status (`Unassigned`, `Assigned`, `In Progress`, `Waiting on Member`).
- **Outputs:** Team workload table, Aging summary breakdown, Printable Summary, Spreadsheet Export.

### RPT-FR-005: Member Verification Queue and Turnaround
- **Description:** Tracks operational throughput of manual Membership Verification (`B3`) and Verified Field Update Requests (`B6`).
- **Indicators:** Pending Verification Queue Count, Additional Info Requested Count, Verified Count, Declined Count (grouped by decline reason category), Average & Median Verification Turnaround Time, Breakdown by Branch / Satellite Office, Pending Verified-Profile Update Requests.
- **Filters:** Date Range, Branch / Satellite Office, Verification Status, Processing Team (`Membership` / `Authorized Satellite Office`).
- **Outputs:** Verification throughput summary, Printable Summary, Spreadsheet Export.

### RPT-FR-006: Loan Inquiry Trends and Non-Identifying Calculator Usage Summary
- **Description:** Combines inquiry demand across the 7 Loan Inquiry categories (`C8`) and Eligibility Inquiries (`C3`) with strictly aggregated, **non-identifying** usage trends from the Public/Member Loan Estimator (`C1`).
- **Indicators:** Loan Inquiry Count by Category (all 7 categories), Eligibility Inquiry Volume, Referral Volume from Loans to Collection / Accounting / Credit Risk, Non-Identifying Estimator Usage Counts by Loan Product, Indicative Principal & Term Distribution Ranges (aggregated buckets only; no individual member identities attached).
- **Filters:** Date Range, Loan Product, Loan Inquiry Category, Referral Destination Department.
- **Outputs:** Demand trend summary tables, Printable Summary, Spreadsheet Export.

### RPT-FR-007: Member Satisfaction Ratings and Survey Summaries
- **Description:** Aggregates post-conversation satisfaction ratings and general member survey responses (`D5`) while enforcing anonymity and comment access restrictions.
- **Indicators:** Response Count & Response Rate (for post-conversation prompts), Average Satisfaction Score, Score Distribution (e.g., 1 to 5 breakdown), Trend Over Time, Department Summary (scoped by role), Aggregated Survey Question Summaries.
- **Privacy Guardrail:** Anonymous responses never display member names, Member IDs, or conversation links that could unmask the respondent; identifiable comments appear only in restricted drill-downs accessible to explicitly authorized personnel (**exact threshold and reviewer rules TBD by management**).
- **Filters:** Date Range, Feedback Source (`Post-Conversation` / `General Feedback` / `Specific Survey`), Department (locked for Department Head), Rating Score.
- **Outputs:** Satisfaction scorecard, Survey response summary, Printable Summary, Spreadsheet Export (with anonymous protection enforced).

---

## 7.4 Export Standards

- **Supported Formats:** Every confirmed report (`RPT-FR-001` through `RPT-FR-007`) must support:
  1. **Printable Summary:** Formatted layout with QPSTEMPC header, report title, applied filter criteria, generation timestamp, and generating user's role/department.
  2. **Spreadsheet Export:** Structured tabular file suitable for cooperative management review and analysis, safely neutralizing any user-entered text that begins with spreadsheet formula characters (`=`, `+`, `-`, `@`) so exported files cannot trigger unintended spreadsheet behavior.
- **Scope Enforcement on Export:** Exports must obey the exact same role, department isolation, and field-masking rules as the on-screen report view.

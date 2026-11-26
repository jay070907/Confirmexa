# Product Requirements Document (PRD)
## Confirmexa
**Version:** 1.0  
**Author:** Senior Technical Architect  
**Date:** 2026-02-25  
**Status:** Draft — Pending Stakeholder Review

---

## 1. Executive Summary

The **Confirmexa** is a desktop-grade, locally-hosted automation system designed for **anyone who needs to confirm balances** — whether you are a Chartered Accountant conducting a statutory audit, a finance team verifying vendor/customer balances, or a business owner reconciling accounts with counterparties.

It replaces ad-hoc email management of balance confirmation requests with a structured, document-driven workflow.

The tool automates the end-to-end lifecycle of balance confirmations: from importing a party list in Excel, generating fillable PDF confirmation letters, bulk-sending them via SMTP email, listening for replies via IMAP, auto-scraping returned PDFs, and filing them into a local evidence folder — all while maintaining a real-time dashboard of confirmation statuses.

---

## 2. Problem Statement

| Pain Point | Impact |
|---|---|
| Users manually draft and send 50–500+ balance confirmation letters per cycle. | 10–20 hours of non-value-add work per confirmation cycle. |
| Replies arrive scattered across inboxes with no structured tracking. | Confirmations are missed, leading to reconciliation gaps. |
| Returned PDFs must be manually downloaded, renamed, and filed. | Inconsistent file naming and lost evidence. |
| No centralized status view for which parties have confirmed, disputed, or not replied. | Managers lack visibility; follow-ups are ad-hoc. |
| Sensitive financial data is shared via third-party services or unencrypted links. | Data security and confidentiality risk. |

---

## 3. Target Users (Personas)

### Persona 1: The Auditor
- **Role:** Chartered Accountant performing statutory or internal audit. Sends balance confirmations to debtors, creditors, and banks.
- **Need:** A one-click way to send all confirmations and see who has replied.
- **Pain:** Spends hours copy-pasting into emails and manually tracking in spreadsheets.

### Persona 2: The Finance Manager
- **Role:** Corporate finance team member. Periodically confirms outstanding balances with vendors and customers.
- **Need:** A structured process to verify balances at year-end or quarter-end.
- **Pain:** Relies on accounts team to manually email and follow up; no centralized tracking.

### Persona 3: The Business Owner / Proprietor
- **Role:** Small or mid-sized business owner who wants to confirm balances with trading partners.
- **Need:** Simple, easy-to-use tool — no audit jargon, just "confirm my balances."
- **Pain:** No dedicated finance team. Does confirmation manually or skips it entirely.

### Persona 4: The Accounts Payable / Receivable Clerk
- **Role:** Operations-level user who processes vendor invoices or customer receivables.
- **Need:** Send confirmation letters to vendors/customers and track responses.
- **Pain:** Tedious manual process of preparing letters, emailing, and tracking replies.

### Persona 5: The Audit Manager / Reviewer
- **Role:** Reviews confirmation status and ensures completeness of the process.
- **Need:** A dashboard showing Total Sent, Confirmed, Disputed, Pending at a glance.
- **Pain:** Has to ask team members for status updates; no centralized view.

---

## 4. Core Features

### 4.1 Feature F1: Excel Party List Import
**Priority:** P0 (Must-Have)

| Attribute | Detail |
|---|---|
| **Description** | Upload an Excel (.xlsx) file containing the party list (Trial Balance, vendor list, customer list, or any counterparty data). The system parses and extracts party names, ledger balances, email addresses, and optional metadata (GSTIN, PAN, address). |
| **Input** | `.xlsx` file with a standardized template (downloadable from the app). |
| **Output** | Parsed party list displayed in a table for review before batch creation. |
| **Validation** | Required columns: `Party Name`, `Email`, `Balance Amount`. Auto-detect currency format. Flag rows with missing emails. |
| **Edge Cases** | Duplicate parties, multiple email addresses per party (comma-separated), negative balances (payables). |

### 4.2 Feature F2: Fillable PDF Generation
**Priority:** P0 (Must-Have)

| Attribute | Detail |
|---|---|
| **Description** | For each party, generate a pre-filled PDF confirmation letter using a customizable template. The PDF contains: sender's organization details, party name, balance as per books, date, and a structured reply section (Agree / Disagree with fields for party's balance and remarks). |
| **Template Options** | Multiple built-in templates based on use case (see Section 4.2.1). User selects the appropriate template when creating a batch. |
| **Template Engine** | Use `reportlab` or `PyPDF2` with `pdfrw` to overlay data onto a base PDF template. |
| **Security** | PDFs are generated locally. No cloud rendering. Each PDF is watermarked with a unique Confirmation ID (UUID) for traceability. |
| **Customization** | User can customize: organization logo, letterhead, reply instructions, confirmation date. |

#### 4.2.1 PDF Template Types

| Template | Best For | Key Differences |
|---|---|---|
| **Audit Confirmation** | CAs / Auditors conducting statutory or internal audits | Formal tone. References "statutory audit." Includes audit firm details, engagement reference, and compliance language. Uses "Auditor" / "Audit Firm" labels. |
| **Business Confirmation** | Business owners, finance teams, AR/AP departments | Professional but simple tone. References "balance verification." Uses "Organization" / "Company" labels. No audit-specific language. |
| **Vendor / Supplier Confirmation** | Accounts Payable teams verifying vendor balances | Vendor-focused language. References "vendor statement reconciliation." Includes purchase order / invoice reference fields. |
| **Custom** | Users who want full control | Blank template with all merge fields. User writes their own body text. |

### 4.3 Feature F3: Bulk Email Sending via SMTP
**Priority:** P0 (Must-Have)

| Attribute | Detail |
|---|---|
| **Description** | Send personalized emails to each party in a batch. Each email contains: a professional cover message, the fillable PDF as an attachment, and reply instructions. |
| **Authentication** | Email SMTP via App Passwords or standard credentials. Supports Gmail, Outlook, Yahoo, and custom SMTP servers. User configures once in Settings. |
| **Rate Limiting** | Respect provider sending limits. Configurable delay between sends (default: 3 seconds). |
| **Personalization** | Email body supports `{{party_name}}`, `{{balance}}`, `{{confirmation_date}}`, `{{organization_name}}` merge fields. |
| **Tracking** | Each sent email's `Message-ID` is stored in the database for reply threading. |
| **Error Handling** | Retry failed sends up to 3 times. Log failures with error reason. Partial batch sends are supported (resume from where it stopped). |

### 4.4 Feature F4: Automated IMAP Listener (Email Reply Monitor)
**Priority:** P0 (Must-Have)

| Attribute | Detail |
|---|---|
| **Description** | Periodically poll the email inbox via IMAP to detect replies to sent confirmation emails. Match replies using `In-Reply-To` or `References` headers against stored `Message-ID`s. |
| **Polling Interval** | Configurable (default: every 5 minutes when listener is active). |
| **Matching Logic** | Primary: Match `In-Reply-To` header → `Message-ID`. Fallback: Subject line parsing + sender email match. |
| **Status Update** | On match, update party status from `Pending` → `Replied`. Parse email body for keywords ("agree", "confirm", "disagree", "dispute"). |
| **Security** | IMAP connection uses SSL/TLS. Credentials stored locally in encrypted config (using `cryptography.fernet`). |

### 4.5 Feature F5: PDF Attachment Scraper & Auto-Filer
**Priority:** P0 (Must-Have)

| Attribute | Detail |
|---|---|
| **Description** | When a reply email contains PDF attachments, automatically download them, rename them using a standardized naming convention, and save them to the local evidence folder. |
| **Naming Convention** | `{BatchID}_{PartyName}_{Status}_{Date}.pdf` — e.g., `BC2026_Reliance_Confirmed_20260219.pdf` |
| **Folder Structure** | `Evidence/{ClientName}/{BatchID}/Confirmed/`, `Disputed/`, `Pending/` |
| **Duplicate Detection** | If a PDF already exists for a party, save the new one with a version suffix (`_v2`, `_v3`). |
| **Validation** | Verify the attachment is a valid PDF (check magic bytes). Skip non-PDF attachments with a log entry. |

### 4.6 Feature F6: Automated Reminder Engine
**Priority:** P1 (Should-Have)

| Attribute | Detail |
|---|---|
| **Description** | Automatically send follow-up reminder emails to parties that have not replied within a configurable period (default: 7 days). |
| **Reminder Levels** | Level 1 (Day 7): Polite reminder. Level 2 (Day 14): Firm reminder. Level 3 (Day 21): Final notice. |
| **Template** | Each level has a customizable email template. |
| **Cap** | Maximum 3 reminders per party per batch. User can override. |
| **Opt-Out** | User can manually exclude specific parties from reminders. |

### 4.7 Feature F7: Real-Time Dashboard
**Priority:** P0 (Must-Have)

| Attribute | Detail |
|---|---|
| **Description** | A web-based dashboard (served locally) showing the current state of all confirmation batches. |
| **Summary Cards** | Total Sent, Confirmed (Green), Disputed (Red), Pending (Yellow). |
| **Table View** | Sortable, filterable table with columns: Party Name, Email, Balance, Status, Sent Date, Reply Date, Actions (View Document, Resend, Mark as Disputed). |
| **Status Tags** | Color-coded badges: 🟢 Confirmed, 🟡 Pending, 🔴 Disputed, ⚪ Not Sent. |
| **Export** | Export status report to Excel for documentation. |

### 4.8 Feature F8: Evidence Vault
**Priority:** P1 (Should-Have)

| Attribute | Detail |
|---|---|
| **Description** | A file browser within the app that navigates the local evidence folder. View, open, and manage filed PDFs without leaving the tool. |
| **Features** | Folder tree view, PDF preview (embedded viewer), batch statistics, integrity check (verify all expected confirmations are filed). |

---

## 5. Configuration — Organization Profile

The **Organization Profile** (previously "Firm Profile") is a flexible settings section that adapts based on the user's chosen profile type. The user selects their role when first configuring the tool.

### 5.1 Profile Types

| Profile Type | Label | Fields |
|---|---|---|
| **Chartered Accountant / Auditor** | Audit Firm Profile | Firm Name, Auditor Name, FRN (Firm Registration Number), Membership Number, Firm Logo, Firm Address, Default Signature |
| **Business / Company** | Organization Profile | Organization Name, Contact Person, Designation, Organization Logo, Organization Address, Default Signature |
| **Freelancer / Individual** | Individual Profile | Your Name, Professional Title, Logo (optional), Address, Default Signature |

### 5.2 How Profile Type Affects the App

| Area | How it adapts |
|---|---|
| **PDF Template** | Pre-selects the appropriate default template (Audit, Business, or Custom). |
| **Letterhead** | Uses the profile's logo, name, and address as the PDF header. |
| **Email Signature** | Auto-generates signature block from profile fields. |
| **Terminology** | Sidebar and labels use context-appropriate language (e.g., "Audit Evidence" for auditors, "Confirmation Records" for businesses). |
| **Default Email Template** | Pre-fills email body with role-appropriate language. |

---

## 6. Non-Functional Requirements

| Category | Requirement |
|---|---|
| **Security** | All credentials encrypted at rest (Fernet). No data leaves the local machine except via the user's own SMTP/IMAP. No external API calls. No analytics/telemetry. |
| **Privacy** | All party data, balances, and documents stored locally in SQLite + filesystem. Zero cloud dependency. |
| **Performance** | Must handle batches of up to 500 parties. Email sending: ~20 emails/minute. IMAP polling: <30 seconds per scan cycle. |
| **Reliability** | Graceful handling of network interruptions during send/receive. All operations are idempotent (safe to retry). |
| **Usability** | Single-page app feel. No page reloads. Instant feedback on actions. Clear error messages. |
| **Portability** | Runs on Windows 10/11. Python 3.10+. No admin privileges required for installation. |
| **Auditability** | Full activity log: every email sent, received, filed, status change is timestamped and logged. |

---

## 7. Out of Scope (v1.0)

| Item | Reason |
|---|---|
| OAuth 2.0 for email | App Passwords are simpler and sufficient for single-user desktop use. |
| Multi-user / team access | v1.0 is a single-user tool. Team features deferred to v2.0. |
| Cloud hosting / SaaS deployment | Security constraint: all data must remain local. |
| Automated balance matching (AI) | Confirmation vs. books reconciliation is a v2.0 feature. |
| Mobile app | Desktop-only for v1.0. |

---

## 8. Success Metrics

| Metric | Target |
|---|---|
| Time to send 100 confirmations | < 15 minutes (vs. 4+ hours manually) |
| Reply detection accuracy | > 95% of replies correctly matched |
| PDF filing accuracy | 100% of downloaded PDFs correctly named and filed |
| Dashboard load time | < 2 seconds |
| User satisfaction (pilot feedback) | > 4.0 / 5.0 |

---

## 9. Risks & Mitigations

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Email provider rate limiting / temporary blocks | Medium | High | Configurable delays, batch size limits, clear user guidance on App Password setup. |
| Replies not matching (forwarded, new thread) | Medium | Medium | Fallback matching on subject + sender. Manual override available. |
| PDF attachments in non-standard format | Low | Low | Validate PDF magic bytes. Log and flag unreadable files for manual download. |
| Credential compromise | Low | Critical | Fernet encryption, never log passwords, password field masked in UI, local-only storage. |

---

## 10. Approval

| Role | Name | Date | Status |
|---|---|---|---|
| Product Owner | _______________ | ___/___/2026 | ☐ Approved |
| Technical Lead | _______________ | ___/___/2026 | ☐ Approved |

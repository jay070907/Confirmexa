# Application Flow Document
## Confirmexa — User Journey Map
**Version:** 2.0  
**Date:** 2026-02-25  

---

## 1. High-Level Flow Diagram

```
┌──────────────────────────────────────────────────────────────────────────────┐
│                            CONFIRMEXA                               │
│                          End-to-End User Journey                            │
└──────────────────────────────────────────────────────────────────────────────┘

  ┌─────────┐    ┌──────────┐    ┌──────────┐    ┌──────────┐    ┌──────────┐
  │  SETUP  │───▶│  IMPORT  │───▶│ GENERATE │───▶│   SEND   │───▶│  LISTEN  │
  │Settings │    │  Excel   │    │   PDFs   │    │  Emails  │    │  Replies │
  └─────────┘    └──────────┘    └──────────┘    └──────────┘    └──────────┘
                                                                       │
  ┌─────────┐    ┌──────────┐    ┌──────────┐    ┌──────────┐          │
  │ EXPORT  │◀───│ ARCHIVE  │◀───│  REVIEW  │◀───│  SCRAPE  │◀─────────┘
  │ Report  │    │ Evidence │    │Dashboard │    │   PDFs   │
  └─────────┘    └──────────┘    └──────────┘    └──────────┘
```

---

## 2. Detailed Flow — Phase by Phase

---

### Phase 0: First-Time Setup (One-Time)

```
USER opens the app for the first time
    │
    ▼
┌──────────────────────────────────────────┐
│           SETTINGS SCREEN                │
│                                          │
│  ┌────────────────────────────────┐      │
│  │ Email Configuration            │      │
│  │  • Email Address               │      │
│  │  • App Password (masked)       │      │
│  │  • Provider: [Gmail ▼]         │      │
│  │    (Auto-fills SMTP/IMAP)      │      │
│  │  • SMTP Host / Port            │      │
│  │  • IMAP Host / Port            │      │
│  │  [Test Connection]             │      │
│  └────────────────────────────────┘      │
│                                          │
│  ┌────────────────────────────────┐      │
│  │ Organization Profile           │      │
│  │                                │      │
│  │  Profile Type: [▼ Select]      │      │
│  │   ┌──────────────────────────┐ │      │
│  │   │ • CA / Auditor           │ │      │
│  │   │ • Business / Company     │ │      │
│  │   │ • Freelancer / Individual│ │      │
│  │   └──────────────────────────┘ │      │
│  │                                │      │
│  │  ── IF CA / Auditor ──         │      │
│  │  • Firm Name                   │      │
│  │  • Auditor Name                │      │
│  │  • FRN (Firm Reg. No.)         │      │
│  │  • Membership No.              │      │
│  │  • Firm Logo (upload)          │      │
│  │  • Firm Address                │      │
│  │                                │      │
│  │  ── IF Business / Company ──   │      │
│  │  • Organization Name           │      │
│  │  • Contact Person              │      │
│  │  • Designation                 │      │
│  │  • Organization Logo (upload)  │      │
│  │  • Organization Address        │      │
│  │                                │      │
│  │  ── IF Freelancer / Individual ─│      │
│  │  • Your Name                   │      │
│  │  • Professional Title          │      │
│  │  • Logo (optional)             │      │
│  │  • Address                     │      │
│  │                                │      │
│  │  • Default Email Signature     │      │
│  └────────────────────────────────┘      │
│                                          │
│  ┌────────────────────────────────┐      │
│  │ Evidence Vault Path            │      │
│  │  • Root Folder: [Browse]       │      │
│  │  • e.g. D:\ConfirmationRecords │      │
│  └────────────────────────────────┘      │
│                                          │
│            [Save Settings]               │
└──────────────────────────────────────────┘
    │
    ▼
  Settings saved → Credentials encrypted via Fernet → Stored in local config.enc
```

**Validation Checks:**
- ✅ Email format validation
- ✅ App Password length check (16 characters)
- ✅ SMTP/IMAP connection test before saving
- ✅ Evidence vault folder write-permission check
- ✅ Profile type must be selected

---

### Phase 1: Import Trial Balance (Excel Upload)

```
USER navigates to "Confirmation Batches" → clicks [+ New Batch]
    │
    ▼
┌─────────────────────────────────────────────────┐
│          NEW BATCH CREATION WIZARD               │
│                                                  │
│  Step 1 of 3: Upload Data                        │
│  ┌──────────────────────────────────────────┐    │
│  │  Client Name: [________________]         │    │
│  │  Financial Year: [2025-26 ▼]             │    │
│  │  Confirmation Date: [19/02/2026]         │    │
│  │  Confirmation Type: [Debtors ▼]          │    │
│  │    Options: Debtors / Creditors / Banks  │    │
│  │                                          │    │
│  │  📁 Upload Excel File                     │    │
│  │  [Drag & Drop or Browse]                 │    │
│  │                                          │    │
│  │  📥 [Download Template]                   │    │
│  └──────────────────────────────────────────┘    │
│                                                  │
│                    [Next →]                       │
└─────────────────────────────────────────────────┘
    │
    ▼ (On file upload)
┌─────────────────────────────────────────────────┐
│  PARSING ENGINE (Backend)                        │
│                                                  │
│  1. Read .xlsx using openpyxl                    │
│  2. Auto-detect header row                       │
│  3. Map columns:                                 │
│     • "Party Name" → party_name                  │
│     • "Email" → email                            │
│     • "Balance" → balance_amount                 │
│     • "GSTIN" (optional) → gstin                 │
│     • "Address" (optional) → address             │
│  4. Validate each row:                           │
│     • Email format check                         │
│     • Balance is numeric                         │
│     • Party name not empty                       │
│  5. Flag invalid rows with error reasons         │
│  6. Return parsed data + validation report       │
└─────────────────────────────────────────────────┘
    │
    ▼
┌─────────────────────────────────────────────────┐
│  Step 2 of 3: Review Parsed Data                 │
│                                                  │
│  ┌──────────────────────────────────────────┐    │
│  │  ✅ 48 parties parsed successfully        │    │
│  │  ⚠️  2 parties have missing emails        │    │
│  │  ❌ 1 party has invalid balance format    │    │
│  └──────────────────────────────────────────┘    │
│                                                  │
│  ┌──────────────────────────────────────────────┐│
│  │ # │ Party Name  │ Email          │ Balance   ││
│  │───┼─────────────┼────────────────┼───────────││
│  │ 1 │ ABC Corp    │ abc@co.in      │ 5,00,000  ││
│  │ 2 │ XYZ Ltd     │ xyz@ltd.com    │ 3,25,000  ││
│  │ 3 │ PQR Inc     │ ⚠️ MISSING     │ 1,50,000  ││
│  │...│ ...         │ ...            │ ...       ││
│  └──────────────────────────────────────────────┘│
│                                                  │
│  [Edit Inline] [Remove Invalid] [← Back] [Next→]│
└─────────────────────────────────────────────────┘
    │
    ▼ (User reviews and confirms)
```

---

### Phase 2: Generate Fillable PDFs

```
┌───────────────────────────────────────────────────────┐
│  Step 3 of 3: Configure & Generate                     │
│                                                        │
│  ┌──────────────────────────────────────────────┐      │
│  │  PDF Template: [▼ Select Template]            │      │
│  │   ┌────────────────────────────────────────┐  │      │
│  │   │ • Audit Confirmation (formal, for CAs) │  │      │
│  │   │ • Business Confirmation (standard)     │  │      │
│  │   │ • Vendor Confirmation (AP-focused)     │  │      │
│  │   │ • Custom (write your own)              │  │      │
│  │   └────────────────────────────────────────┘  │      │
│  │                                               │      │
│  │  Letterhead: [Use Organization Logo ✓]        │      │
│  │  Confirmation Date: 19/02/2026                │      │
│  │  Reply Instructions:                          │      │
│  │    "Please fill the attached PDF and          │      │
│  │     reply to this email with the              │      │
│  │     completed document"                       │      │
│  └──────────────────────────────────────────────┘      │
│                                                        │
│         [Generate PDFs & Create Batch]                  │
└───────────────────────────────────────────────────────┘
    │
    ▼ (Backend processing)
┌───────────────────────────────────────────────────────┐
│  PDF GENERATION ENGINE                                 │
│                                                        │
│  For each party in the batch:                          │
│    1. Create a new Confirmation ID (UUID)              │
│    2. Select template based on user choice:            │
│                                                        │
│    TEMPLATE: Audit Confirmation                        │
│       ┌────────────────────────────────┐               │
│       │  [FIRM LOGO]                   │               │
│       │  Balance Confirmation Request  │               │
│       │  (Statutory Audit Engagement)  │               │
│       │                                │               │
│       │  To: {{Party Name}}            │               │
│       │  Re: Balance as at 31/03/2026  │               │
│       │                                │               │
│       │  As part of our statutory      │               │
│       │  audit of {{Client Name}},     │               │
│       │  our records show a balance of │               │
│       │  ₹{{Balance}} {{Dr/Cr}}.       │               │
│       │                                │               │
│       │  ─── REPLY SECTION ───         │               │
│       │  ☐ I AGREE with the above      │               │
│       │  ☐ I DISAGREE. My balance is:  │               │
│       │    ₹[____________]             │               │
│       │  Remarks: [________________]   │               │
│       │                                │               │
│       │  Signature: _______________    │               │
│       │  Date: ___/___/2026            │               │
│       │                                │               │
│       │  Conf ID: {{UUID}}             │               │
│       │  FRN: {{Firm Reg No}}          │               │
│       └────────────────────────────────┘               │
│                                                        │
│    TEMPLATE: Business Confirmation                     │
│       ┌────────────────────────────────┐               │
│       │  [ORG LOGO]                    │               │
│       │  Balance Verification Request  │               │
│       │                                │               │
│       │  Dear {{Party Name}},          │               │
│       │                                │               │
│       │  As part of our periodic       │               │
│       │  reconciliation, our records   │               │
│       │  show ₹{{Balance}} {{Dr/Cr}}   │               │
│       │  against your account.         │               │
│       │                                │               │
│       │  ─── REPLY SECTION ───         │               │
│       │  ☐ I AGREE                     │               │
│       │  ☐ I DISAGREE. My balance:     │               │
│       │    ₹[____________]             │               │
│       │  Remarks: [________________]   │               │
│       │  Ref ID: {{UUID}}              │               │
│       └────────────────────────────────┘               │
│                                                        │
│    3. Save PDF to:                                     │
│       /Evidence/{Client}/{BatchID}/Sent/               │
│    4. Store PDF path in database                       │
│                                                        │
│  Result: 48 PDFs generated successfully                │
└───────────────────────────────────────────────────────┘
    │
    ▼
  Batch created → Status: "Ready to Send" → User redirected to Batch Detail page
```

---

### Phase 3: Bulk Email Sending

```
USER opens Batch Detail page → clicks [Send All Emails]
    │
    ▼
┌─────────────────────────────────────────────────┐
│  CONFIRMATION DIALOG                             │
│                                                  │
│  "You are about to send 48 confirmation          │
│   emails via abc.auditor@gmail.com"              │
│                                                  │
│  Preview email:                                  │
│  ┌──────────────────────────────────────────┐    │
│  │  Subject: Balance Confirmation Request - │    │
│  │           ABC Corp - FY 2025-26          │    │
│  │                                          │    │
│  │  Dear ABC Corp,                          │    │
│  │                                          │    │
│  │  As part of our balance verification for │    │
│  │  [Client Name], we request you to        │    │
│  │  confirm the balance of ₹5,00,000        │    │
│  │  as recorded in our books.               │    │
│  │                                          │    │
│  │  Please find attached the confirmation   │    │
│  │  form. Kindly fill and reply to this     │    │
│  │  email with the completed PDF.           │    │
│  │                                          │    │
│  │  📎 BalanceConfirmation_ABCCorp.pdf       │    │
│  │                                          │    │
│  │  Regards,                                │    │
│  │  [User Name / Contact Person]            │    │
│  │  [Organization Name]                     │    │
│  └──────────────────────────────────────────┘    │
│                                                  │
│       [Cancel]        [Confirm & Send]           │
└─────────────────────────────────────────────────┘
    │
    ▼ (User confirms)
┌─────────────────────────────────────────────────┐
│  SMTP SENDING ENGINE                             │
│                                                  │
│  ┌──────────────────────────────────────────┐    │
│  │  Sending Progress                        │    │
│  │  ████████████░░░░░░░░  25/48 (52%)       │    │
│  │                                          │    │
│  │  ✅ ABC Corp — Sent                       │    │
│  │  ✅ XYZ Ltd — Sent                        │    │
│  │  ❌ PQR Inc — Failed (invalid email)      │    │
│  │  ⏳ DEF Co — Sending...                   │    │
│  │  ⬜ GHI Traders — Queued                  │    │
│  └──────────────────────────────────────────┘    │
│                                                  │
│  For each party:                                 │
│    1. Compose MIME email with PDF attachment      │
│    2. Send via SMTP (TLS)                        │
│    3. Store Message-ID in database               │
│    4. Update status: "Not Sent" → "Sent"         │
│    5. Wait configurable delay (3s default)       │
│    6. On failure: retry up to 3x, then mark fail │
│                                                  │
│  On completion:                                  │
│    → Summary: 47 Sent, 1 Failed                  │
│    → Failed parties highlighted for retry        │
└─────────────────────────────────────────────────┘
```

---

### Phase 4: Automated Reply Listening

```
After emails are sent, the IMAP Listener activates automatically
    │
    ▼
┌─────────────────────────────────────────────────┐
│  IMAP LISTENER ENGINE (Background Process)       │
│                                                  │
│  Loop (every 5 minutes while active):            │
│    1. Connect to Gmail IMAP (SSL/TLS)            │
│    2. Search INBOX for new unread emails          │
│    3. For each new email:                         │
│       a. Extract headers:                        │
│          - From, Subject, Date                   │
│          - In-Reply-To, References               │
│       b. Attempt MATCH:                          │
│          ┌────────────────────────────────┐      │
│          │ Match Strategy (Priority Order)│      │
│          │                                │      │
│          │ 1. In-Reply-To == Message-ID   │      │
│          │    → EXACT MATCH               │      │
│          │                                │      │
│          │ 2. References contains         │      │
│          │    any stored Message-ID       │      │
│          │    → THREAD MATCH              │      │
│          │                                │      │
│          │ 3. Subject contains Batch ID   │      │
│          │    + Sender email matches      │      │
│          │    a known party               │      │
│          │    → FUZZY MATCH               │      │
│          │                                │      │
│          │ 4. No match found              │      │
│          │    → LOG & SKIP                │      │
│          └────────────────────────────────┘      │
│       c. If matched:                             │
│          - Parse email body for keywords         │
│            ("agree","confirm" → Confirmed)       │
│            ("disagree","dispute" → Disputed)     │
│          - Check for PDF attachments             │
│          - Update party status in DB             │
│          - Trigger PDF Scraper (Phase 5)         │
│    4. Update last_polled timestamp               │
│    5. Sleep for polling_interval                 │
│                                                  │
│  Dashboard shows:                                │
│    🟢 Listener Active | Last checked: 09:15 AM   │
└─────────────────────────────────────────────────┘
```

---

### Phase 5: PDF Scraping & Auto-Filing

```
When a matched reply has PDF attachments:
    │
    ▼
┌─────────────────────────────────────────────────┐
│  PDF SCRAPER ENGINE                              │
│                                                  │
│  1. Download attachment from email               │
│  2. Validate it's a real PDF (magic bytes check) │
│     - First 4 bytes should be: %PDF              │
│     - If not PDF → log warning, skip             │
│  3. Generate standardized filename:              │
│     "BC2026_ABCCorp_Confirmed_20260219.pdf"      │
│  4. Determine destination folder:                │
│     ┌────────────────────────────────┐           │
│     │ Status     │ Folder            │           │
│     │────────────┼───────────────────│           │
│     │ Confirmed  │ /Confirmed/       │           │
│     │ Disputed   │ /Disputed/        │           │
│     │ Replied    │ /Pending Review/  │           │
│     └────────────────────────────────┘           │
│  5. Save PDF to:                                 │
│     D:\Evidence\{Client}\{BatchID}\              │
│       {StatusFolder}\{filename}.pdf              │
│  6. Update database:                             │
│     - pdf_path = saved file path                 │
│     - pdf_downloaded = true                      │
│     - reply_date = email date                    │
│  7. If duplicate → save as _v2, _v3, etc.        │
│                                                  │
│  Audit Evidence Vault now shows the new PDF      │
└─────────────────────────────────────────────────┘
```

---

### Phase 6: Dashboard Review & Management

```
USER views the Dashboard at any point during the process
    │
    ▼
┌─────────────────────────────────────────────────────────────────────┐
│  BATCH: BC-2026-001 | Client: Sample Pvt Ltd | FY: 2025-26        │
│                                                                    │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐          │
│  │ 📧 SENT   │  │ ✅ CONF.  │  │ 🔴 DISP.  │  │ 🟡 PEND.  │          │
│  │    48     │  │    32    │  │     3    │  │    13    │          │
│  └──────────┘  └──────────┘  └──────────┘  └──────────┘          │
│                                                                    │
│  ┌────────────────────────────────────────────────────────────┐    │
│  │ # │ Party      │ Balance   │ Status    │ Reply   │ Actions│    │
│  │───┼────────────┼───────────┼───────────┼─────────┼────────│    │
│  │ 1 │ ABC Corp   │ 5,00,000  │🟢Confirmed│ 20 Feb  │ 📄 View│    │
│  │ 2 │ XYZ Ltd    │ 3,25,000  │🟡 Pending │ —       │ 🔁 Rem.│    │
│  │ 3 │ PQR Inc    │ 1,50,000  │🔴Disputed │ 21 Feb  │ 📄 View│    │
│  │ 4 │ DEF Co     │ 2,10,000  │🟡 Pending │ —       │ 🔁 Rem.│    │
│  │ 5 │ GHI Trade  │ 80,000    │🟢Confirmed│ 19 Feb  │ 📄 View│    │
│  └────────────────────────────────────────────────────────────┘    │
│                                                                    │
│  [Send Reminders to Pending] [Export Report] [Download All PDFs]  │
└─────────────────────────────────────────────────────────────────────┘
```

**User Actions Available:**
| Action | Effect |
|---|---|
| **View Document** | Opens the filed PDF in the embedded viewer or system default |
| **Send Reminder** | Queues a reminder email for the specific party |
| **Mark as Disputed** | Manually override status to Disputed |
| **Resend** | Re-sends the original confirmation email |
| **Export Report** | Downloads an Excel summary of the batch status |
| **Download All PDFs** | Zips all filed PDFs for the batch |

---

### Phase 7: Reminder Automation

```
Automatic or manual trigger for pending parties
    │
    ▼
┌─────────────────────────────────────────────────┐
│  REMINDER ENGINE                                 │
│                                                  │
│  For each PENDING party where:                   │
│    days_since_sent >= reminder_threshold AND      │
│    reminder_count < max_reminders (3)            │
│                                                  │
│  1. Select reminder template based on level:     │
│     Level 1 (Day 7): "Gentle Reminder"           │
│     Level 2 (Day 14): "Follow-up Request"        │
│     Level 3 (Day 21): "Final Notice"             │
│                                                  │
│  2. Compose and send reminder email              │
│     - Reference original email thread            │
│     - Re-attach the confirmation PDF             │
│                                                  │
│  3. Update database:                             │
│     - reminder_count += 1                        │
│     - last_reminder_date = today                 │
│                                                  │
│  4. Log the reminder in activity log             │
│                                                  │
│  Dashboard updates:                              │
│    Party row shows "Reminder 1 sent on 26 Feb"   │
└─────────────────────────────────────────────────┘
```

---

### Phase 8: Final Archiving & Export

```
When all confirmations are resolved (or deadline reached):
    │
    ▼
┌─────────────────────────────────────────────────┐
│  BATCH FINALIZATION                              │
│                                                  │
│  1. USER clicks [Finalize Batch]                 │
│                                                  │
│  2. System generates:                            │
│     a. Summary Report (Excel):                   │
│        - All parties with final statuses         │
│        - Dates of confirmation/dispute           │
│        - Reminder history                        │
│     b. Confirmation Rate: 32/48 = 66.7%          │
│     c. Follow-up Required: 16 parties            │
│                                                  │
│  3. Audit Evidence folder structure:             │
│     📁 D:\Evidence\SamplePvtLtd\BC2026001\      │
│        📁 Sent\                                   │
│           📄 BC_ABCCorp_Sent.pdf                  │
│           📄 BC_XYZLtd_Sent.pdf                   │
│           📄 ... (48 files)                       │
│        📁 Confirmed\                              │
│           📄 BC_ABCCorp_Confirmed_20260220.pdf    │
│           📄 ... (32 files)                       │
│        📁 Disputed\                               │
│           📄 BC_PQRInc_Disputed_20260221.pdf      │
│           📄 ... (3 files)                        │
│        📁 Pending\                                │
│           (empty — or copies of originals)        │
│        📄 BatchSummaryReport.xlsx                 │
│        📄 ActivityLog.txt                         │
│                                                  │
│  4. Batch status → "Finalized"                   │
│     (Read-only from this point)                  │
└─────────────────────────────────────────────────┘
```

---

## 3. State Machine — Party Status Transitions

```
                          ┌─────────────────┐
                          │   NOT CREATED    │
                          └────────┬────────┘
                                   │ Excel Import
                                   ▼
                          ┌─────────────────┐
                          │   NOT SENT  ⬜   │
                          └────────┬────────┘
                                   │ Email Sent Successfully
                                   ▼
                          ┌─────────────────┐
                     ┌────│    SENT  📧      │────┐
                     │    └────────┬────────┘    │
                     │             │              │
                     │   Reply     │    No Reply  │
                     │   Detected  │    (Auto)    │
                     │             │              │
                     ▼             │              ▼
              ┌──────────┐        │       ┌──────────┐
              │ CONFIRMED│        │       │ REMINDER │
              │   🟢     │        │       │  SENT 🔔 │
              └──────────┘        │       └────┬─────┘
                                  │            │
                     ┌────────────┘            │ (Up to 3x)
                     │                         │
                     ▼                         ▼
              ┌──────────┐             ┌──────────┐
              │ DISPUTED │             │ PENDING  │
              │   🔴     │             │   🟡     │
              └──────────┘             └──────────┘
                     │                         │
                     │    ┌──────────┐         │
                     └───▶│FINALIZED │◀────────┘
                          │   📁     │
                          └──────────┘
```

---

## 4. Error Flows

### 4.1 Email Send Failure
```
Send attempt fails
    → Retry (up to 3 times with exponential backoff)
        → If all retries fail:
            → Mark party as "Send Failed"
            → Show error in dashboard (red icon)
            → User can manually retry or fix email and resend
```

### 4.2 IMAP Connection Failure
```
IMAP poll fails
    → Log error with timestamp
    → Show "⚠️ Listener Disconnected" in dashboard header
    → Auto-retry connection on next poll cycle
    → If 5 consecutive failures:
        → Pause listener
        → Notify user: "Email listener paused. Check your internet connection."
```

### 4.3 Unmatched Replies
```
Reply detected but no match found
    → Store in "Unmatched Replies" queue
    → Show notification badge on dashboard
    → User can manually match to a party
```

### 4.4 Corrupt PDF Attachment
```
Attachment fails PDF validation
    → Log warning: "Non-PDF attachment from {sender}"
    → Save raw attachment to /Quarantine/ folder
    → Mark party as "Reply Received (No Valid PDF)"
    → User can manually review and override
```

---

## 5. Concurrency & Background Tasks

| Task | Runs As | Trigger |
|---|---|---|
| Excel Parsing | Synchronous | User uploads file |
| PDF Generation | Async (background thread) | User clicks "Generate" |
| Email Sending | Async (background thread) | User clicks "Send" |
| IMAP Listener | Background daemon thread | Auto-starts when batch has sent emails |
| PDF Scraping | Triggered by listener | On reply detection |
| Reminder Sending | Scheduled (daily check) | Automatic based on rules |

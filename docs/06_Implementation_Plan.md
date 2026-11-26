# Implementation Plan
## Confirmexa — 2-Week Phased Roadmap
**Version:** 2.0  
**Date:** 2026-02-25  
**Start Date:** 2026-02-19 (Wednesday)  
**Target Completion:** 2026-03-05 (Thursday)  
**Working Days:** 10 (excluding weekends)

---

## Overview

The implementation is divided into **4 phases** across 2 weeks, progressing from foundational infrastructure to final UI polish:

```
WEEK 1                                          WEEK 2
┌─────────────────────────────────┐  ┌─────────────────────────────────┐
│ Phase 1      │ Phase 2          │  │ Phase 3          │ Phase 4      │
│ Foundation   │ Core Engine      │  │ Automation       │ UI + Polish  │
│ (Days 1–2)   │ (Days 3–5)       │  │ (Days 6–8)       │ (Days 9–10)  │
│              │                  │  │                  │              │
│ • Project    │ • Excel Parser   │  │ • IMAP Listener  │ • Dashboard  │
│   Setup      │ • PDF Generator  │  │ • PDF Scraper    │ • Evidence   │
│ • Database   │ • SMTP Sender    │  │ • Reminder Engine│   Vault      │
│ • Config     │ • Email Templates│  │ • Background     │ • Settings   │
│ • API        │ • Batch CRUD     │   │   Scheduler      │ • Testing    │
│   Skeleton   │                  │  │                  │ • Bug Fixes  │
└─────────────────────────────────┘  └─────────────────────────────────┘
```

---

## Phase 1: Foundation (Days 1–2)
**Feb 19–20 | Wednesday–Thursday**

### Goal
Set up the complete project structure, database, configuration system, and a working API skeleton with the frontend shell.

---

### Day 1 — Project Scaffolding & Database (Feb 19, Wednesday)

#### Morning (3 hours)

| # | Task | Description | Output |
|---|---|---|---|
| 1.1 | **Create directory structure** | Set up `backend/`, `frontend/`, `docs/` as defined in Tech Stack document | All folders and empty `__init__.py` files |
| 1.2 | **Initialize Python environment** | Create `venv`, install dependencies from `requirements.txt` | Working virtual environment |
| 1.3 | **Create `run.py`** | Entry point script that starts Flask + Waitress on `localhost:5000` | App starts and shows "Hello World" |
| 1.4 | **Create `config.py`** | Configuration management: read/write settings, path resolution | Config class with defaults |
| 1.5 | **Create `encryption.py`** | Fernet key generation, encrypt/decrypt functions for credentials | `encrypt_credentials()`, `decrypt_credentials()` |

#### Afternoon (4 hours)

| # | Task | Description | Output |
|---|---|---|---|
| 1.6 | **Create `database.py`** | SQLite connection manager, schema initialization, migration runner | `init_db()`, `get_db()`, all tables created |
| 1.7 | **Write full schema SQL** | Implement all 6 tables from Schema document with triggers and indexes | `schema.sql` file executed on first run |
| 1.8 | **Create `models.py`** | Lightweight data access wrappers for each table (CRUD operations) | `BatchModel`, `PartyModel`, `EmailLogModel`, etc. |
| 1.9 | **Verify database** | Write and run a quick test script that creates a batch, adds parties, verifies triggers | DB working with triggers firing correctly |

**Day 1 Deliverable:** ✅ Flask app starts, database initializes with all tables, config/encryption modules work.

---

### Day 2 — API Skeleton & Frontend Shell (Feb 20, Thursday)

#### Morning (3 hours)

| # | Task | Description | Output |
|---|---|---|---|
| 2.1 | **Create Flask route blueprints** | Set up `batch_routes.py`, `party_routes.py`, `settings_routes.py`, `listener_routes.py`, `evidence_routes.py` | All blueprints registered |
| 2.2 | **Implement CRUD for batches** | `GET /api/batches`, `POST /api/batches`, `GET /api/batches/:id`, `PUT /api/batches/:id`, `DELETE /api/batches/:id` | Full CRUD with JSON responses |
| 2.3 | **Implement CRUD for parties** | `GET /api/batches/:id/parties`, `POST /api/batches/:id/parties`, `PUT /api/parties/:id`, `DELETE /api/parties/:id` | Party management endpoints |
| 2.4 | **Implement settings endpoints** | `GET /api/settings`, `PUT /api/settings`, `POST /api/settings/test-connection` | Settings read/write + connection test |

#### Afternoon (4 hours)

| # | Task | Description | Output |
|---|---|---|---|
| 2.5 | **Create `index.html`** | SPA shell with the app layout grid (sidebar + header + main area) | Blank page with correct layout structure |
| 2.6 | **Create `main.css`** | Full design system from Frontend Guidelines: variables, typography, spacing | All CSS custom properties defined |
| 2.7 | **Create sidebar CSS + HTML** | Sidebar component matching reference screenshot | Functional sidebar with navigation items |
| 2.8 | **Create `app.js` + router** | Hash-based SPA router, sidebar click handlers, view switching | Navigate between empty views via sidebar |
| 2.9 | **Create `api.js`** | Fetch API wrapper for all backend endpoints | `api.batches.list()`, etc. all functional |
| 2.10 | **Serve frontend via Flask** | Configure Flask to serve static files from `frontend/` directory | Frontend accessible at `localhost:5000` |

**Day 2 Deliverable:** ✅ Full API CRUD working. SPA shell with sidebar navigation renders. Frontend talks to backend via REST API.

---

## Phase 2: Core Engine (Days 3–5)
**Feb 21–25 | Friday–Tuesday** *(includes weekend break)*

### Goal
Build the three core engines: Excel Parser, PDF Generator, and SMTP Email Sender. The user should be able to import data, generate PDFs, and send emails by end of Phase 2.

---

### Day 3 — Excel Parser & PDF Generator (Feb 21, Friday)

#### Morning (3 hours)

| # | Task | Description | Output |
|---|---|---|---|
| 3.1 | **Create `excel_parser.py`** | Parse `.xlsx` files using `openpyxl`. Auto-detect header row. Map columns. Validate rows. | `parse_trial_balance(file_path)` returns list of party dicts |
| 3.2 | **Create Excel template** | Downloadable `.xlsx` template with headers: Party Name, Email, Balance, GSTIN, Address | `templates/trial_balance_template.xlsx` |
| 3.3 | **Add upload endpoint** | `POST /api/batches/upload` — accept file, parse, return preview data | Upload → parse → JSON preview |
| 3.4 | **Add batch creation from upload** | `POST /api/batches/create-from-upload` — create batch + parties from parsed data | One-click batch creation |

#### Afternoon (4 hours)

| # | Task | Description | Output |
|---|---|---|---|
| 3.5 | **Create `pdf_generator.py`** | Generate fillable confirmation PDFs using `reportlab` | `generate_confirmation_pdf(party_data, template_config)` |
| 3.6 | **Design PDF template** | Professional confirmation letter layout: firm header, party details, balance, reply section with checkboxes, signature area, confirmation ID | Beautiful PDF template |
| 3.7 | **Add PDF generation endpoint** | `POST /api/batches/:id/generate-pdfs` — bulk generate PDFs for all parties in batch | All PDFs generated and paths stored in DB |
| 3.8 | **Create `evidence_manager.py`** | Folder structure creation: `{root}/{client}/{batch}/Sent/`, `Confirmed/`, `Disputed/`, `Pending/` | Auto-create evidence folder hierarchy |

**Day 3 Deliverable:** ✅ Excel upload → Parse → Review → Create Batch → Generate PDFs pipeline works end-to-end.

---

### Day 4 — SMTP Email Sender (Feb 24, Monday)

#### Morning (3 hours)

| # | Task | Description | Output |
|---|---|---|---|
| 4.1 | **Create `email_sender.py`** | SMTP engine: connect, authenticate, send MIME emails with PDF attachments | `send_confirmation_email(party, pdf_path, config)` |
| 4.2 | **Implement rate limiting** | Configurable delay between sends, Gmail daily limit awareness | Rate-limited sending with progress |
| 4.3 | **Implement retry logic** | Exponential backoff (3 retries), partial batch resume | Failed emails retried, progress resumable |

#### Afternoon (4 hours)

| # | Task | Description | Output |
|---|---|---|---|
| 4.4 | **Create email templates** | HTML email templates: confirmation request, reminder L1/L2/L3 | Professional email bodies with merge fields |
| 4.5 | **Implement merge fields** | Replace `{{party_name}}`, `{{balance}}`, `{{confirmation_date}}` in templates | Personalized email content |
| 4.6 | **Add bulk send endpoint** | `POST /api/batches/:id/send` — send all unsent parties in batch | Batch send with progress tracking |
| 4.7 | **Implement Message-ID storage** | Store SMTP `Message-ID` header in `parties.message_id` and `email_logs` | Reply matching groundwork laid |
| 4.8 | **Add send progress API** | `GET /api/batches/:id/send-progress` — real-time progress during batch send | Frontend can poll for progress updates |

**Day 4 Deliverable:** ✅ User can send bulk confirmation emails with PDF attachments via Gmail SMTP. Full email audit trail logged.

---

### Day 5 — Batch Management UI (Feb 25, Tuesday)

#### Morning (3 hours)

| # | Task | Description | Output |
|---|---|---|---|
| 5.1 | **Build batch list view** | `batches.js` — table of all batches with status, counts, actions | Batch listing page |
| 5.2 | **Build "New Batch" wizard** | 3-step modal: Upload Excel → Review Data → Configure & Create | Interactive batch creation flow |
| 5.3 | **Build batch detail view** | Party table with all columns, status tags, action buttons | Detailed party list view |

#### Afternoon (4 hours)

| # | Task | Description | Output |
|---|---|---|---|
| 5.4 | **Build summary cards** | Reusable summary card component: Total, Confirmed, Disputed, Pending | 4 cards at top of batch detail |
| 5.5 | **Build send confirmation dialog** | Preview email, confirm send, show progress bar | Send flow with real-time progress |
| 5.6 | **Build status tags** | Color-coded status badges matching design system | Green/Yellow/Red/Grey tags in table |
| 5.7 | **Wire up all batch operations** | Connect all batch UI to backend API: create, send, view parties | Complete batch management workflow |
| 5.8 | **Test Excel → Send flow** | End-to-end test: upload Excel → create batch → generate PDFs → send emails | Full happy path verified |

**Day 5 Deliverable:** ✅ Complete batch management UI. User can create batches from Excel, generate PDFs, and send emails — all via the web interface.

---

## Phase 3: Automation Engine (Days 6–8)
**Feb 26–28 | Wednesday–Friday**

### Goal
Build the IMAP listener, PDF scraper, and reminder engine. The tool becomes fully automated: send → listen → download → file → remind.

---

### Day 6 — IMAP Listener (Feb 26, Wednesday)

#### Morning (3 hours)

| # | Task | Description | Output |
|---|---|---|---|
| 6.1 | **Create `email_listener.py`** | IMAP engine: connect via SSL, search inbox, fetch new emails | `poll_inbox()` returns new emails |
| 6.2 | **Implement email matching** | Match incoming emails using `In-Reply-To` → `Message-ID`. Fallback: subject + sender | `match_reply(email_headers)` returns party_id or None |
| 6.3 | **Implement status detection** | Parse email body for keywords: "agree"/"confirm" → Confirmed, "disagree"/"dispute" → Disputed | `detect_reply_status(body)` returns status string |

#### Afternoon (4 hours)

| # | Task | Description | Output |
|---|---|---|---|
| 6.4 | **Integrate APScheduler** | Background job that runs IMAP poll every N minutes | Scheduler starts with app |
| 6.5 | **Add listener control endpoints** | `POST /api/listener/start`, `POST /api/listener/stop`, `GET /api/listener/status` | Listener controllable via API |
| 6.6 | **Handle unmatched replies** | Store unmatched emails in a separate queue for manual review | Unmatched reply handling |
| 6.7 | **Test with real Gmail** | Send a test confirmation, reply to it, verify listener detects and matches | End-to-end listener test passed |

**Day 6 Deliverable:** ✅ IMAP listener polls Gmail, detects replies, matches to parties, updates statuses automatically.

---

### Day 7 — PDF Scraper & Reminder Engine (Feb 27, Thursday)

#### Morning (3 hours)

| # | Task | Description | Output |
|---|---|---|---|
| 7.1 | **Create `pdf_scraper.py`** | Download PDF attachments from matched reply emails | `download_attachments(email_uid)` returns file paths |
| 7.2 | **PDF validation** | Check magic bytes (`%PDF`), reject non-PDFs | `validate_pdf(file_path)` returns bool |
| 7.3 | **Standardized naming & filing** | Rename: `{BatchID}_{Party}_{Status}_{Date}.pdf`. Save to correct status folder | Auto-filed PDFs in evidence structure |
| 7.4 | **Duplicate handling** | Detect existing PDFs, save new versions with `_v2`, `_v3` suffix | Version tracking for duplicate replies |

#### Afternoon (4 hours)

| # | Task | Description | Output |
|---|---|---|---|
| 7.5 | **Create `reminder_engine.py`** | Logic to identify parties needing reminders based on configurable thresholds | `get_parties_needing_reminder()` returns list |
| 7.6 | **Reminder email templates** | 3 levels of reminder emails with escalating urgency | `templates/email_reminder_l1.html`, `_l2.html`, `_l3.html` |
| 7.7 | **Scheduled reminder check** | APScheduler job that runs daily to send due reminders | Reminders sent automatically on schedule |
| 7.8 | **Add manual reminder trigger** | `POST /api/parties/:id/send-reminder` — send reminder to specific party | Manual reminder from UI |
| 7.9 | **Integration test** | Full cycle: send → reply detected → PDF downloaded → status updated → reminder due | Complete automation verified |

**Day 7 Deliverable:** ✅ Reply PDFs auto-downloaded and filed. Reminders auto-sent on schedule. Full automation pipeline operational.

---

### Day 8 — Automation UI & Activity Log (Feb 28, Friday)

#### Morning (3 hours)

| # | Task | Description | Output |
|---|---|---|---|
| 8.1 | **Listener status indicator** | Header bar shows: 🟢 Active / 🔴 Stopped with last poll time | Real-time listener status in UI |
| 8.2 | **Listener controls** | Start/Stop/Restart buttons in dashboard or settings | User controls listener from UI |
| 8.3 | **Activity log view** | Chronological log of all system actions: sent, received, filed, errors | Scrollable activity feed |

#### Afternoon (4 hours)

| # | Task | Description | Output |
|---|---|---|---|
| 8.4 | **Real-time status updates** | Polling mechanism  to refresh party statuses when listener detects new replies | Dashboard updates automatically when replies arrive |
| 8.5 | **Send reminder from table** | "Send Reminder" button on each pending party row | One-click reminder per party |
| 8.6 | **Batch reminder send** | "Send Reminders to All Pending" button on batch detail page | Bulk reminder capability |
| 8.7 | **Error notification system** | Toast notifications for: send failures, listener errors, filing errors | User alerted to issues immediately |

**Day 8 Deliverable:** ✅ Automation fully visible in UI. User can monitor listener, view activity log, and send reminders manually or automatically.

---

## Phase 4: UI Polish & Final Integration (Days 9–10)
**Mar 3–4 | Monday–Tuesday** *(includes weekend break)*

### Goal
Build the remaining UI views (Dashboard, Evidence Vault, Vendor Master, Settings), polish the design to match the reference screenshot, and perform comprehensive testing.

---

### Day 9 — Remaining Views (Mar 3, Monday)

#### Morning (3 hours)

| # | Task | Description | Output |
|---|---|---|---|
| 9.1 | **Build Dashboard view** | Overview page: aggregate summary cards (all batches), recent activity, quick actions | Home dashboard |
| 9.2 | **Build Vendor Master view** | Searchable list of all parties across all batches. Deduplicated. Edit contact info. | Centralized vendor directory |
| 9.3 | **Build Settings view** | Email configuration form, organization profile form (with profile type selection), evidence path selector, polling config | Fully functional settings page |

#### Afternoon (4 hours)

| # | Task | Description | Output |
|---|---|---|---|
| 9.4 | **Build Evidence Vault view** | Folder tree browser + file list + PDF preview (via PDF.js or system open) | File management within the app |
| 9.5 | **Build export functionality** | "Export Report" button: generates Excel summary of batch status | `.xlsx` download with styled report |
| 9.6 | **Connection test UI** | "Test Connection" button in settings with success/failure feedback | SMTP/IMAP test from UI |
| 9.7 | **Template download** | "Download Template" button on new batch screen | Excel template download |

**Day 9 Deliverable:** ✅ All 5 views (Dashboard, Batches, Vendors, Evidence, Settings) functional and styled.

---

### Day 10 — Polish, Testing & Documentation (Mar 4, Tuesday)

#### Morning (3 hours)

| # | Task | Description | Output |
|---|---|---|---|
| 10.1 | **UI polish pass** | Review every screen against reference screenshot. Fix spacing, shadows, borders, fonts. | Pixel-perfect UI matching reference |
| 10.2 | **Responsive behavior** | Test sidebar collapse, card reflow, table scroll at different window sizes | Graceful resize behavior |
| 10.3 | **Error handling review** | Verify every API call has proper error handling and user-facing messages | No silent failures |
| 10.4 | **Loading states** | Add spinners/skeletons for all async operations (send, poll, generate) | Professional loading UX |

#### Afternoon (4 hours)

| # | Task | Description | Output |
|---|---|---|---|
| 10.5 | **End-to-end testing** | Full workflow test: Setup → Import → Generate → Send → Reply → Download → File → Remind → Export | Complete happy path verified |
| 10.6 | **Edge case testing** | Test: empty batches, duplicate parties, missing emails, corrupt PDFs, network failures | Edge cases handled gracefully |
| 10.7 | **Write README.md** | Setup instructions, prerequisites, usage guide | User documentation |
| 10.8 | **Final review & cleanup** | Remove debug logs, clean up console.logs, verify no hardcoded credentials | Production-ready codebase |

**Day 10 Deliverable:** ✅ Production-ready Confirmexa. Fully functional, polished, documented.

---

## Post-Launch (Day 11+, if time permits)

| Priority | Enhancement | Effort |
|---|---|---|
| P1 | Add batch duplication (copy settings from previous batch) | 2 hours |
| P1 | Keyboard shortcuts (Ctrl+N for new batch, Ctrl+S for send) | 1 hour |
| P2 | Add confirmation rate chart (Chart.js) to dashboard | 3 hours |
| P2 | Batch comparison view (this year vs. last year) | 4 hours |
| P2 | PyInstaller bundling for single `.exe` distribution | 4 hours |
| P3 | Multi-language email templates | 4 hours |
| P3 | Print-friendly batch report | 2 hours |

---

## Risk Mitigation & Contingency Plan

| Risk | Impact | Contingency |
|---|---|---|
| **Gmail blocks sends during testing** | High | Use a dedicated test Gmail account. Keep sends under 50/day during dev. |
| **IMAP matching fails for forwarded replies** | Medium | Implement subject+sender fallback matching (Day 6). Add manual match UI. |
| **`reportlab` PDF complexity** | Medium | Start with simple text-based PDF. Enhance design incrementally. |
| **Frontend takes longer than estimated** | Medium | Phase 4 has buffer. Can defer Evidence Vault viewer to post-launch. |
| **Rate limiting delays send testing** | Low | Use 1-second delays during dev (not 3 seconds). Test with small batches (5 parties). |

---

## Daily Standup Checkpoints

Each day should end with:
1. ✅ **What was completed** — list of tasks finished
2. ⚠️ **What's blocked** — any issues preventing progress
3. 📋 **Tomorrow's plan** — top 3 priorities for next day
4. 🔬 **Demo** — quick demo of new functionality (even if partial)

---

## Definition of Done (DoD)

A task is considered "done" when:
- [ ] Code is written and tested manually
- [ ] API endpoints return correct responses for success AND error cases
- [ ] UI component matches the reference screenshot aesthetic
- [ ] Activity log entries are created for significant actions
- [ ] No console errors or unhandled exceptions
- [ ] Code is clean (no debug logs, no commented-out code)

---

## Summary Timeline

| Day | Date | Phase | Key Milestone |
|---|---|---|---|
| 1 | Feb 19 (Wed) | Foundation | Project setup, database, encryption |
| 2 | Feb 20 (Thu) | Foundation | API skeleton, frontend shell, sidebar |
| 3 | Feb 21 (Fri) | Core Engine | Excel parser, PDF generator |
| — | Feb 22–23 | *Weekend* | — |
| 4 | Feb 24 (Mon) | Core Engine | SMTP email sender |
| 5 | Feb 25 (Tue) | Core Engine | Batch management UI |
| 6 | Feb 26 (Wed) | Automation | IMAP listener |
| 7 | Feb 27 (Thu) | Automation | PDF scraper, reminder engine |
| 8 | Feb 28 (Fri) | Automation | Automation UI, activity log |
| — | Mar 1–2 | *Weekend* | — |
| 9 | Mar 3 (Mon) | UI + Polish | All remaining views |
| 10 | Mar 4 (Tue) | UI + Polish | Final testing, docs, cleanup |

**✅ Target: Fully functional, production-ready tool by March 4, 2026.**

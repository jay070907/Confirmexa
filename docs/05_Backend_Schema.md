# Backend Database Schema
## Confirmexa — SQLite Database Design
**Version:** 2.0  
**Date:** 2026-02-25  
**Database:** SQLite 3 (WAL mode)  
**File:** `./data/balance_confirmation.db`

---

## 1. Entity Relationship Diagram

```
┌──────────────────┐       ┌──────────────────┐       ┌──────────────────┐
│     BATCHES      │       │     PARTIES      │       │   EMAIL_LOGS     │
│──────────────────│       │──────────────────│       │──────────────────│
│ PK batch_id      │──┐    │ PK party_id      │──┐    │ PK log_id        │
│    client_name   │  │    │ FK batch_id      │  │    │ FK party_id      │
│    financial_year│  │    │    party_name    │  │    │    message_id    │
│    conf_type     │  └───▶│    email         │  └───▶│    direction     │
│    conf_date     │       │    balance_amount│       │    subject       │
│    status        │       │    status        │       │    body_preview  │
│    created_at    │       │    sent_date     │       │    sent_at       │
│    updated_at    │       │    reply_date    │       │    status        │
└──────────────────┘       │    reminder_count│       │    error_message │
                           │    created_at    │       │    created_at    │
                           └──────────────────┘       └──────────────────┘
                                    │
                                    │
                           ┌────────▼─────────┐       ┌──────────────────┐
                           │   ATTACHMENTS    │       │  ACTIVITY_LOG    │
                           │──────────────────│       │──────────────────│
                           │ PK attachment_id │       │ PK log_id        │
                           │ FK party_id      │       │ FK batch_id      │
                           │ FK email_log_id  │       │ FK party_id      │
                           │    filename      │       │    action        │
                           │    file_path     │       │    details       │
                           │    file_size     │       │    created_at    │
                           │    is_valid_pdf  │       └──────────────────┘
                           │    direction     │
                           │    created_at    │
                           └──────────────────┘

                           ┌──────────────────┐
                           │  APP_SETTINGS    │
                           │──────────────────│
                           │ PK key           │
                           │    value         │
                           │    updated_at    │
                           └──────────────────┘
```

---

## 2. Table Definitions

### 2.1 `batches` — Confirmation Batch Master

Stores metadata for each batch of balance confirmations. A batch represents one audit engagement's confirmation exercise.

```sql
CREATE TABLE IF NOT EXISTS batches (
    batch_id        TEXT PRIMARY KEY,           -- UUID v4 (e.g., "BC-2026-001")
    client_name     TEXT NOT NULL,              -- Audit client name
    financial_year  TEXT NOT NULL,              -- e.g., "2025-26"
    confirmation_type TEXT NOT NULL DEFAULT 'debtors',  -- 'debtors', 'creditors', 'banks'
    confirmation_date TEXT NOT NULL,            -- Date on the confirmation letter (ISO 8601)
    
    total_parties   INTEGER DEFAULT 0,         -- Denormalized count
    sent_count      INTEGER DEFAULT 0,         -- Denormalized count
    confirmed_count INTEGER DEFAULT 0,         -- Denormalized count
    disputed_count  INTEGER DEFAULT 0,         -- Denormalized count
    pending_count   INTEGER DEFAULT 0,         -- Denormalized count
    
    email_subject_template TEXT,               -- Email subject with merge fields
    email_body_template    TEXT,               -- Email body HTML with merge fields
    
    status          TEXT NOT NULL DEFAULT 'draft',  -- 'draft', 'ready', 'sending', 'active', 'finalized'
    notes           TEXT,                      -- Free-text notes
    
    evidence_path   TEXT,                      -- Root path for this batch's evidence folder
    
    created_at      TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Index for listing batches by status and date
CREATE INDEX idx_batches_status ON batches(status);
CREATE INDEX idx_batches_created ON batches(created_at DESC);
```

**Field Details:**

| Field | Type | Constraints | Description |
|---|---|---|---|
| `batch_id` | TEXT | PK | Human-readable ID format: `BC-{YEAR}-{SEQ}` (e.g., `BC-2026-001`) |
| `client_name` | TEXT | NOT NULL | Name of the audit client |
| `financial_year` | TEXT | NOT NULL | Financial year (e.g., "2025-26") |
| `confirmation_type` | TEXT | NOT NULL, DEFAULT 'debtors' | Type: `debtors`, `creditors`, `banks` |
| `confirmation_date` | TEXT | NOT NULL | ISO 8601 date on the confirmation letter |
| `total_parties` | INTEGER | DEFAULT 0 | Denormalized party count for fast dashboard queries |
| `sent_count` | INTEGER | DEFAULT 0 | Denormalized sent count |
| `confirmed_count` | INTEGER | DEFAULT 0 | Denormalized confirmed count |
| `disputed_count` | INTEGER | DEFAULT 0 | Denormalized disputed count |
| `pending_count` | INTEGER | DEFAULT 0 | Denormalized pending count |
| `email_subject_template` | TEXT | NULLABLE | Email subject line with `{{party_name}}`, `{{balance}}` placeholders |
| `email_body_template` | TEXT | NULLABLE | Email body HTML with merge fields |
| `status` | TEXT | NOT NULL, DEFAULT 'draft' | Batch lifecycle state |
| `evidence_path` | TEXT | NULLABLE | Absolute path to the batch's evidence folder |
| `created_at` | TEXT | NOT NULL | Auto-set on creation |
| `updated_at` | TEXT | NOT NULL | Auto-updated on modification |

**Batch Status State Machine:**
```
draft → ready → sending → active → finalized
                  │
                  └→ (returns to 'active' when sending completes)
```

---

### 2.2 `parties` — Individual Party / Counterparty Records

Each row represents one party in a batch that needs a balance confirmation.

```sql
CREATE TABLE IF NOT EXISTS parties (
    party_id        TEXT PRIMARY KEY,           -- UUID v4
    batch_id        TEXT NOT NULL,              -- FK → batches.batch_id
    
    -- Party Details
    party_name      TEXT NOT NULL,              -- Business name
    email           TEXT,                       -- Primary email address
    email_cc        TEXT,                       -- CC addresses (comma-separated)
    balance_amount  REAL NOT NULL DEFAULT 0,    -- Balance as per books
    balance_type    TEXT DEFAULT 'Dr',          -- 'Dr' (debit/receivable) or 'Cr' (credit/payable)
    gstin           TEXT,                       -- GST Identification Number (optional)
    pan             TEXT,                       -- PAN (optional)
    address         TEXT,                       -- Mailing address (optional)
    
    -- Confirmation Status
    status          TEXT NOT NULL DEFAULT 'not_sent',  -- See status enum below
    
    -- Email Tracking
    message_id      TEXT,                       -- SMTP Message-ID of the sent confirmation email
    sent_date       TEXT,                       -- When the confirmation was sent (ISO 8601)
    reply_date      TEXT,                       -- When a reply was received
    reply_message_id TEXT,                      -- Message-ID of the reply email
    
    -- Reply Content
    reply_status    TEXT,                       -- 'agree', 'disagree', 'unclear'
    reply_balance   REAL,                       -- Balance as stated by the party
    reply_remarks   TEXT,                       -- Party's remarks/comments
    
    -- Reminder Tracking
    reminder_count  INTEGER DEFAULT 0,          -- Number of reminders sent (max 3)
    last_reminder_date TEXT,                    -- Date of last reminder sent
    
    -- PDF Tracking
    sent_pdf_path   TEXT,                       -- Path to the generated confirmation PDF
    reply_pdf_path  TEXT,                       -- Path to the received/downloaded reply PDF
    
    -- Metadata
    notes           TEXT,                       -- Auditor's notes for this party
    is_excluded     INTEGER DEFAULT 0,          -- 1 = excluded from reminders
    
    created_at      TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at      TEXT NOT NULL DEFAULT (datetime('now')),
    
    FOREIGN KEY (batch_id) REFERENCES batches(batch_id) ON DELETE CASCADE
);

-- Indexes for common queries
CREATE INDEX idx_parties_batch ON parties(batch_id);
CREATE INDEX idx_parties_status ON parties(status);
CREATE INDEX idx_parties_message_id ON parties(message_id);
CREATE INDEX idx_parties_email ON parties(email);
CREATE INDEX idx_parties_batch_status ON parties(batch_id, status);
```

**Party Status Enum:**

| Status | Description | Color |
|---|---|---|
| `not_sent` | Party added but email not yet sent | ⬜ Grey |
| `send_failed` | Email send attempted but failed | 🔴 Red |
| `sent` | Confirmation email sent successfully | 📧 Blue |
| `reminder_sent` | At least one reminder has been sent | 🔔 Orange |
| `replied` | Reply received but not yet categorized | 📬 Purple |
| `confirmed` | Party confirmed the balance (agree) | 🟢 Green |
| `disputed` | Party disputed the balance (disagree) | 🔴 Red |
| `no_response` | No response after all reminders exhausted | ⚫ Dark Grey |

---

### 2.3 `email_logs` — Complete Email Audit Trail

Every email sent or received is logged here for full traceability.

```sql
CREATE TABLE IF NOT EXISTS email_logs (
    log_id          TEXT PRIMARY KEY,           -- UUID v4
    party_id        TEXT NOT NULL,              -- FK → parties.party_id
    batch_id        TEXT NOT NULL,              -- FK → batches.batch_id (denormalized for fast queries)
    
    -- Email Details
    direction       TEXT NOT NULL,              -- 'outbound' or 'inbound'
    email_type      TEXT NOT NULL,              -- 'confirmation', 'reminder_1', 'reminder_2', 'reminder_3', 'reply'
    
    message_id      TEXT,                       -- SMTP/IMAP Message-ID header
    in_reply_to     TEXT,                       -- In-Reply-To header (for replies)
    references_header TEXT,                     -- References header (for threading)
    
    from_email      TEXT NOT NULL,              -- Sender email
    to_email        TEXT NOT NULL,              -- Recipient email
    cc_email        TEXT,                       -- CC addresses
    subject         TEXT,                       -- Email subject line
    body_preview    TEXT,                       -- First 500 chars of body text
    
    -- Attachment Info
    has_attachments INTEGER DEFAULT 0,          -- Boolean: 1 if has attachments
    attachment_count INTEGER DEFAULT 0,         -- Number of attachments
    
    -- Status
    status          TEXT NOT NULL DEFAULT 'queued',  -- 'queued', 'sent', 'delivered', 'failed', 'received'
    error_message   TEXT,                       -- Error details if failed
    retry_count     INTEGER DEFAULT 0,          -- Number of retry attempts
    
    sent_at         TEXT,                       -- Actual send/receive timestamp
    created_at      TEXT NOT NULL DEFAULT (datetime('now')),
    
    FOREIGN KEY (party_id) REFERENCES parties(party_id) ON DELETE CASCADE,
    FOREIGN KEY (batch_id) REFERENCES batches(batch_id) ON DELETE CASCADE
);

-- Indexes
CREATE INDEX idx_email_logs_party ON email_logs(party_id);
CREATE INDEX idx_email_logs_batch ON email_logs(batch_id);
CREATE INDEX idx_email_logs_message_id ON email_logs(message_id);
CREATE INDEX idx_email_logs_direction ON email_logs(direction);
CREATE INDEX idx_email_logs_type ON email_logs(email_type);
```

---

### 2.4 `attachments` — File Attachment Records

Tracks all attachments (sent PDFs and received reply documents).

```sql
CREATE TABLE IF NOT EXISTS attachments (
    attachment_id   TEXT PRIMARY KEY,           -- UUID v4
    party_id        TEXT NOT NULL,              -- FK → parties.party_id
    email_log_id    TEXT,                       -- FK → email_logs.log_id (NULL if manually uploaded)
    batch_id        TEXT NOT NULL,              -- FK → batches.batch_id (denormalized)
    
    -- File Details
    original_filename TEXT NOT NULL,            -- Original filename from email or generation
    stored_filename TEXT NOT NULL,              -- Standardized filename after filing
    file_path       TEXT NOT NULL,              -- Absolute path to the file on disk
    file_size       INTEGER,                    -- Size in bytes
    mime_type       TEXT DEFAULT 'application/pdf',
    
    -- Classification
    direction       TEXT NOT NULL,              -- 'outbound' (sent) or 'inbound' (received)
    attachment_type TEXT NOT NULL,              -- 'confirmation_letter', 'reply_document', 'supporting_doc'
    
    -- Validation
    is_valid_pdf    INTEGER DEFAULT 1,          -- 1 = valid PDF, 0 = failed validation
    validation_error TEXT,                      -- Error message if validation failed
    
    -- Version tracking
    version         INTEGER DEFAULT 1,          -- For duplicate handling (_v1, _v2)
    
    created_at      TEXT NOT NULL DEFAULT (datetime('now')),
    
    FOREIGN KEY (party_id) REFERENCES parties(party_id) ON DELETE CASCADE,
    FOREIGN KEY (email_log_id) REFERENCES email_logs(log_id) ON DELETE SET NULL,
    FOREIGN KEY (batch_id) REFERENCES batches(batch_id) ON DELETE CASCADE
);

-- Indexes
CREATE INDEX idx_attachments_party ON attachments(party_id);
CREATE INDEX idx_attachments_batch ON attachments(batch_id);
CREATE INDEX idx_attachments_direction ON attachments(direction);
CREATE INDEX idx_attachments_type ON attachments(attachment_type);
```

---

### 2.5 `activity_log` — System-Wide Audit Trail

Logs every significant action for compliance and debugging.

```sql
CREATE TABLE IF NOT EXISTS activity_log (
    log_id          INTEGER PRIMARY KEY AUTOINCREMENT,
    batch_id        TEXT,                       -- FK → batches.batch_id (NULL for system-level actions)
    party_id        TEXT,                       -- FK → parties.party_id (NULL for batch-level actions)
    
    -- Action Details
    action          TEXT NOT NULL,              -- Action code (see enum below)
    category        TEXT NOT NULL DEFAULT 'system',  -- 'batch', 'party', 'email', 'file', 'settings', 'system'
    details         TEXT,                       -- JSON string with additional context
    
    -- Actor
    actor           TEXT DEFAULT 'system',      -- 'user' or 'system'
    
    created_at      TEXT NOT NULL DEFAULT (datetime('now')),
    
    FOREIGN KEY (batch_id) REFERENCES batches(batch_id) ON DELETE SET NULL,
    FOREIGN KEY (party_id) REFERENCES parties(party_id) ON DELETE SET NULL
);

-- Indexes
CREATE INDEX idx_activity_batch ON activity_log(batch_id);
CREATE INDEX idx_activity_action ON activity_log(action);
CREATE INDEX idx_activity_category ON activity_log(category);
CREATE INDEX idx_activity_created ON activity_log(created_at DESC);
```

**Activity Action Codes:**

| Code | Category | Description |
|---|---|---|
| `BATCH_CREATED` | batch | New batch created from Excel import |
| `BATCH_UPDATED` | batch | Batch metadata modified |
| `BATCH_FINALIZED` | batch | Batch marked as complete |
| `BATCH_DELETED` | batch | Batch deleted |
| `PARTY_ADDED` | party | Party added to batch |
| `PARTY_UPDATED` | party | Party record modified |
| `PARTY_STATUS_CHANGED` | party | Status transition (e.g., sent → confirmed) |
| `PARTY_EXCLUDED` | party | Party excluded from reminders |
| `EMAIL_SENT` | email | Confirmation email sent |
| `EMAIL_FAILED` | email | Email send failed |
| `EMAIL_RETRY` | email | Email send retried |
| `REPLY_DETECTED` | email | Reply email matched to a party |
| `REPLY_UNMATCHED` | email | Reply email could not be matched |
| `REMINDER_SENT` | email | Reminder email sent |
| `PDF_GENERATED` | file | Confirmation PDF generated |
| `PDF_DOWNLOADED` | file | Reply PDF downloaded from email |
| `PDF_FILED` | file | PDF filed into evidence folder |
| `PDF_VALIDATION_FAILED` | file | Downloaded file failed PDF validation |
| `LISTENER_STARTED` | system | IMAP listener activated |
| `LISTENER_STOPPED` | system | IMAP listener deactivated |
| `LISTENER_ERROR` | system | IMAP listener encountered an error |
| `SETTINGS_UPDATED` | settings | App settings modified |
| `CONNECTION_TEST` | settings | SMTP/IMAP connection test performed |
| `EXPORT_GENERATED` | file | Status report exported |

---

### 2.6 `app_settings` — Key-Value Configuration Store

Stores app-level settings. Credentials are stored encrypted in a separate `config.enc` file.

```sql
CREATE TABLE IF NOT EXISTS app_settings (
    key             TEXT PRIMARY KEY,           -- Setting key
    value           TEXT,                       -- Setting value (JSON-encoded for complex values)
    updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Pre-populated default settings
INSERT OR IGNORE INTO app_settings (key, value) VALUES
    ('smtp_host', '"smtp.gmail.com"'),
    ('smtp_port', '587'),
    ('imap_host', '"imap.gmail.com"'),
    ('imap_port', '993'),
    ('send_delay_seconds', '3'),
    ('max_retries', '3'),
    ('polling_interval_minutes', '5'),
    ('max_reminders', '3'),
    ('reminder_day_1', '7'),
    ('reminder_day_2', '14'),
    ('reminder_day_3', '21'),
    ('profile_type', '""'),
    ('organization_name', '""'),
    ('contact_person', '""'),
    ('designation', '""'),
    ('frn', '""'),
    ('membership_no', '""'),
    ('organization_address', '""'),
    ('organization_logo', '""'),
    ('evidence_root_path', '""'),
    ('auto_start_listener', '0'),
    ('email_signature', '""'),
    ('default_pdf_template', '"business"');
```

---

## 3. Database Initialization Script

```sql
-- Enable WAL mode for better concurrent performance
PRAGMA journal_mode=WAL;

-- Enable foreign keys
PRAGMA foreign_keys=ON;

-- Optimize for local single-user usage
PRAGMA synchronous=NORMAL;
PRAGMA cache_size=-64000;  -- 64MB cache
PRAGMA temp_store=MEMORY;

-- Create all tables (order matters for foreign keys)
-- 1. batches (no dependencies)
-- 2. parties (depends on batches)
-- 3. email_logs (depends on parties, batches)
-- 4. attachments (depends on parties, email_logs, batches)
-- 5. activity_log (depends on batches, parties)
-- 6. app_settings (no dependencies)
```

---

## 4. Common Queries

### 4.1 Dashboard Summary (All Batches)

```sql
SELECT 
    SUM(total_parties) as total_parties,
    SUM(sent_count) as total_sent,
    SUM(confirmed_count) as total_confirmed,
    SUM(disputed_count) as total_disputed,
    SUM(pending_count) as total_pending
FROM batches
WHERE status != 'draft';
```

### 4.2 Batch Detail with Parties

```sql
SELECT 
    p.party_id,
    p.party_name,
    p.email,
    p.balance_amount,
    p.balance_type,
    p.status,
    p.sent_date,
    p.reply_date,
    p.reminder_count,
    p.reply_balance,
    p.reply_remarks,
    p.sent_pdf_path,
    p.reply_pdf_path
FROM parties p
WHERE p.batch_id = ?
ORDER BY p.party_name ASC;
```

### 4.3 Pending Parties for Reminders

```sql
SELECT 
    p.party_id,
    p.party_name,
    p.email,
    p.message_id,
    p.sent_date,
    p.reminder_count,
    p.last_reminder_date,
    p.sent_pdf_path,
    b.batch_id,
    b.email_subject_template,
    b.email_body_template
FROM parties p
JOIN batches b ON p.batch_id = b.batch_id
WHERE p.status IN ('sent', 'reminder_sent')
    AND p.is_excluded = 0
    AND p.reminder_count < (SELECT CAST(value AS INTEGER) FROM app_settings WHERE key = 'max_reminders')
    AND julianday('now') - julianday(COALESCE(p.last_reminder_date, p.sent_date)) >= 
        CASE p.reminder_count
            WHEN 0 THEN (SELECT CAST(value AS INTEGER) FROM app_settings WHERE key = 'reminder_day_1')
            WHEN 1 THEN (SELECT CAST(value AS INTEGER) FROM app_settings WHERE key = 'reminder_day_2') 
                        - (SELECT CAST(value AS INTEGER) FROM app_settings WHERE key = 'reminder_day_1')
            WHEN 2 THEN (SELECT CAST(value AS INTEGER) FROM app_settings WHERE key = 'reminder_day_3')
                        - (SELECT CAST(value AS INTEGER) FROM app_settings WHERE key = 'reminder_day_2')
        END
    AND b.status = 'active';
```

### 4.4 Match Incoming Email to Party

```sql
-- Primary match: by In-Reply-To header
SELECT p.party_id, p.party_name, p.batch_id
FROM parties p
WHERE p.message_id = ?;  -- ? = In-Reply-To header from incoming email

-- Fallback match: by sender email + active batch
SELECT p.party_id, p.party_name, p.batch_id
FROM parties p
JOIN batches b ON p.batch_id = b.batch_id
WHERE p.email = ?          -- ? = From email of incoming
    AND b.status = 'active'
    AND p.status IN ('sent', 'reminder_sent');
```

### 4.5 Batch Status Recalculation (Trigger)

```sql
-- Called after any party status change to update denormalized counts
UPDATE batches SET
    total_parties = (SELECT COUNT(*) FROM parties WHERE batch_id = ?),
    sent_count = (SELECT COUNT(*) FROM parties WHERE batch_id = ? AND status NOT IN ('not_sent', 'send_failed')),
    confirmed_count = (SELECT COUNT(*) FROM parties WHERE batch_id = ? AND status = 'confirmed'),
    disputed_count = (SELECT COUNT(*) FROM parties WHERE batch_id = ? AND status = 'disputed'),
    pending_count = (SELECT COUNT(*) FROM parties WHERE batch_id = ? AND status IN ('sent', 'reminder_sent', 'replied')),
    updated_at = datetime('now')
WHERE batch_id = ?;
```

### 4.6 Activity Log — Recent Actions

```sql
SELECT 
    al.log_id,
    al.action,
    al.category,
    al.details,
    al.actor,
    al.created_at,
    b.client_name,
    p.party_name
FROM activity_log al
LEFT JOIN batches b ON al.batch_id = b.batch_id
LEFT JOIN parties p ON al.party_id = p.party_id
ORDER BY al.created_at DESC
LIMIT 50;
```

### 4.7 Evidence Vault — Files by Batch

```sql
SELECT 
    a.attachment_id,
    a.original_filename,
    a.stored_filename,
    a.file_path,
    a.file_size,
    a.direction,
    a.attachment_type,
    a.is_valid_pdf,
    a.version,
    a.created_at,
    p.party_name,
    p.status as party_status
FROM attachments a
JOIN parties p ON a.party_id = p.party_id
WHERE a.batch_id = ?
ORDER BY a.direction, p.party_name;
```

---

## 5. Data Integrity Rules

### 5.1 Cascading Deletes

| Parent | Child | On Delete |
|---|---|---|
| `batches` | `parties` | CASCADE (delete all parties in batch) |
| `parties` | `email_logs` | CASCADE (delete all email logs for party) |
| `parties` | `attachments` | CASCADE (delete attachment records) |
| `email_logs` | `attachments` (via `email_log_id`) | SET NULL (keep attachment, remove log reference) |
| `batches` | `activity_log` | SET NULL (keep log, remove batch reference) |
| `parties` | `activity_log` | SET NULL (keep log, remove party reference) |

### 5.2 Triggers

```sql
-- Auto-update 'updated_at' timestamp on batches
CREATE TRIGGER trg_batches_updated_at
AFTER UPDATE ON batches
BEGIN
    UPDATE batches SET updated_at = datetime('now') WHERE batch_id = NEW.batch_id;
END;

-- Auto-update 'updated_at' timestamp on parties
CREATE TRIGGER trg_parties_updated_at
AFTER UPDATE ON parties
BEGIN
    UPDATE parties SET updated_at = datetime('now') WHERE party_id = NEW.party_id;
END;

-- Log party status changes automatically
CREATE TRIGGER trg_party_status_change
AFTER UPDATE OF status ON parties
WHEN OLD.status != NEW.status
BEGIN
    INSERT INTO activity_log (batch_id, party_id, action, category, details, actor)
    VALUES (
        NEW.batch_id,
        NEW.party_id,
        'PARTY_STATUS_CHANGED',
        'party',
        json_object('from', OLD.status, 'to', NEW.status),
        'system'
    );
END;

-- Recalculate batch counts after party status change
CREATE TRIGGER trg_batch_recount
AFTER UPDATE OF status ON parties
BEGIN
    UPDATE batches SET
        confirmed_count = (SELECT COUNT(*) FROM parties WHERE batch_id = NEW.batch_id AND status = 'confirmed'),
        disputed_count = (SELECT COUNT(*) FROM parties WHERE batch_id = NEW.batch_id AND status = 'disputed'),
        pending_count = (SELECT COUNT(*) FROM parties WHERE batch_id = NEW.batch_id AND status IN ('sent', 'reminder_sent', 'replied')),
        sent_count = (SELECT COUNT(*) FROM parties WHERE batch_id = NEW.batch_id AND status NOT IN ('not_sent', 'send_failed'))
    WHERE batch_id = NEW.batch_id;
END;
```

---

## 6. Migration Strategy

Since this is SQLite with no ORM, migrations are handled via a simple version table:

```sql
CREATE TABLE IF NOT EXISTS schema_version (
    version     INTEGER PRIMARY KEY,
    description TEXT,
    applied_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Insert current version
INSERT OR IGNORE INTO schema_version (version, description) 
VALUES (1, 'Initial schema — batches, parties, email_logs, attachments, activity_log, app_settings');
```

### Migration Pattern (Python)
```python
MIGRATIONS = [
    {
        'version': 1,
        'description': 'Initial schema',
        'sql': '...'  # All CREATE TABLE statements
    },
    # Future migrations:
    # {
    #     'version': 2,
    #     'description': 'Add party_group column',
    #     'sql': 'ALTER TABLE parties ADD COLUMN party_group TEXT;'
    # }
]

def run_migrations(db_connection):
    current = get_current_version(db_connection)
    for migration in MIGRATIONS:
        if migration['version'] > current:
            db_connection.executescript(migration['sql'])
            db_connection.execute(
                'INSERT INTO schema_version (version, description) VALUES (?, ?)',
                (migration['version'], migration['description'])
            )
    db_connection.commit()
```

---

## 7. Backup Strategy

```python
import shutil
from datetime import datetime

def backup_database(db_path, backup_dir):
    """Create a timestamped backup of the database."""
    timestamp = datetime.now().strftime('%Y%m%d_%H%M%S')
    backup_name = f'balance_confirmation_backup_{timestamp}.db'
    backup_path = os.path.join(backup_dir, backup_name)
    
    # SQLite online backup (safe even while db is in use)
    shutil.copy2(db_path, backup_path)
    
    # Keep only last 10 backups
    backups = sorted(glob.glob(os.path.join(backup_dir, '*.db')))
    for old_backup in backups[:-10]:
        os.remove(old_backup)
    
    return backup_path
```

---

## 8. Performance Considerations

| Concern | Solution |
|---|---|
| **Denormalized counts in `batches`** | Avoids expensive COUNT queries on every dashboard load. Updated via triggers. |
| **WAL journal mode** | Allows concurrent reads while writing. Critical for IMAP listener running alongside UI queries. |
| **Composite index on `(batch_id, status)`** | Optimizes the most common query pattern: "all parties in batch X with status Y". |
| **Index on `message_id`** | Fast O(1) lookup when matching incoming emails to parties. |
| **64MB cache** | Ensures the entire database fits in memory for batches up to ~500 parties. |
| **`NORMAL` synchronous mode** | Slightly faster writes. Acceptable risk for local single-user tool (data loss only on OS crash). |

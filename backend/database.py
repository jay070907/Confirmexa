"""
Database initialization and connection management.
Uses SQLite with WAL mode for concurrent read/write support.
"""

import json
import sqlite3
import logging
from pathlib import Path

from backend.config import Config

logger = logging.getLogger(__name__)

# Thread-local database connection (Flask handles per-request)
_connection = None

SCHEMA_SQL = """
-- ================================================================
-- CONFIRMEXA — DATABASE SCHEMA v1
-- ================================================================

-- Enable WAL mode
PRAGMA journal_mode=WAL;
PRAGMA foreign_keys=ON;
PRAGMA synchronous=NORMAL;
PRAGMA cache_size=-64000;
PRAGMA temp_store=MEMORY;

-- ----------------------------------------------------------------
-- 1. BATCHES — Confirmation Batch Master
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS batches (
    batch_id            TEXT PRIMARY KEY,
    client_name         TEXT NOT NULL,
    financial_year      TEXT NOT NULL,
    confirmation_type   TEXT NOT NULL DEFAULT 'debtors',
    confirmation_date   TEXT NOT NULL,

    total_parties       INTEGER DEFAULT 0,
    sent_count          INTEGER DEFAULT 0,
    confirmed_count     INTEGER DEFAULT 0,
    disputed_count      INTEGER DEFAULT 0,
    pending_count       INTEGER DEFAULT 0,

    email_subject_template TEXT,
    email_body_template    TEXT,

    template_id         TEXT DEFAULT '',
    reminder_template_id TEXT DEFAULT '',

    auth_letter_path    TEXT DEFAULT '',

    status              TEXT NOT NULL DEFAULT 'active',
    notes               TEXT,
    evidence_path       TEXT,

    created_at          TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at          TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_batches_status ON batches(status);
CREATE INDEX IF NOT EXISTS idx_batches_created ON batches(created_at DESC);

-- ----------------------------------------------------------------
-- 1b. USERS — Email-based account identity
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
    email           TEXT PRIMARY KEY,
    encrypted_creds TEXT NOT NULL DEFAULT '',
    settings_json   TEXT NOT NULL DEFAULT '{}',
    smtp_host       TEXT DEFAULT 'smtp.gmail.com',
    smtp_port       INTEGER DEFAULT 587,
    imap_host       TEXT DEFAULT 'imap.gmail.com',
    imap_port       INTEGER DEFAULT 993,
    email_provider  TEXT DEFAULT 'gmail',
    last_login_at   TEXT,
    created_at      TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ----------------------------------------------------------------
-- 2. PARTIES — Individual Party Records
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS parties (
    party_id            TEXT PRIMARY KEY,
    batch_id            TEXT NOT NULL,

    party_name          TEXT NOT NULL,
    email               TEXT,
    email_cc            TEXT,
    balance_amount      REAL NOT NULL DEFAULT 0,
    balance_type        TEXT DEFAULT 'Dr',
    gstin               TEXT,
    pan                 TEXT,
    address             TEXT,

    status              TEXT NOT NULL DEFAULT 'not_sent',

    message_id          TEXT,
    sent_date           TEXT,
    reply_date          TEXT,
    reply_message_id    TEXT,

    reply_status        TEXT,
    reply_balance       REAL,
    reply_remarks       TEXT,

    reminder_count      INTEGER DEFAULT 0,
    last_reminder_date  TEXT,

    sent_pdf_path       TEXT,
    reply_pdf_path      TEXT,

    notes               TEXT,
    custom_fields       TEXT,
    is_excluded         INTEGER DEFAULT 0,

    created_at          TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at          TEXT NOT NULL DEFAULT (datetime('now')),

    FOREIGN KEY (batch_id) REFERENCES batches(batch_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_parties_batch ON parties(batch_id);
CREATE INDEX IF NOT EXISTS idx_parties_status ON parties(status);
CREATE INDEX IF NOT EXISTS idx_parties_message_id ON parties(message_id);
CREATE INDEX IF NOT EXISTS idx_parties_email ON parties(email);
CREATE INDEX IF NOT EXISTS idx_parties_batch_status ON parties(batch_id, status);

-- ----------------------------------------------------------------
-- 3. EMAIL_LOGS — Complete Email Audit Trail
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS email_logs (
    log_id              TEXT PRIMARY KEY,
    party_id            TEXT NOT NULL,
    batch_id            TEXT NOT NULL,

    direction           TEXT NOT NULL,
    email_type          TEXT NOT NULL,

    message_id          TEXT,
    in_reply_to         TEXT,
    references_header   TEXT,

    from_email          TEXT NOT NULL,
    to_email            TEXT NOT NULL,
    cc_email            TEXT,
    subject             TEXT,
    body_preview        TEXT,

    has_attachments     INTEGER DEFAULT 0,
    attachment_count    INTEGER DEFAULT 0,

    status              TEXT NOT NULL DEFAULT 'queued',
    error_message       TEXT,
    retry_count         INTEGER DEFAULT 0,

    sent_at             TEXT,
    created_at          TEXT NOT NULL DEFAULT (datetime('now')),

    FOREIGN KEY (party_id) REFERENCES parties(party_id) ON DELETE CASCADE,
    FOREIGN KEY (batch_id) REFERENCES batches(batch_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_email_logs_party ON email_logs(party_id);
CREATE INDEX IF NOT EXISTS idx_email_logs_batch ON email_logs(batch_id);
CREATE INDEX IF NOT EXISTS idx_email_logs_message_id ON email_logs(message_id);
CREATE INDEX IF NOT EXISTS idx_email_logs_direction ON email_logs(direction);

-- ----------------------------------------------------------------
-- 4. ATTACHMENTS — File Attachment Records
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS attachments (
    attachment_id       TEXT PRIMARY KEY,
    party_id            TEXT NOT NULL,
    email_log_id        TEXT,
    batch_id            TEXT NOT NULL,

    original_filename   TEXT NOT NULL,
    stored_filename     TEXT NOT NULL,
    file_path           TEXT NOT NULL,
    file_size           INTEGER,
    mime_type           TEXT DEFAULT 'application/pdf',

    direction           TEXT NOT NULL,
    attachment_type     TEXT NOT NULL,

    is_valid_pdf        INTEGER DEFAULT 1,
    validation_error    TEXT,
    version             INTEGER DEFAULT 1,

    created_at          TEXT NOT NULL DEFAULT (datetime('now')),

    FOREIGN KEY (party_id) REFERENCES parties(party_id) ON DELETE CASCADE,
    FOREIGN KEY (email_log_id) REFERENCES email_logs(log_id) ON DELETE SET NULL,
    FOREIGN KEY (batch_id) REFERENCES batches(batch_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_attachments_party ON attachments(party_id);
CREATE INDEX IF NOT EXISTS idx_attachments_batch ON attachments(batch_id);

-- ----------------------------------------------------------------
-- 5. ACTIVITY_LOG — System-Wide Audit Trail
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS activity_log (
    log_id              INTEGER PRIMARY KEY AUTOINCREMENT,
    batch_id            TEXT,
    party_id            TEXT,

    action              TEXT NOT NULL,
    category            TEXT NOT NULL DEFAULT 'system',
    details             TEXT,
    actor               TEXT DEFAULT 'system',

    created_at          TEXT NOT NULL DEFAULT (datetime('now')),

    FOREIGN KEY (batch_id) REFERENCES batches(batch_id) ON DELETE SET NULL,
    FOREIGN KEY (party_id) REFERENCES parties(party_id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_activity_batch ON activity_log(batch_id);
CREATE INDEX IF NOT EXISTS idx_activity_action ON activity_log(action);
CREATE INDEX IF NOT EXISTS idx_activity_created ON activity_log(created_at DESC);

-- ----------------------------------------------------------------
-- 6. APP_SETTINGS — Key-Value Configuration
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS app_settings (
    key                 TEXT PRIMARY KEY,
    value               TEXT,
    updated_at          TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Default settings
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
    ('default_pdf_template', '"initial_business"');

-- ----------------------------------------------------------------
-- 7. ATTACHMENT TEMPLATES — Reusable Email + PDF Templates
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS attachment_templates (
    template_id         TEXT PRIMARY KEY,
    category            TEXT NOT NULL DEFAULT 'initial',
    name                TEXT NOT NULL,
    description         TEXT DEFAULT '',

    -- Email part
    email_subject       TEXT DEFAULT '',
    email_body          TEXT DEFAULT '',

    -- PDF part
    header_title        TEXT DEFAULT 'Balance Confirmation Request',
    body_template       TEXT DEFAULT '',
    balance_section_title   TEXT DEFAULT 'BALANCE DETAILS',
    response_section_title  TEXT DEFAULT 'YOUR RESPONSE',
    response_instruction    TEXT DEFAULT 'Please review the above balance and indicate your response below. If the balance does not agree, kindly provide details of the difference.',
    confirm_text            TEXT DEFAULT 'I CONFIRM that the above balance is correct.',
    disagree_text           TEXT DEFAULT 'I DO NOT AGREE with the above balance. The balance as per our records is:',
    show_balance_section    INTEGER DEFAULT 1,
    show_response_section   INTEGER DEFAULT 1,
    show_signature_section  INTEGER DEFAULT 1,
    signature_labels        TEXT DEFAULT 'Authorized Signatory|Name|Designation|Date|Seal/Stamp',
    footer_note             TEXT DEFAULT 'This letter is issued for balance confirmation purposes only. Please send your reply directly to the sender at the address/email mentioned above.',

    -- PDF attachment filename pattern (supports merge fields)
    pdf_attachment_name TEXT DEFAULT 'Balance_Confirmation_{{party_name}}',

    is_default          INTEGER DEFAULT 0,
    include_pdf         INTEGER DEFAULT 1,
    created_at          TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at          TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Seed default templates: Initial Confirmation
INSERT OR IGNORE INTO attachment_templates (template_id, category, name, description, email_subject, email_body, header_title, body_template, is_default) VALUES
    ('initial_audit', 'initial', 'Audit Confirmation', 'Formal tone for CAs performing statutory audits',
     'Independent Balance Confirmation as at {{balance_date}} – {{client_name}}',
     'Dear Sir/Madam,

We are currently engaged in the audit of the financial statements of {{client_name}} for the financial year ended {{financial_year}}.

As part of our audit procedures, we are conducting an independent verification of balances outstanding as at {{balance_date}}.

According to the records made available to us by the management of {{client_name}}, the balance outstanding in your account as at the above date is reflected in the enclosed Balance Confirmation Statement.

For your reference and necessary action, we have attached:
1. Authorization Letter issued by {{client_name}} authorizing us to obtain this confirmation
2. Balance Confirmation Letter stating the balance as per the books of {{client_name}}

You are kindly requested to:
• Review the enclosed statement carefully
• Confirm the balance by signing and stamping the Balance Confirmation Letter
• Return the duly signed copy directly to us at {{sender_email}}

In case the balance does not agree with your records, we request you to indicate the balance as per your books along with supporting reconciliation details.

This confirmation is requested solely for audit purposes and does not constitute a demand for payment or an acknowledgment of liability.

We shall appreciate your prompt response to facilitate timely completion of the audit process.

Thanking you for your cooperation.

Yours faithfully,
For and on behalf of
{{organization_name}}
Chartered Accountants

{{contact_person}}
Partner
Email: {{sender_email}}',
     'Balance Confirmation Request',
     'Dear Sir/Madam,

We are conducting an audit of the financial statements of {{client_name}} for the financial year ended {{financial_year}}. As part of our audit procedures, we seek your independent confirmation of the balance outstanding in your account as at {{balance_date}}.

As per the books of account of {{client_name}}, the position of your account as at the above date is as follows:', 1),

    ('initial_business', 'initial', 'Business Confirmation', 'Professional tone for finance teams and companies',
     'Balance Verification Request – {{client_name}}',
     'Dear Sir/Madam,

As part of our periodic balance reconciliation process for the period ending {{confirmation_date}}, we request you to kindly verify the balance outstanding in your account with {{client_name}} as on the above date.

The Balance Verification Statement is attached for your review.

Kindly review the enclosed statement and return a signed copy to us. In case of any discrepancy, please provide details of the difference to facilitate reconciliation.

Your prompt response will be highly appreciated.

Thanking you for your cooperation.

Regards,
{{contact_person}}
{{organization_name}}',
     'BALANCE VERIFICATION',
     'Dear Sir/Madam,

In order to ensure the accuracy of our records, we are conducting a periodic reconciliation of our accounts. We request you to kindly verify the balance standing in your account with {{client_name}} as on {{confirmation_date}}.

According to our books of account, the position of your account as at the above date is as follows:', 1);

-- Seed default templates: Reminders
INSERT OR IGNORE INTO attachment_templates (template_id, category, name, description, email_subject, email_body, header_title, body_template, is_default) VALUES
    ('reminder_first', 'reminder', 'Polite reminder', 'Dynamic follow-up using ordinal numbering',
     '{{Number_of_reminder}} Reminder: Balance Confirmation — {{client_name}}',
     'Dear Sir/Madam,

This is a {{Number_of_reminder}} gentle reminder regarding the balance confirmation shared earlier. We have not yet received your response.

Kindly review the same and confirm at your earliest convenience. In case of any discrepancy, please let us know the details for reconciliation.

We appreciate your prompt attention to this matter.

Regards,
{{contact_person}}
{{organization_name}}',
     'Balance Confirmation — Reminder',
     'Dear Sir/Madam,

We refer to our earlier communication requesting confirmation of the balance in your account with {{client_name}} as on {{confirmation_date}}.

As we have not yet received your response, we request you to kindly confirm the balance of ₹{{balance_amount}} ({{balance_type}}) at your earliest convenience.

Your prompt response will be greatly appreciated.', 1);


-- ----------------------------------------------------------------
-- 8. SCHEMA VERSION TRACKING
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS schema_version (
    version             INTEGER PRIMARY KEY,
    description         TEXT,
    applied_at          TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO schema_version (version, description)
VALUES (1, 'Initial schema — batches, parties, email_logs, attachments, activity_log, app_settings');

-- ----------------------------------------------------------------
-- 9. CUSTOM MERGE FIELDS — User-defined template variables
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS custom_merge_fields (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    field_name      TEXT NOT NULL UNIQUE,
    label           TEXT NOT NULL,
    description     TEXT DEFAULT '',
    example         TEXT DEFAULT '',
    default_value   TEXT DEFAULT '',
    created_at      TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);
"""

# Triggers are created separately because CREATE TRIGGER doesn't support IF NOT EXISTS
TRIGGERS_SQL = """
-- Trigger: Log party status changes
CREATE TRIGGER IF NOT EXISTS trg_party_status_change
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

-- Trigger: Recalculate batch counts after party status change
CREATE TRIGGER IF NOT EXISTS trg_batch_recount_update
AFTER UPDATE OF status ON parties
BEGIN
    UPDATE batches SET
        confirmed_count = (SELECT COUNT(*) FROM parties WHERE batch_id = NEW.batch_id AND status = 'confirmed'),
        disputed_count  = (SELECT COUNT(*) FROM parties WHERE batch_id = NEW.batch_id AND status = 'disputed'),
        pending_count   = (SELECT COUNT(*) FROM parties WHERE batch_id = NEW.batch_id AND status IN ('sent', 'reminder_sent', 'replied')),
        sent_count      = (SELECT COUNT(*) FROM parties WHERE batch_id = NEW.batch_id AND status NOT IN ('not_sent', 'send_failed')),
        reconciliation_pending_count = (SELECT COUNT(*) FROM parties WHERE batch_id = NEW.batch_id AND reconciliation_status = 'pending'),
        reconciliation_resolved_count = (SELECT COUNT(*) FROM parties WHERE batch_id = NEW.batch_id AND reconciliation_status = 'resolved'),
        updated_at      = datetime('now')
    WHERE batch_id = NEW.batch_id;
END;

-- Trigger: Recalculate batch counts after reconciliation status change
CREATE TRIGGER IF NOT EXISTS trg_batch_recount_reconciliation
AFTER UPDATE OF reconciliation_status ON parties
BEGIN
    UPDATE batches SET
        reconciliation_pending_count = (SELECT COUNT(*) FROM parties WHERE batch_id = NEW.batch_id AND reconciliation_status = 'pending'),
        reconciliation_resolved_count = (SELECT COUNT(*) FROM parties WHERE batch_id = NEW.batch_id AND reconciliation_status = 'resolved'),
        updated_at = datetime('now')
    WHERE batch_id = NEW.batch_id;
END;

-- Trigger: Recalculate batch counts after party insert
CREATE TRIGGER IF NOT EXISTS trg_batch_recount_insert
AFTER INSERT ON parties
BEGIN
    UPDATE batches SET
        total_parties = (SELECT COUNT(*) FROM parties WHERE batch_id = NEW.batch_id),
        updated_at    = datetime('now')
    WHERE batch_id = NEW.batch_id;
END;

-- Trigger: Recalculate batch counts after party delete
CREATE TRIGGER IF NOT EXISTS trg_batch_recount_delete
AFTER DELETE ON parties
BEGIN
    UPDATE batches SET
        total_parties   = (SELECT COUNT(*) FROM parties WHERE batch_id = OLD.batch_id),
        confirmed_count = (SELECT COUNT(*) FROM parties WHERE batch_id = OLD.batch_id AND status = 'confirmed'),
        disputed_count  = (SELECT COUNT(*) FROM parties WHERE batch_id = OLD.batch_id AND status = 'disputed'),
        pending_count   = (SELECT COUNT(*) FROM parties WHERE batch_id = OLD.batch_id AND status IN ('sent', 'reminder_sent', 'replied')),
        sent_count      = (SELECT COUNT(*) FROM parties WHERE batch_id = OLD.batch_id AND status NOT IN ('not_sent', 'send_failed')),
        reconciliation_pending_count = (SELECT COUNT(*) FROM parties WHERE batch_id = OLD.batch_id AND reconciliation_status = 'pending'),
        reconciliation_resolved_count = (SELECT COUNT(*) FROM parties WHERE batch_id = OLD.batch_id AND reconciliation_status = 'resolved'),
        updated_at      = datetime('now')
    WHERE batch_id = OLD.batch_id;
END;
"""


def get_db() -> sqlite3.Connection:
    """
    Get a database connection. Creates the database and schema if needed.
    Uses row_factory for dict-like access.
    """
    global _connection

    from flask import g
    if 'db' not in g:
        g.db = _create_connection()
    return g.db


def get_db_direct() -> sqlite3.Connection:
    """
    Get a direct database connection (outside Flask request context).
    Used by background tasks like the IMAP listener.
    """
    return _create_connection()


def _create_connection() -> sqlite3.Connection:
    """Create a new database connection."""
    Config.ensure_directories()
    db_path = str(Config.DB_PATH)

    conn = sqlite3.connect(db_path, timeout=30)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys=ON")
    conn.execute("PRAGMA journal_mode=WAL")
    return conn


def init_db():
    """Initialize the database schema."""
    Config.ensure_directories()
    db_path = str(Config.DB_PATH)

    conn = sqlite3.connect(db_path, timeout=30)
    conn.row_factory = sqlite3.Row

    try:
        # Check if schema already exists
        cursor = conn.execute(
            "SELECT name FROM sqlite_master WHERE type='table' AND name='schema_version'"
        )
        schema_exists = cursor.fetchone() is not None

        if not schema_exists:
            logger.info("Creating database schema for the first time...")
            conn.executescript(SCHEMA_SQL)
            conn.executescript(TRIGGERS_SQL)
            conn.commit()
            logger.info("Database schema created successfully.")
        if True:
            # Ensure triggers exist (safe to re-run)
            conn.executescript(TRIGGERS_SQL)
            conn.commit()

            # ── Migrations for existing databases ──────────────
            # 1. Ensure attachment_templates table exists
            tpl_exists = conn.execute(
                "SELECT name FROM sqlite_master WHERE type='table' AND name='attachment_templates'"
            ).fetchone()
            if not tpl_exists:
                logger.info("Migrating: creating attachment_templates table...")
                conn.executescript(SCHEMA_SQL)  # CREATE IF NOT EXISTS is safe to re-run
                conn.commit()
                logger.info("Migration complete: attachment_templates table created.")
            else:
                # 2. Add any missing columns to attachment_templates
                cols_info = conn.execute("PRAGMA table_info(attachment_templates)").fetchall()
                col_names = {c['name'] for c in cols_info}
                new_cols = {
                    'category':               "TEXT NOT NULL DEFAULT 'initial'",
                    'email_subject':          "TEXT DEFAULT ''",
                    'email_body':             "TEXT DEFAULT ''",
                    'balance_section_title':  "TEXT DEFAULT 'BALANCE DETAILS'",
                    'response_section_title': "TEXT DEFAULT 'YOUR RESPONSE'",
                    'response_instruction':   "TEXT DEFAULT 'Please review the above balance and indicate your response below. If the balance does not agree, kindly provide details of the difference.'",
                    'confirm_text':           "TEXT DEFAULT 'I CONFIRM that the above balance is correct.'",
                    'disagree_text':          "TEXT DEFAULT 'I DO NOT AGREE with the above balance. The balance as per our records is:'",
                    'show_balance_section':   'INTEGER DEFAULT 1',
                    'show_response_section':  'INTEGER DEFAULT 1',
                    'show_signature_section': 'INTEGER DEFAULT 1',
                    'signature_labels':       "TEXT DEFAULT 'Authorized Signatory|Name|Designation|Date|Seal/Stamp'",
                    'footer_note':            "TEXT DEFAULT 'This letter is issued for balance confirmation purposes only. Please send your reply directly to the sender at the address/email mentioned above.'",
                    # Per-template PDF appearance
                    'pdf_color':              "TEXT DEFAULT '#1e2c4d'",
                    'pdf_font_size':          "TEXT DEFAULT 'medium'",
                    'pdf_show_gstin':         'INTEGER DEFAULT 1',
                    'pdf_show_address':       'INTEGER DEFAULT 1',
                    # PDF attachment filename pattern
                    'pdf_attachment_name':    "TEXT DEFAULT 'Balance_Confirmation_{{party_name}}'",
                }
                for col_name, col_def in new_cols.items():
                    if col_name not in col_names:
                        logger.info(f"Migrating: adding column {col_name} to attachment_templates...")
                        conn.execute(f"ALTER TABLE attachment_templates ADD COLUMN {col_name} {col_def}")
                conn.commit()

            # 3. Add template_id to batches if missing (must happen before step 4)
            batch_cols = conn.execute("PRAGMA table_info(batches)").fetchall()
            batch_col_names = {c['name'] for c in batch_cols}
            if 'template_id' not in batch_col_names:
                logger.info("Migrating: adding template_id column to batches...")
                conn.execute("ALTER TABLE batches ADD COLUMN template_id TEXT DEFAULT ''")
                conn.commit()

            # 3b. Add auth_letter_path to batches if missing
            if 'auth_letter_path' not in batch_col_names:
                logger.info("Migrating: adding auth_letter_path column to batches...")
                conn.execute("ALTER TABLE batches ADD COLUMN auth_letter_path TEXT DEFAULT ''")
                conn.commit()

            if tpl_exists:
                # 4. Migrate old template IDs (audit → initial_audit, etc.)
                old_to_new = {'audit': 'initial_audit', 'business': 'initial_business', 'vendor': 'initial_vendor'}
                for old_id, new_id in old_to_new.items():
                    existing = conn.execute("SELECT 1 FROM attachment_templates WHERE template_id = ?", (old_id,)).fetchone()
                    already_new = conn.execute("SELECT 1 FROM attachment_templates WHERE template_id = ?", (new_id,)).fetchone()
                    if existing and not already_new:
                        logger.info(f"Migrating template ID: {old_id} → {new_id}")
                        conn.execute("UPDATE attachment_templates SET template_id = ?, category = 'initial' WHERE template_id = ?", (new_id, old_id))
                        # Also update batches referencing old ID
                        conn.execute("UPDATE batches SET template_id = ? WHERE template_id = ?", (new_id, old_id))
                conn.commit()

                # Also update settings referencing old IDs
                for old_id, new_id in old_to_new.items():
                    conn.execute(
                        "UPDATE app_settings SET value = ? WHERE key = 'default_pdf_template' AND value = ?",
                        (json.dumps(new_id), json.dumps(old_id))
                    )
                conn.commit()

                # 5. Seed reminder defaults if they don't exist
                reminder_exists = conn.execute(
                    "SELECT 1 FROM attachment_templates WHERE template_id = 'reminder_first'"
                ).fetchone()
                if not reminder_exists:
                    logger.info("Seeding reminder default templates...")
                    # Re-run schema SQL to seed (INSERT OR IGNORE is safe)
                    conn.executescript(SCHEMA_SQL)
                    conn.commit()

                # 6. Update reminder email_body to new clean template (one-time migration)
                migration_6_done = conn.execute(
                    "SELECT 1 FROM schema_version WHERE version = 6"
                ).fetchone()
                if not migration_6_done:
                    logger.info("Migration 6: updating reminder template email bodies...")
                    _REMINDER_BODY = (
                        "Dear Sir/Madam,\n\n"
                        "This is a gentle reminder regarding the balance confirmation shared earlier. "
                        "We have not yet received your response.\n\n"
                        "Kindly review the same and confirm at your earliest convenience. "
                        "In case of any discrepancy, please let us know the details for reconciliation.\n\n"
                        "We appreciate your prompt attention to this matter.\n\n"
                        "Regards,\n"
                        "{{contact_person}}"
                    )
                    _REMINDER_BODY_2 = (
                        "Dear Sir/Madam,\n\n"
                        "This is a second reminder regarding the balance confirmation shared earlier. "
                        "We have not yet received your response.\n\n"
                        "Kindly review the same and confirm at your earliest convenience. "
                        "In case of any discrepancy, please let us know the details for reconciliation.\n\n"
                        "We appreciate your prompt attention to this matter.\n\n"
                        "Regards,\n"
                        "{{contact_person}}"
                    )
                    _REMINDER_BODY_3 = (
                        "Dear Sir/Madam,\n\n"
                        "This is a final reminder regarding the balance confirmation shared earlier. "
                        "We have not yet received your response.\n\n"
                        "Kindly review the same and confirm at your earliest convenience. "
                        "In case of any discrepancy, please let us know the details for reconciliation.\n\n"
                        "We appreciate your prompt attention to this matter.\n\n"
                        "Regards,\n"
                        "{{contact_person}}"
                    )
                    _reminder_updates = [
                        ('reminder_first',  'Reminder: Balance Confirmation — {{client_name}}',  _REMINDER_BODY),
                        ('reminder_second', '2nd Reminder: Balance Confirmation — {{client_name}}', _REMINDER_BODY_2),
                        ('reminder_final',  'Final Reminder: Balance Confirmation — {{client_name}}', _REMINDER_BODY_3),
                    ]
                    for tid, subj, body in _reminder_updates:
                        conn.execute(
                            "UPDATE attachment_templates SET email_subject=?, email_body=?, "
                            "updated_at=datetime('now') WHERE template_id=?",
                            (subj, body, tid)
                        )
                    conn.execute(
                        "INSERT OR IGNORE INTO schema_version (version, description) "
                        "VALUES (6, 'Update reminder template email bodies to clean thread-reply text')"
                    )
                    conn.commit()
                    logger.info("Migration 6 complete.")

                # 7. Update initial_audit email to professional auditor template
                migration_7_done = conn.execute(
                    "SELECT 1 FROM schema_version WHERE version = 7"
                ).fetchone()
                if not migration_7_done:
                    logger.info("Migration 7: updating initial_audit email template...")
                    _AUDIT_SUBJECT = (
                        "Independent Balance Confirmation as at {{balance_date}} \u2013 {{client_name}}"
                    )
                    _AUDIT_BODY = (
                        "Dear Sir/Madam,\n\n"
                        "We are currently engaged in the audit of the financial statements of "
                        "{{client_name}} for the financial year ended {{financial_year}}.\n\n"
                        "As part of our audit procedures, we are conducting an independent "
                        "verification of balances outstanding as at {{balance_date}}.\n\n"
                        "According to the records made available to us by the management of "
                        "{{client_name}}, the balance outstanding in your account as at the above "
                        "date is reflected in the enclosed Balance Confirmation Statement.\n\n"
                        "For your reference and necessary action, we have attached:\n"
                        "1. Authorization Letter issued by {{client_name}} authorizing us to "
                        "obtain this confirmation\n"
                        "2. Balance Confirmation Letter stating the balance as per the books of "
                        "{{client_name}}\n\n"
                        "You are kindly requested to:\n"
                        "\u2022 Review the enclosed statement carefully\n"
                        "\u2022 Confirm the balance by signing and stamping the Balance Confirmation Letter\n"
                        "\u2022 Return the duly signed copy directly to us at {{sender_email}}\n\n"
                        "In case the balance does not agree with your records, we request you to "
                        "indicate the balance as per your books along with supporting reconciliation "
                        "details.\n\n"
                        "This confirmation is requested solely for audit purposes and does not "
                        "constitute a demand for payment or an acknowledgment of liability.\n\n"
                        "We shall appreciate your prompt response to facilitate timely completion "
                        "of the audit process.\n\n"
                        "Thanking you for your cooperation.\n\n"
                        "Yours faithfully,\n"
                        "For and on behalf of\n"
                        "{{organization_name}}\n"
                        "Chartered Accountants\n\n"
                        "{{contact_person}}\n"
                        "Partner\n"
                        "Email: {{sender_email}}"
                    )
                    conn.execute(
                        "UPDATE attachment_templates SET email_subject=?, email_body=?, "
                        "updated_at=datetime('now') WHERE template_id='initial_audit'",
                        (_AUDIT_SUBJECT, _AUDIT_BODY)
                    )
                    conn.execute(
                        "INSERT OR IGNORE INTO schema_version (version, description) "
                        "VALUES (7, 'Update initial_audit email to professional auditor template')"
                    )
                    conn.commit()
                    logger.info("Migration 7 complete.")

                # 8. Update PDF body_template for all initial templates to new layout
                migration_8_done = conn.execute(
                    "SELECT 1 FROM schema_version WHERE version = 8"
                ).fetchone()
                if not migration_8_done:
                    logger.info("Migration 8: updating initial template PDF bodies...")
                    _PDF_BODIES = {
                        'initial_audit': (
                            "Dear Sir/Madam,\n\n"
                            "We are currently engaged in the audit of the financial statements of "
                            "{{client_name}} for the financial year ended {{financial_year}}. "
                            "As part of our audit procedures, we seek your independent confirmation "
                            "of the balance outstanding in your account as at {{balance_date}}.\n\n"
                            "As per the books of account of {{client_name}}, the position of your "
                            "account as at the above date is as reflected in the Balance Details "
                            "table below.\n\n"
                            "Kindly confirm the above balance by completing the confirmation section "
                            "and returning this document duly signed directly to us."
                        ),
                        'initial_business': (
                            "Dear Sir/Madam,\n\n"
                            "As part of our periodic balance reconciliation process for the period "
                            "ending {{confirmation_date}}, we request you to kindly confirm and "
                            "verify the balance standing in your account with {{client_name}} as "
                            "on the above date.\n\n"
                            "The balance as per our books is set out in the table below. "
                            "Kindly review, confirm, and return the signed acknowledgement at "
                            "your earliest convenience."
                        ),
                        'initial_vendor': (
                            "Dear Sir/Madam,\n\n"
                            "As part of our vendor statement reconciliation for the period ending "
                            "{{confirmation_date}}, we request you to confirm the outstanding "
                            "balance in your account with {{client_name}} as at the above date.\n\n"
                            "The balance payable as per our books is set out in the table below. "
                            "Kindly review and confirm whether this agrees with your records, or "
                            "provide details of any discrepancies."
                        ),
                    }
                    for tid, body in _PDF_BODIES.items():
                        conn.execute(
                            "UPDATE attachment_templates SET body_template=?, "
                            "updated_at=datetime('now') WHERE template_id=?",
                            (body, tid)
                        )
                    conn.execute(
                        "INSERT OR IGNORE INTO schema_version (version, description) "
                        "VALUES (8, 'Update initial template PDF body_template to new professional layout')"
                    )
                    conn.commit()
                    logger.info("Migration 8 complete.")

                # 9. Add customisable balance table columns + rows to attachment_templates
                migration_9_done = conn.execute(
                    "SELECT 1 FROM schema_version WHERE version = 9"
                ).fetchone()
                if not migration_9_done:
                    logger.info("Migration 9: adding balance_table_columns / balance_table_rows...")
                    for col_sql in [
                        "ALTER TABLE attachment_templates ADD COLUMN balance_table_columns TEXT DEFAULT ''",
                        "ALTER TABLE attachment_templates ADD COLUMN balance_table_rows    TEXT DEFAULT ''",
                    ]:
                        try:
                            conn.execute(col_sql)
                        except Exception:
                            pass  # column already exists
                    conn.execute(
                        "INSERT OR IGNORE INTO schema_version (version, description) "
                        "VALUES (9, 'Add balance_table_columns and balance_table_rows to attachment_templates')"
                    )
                    conn.commit()
                    logger.info("Migration 9 complete.")

                # 10. Update initial_audit PDF body_template to "conducting an audit" wording
                migration_10_done = conn.execute(
                    "SELECT 1 FROM schema_version WHERE version = 10"
                ).fetchone()
                if not migration_10_done:
                    logger.info("Migration 10: updating initial_audit PDF body wording...")
                    _NEW_BODY = (
                        "Dear Sir/Madam,\n\n"
                        "We are conducting an audit of the financial statements of {{client_name}} "
                        "for the financial year ended {{financial_year}}. As part of our audit "
                        "procedures, we seek your independent confirmation of the balance "
                        "outstanding in your account as at {{balance_date}}.\n\n"
                        "As per the books of account of {{client_name}}, the position of your "
                        "account as at the above date is as follows:"
                    )
                    conn.execute(
                        "UPDATE attachment_templates SET body_template=?, "
                        "updated_at=datetime('now') WHERE template_id='initial_audit'",
                        (_NEW_BODY,)
                    )
                    conn.execute(
                        "INSERT OR IGNORE INTO schema_version (version, description) "
                        "VALUES (10, 'Update initial_audit PDF body to conducting wording')"
                    )
                    conn.commit()
                    logger.info("Migration 10 complete.")

                # 11. Add response_closing to attachment_templates
                migration_11_done = conn.execute(
                    "SELECT 1 FROM schema_version WHERE version = 11"
                ).fetchone()
                if not migration_11_done:
                    logger.info("Migration 11: adding response_closing field...")
                    try:
                        conn.execute("ALTER TABLE attachment_templates ADD COLUMN response_closing TEXT DEFAULT ''")
                    except Exception:
                        pass
                    
                    # Update defaults for existing templates
                    default_text = "Kindly confirm the above balance by completing the confirmation below and returning this document duly signed to us."
                    conn.execute("UPDATE attachment_templates SET response_closing=? WHERE response_closing IS NULL OR response_closing=''", (default_text,))
                    
                    conn.execute(
                        "INSERT OR IGNORE INTO schema_version (version, description) "
                        "VALUES (11, 'Add response_closing field to attachment_templates')"
                    )
                    conn.commit()
                    logger.info("Migration 11 complete.")

                # 12. Delete initial_vendor and update initial_business language
                migration_12_done = conn.execute(
                    "SELECT 1 FROM schema_version WHERE version = 12"
                ).fetchone()
                if not migration_12_done:
                    logger.info("Migration 12: cleaning up templates and updating business language...")
                    
                    # Delete Vendor template
                    conn.execute("DELETE FROM attachment_templates WHERE template_id = 'initial_vendor'")
                    
                    # Update Business template
                    _BIZ_SUBJ = "Balance Verification Request – {{client_name}}"
                    _BIZ_EMAIL = (
                        "Dear Sir/Madam,\n\n"
                        "As part of our periodic balance reconciliation process for the period ending "
                        "{{confirmation_date}}, we request you to kindly verify the balance "
                        "outstanding in your account with {{client_name}} as on the above date.\n\n"
                        "The Balance Verification Statement is attached for your review.\n\n"
                        "Kindly review the enclosed statement and return a signed copy to us. "
                        "In case of any discrepancy, please provide details of the difference to "
                        "facilitate reconciliation.\n\n"
                        "Your prompt response will be highly appreciated.\n\n"
                        "Thanking you for your cooperation.\n\n"
                        "Regards,\n"
                        "{{contact_person}}\n"
                        "{{organization_name}}"
                    )
                    _BIZ_PDF_HDR = "BALANCE VERIFICATION"
                    _BIZ_PDF_BODY = (
                        "Dear Sir/Madam,\n\n"
                        "In order to ensure the accuracy of our records, we are conducting a "
                        "periodic reconciliation of our accounts. We request you to kindly verify "
                        "the balance standing in your account with {{client_name}} as on {{confirmation_date}}.\n\n"
                        "According to our books of account, the position of your account as at "
                        "the above date is as follows:"
                    )
                    
                    conn.execute(
                        "UPDATE attachment_templates SET "
                        "email_subject=?, email_body=?, header_title=?, body_template=?, "
                        "updated_at=datetime('now') WHERE template_id='initial_business'",
                        (_BIZ_SUBJ, _BIZ_EMAIL, _BIZ_PDF_HDR, _BIZ_PDF_BODY)
                    )
                    
                    conn.execute(
                        "INSERT OR IGNORE INTO schema_version (version, description) "
                        "VALUES (12, 'Delete initial_vendor and update initial_business language')"
                    )
                    conn.commit()
                    logger.info("Migration 12 complete.")


                # 13. Add pdf_attachment_name to attachment_templates
                migration_13_done = conn.execute(
                    "SELECT 1 FROM schema_version WHERE version = 13"
                ).fetchone()
                if not migration_13_done:
                    logger.info("Migration 13: adding pdf_attachment_name column...")
                    try:
                        conn.execute(
                            "ALTER TABLE attachment_templates ADD COLUMN "
                            "pdf_attachment_name TEXT DEFAULT 'Balance_Confirmation_{{party_name}}'"
                        )
                    except Exception:
                        pass  # column already exists

                    # Set a meaningful default for all existing templates that don't have one yet
                    conn.execute(
                        "UPDATE attachment_templates "
                        "SET pdf_attachment_name = 'Balance_Confirmation_{{party_name}}' "
                        "WHERE pdf_attachment_name IS NULL OR pdf_attachment_name = ''"
                    )
                    conn.execute(
                        "INSERT OR IGNORE INTO schema_version (version, description) "
                        "VALUES (13, 'Add pdf_attachment_name to attachment_templates')"
                    )
                    conn.commit()
                    logger.info("Migration 13 complete.")


                # 14. Add custom_merge_fields table
                migration_14_done = conn.execute(
                    "SELECT 1 FROM schema_version WHERE version = 14"
                ).fetchone()
                if not migration_14_done:
                    logger.info("Migration 14: creating custom_merge_fields table...")
                    conn.execute("""
                        CREATE TABLE IF NOT EXISTS custom_merge_fields (
                            id              INTEGER PRIMARY KEY AUTOINCREMENT,
                            field_name      TEXT NOT NULL UNIQUE,
                            label           TEXT NOT NULL,
                            description     TEXT DEFAULT '',
                            example         TEXT DEFAULT '',
                            default_value   TEXT DEFAULT '',
                            created_at      TEXT NOT NULL DEFAULT (datetime('now')),
                            updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
                        )
                    """)
                    conn.execute(
                        "INSERT OR IGNORE INTO schema_version (version, description) "
                        "VALUES (14, 'Add custom_merge_fields table for user-defined template variables')"
                    )
                    conn.commit()
                    logger.info("Migration 14 complete.")

            # ── Migrations 15+ run unconditionally (outside tpl_exists block) ──

            # 15. Create users table for email-as-login multi-account support
            migration_15_done = conn.execute(
                "SELECT 1 FROM schema_version WHERE version = 15"
            ).fetchone()
            if not migration_15_done:
                logger.info("Migration 15: creating users table...")
                conn.execute("""
                    CREATE TABLE IF NOT EXISTS users (
                        email           TEXT PRIMARY KEY,
                        encrypted_creds TEXT NOT NULL DEFAULT '',
                        settings_json   TEXT NOT NULL DEFAULT '{}',
                        smtp_host       TEXT DEFAULT 'smtp.gmail.com',
                        smtp_port       INTEGER DEFAULT 587,
                        imap_host       TEXT DEFAULT 'imap.gmail.com',
                        imap_port       INTEGER DEFAULT 993,
                        email_provider  TEXT DEFAULT 'gmail',
                        last_login_at   TEXT,
                        created_at      TEXT NOT NULL DEFAULT (datetime('now')),
                        updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
                    )
                """)
                conn.execute(
                    "INSERT OR IGNORE INTO schema_version (version, description) "
                    "VALUES (15, 'Create users table for email-as-login multi-account support')"
                )
                conn.commit()
                logger.info("Migration 15 complete.")

            # 16. Add user_email column to batches, templates, merge_fields, activity_log
            migration_16_done = conn.execute(
                "SELECT 1 FROM schema_version WHERE version = 16"
            ).fetchone()
            if not migration_16_done:
                logger.info("Migration 16: adding user_email scoping columns...")
                for table, col_def in [
                    ('batches',              "ALTER TABLE batches ADD COLUMN user_email TEXT DEFAULT ''"),
                    ('attachment_templates', "ALTER TABLE attachment_templates ADD COLUMN user_email TEXT DEFAULT ''"),
                    ('custom_merge_fields',  "ALTER TABLE custom_merge_fields ADD COLUMN user_email TEXT DEFAULT ''"),
                    ('activity_log',         "ALTER TABLE activity_log ADD COLUMN user_email TEXT DEFAULT ''"),
                ]:
                    try:
                        conn.execute(col_def)
                        logger.info(f"  Added user_email to {table}")
                    except Exception:
                        pass  # column already exists
                conn.execute(
                    "INSERT OR IGNORE INTO schema_version (version, description) "
                    "VALUES (16, 'Add user_email columns for per-account data scoping')"
                )
                conn.commit()
                logger.info("Migration 16 complete.")

            # 17. Add custom_fields column to parties
            migration_17_done = conn.execute(
                "SELECT 1 FROM schema_version WHERE version = 17"
            ).fetchone()
            if not migration_17_done:
                logger.info("Migration 17: adding custom_fields to parties...")
                try:
                    conn.execute("ALTER TABLE parties ADD COLUMN custom_fields TEXT")
                    logger.info("  Added custom_fields to parties")
                except Exception:
                    pass  # column already exists
                conn.execute(
                    "INSERT OR IGNORE INTO schema_version (version, description) "
                    "VALUES (17, 'Add custom_fields JSON column to parties table')"
                )
                conn.commit()
                logger.info("Migration 17 complete.")

            # 18. Add reminder_template_id to batches
            migration_18_done = conn.execute(
                "SELECT 1 FROM schema_version WHERE version = 18"
            ).fetchone()
            if not migration_18_done:
                logger.info("Migration 18: adding reminder_template_id to batches...")
                try:
                    conn.execute("ALTER TABLE batches ADD COLUMN reminder_template_id TEXT DEFAULT ''")
                    logger.info("  Added reminder_template_id to batches")
                except Exception:
                    pass  # column already exists
                conn.execute(
                    "INSERT OR IGNORE INTO schema_version (version, description) "
                    "VALUES (18, 'Add reminder_template_id column to batches table')"
                )
                conn.commit()
                conn.commit()
                logger.info("Migration 18 complete.")

            # 19. Simplify reminder templates
            migration_19_done = conn.execute(
                "SELECT 1 FROM schema_version WHERE version = 19"
            ).fetchone()
            if not migration_19_done:
                logger.info("Migration 19: simplifying reminder templates...")
                
                # Update reminder_first to "Polite reminder" and update body
                new_body = (
                    "Dear Sir/Madam,\n\n"
                    "This is a {{Number_of_reminder}} gentle reminder regarding the balance confirmation shared earlier. "
                    "We have not yet received your response.\n\n"
                    "Kindly review the same and confirm at your earliest convenience. "
                    "In case of any discrepancy, please let us know the details for reconciliation.\n\n"
                    "We appreciate your prompt attention to this matter.\n\n"
                    "Regards,\n"
                    "{{contact_person}}"
                )
                new_subject = "{{Number_of_reminder}} Reminder: Balance Confirmation — {{client_name}}"
                
                conn.execute("""
                    UPDATE attachment_templates 
                    SET name = 'Polite reminder', 
                        email_subject = ?, 
                        email_body = ?,
                        updated_at = datetime('now')
                    WHERE template_id = 'reminder_first'
                """, (new_subject, new_body))
                
                # Delete second and final reminders
                conn.execute("DELETE FROM attachment_templates WHERE template_id IN ('reminder_second', 'reminder_final')")
                
                # Update any batches using deleted templates to use the first one
                conn.execute("UPDATE batches SET reminder_template_id = 'reminder_first' WHERE reminder_template_id IN ('reminder_second', 'reminder_final')")
                
                conn.execute(
                    "INSERT OR IGNORE INTO schema_version (version, description) "
                    "VALUES (19, 'Simplify reminders into a single Polite Reminder template using ordinal field')"
                )
                conn.commit()
                logger.info("Migration 19 complete.")

            # 20. Add Auditor Only Templates category and default template
            migration_20_done = conn.execute(
                "SELECT 1 FROM schema_version WHERE version = 20"
            ).fetchone()
            if not migration_20_done:
                logger.info("Migration 20: adding Auditor Only Templates category and default template...")
                
                # Default Forward template
                _FWD_SUBJ = "Reconciliation Request: Disputed Party Account — {{party_name}}"
                _FWD_BODY = (
                    "Dear Management,\n\n"
                    "During our audit of {{client_name}} for FY {{financial_year}}, we received a "
                    "disputed response for the party {{party_name}}.\n\n"
                    "Kindly look into this and provide a reconciliation or explanation for the difference.\n\n"
                    "Regards,\n"
                    "{{contact_person}}\n"
                    "{{organization_name}}"
                )
                
                conn.execute("""
                    INSERT OR IGNORE INTO attachment_templates (
                        template_id, name, description, category,
                        email_subject, email_body,
                        show_balance_section, show_response_section, show_signature_section,
                        is_default, created_at, updated_at
                    ) VALUES (
                        'auditor_forward_management',
                        'Reconciliation Request to Management',
                        'Template used by Auditors to forward disputed party details to Management for reconciliation.',
                        'auditor_only',
                        ?, ?, 
                        0, 0, 0,
                        1, datetime('now'), datetime('now')
                    )
                """, (_FWD_SUBJ, _FWD_BODY))
                
                conn.execute(
                    "INSERT OR IGNORE INTO schema_version (version, description) "
                    "VALUES (20, 'Add Auditor Only Templates category and Reconciliation Request template')"
                )
                conn.commit()
                logger.info("Migration 20 complete.")

            # 21. Add management_email to batches
            migration_21_done = conn.execute(
                "SELECT 1 FROM schema_version WHERE version = 21"
            ).fetchone()
            if not migration_21_done:
                logger.info("Migration 21: adding management_email column to batches...")
                try:
                    conn.execute("ALTER TABLE batches ADD COLUMN management_email TEXT DEFAULT ''")
                except Exception:
                    pass
                conn.execute(
                    "INSERT OR IGNORE INTO schema_version (version, description) "
                    "VALUES (21, 'Add management_email column to batches table')"
                )
                conn.commit()
                logger.info("Migration 21 complete.")

            # 22. Simplify Auditor Forward template body
            migration_22_done = conn.execute(
                "SELECT 1 FROM schema_version WHERE version = 22"
            ).fetchone()
            if not migration_22_done:
                logger.info("Migration 22: simplifying Auditor Forward template body...")
                _SIMPLE_BODY = (
                    "Dear Management,\n\n"
                    "During our audit of {{client_name}} for FY {{financial_year}}, we received a "
                    "disputed response for the party {{party_name}}.\n\n"
                    "Kindly look into this and provide a reconciliation or explanation for the difference.\n\n"
                    "Regards,\n"
                    "{{contact_person}}\n"
                    "{{organization_name}}"
                )
                conn.execute(
                    "UPDATE attachment_templates SET email_body = ? WHERE template_id = ?",
                    (_SIMPLE_BODY, 'auditor_forward_management')
                )
                conn.execute(
                    "INSERT OR IGNORE INTO schema_version (version, description) "
                    "VALUES (22, 'Simplify Auditor Forward template body')"
                )
                conn.commit()
                logger.info("Migration 22 complete.")

            # 23. Add auditor workflow columns to batches
            migration_23_done = conn.execute(
                "SELECT 1 FROM schema_version WHERE version = 23"
            ).fetchone()
            if not migration_23_done:
                logger.info("Migration 23: adding auditor workflow columns to batches...")
                for col_sql in [
                    "ALTER TABLE batches ADD COLUMN is_auditor INTEGER DEFAULT 0",
                    "ALTER TABLE batches ADD COLUMN cc_management INTEGER DEFAULT 0",
                    "ALTER TABLE batches ADD COLUMN management_cc_emails TEXT DEFAULT ''",
                    "ALTER TABLE batches ADD COLUMN dispute_template_id TEXT DEFAULT ''",
                ]:
                    try:
                        conn.execute(col_sql)
                    except Exception:
                        pass  # column already exists
                conn.execute(
                    "INSERT OR IGNORE INTO schema_version (version, description) "
                    "VALUES (23, 'Add is_auditor, cc_management, management_cc_emails, dispute_template_id to batches')"
                )
                conn.commit()
                logger.info("Migration 23 complete.")

            # 24. Add include_pdf to attachment_templates
            migration_24_done = conn.execute(
                "SELECT 1 FROM schema_version WHERE version = 24"
            ).fetchone()
            if not migration_24_done:
                logger.info("Migration 24: adding include_pdf to attachment_templates...")
                try:
                    conn.execute("ALTER TABLE attachment_templates ADD COLUMN include_pdf INTEGER DEFAULT 1")
                except Exception:
                    pass
                conn.execute(
                    "INSERT OR IGNORE INTO schema_version (version, description) "
                    "VALUES (24, 'Add include_pdf field to attachment_templates')"
                )
                conn.commit()
                logger.info("Migration 24 complete.")

            # 25. Add body column to email_logs
            migration_25_done = conn.execute(
                "SELECT 1 FROM schema_version WHERE version = 25"
            ).fetchone()
            if not migration_25_done:
                logger.info("Migration 25: adding body column to email_logs...")
                try:
                    conn.execute("ALTER TABLE email_logs ADD COLUMN body TEXT")
                    logger.info("  Added body to email_logs")
                except Exception:
                    pass
                conn.execute(
                    "INSERT OR IGNORE INTO schema_version (version, description) "
                    "VALUES (25, 'Add body column to email_logs for full email content')"
                )
                conn.commit()
                logger.info("Migration 25 complete.")

            # 26. Add static template fields to batches
            migration_26_done = conn.execute(
                "SELECT 1 FROM schema_version WHERE version = 26"
            ).fetchone()
            if not migration_26_done:
                logger.info("Migration 26: adding static template fields to batches...")
                try:
                    conn.execute("ALTER TABLE batches ADD COLUMN static_email_subject TEXT")
                    logger.info("  Added static_email_subject to batches")
                except Exception:
                    pass
                try:
                    conn.execute("ALTER TABLE batches ADD COLUMN static_email_body TEXT")
                    logger.info("  Added static_email_body to batches")
                except Exception:
                    pass
                try:
                    conn.execute("ALTER TABLE batches ADD COLUMN static_template_name TEXT")
                    logger.info("  Added static_template_name to batches")
                except Exception:
                    pass
                conn.execute(
                    "INSERT OR IGNORE INTO schema_version (version, description) "
                    "VALUES (26, 'Add static template fields for initial confirmation template freeze')"
                )
                conn.commit()
                logger.info("Migration 26 complete.")

            # 27. Add reconciliation tracking fields to parties
            migration_27_done = conn.execute(
                "SELECT 1 FROM schema_version WHERE version = 27"
            ).fetchone()
            if not migration_27_done:
                logger.info("Migration 27: adding reconciliation tracking fields to parties...")
                try:
                    conn.execute("ALTER TABLE parties ADD COLUMN reconciliation_status TEXT DEFAULT ''")
                    logger.info("  Added reconciliation_status to parties")
                except Exception:
                    pass
                try:
                    conn.execute("ALTER TABLE parties ADD COLUMN reconciliation_forwarded_at TEXT")
                    logger.info("  Added reconciliation_forwarded_at to parties")
                except Exception:
                    pass
                try:
                    conn.execute("ALTER TABLE parties ADD COLUMN reconciliation_response_at TEXT")
                    logger.info("  Added reconciliation_response_at to parties")
                except Exception:
                    pass
                try:
                    conn.execute("ALTER TABLE parties ADD COLUMN reconciliation_response TEXT")
                    logger.info("  Added reconciliation_response to parties")
                except Exception:
                    pass
                try:
                    conn.execute("ALTER TABLE parties ADD COLUMN reconciliation_approved INTEGER DEFAULT 0")
                    logger.info("  Added reconciliation_approved to parties")
                except Exception:
                    pass
                try:
                    conn.execute("ALTER TABLE parties ADD COLUMN reconciliation_notes TEXT")
                    logger.info("  Added reconciliation_notes to parties")
                except Exception:
                    pass
                conn.execute(
                    "INSERT OR IGNORE INTO schema_version (version, description) "
                    "VALUES (27, 'Add reconciliation tracking fields to parties table')"
                )
                conn.commit()
                logger.info("Migration 27 complete.")

            # 28. Add reconciliation counts to batches
            migration_28_done = conn.execute(
                "SELECT 1 FROM schema_version WHERE version = 28"
            ).fetchone()
            if not migration_28_done:
                logger.info("Migration 28: adding reconciliation counts to batches...")
                try:
                    conn.execute("ALTER TABLE batches ADD COLUMN reconciliation_pending_count INTEGER DEFAULT 0")
                    logger.info("  Added reconciliation_pending_count to batches")
                except Exception:
                    pass
                try:
                    conn.execute("ALTER TABLE batches ADD COLUMN reconciliation_resolved_count INTEGER DEFAULT 0")
                    logger.info("  Added reconciliation_resolved_count to batches")
                except Exception:
                    pass
                conn.execute(
                    "INSERT OR IGNORE INTO schema_version (version, description) "
                    "VALUES (28, 'Add reconciliation counts to batches table')"
                )
                conn.commit()
                logger.info("Migration 28 complete.")

            # 29. Add reconciliation_mode to batches
            migration_29_done = conn.execute(
                "SELECT 1 FROM schema_version WHERE version = 29"
            ).fetchone()
            if not migration_29_done:
                logger.info("Migration 29: adding reconciliation_mode column to batches...")
                try:
                    conn.execute("ALTER TABLE batches ADD COLUMN reconciliation_mode TEXT DEFAULT 'mail_to_management'")
                    logger.info("  Added reconciliation_mode to batches")
                except Exception:
                    pass  # column already exists
                conn.execute(
                    "INSERT OR IGNORE INTO schema_version (version, description) "
                    "VALUES (29, 'Add reconciliation_mode column to batches table')"
                )
                conn.commit()
                logger.info("Migration 29 complete.")

            # 30. Add finalization columns to batches
            migration_30_done = conn.execute(
                "SELECT 1 FROM schema_version WHERE version = 30"
            ).fetchone()
            if not migration_30_done:
                logger.info("Migration 30: adding finalization columns to batches...")
                for col_sql in [
                    "ALTER TABLE batches ADD COLUMN finalized_at TEXT DEFAULT NULL",
                    "ALTER TABLE batches ADD COLUMN finalized_by TEXT DEFAULT NULL",
                    "ALTER TABLE batches ADD COLUMN finalization_package_path TEXT DEFAULT NULL",
                    "ALTER TABLE batches ADD COLUMN finalization_notes TEXT DEFAULT NULL",
                ]:
                    try:
                        conn.execute(col_sql)
                    except Exception:
                        pass  # column already exists
                conn.execute(
                    "INSERT OR IGNORE INTO schema_version (version, description) "
                    "VALUES (30, 'Add finalization metadata columns to batches table')"
                )
                conn.commit()
                logger.info("Migration 30 complete.")

            current_version = conn.execute(
                "SELECT MAX(version) as v FROM schema_version"
            ).fetchone()
            logger.info(f"Database already initialized. Schema version: {current_version['v']}")

    except Exception as e:
        logger.error(f"Failed to initialize database: {e}")
        raise
    finally:
        conn.close()


def close_db(e=None):
    """Close the database connection (Flask teardown)."""
    from flask import g
    db = g.pop('db', None)
    if db is not None:
        db.close()

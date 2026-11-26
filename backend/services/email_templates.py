"""
Email Template Engine — Merge field substitution for email subjects and bodies.
Supports {{field_name}} placeholders resolved from batch + party data.

Data sources for merge fields
──────────────────────────────
  profile  — Populated from Organization Profile settings (Configuration → Profile)
  batch    — Set when creating a batch (client name, FY, confirmation date…)
  party    — Comes from the party row — either imported from Excel or entered manually
  auto     — Generated automatically at render time (current date, etc.)
  custom   — User-defined field; value comes from a matching Excel column OR
             the Default Value set in Merge Fields management
"""

import re
import logging
from datetime import datetime

logger = logging.getLogger(__name__)

# ── Default Templates ───────────────────────────────────────
DEFAULT_SUBJECT = "Balance Confirmation — {{client_name}} — FY {{financial_year}}"

DEFAULT_BODY = """Dear Sir/Madam,

We are the Statutory Auditors of {{client_name}}.

In connection with the audit of accounts for the Financial Year {{financial_year}}, we request you to kindly confirm the balance standing in your account as on {{confirmation_date}}, directly to us.

As per the books of {{client_name}}, the balance in your account is:

    Amount : ₹ {{balance_amount}}
    Type   : {{balance_type}} ({{balance_type_full}})

Please find the attached confirmation letter (PDF) for your reference. Kindly review, sign/stamp, and reply to this email with the signed confirmation.

If you agree with the above balance, please reply with "CONFIRMED".
If you do not agree, please reply with "DISPUTED" and the details of the difference.

This is an auto-generated email. Please do not reply to {{client_name}} directly.

Warm regards,
{{organization_name}}
{{contact_person}}

---
Batch: {{batch_id}} | Party: {{party_name}}
This email was sent using Confirmexa.
"""

# ── Merge Field Patterns ────────────────────────────────────
MERGE_PATTERN = re.compile(r'\{\{(\w+)\}\}')


def _format_amount(amount):
    """Format amount with Indian comma system."""
    try:
        amount = float(amount)
        if amount < 0:
            return f"({abs(amount):,.2f})"
        return f"{amount:,.2f}"
    except (ValueError, TypeError):
        return "0.00"


def _format_date_display(date_str):
    """Format date to DD-MMM-YYYY."""
    if not date_str:
        return datetime.now().strftime('%d-%b-%Y')
    try:
        d = datetime.strptime(str(date_str)[:10], '%Y-%m-%d')
        return d.strftime('%d-%b-%Y')
    except ValueError:
        return str(date_str)


def _format_date_month(date_str):
    """Format date to Month YYYY."""
    if not date_str:
        return datetime.now().strftime('%B %Y')
    try:
        d = datetime.strptime(str(date_str)[:10], '%Y-%m-%d')
        return d.strftime('%B %Y')
    except ValueError:
        return str(date_str)


def build_merge_context(party, batch, settings):
    """
    Build the full merge context dict from party, batch, and settings data.

    Resolution order:
      1. Built-in defaults (from party, batch, or settings).
      2. Per-party overrides (from party.custom_fields - either Excel or manual).
      3. Global custom field defaults (from custom_merge_fields table).
    """
    # Balance type is exclusively determined by the party record's balance_type property
    # (provided via bulk import or UI dropdown). We no longer hardcode it based on batch type.
    balance_type = party.get('balance_type')
    
    # Provide a safe fallback if empty/missing
    if not balance_type:
        balance_type = 'Dr'
        
    balance_type_full = 'Debit' if balance_type == 'Dr' else 'Credit'

    ctx = {
        # ── Party fields ──────────────────────────────────────
        'party_name':        party.get('party_name', ''),
        'party_id':          party.get('party_id', ''),
        'email':             party.get('email', ''),
        'email_cc':          party.get('email_cc', ''),
        'balance_amount':    _format_amount(party.get('balance_amount', 0)),
        'balance_raw':       str(party.get('balance_amount', 0)),
        'balance_type':      balance_type,
        'balance_type_full': balance_type_full,
        'address':           party.get('address', ''),
        'notes':             party.get('notes', ''),

        # ── Batch fields ──────────────────────────────────────
        'batch_id':          batch.get('batch_id', ''),
        'client_name':       batch.get('client_name', ''),
        'financial_year':    batch.get('financial_year', ''),
        'confirmation_date': _format_date_display(batch.get('confirmation_date', '')),
        'balance_date':      _format_date_display(batch.get('confirmation_date', '')),
        'confirmation_type': batch.get('confirmation_type', '').title(),

        # ── Organization / Profile fields ─────────────────────
        'organization_name':    settings.get('organization_name', '') or settings.get('firm_name', ''),
        'contact_person':       settings.get('contact_person', ''),
        'designation':          settings.get('designation', ''),
        'organization_address': settings.get('organization_address', ''),
        'sender_email':         settings.get('gmail_address', ''),

        # ── Auto-generated fields ─────────────────────────────
        'current_date':      datetime.now().strftime('%d-%b-%Y'),
        'current_year':      str(datetime.now().year),
        'Number_of_reminder': 'Initial',
    }

    # ── Part 2: Per-party overrides from custom_fields ──────────
    # These come from extra Excel columns or manual entry inputs
    custom_data = party.get('custom_fields') or party.get('extra_fields') or {}
    
    if isinstance(custom_data, str):
        import json
        try:
            custom_data = json.loads(custom_data)
        except Exception:
            custom_data = {}
            
    for key, val in custom_data.items():
        if val not in (None, '') and key not in ctx:
            # Format dates if the key suggests it's a date field
            if 'date' in key.lower():
                ctx[key] = _format_date_display(val)
            else:
                ctx[key] = str(val)

    # ── Part 3: Global custom field defaults ────────────────────
    try:
        try:
            from flask import has_request_context
            from backend.database import get_db, get_db_direct
            if has_request_context():
                db = get_db()
                rows = db.execute(
                    "SELECT field_name, default_value FROM custom_merge_fields"
                ).fetchall()
            else:
                conn = get_db_direct()
                try:
                    rows = conn.execute(
                        "SELECT field_name, default_value FROM custom_merge_fields"
                    ).fetchall()
                finally:
                    conn.close()
        except Exception:
            rows = []

        for row in rows:
            fname = row['field_name']
            # Only use global default if we don't already have a value
            if fname not in ctx or ctx[fname] in (None, ''):
                ctx[fname] = row['default_value'] or ''

    except Exception:
        pass

    return ctx


def render_template(template_str, context):
    """
    Render a template string by replacing {{field}} placeholders.

    Args:
        template_str: Template with {{field_name}} placeholders.
        context: Dict of field_name -> value.

    Returns:
        Rendered string with placeholders replaced.
    """
    if not template_str:
        return ''

    def replacer(match):
        field = match.group(1)
        value = context.get(field, '')
        return str(value) if value else ''

    return MERGE_PATTERN.sub(replacer, template_str)


def render_email(party, batch, settings, email_type='initial'):
    """
    Render the full email subject and body for a party.

    For initial confirmation emails, uses static template content captured at batch creation.
    For reminder/dispute emails, uses dynamic template lookup.

    Args:
        party: Party data
        batch: Batch data
        settings: Settings data
        email_type: 'initial', 'reminder', or 'dispute'

    Returns:
        dict with 'subject' and 'body' keys.
    """
    context = build_merge_context(party, batch, settings)

    if email_type == 'initial':
        # Use static template content captured at batch creation
        subject_template = batch.get('static_email_subject') or batch.get('email_subject_template') or DEFAULT_SUBJECT
        body_template = batch.get('static_email_body') or batch.get('email_body_template') or DEFAULT_BODY
    else:
        # Use dynamic template lookup for reminder/dispute emails
        subject_template = batch.get('email_subject_template') or DEFAULT_SUBJECT
        body_template = batch.get('email_body_template') or DEFAULT_BODY

    return {
        'subject': render_template(subject_template, context),
        'body':    render_template(body_template, context),
        'context': context,
        'template_type': 'static' if email_type == 'initial' and batch.get('static_email_subject') else 'dynamic'
    }


def get_available_fields():
    """
    Return list of available (built-in) merge fields for the UI.

    Each field entry has:
      field        — the {{token}} name
      label        — human-readable name shown in the UI
      example      — example value shown in the UI
      group        — grouping key: 'party' | 'batch' | 'org' | 'auto'
      source       — data-source key: 'party' | 'batch' | 'profile' | 'auto'
      source_label — short human description of where the value comes from
    """
    return [
        # ── Party / per-row fields ──────────────────────────────
        {
            'field': 'party_name', 'label': 'Party Name',
            'example': 'ABC Corporation Ltd.',
            'group': 'party', 'source': 'party',
            'source_label': 'From Excel / Party row',
        },
        {
            'field': 'email', 'label': 'Party Email',
            'example': 'accounts@abccorp.com',
            'group': 'party', 'source': 'party',
            'source_label': 'From Excel / Party row',
        },
        {
            'field': 'balance_amount', 'label': 'Balance Amount',
            'example': '5,00,000.00',
            'group': 'party', 'source': 'party',
            'source_label': 'From Excel / Party row',
        },
        {
            'field': 'balance_type', 'label': 'Balance Type (Dr / Cr)',
            'example': 'Dr',
            'group': 'party', 'source': 'party',
            'source_label': 'From Excel / Party row',
        },
        {
            'field': 'balance_type_full', 'label': 'Balance Type (full word)',
            'example': 'Debit',
            'group': 'party', 'source': 'party',
            'source_label': 'Derived from balance type column',
        },
        {
            'field': 'address', 'label': 'Party Address',
            'example': '123, MG Road, Mumbai 400001',
            'group': 'party', 'source': 'party',
            'source_label': 'From Excel / Party row',
        },

        # ── Batch fields ────────────────────────────────────────
        {
            'field': 'client_name', 'label': 'Client Name',
            'example': 'Sample Pvt Ltd',
            'group': 'batch', 'source': 'batch',
            'source_label': 'Set when creating batch',
        },
        {
            'field': 'financial_year', 'label': 'Financial Year',
            'example': '2025-26',
            'group': 'batch', 'source': 'batch',
            'source_label': 'Set when creating batch',
        },
        {
            'field': 'confirmation_date', 'label': 'Confirmation Date',
            'example': '31-Mar-2026',
            'group': 'batch', 'source': 'batch',
            'source_label': 'Set when creating batch',
        },
        {
            'field': 'balance_date', 'label': 'Balance Date',
            'example': '31-Mar-2026',
            'group': 'batch', 'source': 'batch',
            'source_label': 'Same as Confirmation Date',
        },
        {
            'field': 'confirmation_type', 'label': 'Confirmation Type',
            'example': 'Debtors',
            'group': 'batch', 'source': 'batch',
            'source_label': 'Set when creating batch',
        },
        {
            'field': 'batch_id', 'label': 'Batch ID',
            'example': 'BC-2026-001',
            'group': 'batch', 'source': 'batch',
            'source_label': 'Auto-assigned batch identifier',
        },

        # ── Organization / Profile fields ────────────────────────
        {
            'field': 'organization_name', 'label': 'Organization / Firm Name',
            'example': 'Smith & Associates',
            'group': 'org', 'source': 'profile',
            'source_label': 'Configuration → Profile',
        },
        {
            'field': 'contact_person', 'label': 'Contact Person',
            'example': 'CA John Smith',
            'group': 'org', 'source': 'profile',
            'source_label': 'Configuration → Profile',
        },
        {
            'field': 'designation', 'label': 'Designation',
            'example': 'Partner',
            'group': 'org', 'source': 'profile',
            'source_label': 'Configuration → Profile',
        },
        {
            'field': 'sender_email', 'label': 'Sender Email',
            'example': 'audit@smithassoc.com',
            'group': 'org', 'source': 'profile',
            'source_label': 'Configuration → Email Setup',
        },

        # ── Auto-generated ───────────────────────────────────────
        {
            'field': 'current_date', 'label': 'Current Date',
            'example': '05-Mar-2026',
            'group': 'auto', 'source': 'auto',
            'source_label': 'Generated at send time',
        },
        {
            'field': 'Number_of_reminder', 'label': 'Reminder Index (Ordinal)',
            'example': 'First / Second / Final',
            'group': 'auto', 'source': 'auto',
            'source_label': 'Generated during reminder cycle',
        },
    ]

"""
Reminder Engine — Identifies parties needing follow-up reminders
and sends escalating reminder emails (Level 1, 2, 3).
"""

import logging
from datetime import datetime, timedelta

from backend.config import Config
from backend.services.email_templates import render_template, build_merge_context

logger = logging.getLogger(__name__)

# ── Reminder Email Templates (escalating urgency) ───────────

REMINDER_TEMPLATES = {
    1: {
        'subject': '{{Number_of_reminder}} Reminder: Balance Confirmation — {{client_name}} — FY {{financial_year}}',
        'body': """Dear Sir/Madam,

This is a {{Number_of_reminder}} gentle reminder regarding the balance confirmation shared earlier. We have not yet received your response.

Kindly review the same and confirm at your earliest convenience. In case of any discrepancy, please let us know the details for reconciliation.

We appreciate your prompt attention to this matter.

Regards,
{{contact_person}}
""",
    },
}
# Fallback for higher levels using the same dynamic template
REMINDER_TEMPLATES[2] = REMINDER_TEMPLATES[1]
REMINDER_TEMPLATES[3] = REMINDER_TEMPLATES[1]


def get_ordinal_reminder(count, max_reminders):
    """Convert reminder count to ordinal word (First, Second, ..., Final)."""
    if count >= max_reminders:
        return "Final"
    
    ordinals = {
        1: "First", 
        2: "Second", 
        3: "Third", 
        4: "Fourth", 
        5: "Fifth",
        6: "Sixth", 
        7: "Seventh", 
        8: "Eighth", 
        9: "Ninth", 
        10: "Tenth"
    }
    return ordinals.get(count, f"{count}th")


def get_parties_needing_reminders(db_conn=None):
    """
    Identify parties that are due for a reminder email.

    A party needs a reminder if:
    - Status is 'sent' or 'reminder_sent'
    - Not excluded
    - Batch is active
    - reminder_count < max_reminders
    - Days since (sent_date or last_reminder_date) >= threshold for next level

    Args:
        db_conn: Optional database connection for background use

    Returns:
        list of party dicts with 'reminder_level' added
    """
    if db_conn:
        # Get settings
        settings = {}
        rows = db_conn.execute("SELECT key, value FROM app_settings").fetchall()
        import json
        for row in rows:
            try:
                settings[row['key']] = json.loads(row['value'])
            except (ValueError, TypeError):
                settings[row['key']] = row['value']

        # Get eligible parties
        parties = db_conn.execute("""
            SELECT p.*, b.client_name, b.financial_year, b.confirmation_date,
                   b.confirmation_type, b.email_subject_template, b.email_body_template,
                   b.reminder_template_id
            FROM parties p
            JOIN batches b ON p.batch_id = b.batch_id
            WHERE p.status IN ('sent', 'reminder_sent')
                AND p.is_excluded = 0
                AND b.status = 'active'
                AND p.reminder_count < ?
            ORDER BY p.sent_date ASC
        """, (int(settings.get('max_reminders', 3)),)).fetchall()
        parties = [dict(r) for r in parties]
    else:
        from backend.models import PartyModel, SettingsModel
        settings = SettingsModel.get_all()
        parties = PartyModel.get_pending_for_reminders()

    # Get reminder day thresholds (support both field name conventions)
    reminder_days = [
        int(settings.get('reminder_days_l1', settings.get('reminder_day_1', 7))),
        int(settings.get('reminder_days_l2', settings.get('reminder_day_2', 14))),
        int(settings.get('reminder_days_l3', settings.get('reminder_day_3', 21))),
    ]

    now = datetime.now()
    due_parties = []

    for party in parties:
        reminder_count = party.get('reminder_count', 0)
        next_level = reminder_count + 1

        if next_level > len(reminder_days):
            continue

        # Calculate date to compare against
        reference_date_str = party.get('last_reminder_date') or party.get('sent_date')
        if not reference_date_str:
            continue

        try:
            reference_date = datetime.fromisoformat(reference_date_str.replace('Z', '+00:00'))
            if reference_date.tzinfo:
                reference_date = reference_date.replace(tzinfo=None)
        except (ValueError, AttributeError):
            continue

        days_elapsed = (now - reference_date).days
        threshold = reminder_days[next_level - 1]

        if days_elapsed >= threshold:
            party['reminder_level'] = next_level
            party['days_since_last'] = days_elapsed
            party['threshold'] = threshold
            
            # Add dynamic ordinal
            max_rem = int(settings.get('max_reminders', 3))
            party['Number_of_reminder'] = get_ordinal_reminder(next_level, max_rem)
            
            due_parties.append(party)

    logger.info(f"Found {len(due_parties)} parties needing reminders out of {len(parties)} eligible")
    return due_parties


def render_reminder(party, batch_data, settings, level, db_conn=None):
    """
    Render a reminder email for a specific level.

    Prefers the user-configured DB template (reminder_first / reminder_second /
    reminder_final) over the hardcoded fallback.  Falls back to the hardcoded
    REMINDER_TEMPLATES dict if the DB template is missing or has no email body.

    Args:
        party: Party dict
        batch_data: Batch dict
        settings: App settings dict
        level: Reminder level (1, 2, or 3)
        db_conn: Optional database connection for background threads

    Returns:
        dict with 'subject' and 'body'
    """
    # Map all levels → Single simplified DB template ID
    _DB_IDS = {1: 'reminder_first', 2: 'reminder_first', 3: 'reminder_first'}
    fallback = REMINDER_TEMPLATES.get(level, REMINDER_TEMPLATES[1])

    subject_tpl = fallback['subject']
    body_tpl    = fallback['body']

    try:
        from backend.models import TemplateModel
        # Use batch-specific reminder template if selected, otherwise fallback to level-based
        reminder_tpl_id = batch_data.get('reminder_template_id')
        db_tpl = None
        
        if reminder_tpl_id:
            db_tpl = TemplateModel.get(reminder_tpl_id, db=db_conn)
            if db_tpl:
                logger.debug(f"Reminder L{level}: using batch-specific template '{reminder_tpl_id}'")
        
        if not db_tpl:
            db_tpl = TemplateModel.get(_DB_IDS.get(level), db=db_conn)
            if db_tpl:
                logger.debug(f"Reminder L{level}: using level-based DB template '{_DB_IDS.get(level)}'")

        if db_tpl and db_tpl.get('email_body'):
            body_tpl    = db_tpl['email_body']
            subject_tpl = db_tpl.get('email_subject') or subject_tpl
        else:
            logger.debug(f"Reminder L{level}: No DB template found/valid, using hardcoded fallback")
    except Exception as exc:
        logger.warning(f"Could not load DB reminder template for level {level}: {exc}")

    context = build_merge_context(party, batch_data, settings)
    
    # Inject dynamic fields for reminders
    context['Number_of_reminder'] = party.get('Number_of_reminder') or get_ordinal_reminder(level, int(settings.get('max_reminders', 3)))

    # Add reminder-specific fields
    context['sent_date'] = party.get('sent_date', '')
    if context['sent_date']:
        try:
            d = datetime.fromisoformat(context['sent_date'].replace('Z', '+00:00'))
            context['sent_date'] = d.strftime('%d-%b-%Y')
        except (ValueError, AttributeError):
            pass

    context['reminder_level'] = str(level)
    context['reminder_count'] = str(party.get('reminder_count', 0))

    return {
        'subject': render_template(subject_tpl, context),
        'body':    render_template(body_tpl,    context),
    }


def send_reminder(party, batch, settings, db_conn=None):
    """
    Send a reminder email to a single party.

    Args:
        party: Party dict (must include 'reminder_level')
        batch: Batch dict
        settings: App settings dict
        db_conn: Optional database connection

    Returns:
        dict with success, error, level keys
    """
    from backend.services.email_sender import send_single_email

    level = party.get('reminder_level', party.get('reminder_count', 0) + 1)
    level = min(level, 3)

    # Render the reminder
    rendered = render_reminder(party, batch, settings, level, db_conn=db_conn)

    # Temporarily override the party's email templates for sending
    reminder_party = dict(party)
    reminder_batch = dict(batch)
    reminder_batch['email_subject_template'] = rendered['subject']
    reminder_batch['email_body_template'] = rendered['body']

    # Use the email sender's single send (but with custom body)
    result = {
        'party_id': party.get('party_id'),
        'party_name': party.get('party_name'),
        'level': level,
        'success': False,
        'error': None,
    }

    try:
        from backend.services.email_sender import _get_smtp_credentials, _create_message, _open_smtp_connection
        import smtplib

        creds = _get_smtp_credentials(settings)
        to_email = (party.get('email') or '').strip()

        if not to_email or '@' not in to_email:
            result['error'] = 'Invalid email'
            return result

        # ── Thread reply headers ────────────────────────────────
        # Get the full party email trail
        from backend.models import EmailLogModel
        email_logs = EmailLogModel.list_by_party(party['party_id']) if db_conn is None else []
        if db_conn:
            rows = db_conn.execute("SELECT * FROM email_logs WHERE party_id = ? ORDER BY created_at ASC", (party['party_id'],)).fetchall()
            email_logs = [dict(r) for r in rows]
            
        party_logs = [log for log in email_logs if log and log.get('email_type') in ('initial', 'reminder', 'custom', 'reply', 'replied')]
        party_logs.sort(key=lambda e: e.get('created_at', ''))
        
        in_reply_to = party.get('message_id')
        references = party.get('message_id') or ""

        if party_logs:
            latest = party_logs[-1]
            in_reply_to = latest.get('message_id') or in_reply_to
            ref_list = [log.get('message_id') for log in party_logs if log.get('message_id')]
            if ref_list:
                references = " ".join(ref_list)

        original_subject = None
        if party_logs:
            # find original initial log subject
            initial_log = next((l for l in party_logs if l.get('email_type') == 'initial'), None)
            if initial_log:
                original_subject = initial_log.get('subject')

        if original_subject:
            # Standard Re: reply — do NOT change the subject so it threads correctly
            reply_subject = original_subject if original_subject.lower().startswith('re:') else f"Re: {original_subject}"
        else:
            # Fallback: use the rendered reminder subject (new thread, not ideal)
            reply_subject = rendered['subject']

        # Reminders are sent as thread replies — no PDF attachment
        msg = _create_message(
            from_email=creds['email'],
            to_email=to_email,
            cc_email=(party.get('email_cc') or '').strip(),
            subject=reply_subject,
            body=rendered['body'],
            attachments=[],
            in_reply_to=in_reply_to,
            references=references,
        )


        recipients = [to_email]
        cc = (party.get('email_cc') or '').strip()
        if cc:
            recipients.extend([e.strip() for e in cc.split(',') if e.strip()])

        with _open_smtp_connection(creds['smtp_host'], creds['smtp_port']) as server:
            server.login(creds['email'], creds['password'])
            server.sendmail(creds['email'], recipients, msg.as_string())

        result['success'] = True

        # Update party
        from backend.models import _now
        now = _now()
        new_count = party.get('reminder_count', 0) + 1
        update_data = {
            'status': 'reminder_sent',
            'reminder_count': new_count,
            'last_reminder_date': now,
        }

        if db_conn:
            set_clause = ', '.join(f"{k} = ?" for k in update_data.keys())
            values = list(update_data.values()) + [party['party_id']]
            db_conn.execute(
                f"UPDATE parties SET {set_clause} WHERE party_id = ?", values
            )
            db_conn.commit()
        else:
            from backend.models import PartyModel
            PartyModel.update(party['party_id'], **update_data)

        # Log activity
        import json
        if db_conn:
            db_conn.execute("""
                INSERT INTO activity_log
                (batch_id, party_id, action, category, details, actor, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
            """, (party['batch_id'], party['party_id'],
                  'REMINDER_SENT', 'email',
                  json.dumps({'level': level, 'to': to_email}),
                  'system', now))
            
            # Log to email_logs for trail
            try:
                import uuid
                log_id = str(uuid.uuid4())
                db_conn.execute("""
                    INSERT INTO email_logs
                    (log_id, party_id, batch_id, direction, email_type,
                     from_email, to_email, subject, body_preview, body,
                     message_id, has_attachments, attachment_count, status, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, (log_id, party['party_id'], party['batch_id'], 'outbound', 'reminder',
                      creds['email'], to_email,
                      rendered.get('subject'), rendered.get('body')[0:500], rendered.get('body'),
                      msg.get('Message-ID'), 0, 0, 'sent', now))
            except Exception as log_err:
                logger.error(f"Failed to log reminder to trail: {log_err}")
                
            db_conn.commit()
        else:
            from backend.models import ActivityLogModel, EmailLogModel
            ActivityLogModel.log(
                batch_id=party['batch_id'],
                party_id=party['party_id'],
                action='REMINDER_SENT',
                category='email',
                details=json.dumps({'level': level, 'to': to_email}),
                actor='system'
            )
            
            # Log to email_logs for trail
            try:
                EmailLogModel.create(
                    party_id=party['party_id'],
                    batch_id=party['batch_id'],
                    direction='outbound',
                    email_type='reminder',
                    from_email=creds['email'],
                    to_email=to_email,
                    subject=rendered.get('subject'),
                    body_preview=rendered.get('body')[0:500],
                    body=rendered.get('body'),
                    message_id=msg.get('Message-ID'),
                    status='sent'
                )
            except Exception as log_err:
                logger.error(f"Failed to log reminder to trail: {log_err}")

        logger.info(f"Reminder L{level} sent to {party.get('party_name')} ({to_email})")

    except Exception as e:
        result['error'] = str(e)
        logger.error(f"Reminder send failed for {party.get('party_name')}: {e}")

    return result


def send_due_reminders(settings=None, db_conn=None):
    """
    Check all parties and send reminders to those that are due.
    This is the main function called by the scheduler.

    Returns:
        dict with sent_count, failed_count, results
    """
    import time

    if not settings:
        if db_conn:
            import json
            rows = db_conn.execute("SELECT key, value FROM app_settings").fetchall()
            settings = {}
            for row in rows:
                try:
                    settings[row['key']] = json.loads(row['value'])
                except (ValueError, TypeError):
                    settings[row['key']] = row['value']
        else:
            from backend.models import SettingsModel
            settings = SettingsModel.get_all()

    due_parties = get_parties_needing_reminders(db_conn)

    if not due_parties:
        return {'sent_count': 0, 'failed_count': 0, 'total_due': 0, 'results': []}

    results = []
    sent_count = 0
    failed_count = 0
    delay = int(settings.get('send_delay_seconds', Config.SEND_DELAY_SECONDS))

    # Get batch data for each party
    batch_cache = {}

    for i, party in enumerate(due_parties):
        batch_id = party.get('batch_id')

        # Cache batch data
        if batch_id not in batch_cache:
            if db_conn:
                row = db_conn.execute(
                    "SELECT * FROM batches WHERE batch_id = ?", (batch_id,)
                ).fetchone()
                batch_cache[batch_id] = dict(row) if row else {}
            else:
                from backend.models import BatchModel
                batch_cache[batch_id] = BatchModel.get(batch_id) or {}

        batch = batch_cache[batch_id]

        result = send_reminder(party, batch, settings, db_conn)
        results.append(result)

        if result['success']:
            sent_count += 1
        else:
            failed_count += 1

        # Rate limiting
        if i < len(due_parties) - 1:
            time.sleep(delay)

    summary = {
        'total_due': len(due_parties),
        'sent_count': sent_count,
        'failed_count': failed_count,
        'results': results,
    }

    logger.info(f"Reminder run complete: {sent_count} sent, {failed_count} failed "
                f"out of {len(due_parties)} due")
    return summary

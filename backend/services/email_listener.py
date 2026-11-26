"""
IMAP Email Listener — Polls Gmail inbox for reply emails.
Matches replies to sent confirmations using In-Reply-To headers and fallback sender matching.
Detects confirmation/dispute intent from reply body keywords.
"""

import imaplib
import email
import email.header
import re
import logging
from datetime import datetime

from email.utils import make_msgid
from backend.config import Config

logger = logging.getLogger(__name__)

# ── Reply Status Detection Keywords ──────────────────────────
CONFIRMED_KEYWORDS = [
    'confirmed', 'confirm', 'agree', 'agreed', 'correct', 'balance is correct',
    'we confirm', 'i confirm', 'we agree', 'i agree', 'accepted', 'matching',
    'balance confirmed', 'as per our records', 'tally', 'tallied', 'tallying',
    'no discrepancy', 'same as our books',
]

DISPUTED_KEYWORDS = [
    'disputed', 'dispute', 'disagree', 'disagreed', 'incorrect', 'not correct',
    'difference', 'discrepancy', 'does not match', 'do not agree', 'mismatch',
    'not tally', 'not tallying', 'doesn\'t tally', 'difference of',
    'we do not confirm', 'balance not correct', 'our records show',
]


def _decode_header(header_value):
    """Decode email header (handles encoded words)."""
    if not header_value:
        return ''
    decoded = email.header.decode_header(header_value)
    parts = []
    for text, charset in decoded:
        if isinstance(text, bytes):
            parts.append(text.decode(charset or 'utf-8', errors='replace'))
        else:
            parts.append(str(text))
    return ' '.join(parts)


def _extract_email_address(from_header):
    """Extract plain email address from From header."""
    if not from_header:
        return ''
    # Handle "Name <email@example.com>" format
    match = re.search(r'<([^>]+)>', from_header)
    if match:
        return match.group(1).strip().lower()
    # Plain email
    return from_header.strip().lower()


def _get_body_text(msg):
    """Extract plain text body from email message."""
    body = ''
    if msg.is_multipart():
        for part in msg.walk():
            ct = part.get_content_type()
            cd = str(part.get('Content-Disposition', ''))

            if ct == 'text/plain' and 'attachment' not in cd:
                payload = part.get_payload(decode=True)
                if payload:
                    charset = part.get_content_charset() or 'utf-8'
                    body += payload.decode(charset, errors='replace')
    else:
        payload = msg.get_payload(decode=True)
        if payload:
            charset = msg.get_content_charset() or 'utf-8'
            body = payload.decode(charset, errors='replace')

    return body.strip()


def _get_attachments(msg):
    """Extract attachment info from email message.
    
    Captures:
    - Parts with Content-Disposition: attachment or inline
    - Parts that have a filename even without Content-Disposition
      (common in Outlook Web, mobile clients, etc.)
    - Skips text/plain and text/html body parts
    """
    attachments = []
    if not msg.is_multipart():
        return attachments

    for part in msg.walk():
        # Skip multipart containers
        if part.get_content_maintype() == 'multipart':
            continue

        cd = str(part.get('Content-Disposition', ''))
        filename = part.get_filename()

        # Capture if it's explicitly an attachment/inline, OR has a filename
        is_attachment = 'attachment' in cd or 'inline' in cd
        has_filename = bool(filename)

        if not is_attachment and not has_filename:
            continue

        # Skip text/plain and text/html without a filename (these are body parts)
        content_type = part.get_content_type()
        if content_type in ('text/plain', 'text/html') and not has_filename:
            continue

        if has_filename:
            filename = _decode_header(filename)
        else:
            # Generate filename from content type
            ext = content_type.split('/')[-1] if content_type else 'bin'
            filename = f'attachment.{ext}'

        payload = part.get_payload(decode=True)
        if payload:
            attachments.append({
                'filename': filename,
                'content_type': content_type,
                'size': len(payload),
                'data': payload,
            })

    return attachments


def _strip_quoted_text(body_text):
    """
    Strip quoted / forwarded text from a reply email body.

    Removes:
    - Lines starting with '>' (standard email quoting)
    - Everything after common reply markers like "On ... wrote:", "---",
      "From:", "---------- Forwarded message ----------", etc.

    Returns only the NEW reply content the sender actually typed.
    """
    if not body_text:
        return ''

    lines = body_text.splitlines()
    clean_lines = []

    # Regex patterns for reply/forward markers
    reply_markers = [
        re.compile(r'^on\s+.+wrote\s*:', re.IGNORECASE),            # "On Mon, Jan 1 ... wrote:"
        re.compile(r'^-{3,}', re.IGNORECASE),                       # "---" divider
        re.compile(r'^_{3,}', re.IGNORECASE),                       # "___" divider (Outlook)
        re.compile(r'^from\s*:', re.IGNORECASE),                    # "From:" (Outlook style)
        re.compile(r'^sent\s*:', re.IGNORECASE),                    # "Sent:" (Outlook style)
        re.compile(r'^-+\s*forwarded\s+message', re.IGNORECASE),   # "---------- Forwarded message"
        re.compile(r'^-+\s*original\s+message', re.IGNORECASE),    # "--- Original Message ---"
        re.compile(r'^\*from\s*:', re.IGNORECASE),                  # "*From:*" (bold markdown)
        re.compile(r'^get\s+outlook', re.IGNORECASE),               # "Get Outlook for ..."
    ]

    for line in lines:
        stripped = line.strip()

        # Skip quoted lines (lines starting with >)
        if stripped.startswith('>'):
            continue

        # Stop at reply markers — everything below is the original message
        hit_marker = False
        for pattern in reply_markers:
            if pattern.match(stripped):
                hit_marker = True
                break
        if hit_marker:
            break

        clean_lines.append(line)

    return '\n'.join(clean_lines).strip()


def detect_reply_status(body_text):
    """
    Detect whether a reply indicates confirmation or dispute.

    Strips quoted original email text first to avoid false positives
    from keywords in the original sent template (e.g. "reply with DISPUTED
    and the details of the difference" would otherwise trigger disputed).

    Args:
        body_text: Plain text body of the reply email.

    Returns:
        'confirmed', 'disputed', or 'replied' (ambiguous)
    """
    if not body_text:
        return 'replied'

    # First try to detect from only the NEW reply text (quoted text stripped)
    reply_only = _strip_quoted_text(body_text)

    # If we extracted meaningful reply content, use it; otherwise fall back to full body
    analysis_text = reply_only if reply_only and len(reply_only) >= 3 else body_text

    body_lower = analysis_text.lower()

    # Count keyword matches
    confirmed_hits = sum(1 for kw in CONFIRMED_KEYWORDS if kw in body_lower)
    disputed_hits = sum(1 for kw in DISPUTED_KEYWORDS if kw in body_lower)

    logger.debug(
        f"Reply analysis — text length: {len(analysis_text)}, "
        f"confirmed_hits: {confirmed_hits}, disputed_hits: {disputed_hits}"
    )

    if confirmed_hits > disputed_hits and confirmed_hits > 0:
        return 'confirmed'
    elif disputed_hits > confirmed_hits and disputed_hits > 0:
        return 'disputed'
    elif confirmed_hits == disputed_hits and confirmed_hits > 0:
        return 'replied'  # Ambiguous — needs manual review

    return 'replied'


def connect_imap(settings):
    """
    Connect to Gmail IMAP with SSL.

    Args:
        settings: App settings dict with gmail_address and gmail_app_password.

    Returns:
        imaplib.IMAP4_SSL connection
    """
    imap_host = settings.get('imap_host', Config.IMAP_HOST)
    imap_port = int(settings.get('imap_port', Config.IMAP_PORT))
    email_addr = settings.get('gmail_address', '')
    password = settings.get('gmail_app_password', '')

    if not email_addr or not password:
        raise ValueError("Email credentials not configured. Set up in Settings → Email Configuration.")

    conn = imaplib.IMAP4_SSL(imap_host, imap_port, timeout=30)
    conn.login(email_addr, password)
    return conn


def poll_inbox(settings, since_date=None):
    """
    Poll Gmail inbox for new reply emails.

    Args:
        settings: App settings dict
        since_date: Only fetch emails since this date (YYYY-MM-DD) — optional

    Returns:
        list of parsed email dicts with headers, body, and attachments.
    """
    conn = None
    try:
        conn = connect_imap(settings)
        conn.select('INBOX')

        # Build search criteria
        criteria = ['NOT', 'DELETED']
        
        # If no date provided, default to last 10 days (increased buffer)
        search_date = since_date
        if not search_date:
            import datetime as dt
            # Use 10 days instead of 7 to be absolutely sure
            search_date = (dt.date.today() - dt.timedelta(days=10)).strftime('%Y-%m-%d')
            
        if search_date:
            # IMAP date format: DD-Mon-YYYY
            d = datetime.strptime(search_date, '%Y-%m-%d')
            imap_date = d.strftime('%d-%b-%Y')
            criteria.extend(['SINCE', imap_date])

        # Execute search (Using UID search for better reliability)
        logger.debug(f"IMAP searching in INBOX with criteria: {criteria}")
        # Use proper IMAP UID SEARCH syntax
        status, data = conn.uid('SEARCH', ' '.join(criteria))

        if status != 'OK':
            logger.warning(f"IMAP search failed: {status}")
            return []

        uids = data[0].split()
        logger.info(f"IMAP search found {len(uids)} message UIDs. Status: {status}")
        if uids:
            logger.debug(f"UIDs found: {uids}")

        emails = []
        for uid in uids:
            # Must use UID FETCH since we used UID SEARCH
            status, msg_data = conn.uid('FETCH', uid, '(RFC822)')
            if status != 'OK':
                continue

            raw = msg_data[0][1]
            msg = email.message_from_bytes(raw)

            parsed = {
                'uid': uid.decode() if isinstance(uid, bytes) else str(uid),
                'from': _extract_email_address(msg.get('From', '')),
                'from_display': _decode_header(msg.get('From', '')),
                'to': _extract_email_address(msg.get('To', '')),
                'subject': _decode_header(msg.get('Subject', '')),
                'date': msg.get('Date', ''),
                'message_id': msg.get('Message-ID', '').strip(),
                'in_reply_to': msg.get('In-Reply-To', '').strip(),
                'references': msg.get('References', '').strip(),
                'body': _get_body_text(msg),
                'attachments': _get_attachments(msg),
                'has_attachments': False,  # set below
                '_imap_conn': conn,  # carry connection so we can mark SEEN later
            }
            parsed['has_attachments'] = len(parsed['attachments']) > 0

            emails.append(parsed)

        return emails

    except imaplib.IMAP4.error as e:
        logger.error(f"IMAP error: {e}")
        raise
    except Exception as e:
        logger.error(f"Error polling inbox: {e}")
        raise
    finally:
        if conn:
            try:
                conn.close()
                conn.logout()
            except Exception:
                pass


def _is_tracked_reply(parsed_email, db_conn):
    """
    Whitelist gate: determine if the incoming email is a reply to one of OUR
    outbound emails by checking In-Reply-To / References against
    email_logs.message_id (direction='outbound').

    This prevents random inbox mail (newsletters, unrelated mails, auto-replies)
    from ever entering the matching pipeline.

    Args:
        parsed_email: Parsed email dict with 'in_reply_to' and 'references' keys.
        db_conn: Active database connection (background use; required).

    Returns:
        True  — at least one reference header matches a known sent Message-ID.
        False — no match found; email should be skipped by the listener.
    """
    in_reply_to = parsed_email.get('in_reply_to', '').strip()
    references  = parsed_email.get('references', '').strip()

    # Collect all candidate Message-IDs from reply headers
    candidates = []
    if in_reply_to:
        candidates.append(in_reply_to)
    if references:
        candidates.extend(references.split())

    # No reply-chain headers at all → cannot be our reply
    if not candidates:
        return False

    for msg_id in candidates:
        msg_id = msg_id.strip()
        if not msg_id:
            continue
        row = db_conn.execute(
            "SELECT 1 FROM email_logs WHERE message_id = ? AND direction = 'outbound' LIMIT 1",
            (msg_id,)
        ).fetchone()
        if row:
            return True

    return False


def match_reply_to_party(parsed_email, db_conn=None):
    """
    Match an incoming reply email to a party in the database.

    Strategy:
    1. Primary: Match In-Reply-To header → email_logs.message_id (all sent email types)
    2. Secondary: Match References header → email_logs.message_id (full reply chain)
    3. Fallback (strict): Match sender email → parties.email ONLY when both
       In-Reply-To and References are completely absent AND there is exactly
       ONE unambiguous party match. This prevents management's email address
       from being matched to the wrong party when they reply to reco mails.

    Args:
        parsed_email: Parsed email dict
        db_conn: Optional database connection (for background use)

    Returns:
        dict with 'party', 'match_type', 'status', and 'matched_email_log' or None
    """
    in_reply_to = parsed_email.get('in_reply_to', '').strip()
    sender_email = parsed_email.get('from', '').strip()
    references = parsed_email.get('references', '').strip()

    # Strategy 1: Match via In-Reply-To → email_logs.message_id (FIXED: searches all sent emails)
    if in_reply_to:
        if db_conn:
            row = db_conn.execute("""
                SELECT p.*, el.log_id, el.email_type, el.created_at as email_sent_at
                FROM parties p
                JOIN batches b ON p.batch_id = b.batch_id
                JOIN email_logs el ON p.party_id = el.party_id
                WHERE el.message_id = ? AND b.status = 'active' 
                AND el.direction = 'outbound'
                ORDER BY el.created_at DESC
                LIMIT 1
            """, (in_reply_to,)).fetchone()
            if row:
                party = dict(row)
                # CHANGED: Always set status as 'replied' - no automatic detection
                status = 'replied'
                return {
                    'party': party, 
                    'match_type': 'in_reply_to_email_log', 
                    'status': status,
                    'matched_email_log': {
                        'log_id': party['log_id'],
                        'email_type': party['email_type'],
                        'sent_at': party['email_sent_at']
                    }
                }
        else:
            from backend.models import EmailLogModel
            # Search email_logs for the message_id
            email_log = EmailLogModel.find_by_message_id(in_reply_to)
            if email_log:
                from backend.models import PartyModel
                party = PartyModel.get(email_log['party_id'])
                if party:
                    # Verify party is in active batch
                    from backend.models import BatchModel
                    batch = BatchModel.get(party['batch_id'])
                    if batch and batch.get('status') == 'active':
                        # CHANGED: Always set status as 'replied' - no automatic detection
                        status = 'replied'
                        return {
                            'party': party, 
                            'match_type': 'in_reply_to_email_log', 
                            'status': status,
                            'matched_email_log': {
                                'log_id': email_log['log_id'],
                                'email_type': email_log['email_type'],
                                'sent_at': email_log['created_at']
                            }
                        }

    # Strategy 2: Try References header (contains original Message-ID chain)
    if references:
        ref_ids = references.split()
        for ref_id in ref_ids:
            ref_id = ref_id.strip()
            if ref_id:
                if db_conn:
                    row = db_conn.execute("""
                        SELECT p.*, el.log_id, el.email_type, el.created_at as email_sent_at
                        FROM parties p
                        JOIN batches b ON p.batch_id = b.batch_id
                        JOIN email_logs el ON p.party_id = el.party_id
                        WHERE el.message_id = ? AND b.status = 'active'
                        AND el.direction = 'outbound'
                        ORDER BY el.created_at DESC
                        LIMIT 1
                    """, (ref_id,)).fetchone()
                    if row:
                        party = dict(row)
                        # CHANGED: Always set status as 'replied' - no automatic detection
                        status = 'replied'
                        return {
                            'party': party, 
                            'match_type': 'references_email_log', 
                            'status': status,
                            'matched_email_log': {
                                'log_id': party['log_id'],
                                'email_type': party['email_type'],
                                'sent_at': party['email_sent_at']
                            }
                        }
                else:
                    from backend.models import EmailLogModel
                    email_log = EmailLogModel.find_by_message_id(ref_id)
                    if email_log:
                        from backend.models import PartyModel
                        party = PartyModel.get(email_log['party_id'])
                        if party:
                            from backend.models import BatchModel
                            batch = BatchModel.get(party['batch_id'])
                            if batch and batch.get('status') == 'active':
                                # CHANGED: Always set status as 'replied' - no automatic detection
                                status = 'replied'
                                return {
                                    'party': party, 
                                    'match_type': 'references_email_log', 
                                    'status': status,
                                    'matched_email_log': {
                                        'log_id': email_log['log_id'],
                                        'email_type': email_log['email_type'],
                                        'sent_at': email_log['created_at']
                                    }
                                }

    # Strategy 3 (Strict Fallback) — match by sender email ONLY when:
    #   a) Both In-Reply-To AND References are completely absent (old email clients
    #      that don't set reply headers), AND
    #   b) There is exactly ONE unambiguous party with that email in active batches.
    #
    # The ambiguous case (multiple parties share the same email address, e.g.
    # Management's email used for many reco mails) is explicitly REJECTED here
    # to prevent cross-party pollution. Those cases MUST be tracked via
    # Message-ID (Strategies 1 & 2) after Fix 1 saves the Message-ID.
    headers_absent = not in_reply_to and not references
    if headers_absent and sender_email:
        if db_conn:
            rows = db_conn.execute("""
                SELECT p.*, b.batch_id
                FROM parties p
                JOIN batches b ON p.batch_id = b.batch_id
                WHERE p.email = ? AND b.status = 'active'
                AND p.status IN ('sent', 'reminder_sent')
            """, (sender_email,)).fetchall()
            matches = [dict(r) for r in rows] if rows else []
        else:
            from backend.models import PartyModel
            matches = PartyModel.find_by_email_and_batch_status(sender_email)

        if len(matches) == 1:
            # Exact, unambiguous sender-email match — safe to use
            status = 'replied'
            return {'party': matches[0], 'match_type': 'email_fallback', 'status': status}
        elif len(matches) > 1:
            # REJECT ambiguous fallback — do NOT pick the first match arbitrarily.
            # Log a warning so the admin can see it in the activity log.
            logger.warning(
                f"Email fallback REJECTED: sender '{sender_email}' matches "
                f"{len(matches)} parties across active batches. Skipping to avoid "
                f"cross-party pollution. Ensure Message-IDs are saved for all outbound mails."
            )
            return None

    return None


def _mark_email_seen(settings, uid):
    """
    Mark a single email UID as \\Seen on the IMAP server.
    Called after we have successfully matched and processed an email so it
    is never re-fetched on the next poll cycle.
    """
    try:
        conn = connect_imap(settings)
        conn.select('INBOX')
        uid_str = str(uid) if uid else ''
        conn.uid('STORE', uid_str, '+FLAGS', '\\Seen')
        conn.close()
        conn.logout()
        logger.debug(f"Marked UID {uid} as \\Seen")
    except Exception as e:
        logger.warning(f"Could not mark UID {uid} as \\Seen: {e}")


def process_inbox(settings, db_conn=None):
    """
    Full polling cycle: poll inbox → match replies → update party statuses.

    This is the main function called by the scheduler.

    Args:
        settings: App settings dict
        db_conn: Database connection for background use

    Returns:
        dict with poll results summary
    """
    result = {
        'total_emails': 0,
        'matched': 0,
        'unmatched': 0,
        'confirmed': 0,
        'disputed': 0,
        'replied': 0,
        'reconciliation_replies': 0,
        'errors': 0,
        'details': [],
    }

    try:
        emails = poll_inbox(settings) or []
        result['total_emails'] = len(emails)

        if not emails:
            return result

        for parsed in emails:
            try:
                msg_id = parsed.get('message_id')
                if msg_id:
                    # Check if already processed
                    if db_conn:
                        exists = db_conn.execute(
                            "SELECT 1 FROM email_logs WHERE message_id = ?", 
                            (msg_id,)
                        ).fetchone()
                    else:
                        from backend.models import EmailLogModel
                        exists = EmailLogModel.get_by_message_id(msg_id)
                    
                    if exists:
                        logger.debug(f"Skipping already processed email: {msg_id}")
                        continue

                # ── WHITELIST GATE ──────────────────────────────────────────
                # Only process this email if it is a reply to one of OUR sent
                # emails (i.e. In-Reply-To / References chain contains a known
                # outbound message_id in email_logs).  This prevents newsletters,
                # auto-replies, and unrelated inbox mail from ever entering the
                # matching pipeline.
                #
                # The gate requires a db_conn for the DB lookup.  When db_conn is
                # not available (unit-test / direct-call path) we fall through and
                # let match_reply_to_party() apply its own heuristics.
                if db_conn:
                    if not _is_tracked_reply(parsed, db_conn):
                        logger.debug(
                            f"Whitelist gate: skipping untracked inbox email "
                            f"from '{parsed.get('from')}' subject='{parsed.get('subject')}' "
                            f"— no matching outbound Message-ID in In-Reply-To/References."
                        )
                        result['unmatched'] += 1
                        result['details'].append({
                            'from': parsed.get('from'),
                            'subject': parsed.get('subject'),
                            'match_type': 'skipped_not_tracked',
                        })
                        continue

                match = match_reply_to_party(parsed, db_conn)

                if match:
                    party = match['party']
                    status = match['status']
                    matched_email_log = match.get('matched_email_log')

                    # ── RECONCILIATION REPLY DETECTION ──────────────────────
                    # Check if this reply is to a forwarded dispute email.
                    # If so, it's a reconciliation response from management,
                    # NOT a regular party reply.
                    is_reconciliation_reply = False
                    if matched_email_log:
                        original_email_type = matched_email_log.get('email_type', '')
                        is_reconciliation_reply = original_email_type in (
                            'dispute_forward', 'reconciliation',
                            'Reply to dispute_forward email',
                            'reconciliation_reply',
                        )

                    detail = {
                        'party_id': party['party_id'],
                        'party_name': party.get('party_name', ''),
                        'from': parsed['from'],
                        'subject': parsed['subject'],
                        'match_type': match['match_type'],
                        'detected_status': status,
                        'has_attachments': parsed['has_attachments'],
                        'replied_to_email_type': matched_email_log.get('email_type') if matched_email_log else None,
                        'replied_to_log_id': matched_email_log.get('log_id') if matched_email_log else None,
                        'is_reconciliation_reply': is_reconciliation_reply,
                    }

                    from backend.models import _now
                    now = _now()

                    if is_reconciliation_reply:
                        # ── RECONCILIATION REPLY PATH ──────────────────────
                        # Don't change the party's main status (keep 'disputed').
                        # Only update reconciliation_response_at so the dashboard
                        # shows it as "Received" (action pending by auditor).
                        logger.info(
                            f"Reconciliation reply received for party "
                            f"'{party.get('party_name')}' from {parsed['from']}. "
                            f"Updating reconciliation_response_at (keeping status='disputed')."
                        )

                        update_data = {
                            'reconciliation_response_at': now,
                        }

                        if db_conn:
                            set_clause = ', '.join(f"{k} = ?" for k in update_data.keys())
                            values = list(update_data.values()) + [party['party_id']]
                            db_conn.execute(
                                f"UPDATE parties SET {set_clause} WHERE party_id = ?",
                                values
                            )
                            db_conn.commit()
                        else:
                            from backend.models import PartyModel
                            PartyModel.update(party['party_id'], **update_data)

                        # Log the email as reconciliation_reply
                        email_type_label = 'reconciliation_reply'
                        activity_action = 'RECONCILIATION_REPLY_RECEIVED'
                        # Keep status as disputed for result counting
                        status = 'disputed'

                    else:
                        # ── NORMAL PARTY REPLY PATH ────────────────────────
                        # Existing logic: update party status

                        # No automatic status detection — all replies are 'replied'
                        # Users will manually confirm/dispute after reviewing the reply
                        current_party_status = party.get('status', '')
                        
                        # Only update status if party hasn't been manually confirmed/disputed
                        if current_party_status in ('confirmed', 'disputed'):
                            logger.info(
                                f"Party {party.get('party_name')} already manually {current_party_status}. "
                                f"Logging reply but keeping current status."
                            )
                            # Keep the manually set status, just log the new reply
                            status = current_party_status

                        # Update party status in database
                        update_data = {
                            'status': status,
                            'reply_date': now,
                            'reply_message_id': parsed.get('message_id', ''),
                        }

                        if db_conn:
                            set_clause = ', '.join(f"{k} = ?" for k in update_data.keys())
                            values = list(update_data.values()) + [party['party_id']]
                            db_conn.execute(
                                f"UPDATE parties SET {set_clause} WHERE party_id = ?",
                                values
                            )
                            db_conn.commit()
                        else:
                            from backend.models import PartyModel
                            PartyModel.update(party['party_id'], **update_data)

                        email_type_label = f"Reply to {matched_email_log.get('email_type', 'unknown')} email" if matched_email_log else "Reply (fallback match)"
                        activity_action = 'REPLY_RECEIVED'

                    # Log the email
                    if db_conn:
                        import uuid
                        import os
                        log_id = str(uuid.uuid4())
                        
                        db_conn.execute("""
                            INSERT INTO email_logs
                            (log_id, party_id, batch_id, direction, email_type,
                             from_email, to_email, subject, body_preview, body,
                             message_id, in_reply_to, has_attachments,
                             attachment_count, status, created_at)
                            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """, (log_id, party['party_id'], party['batch_id'],
                              'inbound', email_type_label,
                              parsed['from'], parsed['to'],
                              parsed['subject'], parsed['body'][:500], parsed['body'],
                              parsed.get('message_id', ''),
                              parsed.get('in_reply_to', ''),
                              1 if parsed['has_attachments'] else 0,
                              len(parsed.get('attachments', [])),
                              'received', now))

                        # Save attachments if any
                        reply_attachments = parsed.get('attachments', [])
                        logger.info(
                            f"Attachment check for party '{party.get('party_name')}': "
                            f"has_attachments={parsed['has_attachments']}, "
                            f"attachment_count={len(reply_attachments)}, "
                            f"is_reco={is_reconciliation_reply}"
                        )
                        if reply_attachments:
                            try:
                                from backend.models import SettingsModel, AttachmentModel
                                from backend.services.evidence_manager import get_party_type_folder
                                from pathlib import Path
                                from datetime import datetime as dt
                                
                                # Use new Evidence Vault structure: Batch ID > Party > Received or Reconciliation
                                vault_folder = 'Reconciliation' if is_reconciliation_reply else 'Received'
                                save_folder = get_party_type_folder(
                                    party['batch_id'],
                                    party['party_id'],
                                    party['party_name'],
                                    vault_folder
                                )
                                logger.info(f"Saving {len(reply_attachments)} attachment(s) to: {save_folder}")
                                
                                for att in reply_attachments:
                                    att_filename = att['filename']
                                    # Add timestamp to avoid filename conflicts
                                    timestamp = dt.now().strftime('%Y%m%d_%H%M%S')
                                    name_parts = att_filename.rsplit('.', 1)
                                    if len(name_parts) == 2:
                                        att_filename = f"{name_parts[0]}_{timestamp}.{name_parts[1]}"
                                    else:
                                        att_filename = f"{att_filename}_{timestamp}"
                                    
                                    att_path = save_folder / att_filename
                                    with open(att_path, 'wb') as f:
                                        f.write(att['data'])
                                    
                                    logger.info(f"Saved attachment: {att['filename']} ({att['size']} bytes) -> {att_path}")
                                    
                                    # Create attachment record
                                    AttachmentModel.create(
                                        party_id=party['party_id'],
                                        batch_id=party['batch_id'],
                                        original_filename=att['filename'],
                                        stored_filename=att_filename,
                                        file_path=str(att_path),
                                        direction='inbound',
                                        attachment_type='reconciliation_attachment' if is_reconciliation_reply else 'reply_attachment',
                                        email_log_id=log_id,
                                        file_size=att['size'],
                                        version=1,
                                        db=db_conn
                                    )
                            except Exception as att_err:
                                logger.error(
                                    f"Failed to save attachments for party "
                                    f"'{party.get('party_name')}': {att_err}",
                                    exc_info=True
                                )
                        db_conn.commit()
                    else:
                        from backend.models import EmailLogModel
                        log_id = EmailLogModel.create(
                            party_id=party['party_id'],
                            batch_id=party['batch_id'],
                            direction='inbound',
                            email_type=email_type_label,
                            from_email=parsed['from'],
                            to_email=parsed['to'],
                            subject=parsed['subject'],
                            body_preview=parsed['body'][:500],
                            body=parsed['body'],
                            message_id=parsed.get('message_id', ''),
                            in_reply_to=parsed.get('in_reply_to', ''),
                            has_attachments=parsed['has_attachments'],
                            attachment_count=len(parsed.get('attachments', [])),
                            status='received'
                        )

                        # Save attachments via the model path as well
                        reply_attachments = parsed.get('attachments', [])
                        if reply_attachments:
                            try:
                                from backend.models import AttachmentModel
                                from backend.services.evidence_manager import get_party_type_folder
                                from datetime import datetime as dt

                                vault_folder = 'Reconciliation' if is_reconciliation_reply else 'Received'
                                save_folder = get_party_type_folder(
                                    party['batch_id'],
                                    party['party_id'],
                                    party['party_name'],
                                    vault_folder
                                )
                                logger.info(f"[Model path] Saving {len(reply_attachments)} attachment(s) to: {save_folder}")

                                for att in reply_attachments:
                                    att_filename = att['filename']
                                    timestamp = dt.now().strftime('%Y%m%d_%H%M%S')
                                    name_parts = att_filename.rsplit('.', 1)
                                    if len(name_parts) == 2:
                                        att_filename = f"{name_parts[0]}_{timestamp}.{name_parts[1]}"
                                    else:
                                        att_filename = f"{att_filename}_{timestamp}"

                                    att_path = save_folder / att_filename
                                    with open(att_path, 'wb') as f:
                                        f.write(att['data'])

                                    logger.info(f"[Model path] Saved: {att['filename']} ({att['size']} bytes) -> {att_path}")

                                    AttachmentModel.create(
                                        party_id=party['party_id'],
                                        batch_id=party['batch_id'],
                                        original_filename=att['filename'],
                                        stored_filename=att_filename,
                                        file_path=str(att_path),
                                        direction='inbound',
                                        attachment_type='reconciliation_attachment' if is_reconciliation_reply else 'reply_attachment',
                                        email_log_id=log_id,
                                        file_size=att['size'],
                                        version=1
                                    )
                            except Exception as att_err:
                                logger.error(
                                    f"[Model path] Failed to save attachments for party "
                                    f"'{party.get('party_name')}': {att_err}",
                                    exc_info=True
                                )

                    # Log activity
                    if db_conn:
                        import json as _json
                        db_conn.execute("""
                            INSERT INTO activity_log
                            (batch_id, party_id, action, category, details, actor, created_at)
                            VALUES (?, ?, ?, ?, ?, ?, ?)
                        """, (party['batch_id'], party['party_id'],
                              activity_action, 
                              'reconciliation' if is_reconciliation_reply else 'email',
                              _json.dumps({
                                  'from': parsed['from'],
                                  'status': status,
                                  'match_type': match['match_type'],
                                  'has_attachments': parsed['has_attachments'],
                                  'replied_to_email_type': matched_email_log.get('email_type') if matched_email_log else None,
                                  'replied_to_log_id': matched_email_log.get('log_id') if matched_email_log else None,
                                  'is_reconciliation_reply': is_reconciliation_reply,
                              }),
                              'listener', datetime.now().isoformat()))
                        db_conn.commit()
                    else:
                        import json
                        from backend.models import ActivityLogModel
                        ActivityLogModel.log(
                            batch_id=party['batch_id'],
                            party_id=party['party_id'],
                            action=activity_action,
                            category='reconciliation' if is_reconciliation_reply else 'email',
                            details=json.dumps({
                                'from': parsed['from'],
                                'status': status,
                                'match_type': match['match_type'],
                                'has_attachments': parsed['has_attachments'],
                                'replied_to_email_type': matched_email_log.get('email_type') if matched_email_log else None,
                                'replied_to_log_id': matched_email_log.get('log_id') if matched_email_log else None,
                                'is_reconciliation_reply': is_reconciliation_reply,
                            }),
                            actor='listener'
                        )

                    result['matched'] += 1
                    if is_reconciliation_reply:
                        result['reconciliation_replies'] += 1
                    elif status == 'confirmed':
                        result['confirmed'] += 1
                    elif status == 'disputed':
                        result['disputed'] += 1
                    else:
                        result['replied'] += 1
                    result['details'].append(detail)

                    # LOOPHOLE FIX 1: Mark the email as SEEN on IMAP server so
                    # it is not re-fetched and re-processed on the next poll cycle.
                    try:
                        _mark_email_seen(settings, parsed['uid'])
                    except Exception as mark_err:
                        logger.warning(f"Failed to mark email {parsed['uid']} as seen: {mark_err}")

                else:
                    result['unmatched'] += 1
                    result['details'].append({
                        'from': parsed['from'],
                        'subject': parsed['subject'],
                        'match_type': 'unmatched',
                    })

            except Exception as e:
                result['errors'] += 1
                logger.error(f"Error processing email from {parsed.get('from', '?')}: {e}")

    except Exception as e:
        logger.error(f"Process inbox error: {e}")
        raise

    return result


def test_imap_connection(settings):
    """Test IMAP connection with provided credentials."""
    try:
        conn = connect_imap(settings)
        status, mailboxes = conn.list()
        conn.logout()

        return {
            'success': True,
            'message': f"IMAP connected successfully. Found {len(mailboxes)} mailboxes."
        }
    except imaplib.IMAP4.error as e:
        return {'success': False, 'message': f"IMAP auth error: {str(e)}"}
    except Exception as e:
        return {'success': False, 'message': f"IMAP connection error: {str(e)}"}

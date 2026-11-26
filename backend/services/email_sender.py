"""
Email Sender — SMTP engine for sending balance confirmation emails.
Supports TLS, App Password auth, PDF attachments, rate limiting, and retry.
"""

import os
import smtplib
import logging
import time
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
from email.mime.application import MIMEApplication
from email.utils import make_msgid
from pathlib import Path

from backend.config import Config
from backend.services.email_templates import render_email

logger = logging.getLogger(__name__)


def _get_smtp_credentials(settings):
    """Extract SMTP credentials from settings dict."""
    email = settings.get('gmail_address', '')
    password = settings.get('gmail_app_password', '')

    if not email or not password:
        raise ValueError(
            "Email credentials not configured. "
            "Go to Settings → Email Configuration to set up your email address and App Password."
        )

    return {
        'email': email,
        'password': password,
        'smtp_host': settings.get('smtp_host', Config.SMTP_HOST),
        'smtp_port': int(settings.get('smtp_port', Config.SMTP_PORT)),
    }


def _open_smtp_connection(host, port, timeout=30):
    """
    Open an SMTP connection, auto-detecting SSL vs STARTTLS.

    Port 465 → SMTP_SSL (implicit SSL from the start)
    Port 587 or any other → SMTP + STARTTLS upgrade
    """
    if port == 465:
        server = smtplib.SMTP_SSL(host, port, timeout=timeout)
        server.ehlo()
    else:
        server = smtplib.SMTP(host, port, timeout=timeout)
        server.ehlo()
        server.starttls()
        server.ehlo()
    return server


def _create_message(from_email, to_email, cc_email, subject, body,
                    attachments=None, in_reply_to=None, references=None):
    """
    Build a MIME email message.

    Args:
        from_email: Sender email
        to_email: Recipient email
        cc_email: CC email (optional)
        subject: Email subject
        body: Email body text
        attachments: List of file paths to attach
        in_reply_to: Message-ID of the original email (for thread replies)
        references: References header value (usually same as in_reply_to for first reply)

    Returns:
        MIMEMultipart message
    """
    msg = MIMEMultipart()
    msg['From'] = from_email
    msg['To'] = to_email
    if cc_email:
        msg['Cc'] = cc_email
    msg['Subject'] = subject

    # Thread reply headers — these make email clients group into same conversation
    if in_reply_to:
        msg['In-Reply-To'] = in_reply_to
        msg['References'] = references or in_reply_to

    # Body
    msg.attach(MIMEText(body, 'plain', 'utf-8'))

    # Loophole Fix: Generate and set a Message-ID so we can track replies accurately
    if 'Message-ID' not in msg:
        msg['Message-ID'] = make_msgid()

    # Attachments
    if attachments:
        for file_path in attachments:
            path = Path(file_path)
            if not path.exists():
                logger.warning(f"Attachment not found, skipping: {file_path}")
                continue

            with open(path, 'rb') as f:
                part = MIMEApplication(f.read(), Name=path.name)
                part['Content-Disposition'] = f'attachment; filename="{path.name}"'
                msg.attach(part)

    return msg


def send_single_email(party, batch, settings, pdf_path=None, dry_run=False):
    """
    Send a confirmation email to a single party.

    Args:
        party: Party dict (party_name, email, balance_amount, etc.)
        batch: Batch dict
        settings: App settings dict
        pdf_path: Path to the confirmation PDF (optional)
        dry_run: If True, don't actually send — just return the rendered email

    Returns:
        dict with success, message_id, subject, error keys
    """
    result = {
        'party_id': party.get('party_id'),
        'party_name': party.get('party_name'),
        'email': party.get('email'),
        'success': False,
        'error': None,
        'subject': None,
    }

    # Validate email
    to_email = (party.get('email') or '').strip()
    if not to_email or '@' not in to_email:
        result['error'] = f"Invalid or missing email for {party.get('party_name')}"
        return result

    try:
        # Render email content (initial confirmation email)
        rendered = render_email(party, batch, settings, email_type='initial')
        result['subject'] = rendered['subject']

        if dry_run:
            result['success'] = True
            result['body_preview'] = rendered['body'][:500]
            return result

        # Get SMTP credentials
        creds = _get_smtp_credentials(settings)

        # Build message
        attachments = [pdf_path] if pdf_path and Path(pdf_path).exists() else []
        auth_letter_path = batch.get('auth_letter_path')
        if auth_letter_path and Path(auth_letter_path).exists():
            attachments.append(auth_letter_path)

        cc_email = (party.get('email_cc') or '').strip()

        # Append management CC emails when the batch has cc_management enabled
        if batch.get('cc_management') and batch.get('management_cc_emails'):
            mgmt_cc = batch['management_cc_emails'].strip()
            if mgmt_cc:
                cc_email = f"{cc_email}, {mgmt_cc}" if cc_email else mgmt_cc

        msg = _create_message(
            from_email=creds['email'],
            to_email=to_email,
            cc_email=cc_email,
            subject=rendered['subject'],
            body=rendered['body'],
            attachments=attachments,
        )
        
        # Store for return result
        result['message_id'] = msg['Message-ID']
        result['body'] = rendered['body']

        # Send via SMTP
        recipients = [to_email]
        if cc_email:
            recipients.extend([e.strip() for e in cc_email.split(',') if e.strip()])

        with _open_smtp_connection(creds['smtp_host'], creds['smtp_port']) as server:
            server.login(creds['email'], creds['password'])
            server.sendmail(creds['email'], recipients, msg.as_string())

        result['success'] = True
        logger.info(f"Email sent to {to_email} for {party.get('party_name')} (ID: {result.get('message_id')})")

    except smtplib.SMTPAuthenticationError:
        result['error'] = "SMTP authentication failed. Check your App Password in Settings."
        logger.error(f"SMTP auth failed for {to_email}")
    except smtplib.SMTPRecipientsRefused:
        result['error'] = f"Recipient refused: {to_email}"
        logger.error(f"Recipient refused: {to_email}")
    except smtplib.SMTPException as e:
        result['error'] = f"SMTP error: {str(e)}"
        logger.error(f"SMTP error sending to {to_email}: {e}")
    except Exception as e:
        result['error'] = f"Unexpected error: {str(e)}"
        logger.error(f"Error sending to {to_email}: {e}")

    return result


def bulk_send_emails(parties, batch, settings, pdf_paths=None, dry_run=False):
    """
    Send confirmation emails to multiple parties with rate limiting.

    Args:
        parties: List of party dicts
        batch: Batch dict
        settings: App settings dict
        pdf_paths: Dict of party_id → pdf_path (optional)
        dry_run: If True, render but don't send

    Returns:
        dict with sent_count, failed_count, results list
    """
    pdf_paths = pdf_paths or {}
    delay = Config.SEND_DELAY_SECONDS
    max_retries = Config.MAX_RETRIES

    results = []
    sent_count = 0
    failed_count = 0
    skipped_count = 0

    total = len(parties)
    logger.info(f"Starting bulk send: {total} parties, delay={delay}s, dry_run={dry_run}")

    for idx, party in enumerate(parties):
        party_id = party.get('party_id')
        email = (party.get('email') or '').strip()

        # Skip parties without email
        if not email or '@' not in email:
            skipped_count += 1
            results.append({
                'party_id': party_id,
                'party_name': party.get('party_name'),
                'status': 'skipped',
                'error': 'No valid email address',
            })
            continue

        # Skip already sent parties
        if party.get('status') in ('sent', 'confirmed', 'disputed', 'reminder_sent'):
            skipped_count += 1
            results.append({
                'party_id': party_id,
                'party_name': party.get('party_name'),
                'status': 'skipped',
                'error': f"Already {party['status']}",
            })
            continue

        # Get PDF path for this party
        pdf_path = pdf_paths.get(party_id) or party.get('sent_pdf_path')

        # Send with retry
        attempt = 0
        result = None
        while attempt < max_retries:
            attempt += 1
            result = send_single_email(party, batch, settings, pdf_path, dry_run)

            if result['success']:
                break

            if attempt < max_retries:
                logger.warning(
                    f"Send attempt {attempt} failed for {party.get('party_name')}, "
                    f"retrying in {delay}s..."
                )
                time.sleep(delay)

        if result and result['success']:
            sent_count += 1
            result['status'] = 'sent'
        else:
            failed_count += 1
            if result:
                result['status'] = 'failed'

        results.append(result)

        # Rate limiting between emails (skip after last)
        if not dry_run and idx < total - 1:
            time.sleep(delay)

    summary = {
        'total': total,
        'sent_count': sent_count,
        'failed_count': failed_count,
        'skipped_count': skipped_count,
        'dry_run': dry_run,
        'results': results,
    }

    logger.info(
        f"Bulk send complete: {sent_count} sent, {failed_count} failed, "
        f"{skipped_count} skipped out of {total}"
    )

    return summary


def test_smtp_connection(settings):
    """
    Test SMTP connection with the provided credentials.

    Returns:
        dict with success and message.
    """
    try:
        creds = _get_smtp_credentials(settings)

        with _open_smtp_connection(creds['smtp_host'], creds['smtp_port'], timeout=15) as server:
            server.login(creds['email'], creds['password'])

        return {
            'success': True,
            'message': f"Successfully connected to {creds['smtp_host']} as {creds['email']}"
        }

    except smtplib.SMTPAuthenticationError:
        return {
            'success': False,
            'message': "Authentication failed. Check your App Password. "
                       "Make sure 2-Step Verification is enabled and you're using an App Password."
        }
    except smtplib.SMTPException as e:
        return {'success': False, 'message': f"SMTP error: {str(e)}"}
    except Exception as e:
        return {'success': False, 'message': f"Connection error: {str(e)}"}

"""
Background Scheduler — APScheduler integration for automated tasks.
Manages the IMAP polling job and daily reminder checks.
"""

import logging
import threading
from datetime import datetime

from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.interval import IntervalTrigger
from apscheduler.triggers.cron import CronTrigger

from backend.config import Config

logger = logging.getLogger(__name__)

# Module-level scheduler instance
_scheduler = None
_lock = threading.Lock()

# Listener state — shared with listener_routes
listener_state = {
    'active': False,
    'last_poll': None,
    'last_poll_result': None,
    'consecutive_errors': 0,
    'total_polls': 0,
    'matches_found': 0,
    'last_error': None,
    'reminder_last_run': None,
    'reminder_sent_count': 0,
}


def _poll_inbox_job(user_email=None):
    """Background job: poll Gmail inbox for reply emails."""
    logger.info("Starting IMAP inbox poll job...")
    from backend.database import get_db_direct

    db_conn = None
    try:
        # Read settings from DB
        db_conn = get_db_direct()
        import json
        rows = db_conn.execute("SELECT key, value FROM app_settings").fetchall()
        settings = {}
        for row in rows:
            try:
                settings[row['key']] = json.loads(row['value'])
            except (ValueError, TypeError):
                settings[row['key']] = row['value']


        # LOOPHOLE FIX 3: Per-user IMAP settings + credentials
        try:
            if user_email:
                user_row = db_conn.execute(
                    "SELECT email, encrypted_creds, imap_host, imap_port, smtp_host FROM users "
                    "WHERE email = ?", (user_email,)
                ).fetchone()
            else:
                user_row = db_conn.execute(
                    "SELECT email, encrypted_creds, imap_host, imap_port, smtp_host FROM users "
                    "ORDER BY last_login_at DESC LIMIT 1"
                ).fetchone()
            
            if user_row:
                if user_row['imap_host']:
                    settings['imap_host'] = user_row['imap_host']
                if user_row['imap_port']:
                    settings['imap_port'] = int(user_row['imap_port'])
                
                # Decrypt credentials from the DB
                from backend.services.auth import _decrypt_creds
                creds = _decrypt_creds(user_row['encrypted_creds'])
                if creds:
                    settings['gmail_address'] = creds.get('email', '')
                    settings['gmail_app_password'] = creds.get('app_password', '')
        except Exception as _ue:
            logger.debug(f"Could not read user IMAP settings: {_ue}")

        if not settings.get('gmail_address') or not settings.get('gmail_app_password'):
            logger.warning("IMAP poll skipped: Email credentials not configured.")
            return

        # Import and run the listener
        from backend.services.email_listener import process_inbox
        result = process_inbox(settings, db_conn)

        # Process attachments for matched replies
        if result.get('matched', 0) > 0:
            from backend.services.pdf_scraper import process_reply_attachments
            # Attachments are processed in-line by process_inbox's loop
            pass

        # Update state
        listener_state['last_poll'] = datetime.now().isoformat()
        listener_state['last_poll_result'] = {
            'total': result.get('total_emails', 0),
            'matched': result.get('matched', 0),
            'unmatched': result.get('unmatched', 0),
        }
        listener_state['total_polls'] += 1
        listener_state['matches_found'] += result.get('matched', 0)
        listener_state['consecutive_errors'] = 0
        listener_state['last_error'] = None

        logger.info(f"IMAP poll #{listener_state['total_polls']}: "
                     f"{result['total_emails']} emails, "
                     f"{result['matched']} matched")

    except Exception as e:
        listener_state['consecutive_errors'] += 1
        listener_state['last_error'] = str(e)
        listener_state['last_poll'] = datetime.now().isoformat()
        logger.error(f"IMAP poll error (#{listener_state['consecutive_errors']}): {e}")

        # Stop listener after too many consecutive errors
        if listener_state['consecutive_errors'] >= 5:
            logger.warning("Too many consecutive errors. Stopping IMAP listener.")
            stop_scheduler()

    finally:
        if db_conn:
            try:
                db_conn.close()
            except Exception:
                pass


def _reminder_check_job():
    """Background job: check and send due reminders."""
    from backend.database import get_db_direct

    db_conn = None
    try:
        db_conn = get_db_direct()

        # Build settings with credentials for SMTP auth
        import json as _json
        rows = db_conn.execute("SELECT key, value FROM app_settings").fetchall()
        settings = {}
        for row in rows:
            try:
                settings[row['key']] = _json.loads(row['value'])
            except (ValueError, TypeError):
                settings[row['key']] = row['value']

        # Mergedper-user settings + credentials from DB
        try:
            user_row = db_conn.execute(
                "SELECT email, encrypted_creds, smtp_host, smtp_port FROM users "
                "ORDER BY last_login_at DESC LIMIT 1"
            ).fetchone()
            if user_row:
                if user_row['smtp_host']:
                    settings['smtp_host'] = user_row['smtp_host']
                if user_row['smtp_port']:
                    settings['smtp_port'] = int(user_row['smtp_port'])
                
                from backend.services.auth import _decrypt_creds
                creds = _decrypt_creds(user_row['encrypted_creds'])
                if creds:
                    settings['gmail_address'] = creds.get('email', '')
                    settings['gmail_app_password'] = creds.get('app_password', '')
        except Exception as _re:
            logger.debug(f"Reminder settings error: {_re}")

        from backend.services.reminder_engine import send_due_reminders
        result = send_due_reminders(settings=settings, db_conn=db_conn)

        listener_state['reminder_last_run'] = datetime.now().isoformat()
        listener_state['reminder_sent_count'] += result.get('sent_count', 0)

        if result['sent_count'] > 0 or result['failed_count'] > 0:
            logger.info(
                f"Reminder check: {result['sent_count']} sent, "
                f"{result['failed_count']} failed"
            )

    except Exception as e:
        logger.error(f"Reminder check error: {e}")

    finally:
        if db_conn:
            try:
                db_conn.close()
            except Exception:
                pass


def get_scheduler():
    """Get or create the APScheduler instance."""
    global _scheduler
    with _lock:
        if _scheduler is None:
            _scheduler = BackgroundScheduler(
                daemon=True,
                job_defaults={
                    'coalesce': True,
                    'max_instances': 1,
                    'misfire_grace_time': 60,
                },
            )
        return _scheduler


def start_scheduler(polling_interval_minutes=None):
    """
    Start the background scheduler with IMAP polling and reminder jobs.

    Args:
        polling_interval_minutes: Override for polling interval. If None, reads from config.

    Returns:
        dict with status info
    """
    global _scheduler

    if listener_state['active']:
        return {
            'message': 'Scheduler is already running',
            **listener_state,
        }

    scheduler = get_scheduler()

    # Get polling interval
    interval = polling_interval_minutes or Config.POLLING_INTERVAL_MINUTES
    try:
        from backend.models import SettingsModel
        interval = int(SettingsModel.get('polling_interval_minutes') or interval)
    except Exception:
        pass

    # Add IMAP polling job (every N minutes)
    scheduler.add_job(
        _poll_inbox_job,
        IntervalTrigger(minutes=interval),
        id='imap_poll',
        name='IMAP Inbox Poll',
        replace_existing=True,
    )

    # Add reminder check job (runs once daily at 9 AM)
    scheduler.add_job(
        _reminder_check_job,
        CronTrigger(hour=9, minute=0),
        id='reminder_check',
        name='Daily Reminder Check',
        replace_existing=True,
    )

    if not scheduler.running:
        scheduler.start()

    listener_state['active'] = True
    listener_state['consecutive_errors'] = 0

    logger.info(f"Scheduler started. IMAP poll every {interval} min. Reminders daily at 9 AM.")

    return {
        'message': f'Scheduler started (polling every {interval} min)',
        **listener_state,
    }


def stop_scheduler():
    """Stop the background scheduler."""
    global _scheduler

    if _scheduler and _scheduler.running:
        _scheduler.remove_all_jobs()
        _scheduler.shutdown(wait=False)
        _scheduler = None

    listener_state['active'] = False

    logger.info("Scheduler stopped.")

    return {
        'message': 'Scheduler stopped',
        **listener_state,
    }


def trigger_poll_now(user_email=None):
    """Trigger an immediate IMAP poll (manual).
    
    Always runs synchronously so the caller gets fresh results.
    """
    _poll_inbox_job(user_email=user_email)
    return {
        'message': 'Manual poll completed',
        **listener_state,
    }


def trigger_reminders_now():
    """Trigger an immediate reminder check (manual)."""
    _reminder_check_job()
    return {
        'message': 'Reminder check completed',
        **listener_state,
    }


def get_listener_state():
    """Get current listener/scheduler state."""
    return dict(listener_state)

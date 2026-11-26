"""
IMAP Listener control API routes.
Manages the background email listener (start/stop/status/poll).
Integrates with APScheduler for automated IMAP polling and reminders.
"""

import json
import logging
from flask import Blueprint, jsonify, request

from backend.models import ActivityLogModel
from backend.services.scheduler import (
    start_scheduler, stop_scheduler, trigger_poll_now,
    trigger_reminders_now, get_listener_state
)

logger = logging.getLogger(__name__)

listener_bp = Blueprint('listener', __name__)


def _success(data=None, status=200):
    return jsonify({'success': True, 'data': data}), status


def _error(message, status=400):
    return jsonify({'success': False, 'error': message}), status


# ── GET LISTENER STATUS ─────────────────────────────────────

@listener_bp.route('/status', methods=['GET'])
def get_status():
    """GET /api/listener/status — Get the current listener status."""
    return _success(get_listener_state())


# ── START LISTENER ──────────────────────────────────────────

@listener_bp.route('/start', methods=['POST'])
def start_listener():
    """POST /api/listener/start — Start the IMAP listener + reminder scheduler."""
    try:
        result = start_scheduler()

        ActivityLogModel.log(
            action='LISTENER_STARTED',
            category='system',
            actor='user'
        )

        logger.info("IMAP listener started.")
        return _success(result)

    except Exception as e:
        logger.error(f"Error starting listener: {e}")
        return _error(str(e), 500)


# ── STOP LISTENER ───────────────────────────────────────────

@listener_bp.route('/stop', methods=['POST'])
def stop_listener():
    """POST /api/listener/stop — Stop the IMAP listener."""
    try:
        result = stop_scheduler()

        ActivityLogModel.log(
            action='LISTENER_STOPPED',
            category='system',
            actor='user'
        )

        logger.info("IMAP listener stopped.")
        return _success(result)

    except Exception as e:
        logger.error(f"Error stopping listener: {e}")
        return _error(str(e), 500)


# ── TRIGGER MANUAL POLL ─────────────────────────────────────

@listener_bp.route('/poll', methods=['POST'])
def poll_now():
    """POST /api/listener/poll — Trigger an immediate inbox poll."""
    try:
        from backend.services.auth import get_current_user
        user = get_current_user()
        user_email = user['email'] if user else None
        
        result = trigger_poll_now(user_email=user_email)

        ActivityLogModel.log(
            action='MANUAL_POLL',
            category='system',
            details=json.dumps(result.get('last_poll_result', {})),
            actor='user',
            user_email=user_email
        )

        return _success(result)

    except Exception as e:
        logger.error(f"Error during manual poll: {e}")
        return _error(str(e), 500)


# ── TRIGGER REMINDER CHECK ──────────────────────────────────

@listener_bp.route('/check-reminders', methods=['POST'])
def check_reminders():
    """POST /api/listener/check-reminders — Run reminder check now."""
    try:
        result = trigger_reminders_now()

        ActivityLogModel.log(
            action='MANUAL_REMINDER_CHECK',
            category='system',
            actor='user'
        )

        return _success(result)

    except Exception as e:
        logger.error(f"Error during reminder check: {e}")
        return _error(str(e), 500)


# ── SEND SINGLE REMINDER ───────────────────────────────────

@listener_bp.route('/send-reminder/<party_id>', methods=['POST'])
def send_single_reminder(party_id):
    """POST /api/listener/send-reminder/:party_id — Send a reminder to a single party."""
    try:
        from backend.models import PartyModel, BatchModel, SettingsModel
        from backend.services.reminder_engine import send_reminder
        from backend.services.encryption import decrypt_credentials

        party = PartyModel.get(party_id)
        if not party:
            return _error('Party not found', 404)

        batch = BatchModel.get(party['batch_id'])
        if not batch:
            return _error('Batch not found', 404)

        if batch.get('status') == 'finalized':
            return _error('Cannot send reminders for a finalized batch. Re-open it first.', 403)

        settings = SettingsModel.get_all()

        # Merge decrypted credentials so SMTP sender can use them
        creds = decrypt_credentials()
        if creds:
            settings['gmail_address'] = creds.get('email', '')
            settings['gmail_app_password'] = creds.get('app_password', '')

        # Set reminder level
        party['reminder_level'] = party.get('reminder_count', 0) + 1

        result = send_reminder(party, batch, settings)

        if result['success']:
            return _success(result)
        else:
            return _error(result.get('error', 'Failed to send reminder'), 500)

    except Exception as e:
        logger.error(f"Error sending reminder to {party_id}: {e}")
        return _error(str(e), 500)


# ── GET ACTIVITY LOG ────────────────────────────────────────

@listener_bp.route('/activity', methods=['GET'])
def get_activity():
    """GET /api/listener/activity — Get recent activity log entries."""
    try:
        limit = request.args.get('limit', 50, type=int)
        category = request.args.get('category', None)
        batch_id = request.args.get('batch_id', None)

        from backend.services.auth import get_current_user
        user = get_current_user()
        user_email = user['email'] if user else None

        logs = ActivityLogModel.get_recent(limit=limit, category=category, batch_id=batch_id, user_email=user_email)
        return _success(logs)

    except Exception as e:
        logger.error(f"Error fetching activity: {e}")
        return _error(str(e), 500)

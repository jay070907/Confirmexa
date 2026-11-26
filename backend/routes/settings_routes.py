"""
Settings management API routes.
Handles per-user app configuration (org profile, PDF options, etc.).
Email credentials are now managed by auth_routes.py.
"""

import json
import logging
from flask import Blueprint, request, jsonify, g

from pathlib import Path

from backend.models import SettingsModel, ActivityLogModel, UserModel
from backend.services.auth import get_current_user, DEFAULT_SETTINGS
from backend.services.evidence_manager import migrate_evidence_root
from backend.config import Config

logger = logging.getLogger(__name__)

settings_bp = Blueprint('settings', __name__)


def _success(data=None, status=200):
    return jsonify({'success': True, 'data': data}), status


def _error(message, status=400):
    return jsonify({'success': False, 'error': message}), status


# ── GET ALL SETTINGS ────────────────────────────────────────

@settings_bp.route('', methods=['GET'])
def get_settings():
    """GET /api/settings — Return per-user settings merged with defaults."""
    try:
        current_user = get_current_user()
        if current_user:
            user_settings = json.loads(current_user.get('settings_json') or '{}')
            settings = {**DEFAULT_SETTINGS, **user_settings}
            settings['credentials_configured'] = bool(current_user.get('encrypted_creds'))
            settings['email_address'] = current_user['email']
            settings['email_provider'] = current_user.get('email_provider', 'gmail')
            settings['smtp_host'] = current_user.get('smtp_host', 'smtp.gmail.com')
            settings['smtp_port'] = current_user.get('smtp_port', 587)
            settings['imap_host'] = current_user.get('imap_host', 'imap.gmail.com')
            settings['imap_port'] = current_user.get('imap_port', 993)
        else:
            settings = dict(DEFAULT_SETTINGS)
            settings['credentials_configured'] = False
            settings['email_address'] = ''
        return _success(settings)
    except Exception as e:
        logger.error(f"Error getting settings: {e}")
        return _error(str(e), 500)


# ── UPDATE SETTINGS ─────────────────────────────────────────

@settings_bp.route('', methods=['PUT'])
def update_settings():
    """PUT /api/settings — Update per-user settings."""
    try:
        data = request.get_json()
        if not data:
            return _error('Request body is required')

        allowed_keys = [
            'email_provider',
            'smtp_host', 'smtp_port', 'imap_host', 'imap_port',
            'send_delay_seconds', 'max_retries', 'polling_interval_minutes',
            'reminder_day_1', 'reminder_day_2', 'reminder_day_3',
            'profile_type', 'organization_name', 'contact_person',
            'designation', 'frn', 'membership_no',
            'organization_address', 'organization_logo',
            'evidence_root_path',
            'auto_start_listener', 'email_signature',
            'default_pdf_template',
            'pdf_header_title', 'pdf_body_template',
            'pdf_primary_color', 'pdf_font_size',
            'pdf_show_gstin', 'pdf_show_address',
        ]
        settings_data = {k: v for k, v in data.items() if k in allowed_keys}

        # Normalize evidence_root_path and migrate data if changed
        if 'evidence_root_path' in settings_data:
            desired_path = (settings_data['evidence_root_path'] or '').strip()
            settings_data['evidence_root_path'] = desired_path

            # Only attempt migration when user provided a non-empty path
            if desired_path:
                old_path = SettingsModel.get('evidence_root_path') or str(Config.DATA_DIR / 'evidence')
                try:
                    migrate_evidence_root(old_path, desired_path)
                except Exception as err:
                    logger.error(f"Failed to migrate evidence vault from {old_path} to {desired_path}: {err}", exc_info=True)
                    return _error(f"Failed to move evidence data to '{desired_path}': {err}")
                SettingsModel.set('evidence_root_path', desired_path)
            else:
                # If cleared, ensure downstream code falls back to default path
                settings_data['evidence_root_path'] = ''
                SettingsModel.set('evidence_root_path', '')

        current_user = get_current_user()
        if current_user:
            existing = json.loads(current_user.get('settings_json') or '{}')
            existing.update(settings_data)
            UserModel.update_settings(current_user['email'], json.dumps(existing))
        else:
            if settings_data:
                SettingsModel.update_many(settings_data)

        if settings_data:
            ActivityLogModel.log(
                action='SETTINGS_UPDATED',
                category='settings',
                details=json.dumps({'fields': list(settings_data.keys())}),
                actor=(current_user['email'] if current_user else 'user')
            )

        return _success({'message': 'Settings saved successfully'})

    except Exception as e:
        logger.error(f"Error updating settings: {e}")
        return _error(str(e), 500)


# ── TEST CONNECTION (legacy — kept for backward compat) ──────────
# The primary test-connection is now at POST /api/auth/verify

@settings_bp.route('/test-connection', methods=['POST'])
def test_connection():
    """POST /api/settings/test-connection — Delegated to auth.verify_connection."""
    from backend.services.auth import verify_connection, _decrypt_creds
    try:
        data = request.get_json() or {}
        email = data.get('email_address') or data.get('email', '')
        password = data.get('app_password') or data.get('password', '')

        if not email or not password:
            current_user = get_current_user()
            if not current_user:
                return _error('No credentials provided or stored')
            creds = _decrypt_creds(current_user.get('encrypted_creds', ''))
            if not creds:
                return _error('No stored credentials found')
            email = creds['email']
            password = creds['app_password']
            smtp_host = current_user.get('smtp_host', 'smtp.gmail.com')
            smtp_port = int(current_user.get('smtp_port', 587))
            imap_host = current_user.get('imap_host', 'imap.gmail.com')
            imap_port = int(current_user.get('imap_port', 993))
        else:
            smtp_host = data.get('smtp_host', 'smtp.gmail.com')
            smtp_port = int(data.get('smtp_port', 587))
            imap_host = data.get('imap_host', 'imap.gmail.com')
            imap_port = int(data.get('imap_port', 993))

        result = verify_connection(email, password, smtp_host, smtp_port, imap_host, imap_port)
        overall = 'success' if result['ok'] else (
            'partial' if result['smtp_ok'] or result['imap_ok'] else 'failed'
        )
        return _success({'overall': overall, 'results': {
            'smtp': result['smtp'], 'imap': result['imap']
        }})
    except Exception as e:
        logger.error(f"Error testing connection: {e}")
        return _error(str(e), 500)



# ── PREVIEW PDF TEMPLATE ────────────────────────────────────

@settings_bp.route('/preview-pdf', methods=['POST'])
def preview_pdf_template():
    """POST /api/settings/preview-pdf — Generate a preview PDF using user's exact config data.
    Batch-specific variables are shown as labeled placeholders."""
    import io
    from flask import send_file

    try:
        data = request.get_json() or {}

        # Get settings from current user
        current_user = get_current_user()
        if current_user:
            user_settings = json.loads(current_user.get('settings_json') or '{}')
            settings = {**DEFAULT_SETTINGS, **user_settings}
        else:
            settings = dict(DEFAULT_SETTINGS)
        preview_settings = {**settings, **data}

        # ── Batch-specific variables → labeled placeholders ──
        # These change per batch/party, so show them as descriptive labels
        MERGE_FIELD_LABELS = {
            '{{client_name}}':       '«Client Name»',
            '{{party_name}}':        '«Party Name»',
            '{{balance_amount}}':    '«₹ Balance Amount»',
            '{{balance_type}}':      '«Dr/Cr»',
            '{{financial_year}}':    '«Financial Year»',
            '{{confirmation_date}}': '«Confirmation Date»',
        }

        # Pre-process all templates and section titles that support merge fields
        SUPPORTED_FIELD_KEYS = [
            'pdf_header_title', 'pdf_body_template', 
            'balance_section_title', 'response_section_title', 
            'response_instruction', 'response_closing',
            'signature_labels'
        ]

        for key in SUPPORTED_FIELD_KEYS:
            val = preview_settings.get(key)
            if not val:
                continue
            
            resolved = str(val)
            for field, label in MERGE_FIELD_LABELS.items():
                resolved = resolved.replace(field, label)
            preview_settings[key] = resolved

        # Party data — uses placeholder labels for batch-specific fields
        sample_party = {
            'party_name': '«Party Name»',
            'email': '«party@email.com»',
            'balance_amount': 0,  # Will show as ₹ 0 in the balance table
            'balance_type': 'Dr',
            'address': '«Party Address»' if preview_settings.get('pdf_show_address', True) else '',
            'gstin': '«GSTIN»' if preview_settings.get('pdf_show_gstin', True) else '',
            'party_id': 'PREVIEW-001',
        }

        # Batch data — uses placeholder labels for batch-specific fields
        # but client_name uses the user's actual organization name
        sample_batch = {
            'batch_id': 'PREVIEW',
            'client_name': preview_settings.get('organization_name', '') or '«Client Name»',
            'financial_year': '«FY»',
            'confirmation_date': '',  # Will show today's date via _format_date
            'confirmation_type': 'Balance',
        }

        from backend.services.pdf_generator import generate_confirmation_pdf
        import tempfile

        # Generate to a temp directory
        with tempfile.TemporaryDirectory() as tmp_dir:
            pdf_path = generate_confirmation_pdf(
                sample_party, sample_batch, preview_settings, output_dir=tmp_dir
            )

            # Read the generated PDF into memory
            with open(pdf_path, 'rb') as f:
                pdf_bytes = f.read()

        return send_file(
            io.BytesIO(pdf_bytes),
            mimetype='application/pdf',
            as_attachment=False,
            download_name='template_preview.pdf',
        )

    except Exception as e:
        logger.error(f"Error generating PDF preview: {e}")
        return jsonify({'success': False, 'error': str(e)}), 500


# ── CLEAR DATA ──────────────────────────────────────────────

@settings_bp.route('/clear-data', methods=['POST'])
def clear_data():
    """POST /api/settings/clear-data — Clear application data and start fresh."""
    import shutil
    from datetime import datetime as dt
    from backend.database import get_db
    from backend.config import Config

    try:
        data = request.get_json() or {}

        # Safety: require explicit confirmation
        if not data.get('confirm'):
            return _error('Confirmation required. Send {"confirm": true} to proceed.')

        mode = data.get('mode', 'all')  # 'all', 'batches', 'credentials'

        db = get_db()
        cleared = []

        # Backup current database first
        db_path = Config.DATA_DIR / 'balance_confirmation.db'
        if db_path.exists():
            backup_dir = Config.DATA_DIR / 'backups'
            backup_dir.mkdir(parents=True, exist_ok=True)
            timestamp = dt.now().strftime('%Y%m%d_%H%M%S')
            backup_path = backup_dir / f'backup_{timestamp}.db'
            shutil.copy2(str(db_path), str(backup_path))
            logger.info(f"Database backed up to {backup_path}")

        if mode in ('all', 'batches'):
            # Clear transaction data
            db.execute("DELETE FROM activity_log")
            db.execute("DELETE FROM parties")
            db.execute("DELETE FROM batches")
            db.commit()
            cleared.extend(['batches', 'parties', 'activity_log'])
            logger.info("Cleared batches, parties, and activity log.")

        if mode in ('all', 'credentials'):
            # Delete encrypted credentials
            from backend.services.encryption import delete_credentials
            delete_credentials()
            cleared.append('credentials')
            logger.info("Cleared encrypted credentials.")

        if mode == 'all':
            # Also clear settings
            db.execute("DELETE FROM app_settings")
            db.commit()
            cleared.append('settings')
            logger.info("Cleared all settings.")

        ActivityLogModel.log(
            action='DATA_CLEARED',
            category='settings',
            details=json.dumps({'mode': mode, 'cleared': cleared}),
            actor='user'
        )

        return _success({
            'message': f'Data cleared successfully ({mode})',
            'cleared': cleared,
        })

    except Exception as e:
        logger.error(f"Error clearing data: {e}")
        return _error(str(e), 500)

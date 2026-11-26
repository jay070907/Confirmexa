"""
Batch management API routes.
Handles CRUD operations for confirmation batches.
"""

import json
import logging
import threading
from datetime import datetime
from flask import Blueprint, request, jsonify, g

from backend.models import BatchModel, PartyModel, ActivityLogModel, _now
from backend.services.auth import require_auth, get_current_user
from backend.database import get_db

logger = logging.getLogger(__name__)


REQUIRED_CONFIG_FIELDS = {
    'organization_name': 'Organization / Firm name',
    'contact_person': 'Contact person',
    'evidence_root_path': 'Evidence storage path',
}


def _get_merged_settings():
    """Return settings merged from global app_settings + per-user settings_json."""
    from backend.models import SettingsModel
    from backend.services.auth import get_current_user, DEFAULT_SETTINGS
    settings = {**DEFAULT_SETTINGS, **SettingsModel.get_all()}
    current_user = get_current_user()
    if current_user:
        user_settings = json.loads(current_user.get('settings_json') or '{}')
        settings.update(user_settings)
        settings['email_address'] = current_user['email']
        settings['smtp_host'] = current_user.get('smtp_host', 'smtp.gmail.com')
        settings['smtp_port'] = int(current_user.get('smtp_port', 587))
    return settings


def _get_pending_required_config():
    """Return human-readable labels for any missing required configuration."""
    settings = _get_merged_settings()

    def _is_missing(value):
        if value is None:
            return True
        return not str(value).strip()

    pending = [label for key, label in REQUIRED_CONFIG_FIELDS.items() if _is_missing(settings.get(key))]
    return pending

batch_bp = Blueprint('batches', __name__)

# ── Send progress tracking (module-level, safe for single-process Waitress) ──
_send_progress = {}       # { batch_id: { status, total, sent, failed, ... } }
_send_locks = {}          # { batch_id: True } — prevents concurrent sends


def _success(data=None, status=200):
    return jsonify({'success': True, 'data': data}), status


def _error(message, status=400):
    return jsonify({'success': False, 'error': message}), status


# ── LIST ALL BATCHES ────────────────────────────────────────

@batch_bp.route('', methods=['GET'])
def list_batches():
    """GET /api/batches — List batches scoped to current user."""
    try:
        status_filter = request.args.get('status')
        current_user = get_current_user()
        user_email = current_user['email'] if current_user else None
        batches = BatchModel.list_all(status=status_filter, user_email=user_email)
        return _success(batches)
    except Exception as e:
        logger.error(f"Error listing batches: {e}")
        return _error(str(e), 500)


# ── GET SINGLE BATCH ────────────────────────────────────────

@batch_bp.route('/<batch_id>', methods=['GET'])
def get_batch(batch_id):
    """GET /api/batches/:id — Get batch details with parties."""
    try:
        batch = BatchModel.get(batch_id)
        if not batch:
            return _error('Batch not found', 404)

        parties = PartyModel.list_by_batch(batch_id)
        batch['parties'] = parties
        return _success(batch)
    except Exception as e:
        logger.error(f"Error getting batch {batch_id}: {e}")
        return _error(str(e), 500)


# ── CREATE BATCH ────────────────────────────────────────────

@batch_bp.route('', methods=['POST'])
def create_batch():
    """POST /api/batches — Create a new batch."""
    try:
        data = request.get_json()
        if not data:
            return _error('Request body is required')

        required = ['client_name', 'financial_year', 'confirmation_date']
        for field in required:
            if not data.get(field):
                return _error(f"'{field}' is required")

        # Resolve current user for scoping
        current_user = get_current_user()
        user_email = current_user['email'] if current_user else ''

        pending_config = _get_pending_required_config()
        if pending_config:
            missing = ', '.join(pending_config)
            return _error(
                f"Mandatory configuration incomplete: {missing}. Go to Settings → Configuration to finish setup before creating batches.",
                400
            )

        batch_id = BatchModel.create(
            client_name=data['client_name'],
            financial_year=data['financial_year'],
            confirmation_type=data.get('confirmation_type', 'debtors'),
            confirmation_date=data['confirmation_date'],
            email_subject_template=data.get('email_subject_template'),
            email_body_template=data.get('email_body_template'),
            notes=data.get('notes'),
            template_id=data.get('template_id', ''),
            reminder_template_id=data.get('reminder_template_id', ''),
            management_email=data.get('management_email', ''),
            user_email=user_email,
            is_auditor=int(data.get('is_auditor', 0)),
            cc_management=int(data.get('cc_management', 0)),
            management_cc_emails=data.get('management_cc_emails', ''),
            dispute_template_id=data.get('dispute_template_id', ''),
            reconciliation_mode=data.get('reconciliation_mode', 'mail_to_management'),
        )

        # Create batch folder in Evidence Vault
        from backend.services.evidence_manager import create_batch_folders
        batch_folder = create_batch_folders(batch_id, data['client_name'])
        logger.info(f"Created batch folder in Evidence Vault: {batch_folder}")

        # If parties data is included, bulk create them
        parties_data = data.get('parties', [])
        if parties_data:
            PartyModel.bulk_create(batch_id, parties_data)

        batch = BatchModel.get(batch_id)
        return _success(batch, 201)

    except Exception as e:
        logger.error(f"Error creating batch: {e}")
        return _error(str(e), 500)


# ── UPDATE BATCH ────────────────────────────────────────────

@batch_bp.route('/<batch_id>', methods=['PUT'])
def update_batch(batch_id):
    """PUT /api/batches/:id — Update batch metadata."""
    try:
        batch = BatchModel.get(batch_id)
        if not batch:
            return _error('Batch not found', 404)

        data = request.get_json()
        if not data:
            return _error('Request body is required')

        # Only allow updating specific fields
        allowed_fields = [
            'client_name', 'financial_year', 'confirmation_type',
            'confirmation_date', 'email_subject_template',
            'email_body_template', 'notes', 'status', 'evidence_path',
            'template_id', 'reminder_template_id', 'management_email',
            'is_auditor', 'cc_management', 'management_cc_emails',
            'dispute_template_id', 'reconciliation_mode', 'auth_letter_path',
        ]
        update_data = {k: v for k, v in data.items() if k in allowed_fields}

        if update_data:
            # If batch is finalized, only allow status updates (to re-open)
            if batch.get('status') == 'finalized' and list(update_data.keys()) != ['status']:
                return _error('Cannot modify a finalized batch. Re-open it first.', 403)
            
            BatchModel.update(batch_id, **update_data)

        batch = BatchModel.get(batch_id)
        return _success(batch)

    except Exception as e:
        logger.error(f"Error updating batch {batch_id}: {e}")
        return _error(str(e), 500)


# ── UPLOAD AUTHORIZATION LETTER ──────────────────────────────

@batch_bp.route('/<batch_id>/upload-auth-letter', methods=['POST'])
def upload_auth_letter(batch_id):
    """POST /api/batches/:id/upload-auth-letter — Upload an authorization letter for a batch."""
    try:
        from backend.models import BatchModel
        batch = BatchModel.get(batch_id)
        if not batch:
            return _error('Batch not found', 404)

        if 'file' not in request.files:
            return _error('No file provided', 400)

        file = request.files['file']
        if not file.filename:
            return _error('No file selected', 400)
            
        if not file.filename.lower().endswith('.pdf'):
            return _error('Only PDF files are supported for authorization letters', 400)

        import os
        from backend.services.evidence_manager import get_batch_folder, get_evidence_root
        
        batch_folder = get_batch_folder(batch_id, batch['client_name'])
        if not batch_folder or not os.path.exists(batch_folder):
            from backend.config import Config
            batch_folder = get_evidence_root() or (Config.DATA_DIR / 'evidence' / batch_id) or '/tmp'
            os.makedirs(batch_folder, exist_ok=True)
            
        file_path = os.path.join(batch_folder, 'Authorization_Letter.pdf')
        file.save(file_path)
        
        BatchModel.update(batch_id, auth_letter_path=file_path)
        
        return _success({'auth_letter_path': file_path})
        
    except Exception as e:
        logger.error(f"Error uploading auth letter: {e}")
        return _error(str(e), 500)


# ── DELETE BATCH ────────────────────────────────────────────

@batch_bp.route('/<batch_id>', methods=['DELETE'])
def delete_batch(batch_id):
    """DELETE /api/batches/:id — Delete a batch."""
    try:
        batch = BatchModel.get(batch_id)
        if not batch:
            return _error('Batch not found', 404)

        if batch['status'] == 'finalized':
            return _error('Cannot delete a finalized batch', 400)

        BatchModel.delete(batch_id)
        return _success({'deleted': batch_id})

    except Exception as e:
        logger.error(f"Error deleting batch {batch_id}: {e}")
        return _error(str(e), 500)


# ── GET BATCH SUMMARY ──────────────────────────────────────

@batch_bp.route('/<batch_id>/summary', methods=['GET'])
def get_batch_summary(batch_id):
    """GET /api/batches/:id/summary — Get batch statistics."""
    try:
        batch = BatchModel.get(batch_id)
        if not batch:
            return _error('Batch not found', 404)

        return _success({
            'batch_id': batch_id,
            'total_parties': batch['total_parties'],
            'sent_count': batch['sent_count'],
            'confirmed_count': batch['confirmed_count'],
            'disputed_count': batch['disputed_count'],
            'pending_count': batch['pending_count'],
            'not_sent_count': batch['total_parties'] - batch['sent_count'],
            'status': batch['status']
        })

    except Exception as e:
        logger.error(f"Error getting batch summary {batch_id}: {e}")
        return _error(str(e), 500)


# ── UPLOAD & PARSE EXCEL ────────────────────────────────────

@batch_bp.route('/upload', methods=['POST'])
def upload_excel():
    """POST /api/batches/upload — Upload and parse an Excel file."""
    try:
        if 'file' not in request.files:
            return _error('No file uploaded')

        file = request.files['file']
        if not file.filename:
            return _error('No file selected')

        if not file.filename.endswith(('.xlsx', '.xls')):
            return _error('Only .xlsx files are supported')

        # Get batch_id for duplicate checking (optional but recommended)
        batch_id = request.form.get('batch_id')

        # Save temporarily and parse
        import tempfile
        import os
        from backend.services.excel_parser import parse_trial_balance
        from backend.services.create_template import get_template_headers
        from backend.models import MergeFieldModel, PartyModel, get_db

        current_user = get_current_user()
        user_email = current_user['email'] if current_user else None
        custom_fields = MergeFieldModel.list_all(user_email=user_email)
        expected_headers = get_template_headers(custom_fields=custom_fields)

        # Define duplicate checker if batch_id is provided
        duplicate_checker = None
        if batch_id:
            db = get_db()
            def check_dup(p):
                return PartyModel._is_duplicate(
                    db, batch_id, 
                    p['party_name'], p['email'], 
                    p['balance_amount'], p['balance_type']
                )
            duplicate_checker = check_dup

        with tempfile.NamedTemporaryFile(delete=False, suffix='.xlsx') as tmp:
            file.save(tmp.name)
            tmp_path = tmp.name

        try:
            result = parse_trial_balance(
                tmp_path, 
                expected_headers=expected_headers,
                duplicate_checker=duplicate_checker
            )
            return _success(result)
        finally:
            os.unlink(tmp_path)

    except Exception as e:
        logger.error(f"Error uploading Excel: {e}")
        return _error(str(e), 500)


# ── DOWNLOAD EXCEL TEMPLATE ─────────────────────────────────

@batch_bp.route('/template', methods=['GET'])
def download_template():
    """GET /api/batches/template — Download the dynamic Excel upload template."""
    from flask import send_file
    from backend.services.create_template import create_template
    from backend.models import MergeFieldModel

    from backend.services.auth import get_current_user
    user = get_current_user()
    user_email = user['email'] if user else None

    try:
        # Fetch custom fields to include in the template (scoped to user)
        custom_fields = MergeFieldModel.list_all(user_email=user_email)
        
        # Generate the template in memory
        output = create_template(custom_fields=custom_fields)

        return send_file(
            output,
            mimetype='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            as_attachment=True,
            download_name='data_import_template.xlsx'
        )
    except Exception as e:
        logger.error(f"Error generating template: {e}")
        return _error(str(e), 500)


# ── GENERATE PDFs FOR BATCH ─────────────────────────────────

@batch_bp.route('/<batch_id>/generate-pdfs', methods=['POST'])
def generate_pdfs(batch_id):
    """POST /api/batches/:id/generate-pdfs — Bulk generate confirmation PDFs."""
    try:
        batch = BatchModel.get(batch_id)
        if not batch:
            return _error('Batch not found', 404)

        if batch.get('status') == 'finalized':
            return _error('Cannot generate PDFs for a finalized batch. Re-open it first.', 403)

        parties = PartyModel.list_by_batch(batch_id)
        if not parties:
            return _error('No parties in this batch')

        # Get settings (merged global + per-user)
        from backend.models import TemplateModel
        settings = _get_merged_settings()

        # Load the selected template and merge its content into settings
        template_id = batch.get('template_id') or settings.get('default_pdf_template', 'initial_business')
        template = TemplateModel.get(template_id)
        if template:
            settings['pdf_header_title'] = template.get('header_title', settings.get('pdf_header_title', ''))
            settings['pdf_body_template'] = template.get('body_template', settings.get('pdf_body_template', ''))
            settings['balance_section_title'] = template.get('balance_section_title', 'BALANCE DETAILS')
            settings['response_section_title'] = template.get('response_section_title', 'YOUR RESPONSE')
            settings['response_instruction'] = template.get('response_instruction', '')
            # Closing CTA sentence above the tear-off card (Migration 11 field)
            settings['response_closing'] = template.get(
                'response_closing',
                'Kindly confirm the above balance by completing the confirmation below and returning this document duly signed to us.'
            )
            settings['confirm_text'] = template.get('confirm_text', '')
            settings['disagree_text'] = template.get('disagree_text', '')
            settings['show_balance_section'] = template.get('show_balance_section', 1)
            settings['show_response_section'] = template.get('show_response_section', 1)
            settings['show_signature_section'] = template.get('show_signature_section', 1)
            settings['signature_labels'] = template.get('signature_labels', '')
            settings['footer_note'] = template.get('footer_note', '')
            # Per-template PDF appearance
            settings['pdf_color']         = template.get('pdf_color', settings.get('pdf_primary_color', '#1e2c4d'))
            settings['pdf_primary_color'] = settings['pdf_color']
            settings['pdf_font_size']     = template.get('pdf_font_size', settings.get('pdf_font_size', 'medium'))
            settings['pdf_show_address']  = template.get('pdf_show_address', settings.get('pdf_show_address', 1))
            # PDF attachment filename pattern
            settings['pdf_attachment_name'] = template.get('pdf_attachment_name', 'Balance_Confirmation_{{party_name}}')
            # Custom balance table layout (Migration 9 fields)
            settings['balance_table_columns'] = template.get('balance_table_columns', '')
            settings['balance_table_rows']    = template.get('balance_table_rows', '')

        # Generate PDFs (now uses party-based folder structure internally)
        from backend.services.pdf_generator import bulk_generate_pdfs
        result = bulk_generate_pdfs(batch, parties, settings)

        # Store PDF paths in party records
        for item in result.get('paths', []):
            if item.get('party_id') and item.get('pdf_path'):
                PartyModel.update(item['party_id'], sent_pdf_path=item['pdf_path'])

        # Log activity
        ActivityLogModel.log(
            batch_id=batch_id,
            action='PDFS_GENERATED',
            category='batch',
            details=json.dumps({
                'generated': result['generated_count'],
                'failed': result['failed_count']
            }),
            actor='user'
        )

        # Update batch evidence path
        BatchModel.update(batch_id, evidence_path=result['output_dir'])

        return _success(result)

    except Exception as e:
        logger.error(f"Error generating PDFs for batch {batch_id}: {e}")
        return _error(str(e), 500)


# ── SEND EMAILS FOR BATCH (Threaded with progress tracking) ──

def _do_send_batch(batch_id, parties, batch, settings, pdf_paths):
    """
    Background worker: sends emails one-by-one and updates _send_progress.
    Runs in a daemon thread, uses its own DB connection.
    """
    from backend.database import get_db_direct
    from backend.services.email_sender import send_single_email

    progress = _send_progress[batch_id]
    db_conn = None

    try:
        db_conn = get_db_direct()

        for i, party in enumerate(parties):
            # Check for cancellation
            if progress.get('cancelled'):
                progress['status'] = 'cancelled'
                break

            party_name = party.get('party_name', 'Unknown')
            party_id = party.get('party_id', '')
            progress['current_index'] = i
            progress['current_party'] = party_name

            # Skip parties without email
            if not party.get('email'):
                progress['skipped'] += 1
                progress['results'].append({
                    'party_id': party_id,
                    'party_name': party_name,
                    'status': 'skipped',
                    'error': 'No email address',
                })
                continue

            # Skip already sent (unless send_failed)
            if party.get('status') not in ('not_sent', 'send_failed'):
                progress['skipped'] += 1
                progress['results'].append({
                    'party_id': party_id,
                    'party_name': party_name,
                    'status': 'skipped',
                    'error': f'Already {party["status"]}',
                })
                continue

            try:
                pdf_path = pdf_paths.get(party_id)
                result = send_single_email(party, batch, settings, pdf_path=pdf_path)

                if result.get('success'):
                    progress['sent'] += 1
                    progress['results'].append({
                        'party_id': party_id,
                        'party_name': party_name,
                        'status': 'sent',
                    })
                    # Update DB directly
                    from backend.models import _now
                    now = _now()
                    db_conn.execute(
                        "UPDATE parties SET status='sent', sent_date=?, message_id=?, updated_at=? WHERE party_id=?",
                        (now, result.get('message_id', ''), now, party_id)
                    )
                    
                    # Log to email_logs for trail
                    try:
                        import uuid
                        import os
                        log_id = str(uuid.uuid4())
                        auth_letter_path = batch.get('auth_letter_path')
                        has_auth = bool(auth_letter_path and os.path.exists(auth_letter_path))
                        att_count = (1 if pdf_path else 0) + (1 if has_auth else 0)
                        
                        db_conn.execute("""
                            INSERT INTO email_logs
                            (log_id, party_id, batch_id, direction, email_type,
                             from_email, to_email, subject, body_preview, body,
                             message_id, has_attachments, attachment_count, status, created_at)
                            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """, (log_id, party_id, batch_id, 'outbound', 'initial',
                              settings['gmail_address'], party.get('email'),
                              result.get('subject'), result.get('body', '')[0:500], result.get('body'),
                              result.get('message_id'), 1 if att_count > 0 else 0,
                              att_count, 'sent', now))

                        # If there's a PDF, create an attachment record linked to this log
                        from backend.models import AttachmentModel
                        if pdf_path:
                            orig_filename = os.path.basename(pdf_path)
                            file_size = os.path.getsize(pdf_path)
                            AttachmentModel.create(
                                party_id=party_id,
                                batch_id=batch_id,
                                original_filename=orig_filename,
                                stored_filename=orig_filename,
                                file_path=pdf_path,
                                direction='outbound',
                                attachment_type='confirmation_pdf',
                                email_log_id=log_id,
                                file_size=file_size,
                                version=1,
                                db=db_conn
                            )
                        
                        if has_auth:
                            orig_filename = os.path.basename(auth_letter_path)
                            file_size = os.path.getsize(auth_letter_path)
                            AttachmentModel.create(
                                party_id=party_id,
                                batch_id=batch_id,
                                original_filename=orig_filename,
                                stored_filename=orig_filename,
                                file_path=auth_letter_path,
                                direction='outbound',
                                attachment_type='auth_letter_pdf',
                                email_log_id=log_id,
                                file_size=file_size,
                                version=1,
                                db=db_conn
                            )
                    except Exception as log_err:
                        logger.error(f"Failed to log email or attachment to trail: {log_err}")

                    db_conn.commit()
                else:
                    progress['failed'] += 1
                    progress['results'].append({
                        'party_id': party_id,
                        'party_name': party_name,
                        'status': 'failed',
                        'error': result.get('error', 'Send failed'),
                    })
                    db_conn.execute(
                        "UPDATE parties SET status='send_failed', updated_at=? WHERE party_id=?",
                        (_now(), party_id)
                    )
                    db_conn.commit()

            except Exception as e:
                progress['failed'] += 1
                progress['results'].append({
                    'party_id': party_id,
                    'party_name': party_name,
                    'status': 'failed',
                    'error': str(e),
                })
                logger.error(f"Error sending to {party_name}: {e}")

        # Finalize
        if progress['status'] != 'cancelled':
            progress['status'] = 'complete'

        # Recalculate batch counts
        try:
            db_conn.execute("""
                UPDATE batches SET
                    total_parties   = (SELECT COUNT(*) FROM parties WHERE batch_id = ?),
                    sent_count      = (SELECT COUNT(*) FROM parties WHERE batch_id = ? AND status NOT IN ('not_sent', 'send_failed')),
                    confirmed_count = (SELECT COUNT(*) FROM parties WHERE batch_id = ? AND status = 'confirmed'),
                    disputed_count  = (SELECT COUNT(*) FROM parties WHERE batch_id = ? AND status = 'disputed'),
                    pending_count   = (SELECT COUNT(*) FROM parties WHERE batch_id = ? AND status IN ('sent', 'reminder_sent', 'replied')),
                    updated_at      = datetime('now')
                WHERE batch_id = ?
            """, (batch_id, batch_id, batch_id, batch_id, batch_id, batch_id))
            db_conn.commit()
        except Exception as e:
            logger.error(f"Error recalculating counts: {e}")

        # Log activity
        try:
            db_conn.execute(
                """INSERT INTO activity_log (batch_id, action, category, details, actor, created_at)
                   VALUES (?, 'EMAILS_SENT', 'email', ?, 'user', ?)""",
                (batch_id, json.dumps({
                    'sent': progress['sent'],
                    'failed': progress['failed'],
                    'skipped': progress['skipped'],
                }), _now())
            )
            db_conn.commit()
        except Exception as e:
            logger.error(f"Error logging activity: {e}")

    except Exception as e:
        progress['status'] = 'error'
        progress['error'] = str(e)
        logger.error(f"Send thread error for batch {batch_id}: {e}")
    finally:
        if db_conn:
            db_conn.close()
        _send_locks.pop(batch_id, None)


@batch_bp.route('/<batch_id>/send-emails', methods=['POST'])
def send_emails(batch_id):
    """POST /api/batches/:id/send-emails — Start sending emails (async with progress)."""
    try:
        # Prevent concurrent sends to same batch
        if _send_locks.get(batch_id):
            return _error('Emails are already being sent for this batch. Check progress.', 409)

        batch = BatchModel.get(batch_id)
        if not batch:
            return _error('Batch not found', 404)

        if batch.get('status') == 'finalized':
            return _error('Cannot send emails for a finalized batch. Re-open it first.', 403)

        data = request.get_json() or {}
        party_ids = data.get('party_ids')  # Optional: send to specific parties only

        # Get all parties or filter by IDs
        all_parties = PartyModel.list_by_batch(batch_id)
        if party_ids:
            parties = [p for p in all_parties if p and p.get('party_id') in party_ids]
        else:
            parties = all_parties

        if not parties:
            return _error('No parties to send to')

        # Get settings (merged global + per-user) and decrypt credentials
        from backend.models import TemplateModel
        from backend.services.auth import _decrypt_creds
        settings = _get_merged_settings()

        current_user = get_current_user()
        if not current_user:
            return _error('Not authenticated. Please log in again.', 401)

        creds = _decrypt_creds(current_user.get('encrypted_creds', ''))
        if not creds or not creds.get('email') or not creds.get('app_password'):
            return _error(
                'Email credentials not configured. '
                'Go to Settings → Email Configuration to set up your email address and App Password.',
                400
            )
        settings['gmail_address'] = creds['email']
        settings['gmail_app_password'] = creds['app_password']
        settings['smtp_host'] = current_user.get('smtp_host', 'smtp.gmail.com')
        settings['smtp_port'] = int(current_user.get('smtp_port', 587))

        # Inject template email subject/body into batch
        template_id = batch.get('template_id') or settings.get('default_pdf_template', 'initial_business')
        email_template = TemplateModel.get(template_id)
        if email_template:
            batch = dict(batch)
            if not batch.get('email_subject_template') and email_template.get('email_subject'):
                batch['email_subject_template'] = email_template['email_subject']
            if not batch.get('email_body_template') and email_template.get('email_body'):
                batch['email_body_template'] = email_template['email_body']

        # Build PDF paths dict (respect template's include_pdf setting)
        pdf_paths = {}
        include_pdf = bool(email_template.get('include_pdf', 1)) if email_template else True
        if include_pdf:
            for p in parties:
                if p and p.get('sent_pdf_path'):
                    pdf_paths[p['party_id']] = p['sent_pdf_path']

        # Initialize progress and start background thread
        _send_locks[batch_id] = True
        _send_progress[batch_id] = {
            'status': 'sending',
            'total': len(parties),
            'sent': 0,
            'failed': 0,
            'skipped': 0,
            'current_index': 0,
            'current_party': '',
            'results': [],
            'cancelled': False,
            'error': None,
        }

        thread = threading.Thread(
            target=_do_send_batch,
            args=(batch_id, parties, batch, settings, pdf_paths),
            daemon=True,
        )
        thread.start()

        return _success({
            'status': 'started',
            'total': len(parties),
        })

    except Exception as e:
        _send_locks.pop(batch_id, None)
        logger.error(f"Error starting email send for batch {batch_id}: {e}")
        return _error(str(e), 500)


# ── SEND PROGRESS (Polling endpoint) ────────────────────────

@batch_bp.route('/<batch_id>/send-progress', methods=['GET'])
def send_progress(batch_id):
    """GET /api/batches/:id/send-progress — Poll send progress."""
    progress = _send_progress.get(batch_id)
    if not progress:
        return _success({'status': 'idle'})
    return _success(progress)


# ── CANCEL SEND ─────────────────────────────────────────────

@batch_bp.route('/<batch_id>/cancel-send', methods=['POST'])
def cancel_send(batch_id):
    """POST /api/batches/:id/cancel-send — Cancel an in-progress send."""
    progress = _send_progress.get(batch_id)
    if progress and progress['status'] == 'sending':
        progress['cancelled'] = True
        return _success({'message': 'Cancellation requested'})
    return _error('No active send to cancel', 400)


# ── PREVIEW EMAIL ───────────────────────────────────────────

@batch_bp.route('/<batch_id>/preview-email', methods=['POST'])
def preview_email(batch_id):
    """POST /api/batches/:id/preview-email — Preview email for a party."""
    try:
        batch = BatchModel.get(batch_id)
        if not batch:
            return _error('Batch not found', 404)

        data = request.get_json() or {}
        party_id = data.get('party_id')

        if not party_id:
            return _error('party_id is required')

        party = PartyModel.get(party_id)
        if not party:
            return _error('Party not found', 404)

        from backend.models import TemplateModel
        settings = _get_merged_settings()

        # Inject template email content into batch (same logic as send_emails)
        # render_email() reads batch.email_subject_template / email_body_template first;
        # only falls back to defaults if not set. Respect any per-batch overrides.
        template_id = batch.get('template_id') or settings.get('default_pdf_template', 'initial_business')
        email_template = TemplateModel.get(template_id)
        if email_template:
            batch = dict(batch)  # shallow copy — don't mutate the original
            if not batch.get('email_subject_template') and email_template.get('email_subject'):
                batch['email_subject_template'] = email_template['email_subject']
            if not batch.get('email_body_template') and email_template.get('email_body'):
                batch['email_body_template'] = email_template['email_body']

        from backend.services.email_templates import render_email
        rendered = render_email(party, batch, settings, email_type='initial')

        pdf_path = party.get('sent_pdf_path', '')
        import os
        include_pdf_attachment = bool(email_template.get('include_pdf', 1)) if email_template else True
        has_pdf = bool(pdf_path and os.path.exists(pdf_path) and include_pdf_attachment)
        
        auth_letter_path = batch.get('auth_letter_path', '')
        has_auth_letter = bool(auth_letter_path and os.path.exists(auth_letter_path))

        return _success({
            'subject': rendered['subject'],
            'body': rendered['body'],
            'to': party.get('email', ''),
            'cc': party.get('email_cc', ''),
            'has_pdf': has_pdf,
            'pdf_filename': os.path.basename(pdf_path) if has_pdf else None,
            'has_auth_letter': has_auth_letter,
            'auth_letter_filename': os.path.basename(auth_letter_path) if has_auth_letter else None,
            'template_include_pdf': include_pdf_attachment
        })

    except Exception as e:
        logger.error(f"Error previewing email for batch {batch_id}: {e}")
        return _error(str(e), 500)


# ── MERGE FIELDS LIST ───────────────────────────────────────

@batch_bp.route('/merge-fields', methods=['GET'])
def merge_fields():
    """GET /api/batches/merge-fields — Get available email template merge fields."""
    from backend.services.email_templates import get_available_fields
    return _success(get_available_fields())


# ── EXPORT BATCH REPORT ─────────────────────────────────────

@batch_bp.route('/<batch_id>/export', methods=['GET'])
def export_batch(batch_id):
    """GET /api/batches/:id/export — Download a CSV report for the batch."""
    import csv
    import io
    from flask import Response

    try:
        batch = BatchModel.get(batch_id)
        if not batch:
            return _error('Batch not found', 404)

        if batch.get('status') != 'finalized':
            return _error('Access Denied: You can only export finalized batches. Finalize the batch first.', 403)

        parties = PartyModel.list_by_batch(batch_id)

        output = io.StringIO()
        writer = csv.writer(output)

        # Header row
        writer.writerow([
            'Party Name', 'Email', 'CC', 'Balance Amount', 'Balance Type',
            'GSTIN', 'PAN', 'Address', 'Status', 'Sent Date', 'Reply Date',
            'Reminders Sent', 'Last Reminder Date', 'Notes',
        ])

        # Data rows
        for p in parties:
            if p:  # Add null check for party object
                writer.writerow([
                    p.get('party_name', ''),
                    p.get('email', ''),
                    p.get('email_cc', ''),
                    p.get('balance_amount', ''),
                    p.get('balance_type', 'Dr'),
                    p.get('gstin', ''),
                    p.get('pan', ''),
                    p.get('address', ''),
                    p.get('status', ''),
                    p.get('sent_date', ''),
                    p.get('reply_date', ''),
                    p.get('reminder_count', 0),
                    p.get('last_reminder_date', ''),
                    p.get('notes', ''),
                ])

        csv_content = output.getvalue()
        output.close()

        filename = f"{batch_id}_{batch.get('client_name', 'report').replace(' ', '_')}_export.csv"

        ActivityLogModel.log(
            batch_id=batch_id,
            action='BATCH_EXPORTED',
            category='batch',
            details=json.dumps({'format': 'csv', 'party_count': len(parties)}),
            actor='user'
        )

        return Response(
            csv_content,
            mimetype='text/csv',
            headers={'Content-Disposition': f'attachment; filename="{filename}"'}
        )

    except Exception as e:
        logger.error(f"Error exporting batch {batch_id}: {e}")
        return _error(str(e), 500)


# ── FORWARD DISPUTE TO MANAGEMENT ───────────────────────────

@batch_bp.route('/<batch_id>/forward-dispute', methods=['POST'])
def forward_dispute(batch_id):
    """POST /api/batches/:id/forward-dispute — Forward disputed party details to management."""
    try:
        data = request.get_json()
        party_id = data.get('party_id')
        template_id = data.get('template_id')
        to_email = data.get('to_email')

        if not all([party_id, template_id, to_email]):
            return _error('party_id, template_id, and to_email are required')

        from backend.models import BatchModel, PartyModel, TemplateModel, EmailLogModel
        from backend.services.email_templates import render_email, build_merge_context, render_template
        from backend.services.email_sender import _create_message, _get_smtp_credentials
        from backend.services.auth import get_current_user

        user = get_current_user()
        user_email = user['email'] if user else ''

        batch = BatchModel.get(batch_id)
        party = PartyModel.get(party_id)
        template = TemplateModel.get(template_id)

        if not all([batch, party, template]):
            return _error('Batch, Party, or Template not found')

        # Get settings (merged global + per-user) and decrypt credentials
        settings = _get_merged_settings()

        if not user:
            return _error('Not authenticated. Please log in again.', 401)

        from backend.services.auth import _decrypt_creds
        creds_data = _decrypt_creds(user.get('encrypted_creds', ''))
        if not creds_data or not creds_data.get('email') or not creds_data.get('app_password'):
            return _error(
                'Email credentials not configured. '
                'Go to Settings → Email Configuration to set up your email address and App Password.',
                400
            )
        settings['gmail_address'] = creds_data['email']
        settings['gmail_app_password'] = creds_data['app_password']
        settings['smtp_host'] = user.get('smtp_host', 'smtp.gmail.com')
        settings['smtp_port'] = int(user.get('smtp_port', 587))

        # ── Build the forwarded email ──────────────────────────
        # 1. Render the auditor template message (top portion)
        context = build_merge_context(party, batch, settings)
        tpl_subject = render_template(template.get('email_subject', '') if template else '', context)
        tpl_body = render_template(template.get('email_body', '') if template else '', context)

        # 2. Fetch full email trail for this party (chronological order)
        email_logs = EmailLogModel.list_by_party(party_id)
        # Sort oldest-first so trail reads top-down
        email_logs.sort(key=lambda e: e.get('created_at', '') if e else '')

        # 3. Format the email trail
        trail_parts = []
        for log in email_logs:
            if log:  # Add null check for log object
                direction = log.get('direction', 'outbound')
                dir_label = '→ SENT' if direction == 'outbound' else '← RECEIVED'
                log_date = log.get('sent_at') or log.get('created_at') or ''
                log_from = log.get('from_email', '')
                log_to = log.get('to_email', '')
                log_subj = log.get('subject', '(No subject)')
                log_body = log.get('body_preview', '')

                # List attachments for this email entry
                att_list = ''
                if log.get('attachments'):
                    att_names = [a.get('original_filename', 'file') for a in log['attachments'] if a]
                    if att_names:
                        att_list = f"\n📎 Attachments: {', '.join(att_names)}"

                trail_parts.append(
                    f"{'─' * 60}\n"
                    f"{dir_label}  |  {log_date}\n"
                    f"From: {log_from}\n"
                    f"To: {log_to}\n"
                    f"Subject: {log_subj}\n"
                    f"{'─' * 60}\n"
                    f"{log_body}{att_list}\n"
                )

        trail_text = '\n'.join(trail_parts) if trail_parts else '(No email history found for this party.)'

        # 4. Assemble the full forwarded email body
        full_body = (
            f"{tpl_body}\n\n"
            f"{'═' * 60}\n"
            f"  COMPLETE EMAIL TRAIL — {party.get('party_name', '') if party else 'Unknown Party'}\n"
            f"{'═' * 60}\n\n"
            f"{trail_text}"
        )

        # 5. Subject line
        subject = f"Fwd: {tpl_subject}"

        # 6. Collect ALL attachments (sent PDF + all trail attachments)
        import os
        attachments = []
        seen_paths = set()

        # Include the party's sent PDF
        pdf_path = party.get('sent_pdf_path', '') if party else ''
        if pdf_path and os.path.exists(pdf_path):
            attachments.append(pdf_path)
            seen_paths.add(os.path.normpath(pdf_path))

        # Include all attachments from the email trail (sent + received)
        for log in email_logs:
            if log and log.get('attachments'):
                for att in log['attachments']:
                    att_path = att.get('file_path', '')
                    if att_path and os.path.exists(att_path):
                        norm_path = os.path.normpath(att_path)
                        if norm_path not in seen_paths:
                            attachments.append(att_path)
                            seen_paths.add(norm_path)

        # 7. Send via SMTP
        smtp_creds = _get_smtp_credentials(settings)
        msg = _create_message(
            from_email=smtp_creds['email'],
            to_email=to_email,
            cc_email='',
            subject=subject,
            body=full_body,
            attachments=attachments,
        )

        from backend.services.email_sender import _open_smtp_connection
        with _open_smtp_connection(smtp_creds['smtp_host'], smtp_creds['smtp_port']) as server:
            server.login(smtp_creds['email'], smtp_creds['password'])
            server.sendmail(smtp_creds['email'], [to_email], msg.as_string())

        # Update party reconciliation status
        # Use 'transferred' for management/self_reconcile mode, 'pending' for auditor mode
        from backend.models import _now
        reco_mode = batch.get('reconciliation_mode', 'mail_to_management') if batch else 'mail_to_management'
        reco_status = 'transferred' if reco_mode == 'self_reconcile' else 'pending'
        PartyModel.update(party_id, 
            reconciliation_status=reco_status,
            reconciliation_forwarded_at=_now()
        )

        # Log it
        from backend.models import ActivityLogModel, EmailLogModel
        
        # Log to email_logs for trail
        try:
            log_id = EmailLogModel.create(
                party_id=party_id,
                batch_id=batch_id,
                direction='outbound',
                email_type='dispute_forward',
                from_email=smtp_creds['email'],
                to_email=to_email,
                subject=subject,
                body_preview=str(full_body)[0:500],
                body=str(full_body),
                message_id=msg.get('Message-ID'),
                has_attachments=len(attachments) > 0,
                attachment_count=len(attachments),
                status='sent'
            )

            # If we attached a PDF, create an attachment record linked to this log
            if attachments:
                for pdf_path in attachments:
                    from backend.models import AttachmentModel
                    orig_filename = os.path.basename(pdf_path)
                    file_size = os.path.getsize(pdf_path)
                    AttachmentModel.create(
                        party_id=party_id,
                        batch_id=batch_id,
                        original_filename=orig_filename,
                        stored_filename=orig_filename,
                        file_path=pdf_path,
                        direction='outbound',
                        attachment_type='confirmation_pdf',
                        email_log_id=log_id,
                        file_size=file_size,
                        version=1
                    )
        except Exception as log_err:
            logger.error(f"Failed to log forwarded dispute to trail: {log_err}")

        ActivityLogModel.log(
            batch_id=batch_id,
            party_id=party_id,
            action='DISPUTE_FORWARDED',
            category='batch',
            details=json.dumps({'to_email': to_email, 'template_id': template_id}),
            actor='user',
            user_email=user_email
        )

        return _success({'message': 'Forwarded successfully with full email trail'})

    except Exception as e:
        logger.error(f"Error forwarding dispute: {e}")
        return _error(str(e), 500)


# ── RECONCILIATION RESPONSE HANDLING ────────────────────────

@batch_bp.route('/<batch_id>/reconciliation-response', methods=['POST'])
def handle_reconciliation_response(batch_id):
    """POST /api/batches/:id/reconciliation-response — Handle reconciliation response from management."""
    try:
        data = request.get_json()
        party_id = data.get('party_id')
        response_text = data.get('response_text', '')
        approved = data.get('approved', False)
        notes = data.get('notes', '')

        if not party_id:
            return _error('party_id is required')

        from backend.models import BatchModel, PartyModel, ActivityLogModel, _now

        user = get_current_user()
        user_email = user['email'] if user else ''

        batch = BatchModel.get(batch_id)
        party = PartyModel.get(party_id)

        if not all([batch, party]):
            return _error('Batch or Party not found')

        # Update party reconciliation status
        current_status = party.get('status', 'disputed') if party else 'disputed'
        PartyModel.update(party_id, 
            reconciliation_status='resolved' if approved else 'pending',
            reconciliation_response_at=_now(),
            reconciliation_response=response_text,
            reconciliation_approved=1 if approved else 0,
            reconciliation_notes=notes,
            status='confirmed' if approved else current_status
        )

        # Log the action
        ActivityLogModel.log(
            batch_id=batch_id,
            party_id=party_id,
            action='RECONCILIATION_RESPONSE',
            category='reconciliation',
            details=json.dumps({
                'approved': approved,
                'response_text': response_text[:200] + '...' if len(response_text) > 200 else response_text,
                'notes': notes
            }),
            actor='user',
            user_email=user_email
        )

        return _success({
            'message': 'Reconciliation response recorded successfully',
            'approved': approved,
            'party_status': 'confirmed' if approved else current_status
        })

    except Exception as e:
        logger.error(f"Error handling reconciliation response: {e}")
        return _error(str(e), 500)



# ── REMINDER CANDIDATES ──────────────────────────────────────

@batch_bp.route('/<batch_id>/reminder-candidates', methods=['GET'])
def get_reminder_candidates(batch_id):
    """GET /api/batches/:id/reminder-candidates — List parties awaiting a reminder with timing info."""
    try:
        from backend.models import SettingsModel
        from backend.services.reminder_engine import get_ordinal_reminder

        batch = BatchModel.get(batch_id)
        if not batch:
            return _error('Batch not found', 404)

        settings = _get_merged_settings()
        global_settings = SettingsModel.get_all()

        reminder_days = [
            int(global_settings.get('reminder_days_l1', global_settings.get('reminder_day_1', 7))),
            int(global_settings.get('reminder_days_l2', global_settings.get('reminder_day_2', 14))),
            int(global_settings.get('reminder_days_l3', global_settings.get('reminder_day_3', 21))),
        ]
        max_reminders = int(global_settings.get('max_reminders', 3))

        all_parties = PartyModel.list_by_batch(batch_id)
        now = datetime.now()

        candidates = []
        for p in all_parties:
            if not p:
                continue
            if p.get('status') not in ('sent', 'reminder_sent'):
                continue
            if p.get('is_excluded'):
                continue
            if p.get('reminder_count', 0) >= max_reminders:
                continue
            if not p.get('email'):
                continue

            reminder_count = p.get('reminder_count', 0)
            next_level = reminder_count + 1

            # Days since initial send
            days_since_sent = None
            sent_date_str = p.get('sent_date')
            if sent_date_str:
                try:
                    sent_dt = datetime.fromisoformat(sent_date_str.replace('Z', '+00:00'))
                    if sent_dt.tzinfo:
                        sent_dt = sent_dt.replace(tzinfo=None)
                    days_since_sent = (now - sent_dt).days
                except (ValueError, AttributeError):
                    pass

            # Days since last contact (last_reminder_date OR sent_date)
            reference_date_str = p.get('last_reminder_date') or sent_date_str
            days_since_last_contact = None
            if reference_date_str:
                try:
                    ref_dt = datetime.fromisoformat(reference_date_str.replace('Z', '+00:00'))
                    if ref_dt.tzinfo:
                        ref_dt = ref_dt.replace(tzinfo=None)
                    days_since_last_contact = (now - ref_dt).days
                except (ValueError, AttributeError):
                    pass

            # is_due — has passed the day threshold for the next level
            threshold = reminder_days[next_level - 1] if next_level <= len(reminder_days) else reminder_days[-1]
            is_due = (days_since_last_contact is not None and days_since_last_contact >= threshold)

            candidates.append({
                'party_id': p.get('party_id'),
                'party_name': p.get('party_name'),
                'email': p.get('email'),
                'email_cc': p.get('email_cc'),
                'status': p.get('status'),
                'balance_amount': p.get('balance_amount'),
                'balance_type': p.get('balance_type'),
                'sent_date': sent_date_str,
                'last_reminder_date': p.get('last_reminder_date'),
                'reminder_count': reminder_count,
                'days_since_sent': days_since_sent,
                'days_since_last_contact': days_since_last_contact,
                'next_reminder_level': next_level,
                'reminder_label': get_ordinal_reminder(next_level, max_reminders),
                'is_due': is_due,
                'threshold_days': threshold,
            })

        # Sort: overdue first, then by days_since_last_contact desc
        candidates.sort(key=lambda x: (not x['is_due'], -(x['days_since_last_contact'] or 0)))

        return _success({
            'parties': candidates,
            'settings': {
                'reminder_days_l1': reminder_days[0],
                'reminder_days_l2': reminder_days[1] if len(reminder_days) > 1 else reminder_days[0],
                'reminder_days_l3': reminder_days[2] if len(reminder_days) > 2 else reminder_days[0],
                'max_reminders': max_reminders,
            },
            'batch': {
                'reminder_template_name': batch.get('reminder_template_name') or batch.get('reminder_template_id') or 'Default Reminder',
            }
        })

    except Exception as e:
        logger.error(f"Error fetching reminder candidates for batch {batch_id}: {e}")
        return _error(str(e), 500)


# ── PREVIEW REMINDER ─────────────────────────────────────────

@batch_bp.route('/<batch_id>/preview-reminder', methods=['POST'])
def preview_reminder(batch_id):
    """POST /api/batches/:id/preview-reminder — Render a reminder email for preview."""
    try:
        batch = BatchModel.get(batch_id)
        if not batch:
            return _error('Batch not found', 404)

        data = request.get_json() or {}
        party_id = data.get('party_id')
        if not party_id:
            return _error('party_id is required')

        party = PartyModel.get(party_id)
        if not party:
            return _error('Party not found', 404)

        from backend.models import SettingsModel
        from backend.services.reminder_engine import render_reminder, get_ordinal_reminder

        settings = _get_merged_settings()
        global_settings = SettingsModel.get_all()
        max_reminders = int(global_settings.get('max_reminders', 3))

        reminder_count = party.get('reminder_count', 0)
        level = min(reminder_count + 1, 3)

        # Inject reminder label so template can use {{Number_of_reminder}}
        party = dict(party)
        party['Number_of_reminder'] = get_ordinal_reminder(level, max_reminders)
        party['reminder_level'] = level

        rendered = render_reminder(party, batch, settings, level)

        # Compute the actual thread subject (same logic as send_reminder)
        original_message_id = party.get('message_id')
        original_subject = None
        if original_message_id:
            try:
                db = get_db()
                log_row = db.execute(
                    "SELECT subject FROM email_logs WHERE party_id = ? AND direction = 'outbound' "
                    "AND email_type = 'initial' ORDER BY created_at ASC LIMIT 1",
                    (party_id,)
                ).fetchone()
                if log_row:
                    original_subject = log_row['subject']
            except Exception:
                pass

        if original_subject:
            reply_subject = original_subject if original_subject.startswith('Re:') else f"Re: {original_subject}"
            thread_note = 'in_thread'
        else:
            reply_subject = rendered['subject']
            thread_note = 'new_thread'

        return _success({
            'subject': reply_subject,
            'body': rendered['body'],
            'to': party.get('email', ''),
            'cc': party.get('email_cc', ''),
            'level': level,
            'reminder_label': get_ordinal_reminder(level, max_reminders),
            'reminder_count': reminder_count,
            'thread_note': thread_note,
            'original_message_id': original_message_id,
        })


    except Exception as e:
        logger.error(f"Error previewing reminder for batch {batch_id}: {e}")
        return _error(str(e), 500)


# ── SEND REMINDERS (threaded with progress) ──────────────────

# Reuse the same _send_progress / _send_locks dicts; use "rem_{batch_id}" key
def _do_send_reminders(batch_id, party_ids, batch, settings):
    """
    Background worker: sends reminders one-by-one and updates _send_progress.
    Runs in a daemon thread, uses its own DB connection.
    Progress key is f'rem_{batch_id}'.
    """
    from backend.database import get_db_direct
    from backend.services.reminder_engine import send_reminder, get_ordinal_reminder
    from backend.models import SettingsModel

    progress_key = f'rem_{batch_id}'
    progress = _send_progress[progress_key]
    db_conn = None

    try:
        db_conn = get_db_direct()

        # Load settings + credentials from DB for SMTP
        import json as _json
        rows = db_conn.execute("SELECT key, value FROM app_settings").fetchall()
        db_settings = {}
        for row in rows:
            try:
                db_settings[row['key']] = _json.loads(row['value'])
            except (ValueError, TypeError):
                db_settings[row['key']] = row['value']

        # Merge per-user SMTP creds
        try:
            user_row = db_conn.execute(
                "SELECT email, encrypted_creds, smtp_host, smtp_port FROM users "
                "ORDER BY last_login_at DESC LIMIT 1"
            ).fetchone()
            if user_row:
                if user_row['smtp_host']:
                    db_settings['smtp_host'] = user_row['smtp_host']
                if user_row['smtp_port']:
                    db_settings['smtp_port'] = int(user_row['smtp_port'])
                from backend.services.auth import _decrypt_creds
                creds = _decrypt_creds(user_row['encrypted_creds'])
                if creds:
                    db_settings['gmail_address'] = creds.get('email', '')
                    db_settings['gmail_app_password'] = creds.get('app_password', '')
        except Exception as _ue:
            logger.debug(f"Could not read user SMTP settings for reminder send: {_ue}")

        # Merge with request-time settings (has org name etc)
        merged = {**db_settings, **settings}

        max_reminders = int(db_settings.get('max_reminders', 3))

        for i, party_id in enumerate(party_ids):
            if progress.get('cancelled'):
                progress['status'] = 'cancelled'
                break

            # Fetch fresh party data from DB
            row = db_conn.execute(
                "SELECT p.*, b.client_name, b.financial_year, b.confirmation_date, "
                "b.confirmation_type, b.email_subject_template, b.email_body_template, "
                "b.reminder_template_id "
                "FROM parties p JOIN batches b ON p.batch_id = b.batch_id "
                "WHERE p.party_id = ?", (party_id,)
            ).fetchone()

            if not row:
                progress['failed'] += 1
                progress['results'].append({'party_id': party_id, 'party_name': 'Unknown', 'status': 'failed', 'error': 'Party not found'})
                continue

            party = dict(row)
            party_name = party.get('party_name', 'Unknown')
            progress['current_index'] = i
            progress['current_party'] = party_name

            reminder_count = party.get('reminder_count', 0)
            level = min(reminder_count + 1, 3)
            party['reminder_level'] = level
            party['Number_of_reminder'] = get_ordinal_reminder(level, max_reminders)

            try:
                result = send_reminder(party, batch, merged, db_conn)

                if result.get('success'):
                    progress['sent'] += 1
                    progress['results'].append({
                        'party_id': party_id,
                        'party_name': party_name,
                        'status': 'sent',
                        'level': level,
                        'reminder_label': get_ordinal_reminder(level, max_reminders),
                    })
                else:
                    progress['failed'] += 1
                    progress['results'].append({
                        'party_id': party_id,
                        'party_name': party_name,
                        'status': 'failed',
                        'error': result.get('error', 'Send failed'),
                    })
            except Exception as e:
                progress['failed'] += 1
                progress['results'].append({
                    'party_id': party_id,
                    'party_name': party_name,
                    'status': 'failed',
                    'error': str(e),
                })
                logger.error(f"Error sending reminder to {party_name}: {e}")

        if progress['status'] != 'cancelled':
            progress['status'] = 'complete'

        # Recalculate batch counts
        try:
            db_conn.execute("""
                UPDATE batches SET
                    sent_count      = (SELECT COUNT(*) FROM parties WHERE batch_id = ? AND status NOT IN ('not_sent', 'send_failed')),
                    pending_count   = (SELECT COUNT(*) FROM parties WHERE batch_id = ? AND status IN ('sent', 'reminder_sent', 'replied')),
                    updated_at      = datetime('now')
                WHERE batch_id = ?
            """, (batch_id, batch_id, batch_id))
            db_conn.commit()
        except Exception as e:
            logger.error(f"Error recalculating counts after reminders: {e}")

        # Log activity
        try:
            db_conn.execute(
                """INSERT INTO activity_log (batch_id, action, category, details, actor, created_at)
                   VALUES (?, 'REMINDERS_SENT', 'email', ?, 'user', ?)""",
                (batch_id, json.dumps({
                    'sent': progress['sent'],
                    'failed': progress['failed'],
                }), _now())
            )
            db_conn.commit()
        except Exception as e:
            logger.error(f"Error logging reminder activity: {e}")

    except Exception as e:
        progress['status'] = 'error'
        progress['error'] = str(e)
        logger.error(f"Reminder send thread error for batch {batch_id}: {e}")
    finally:
        if db_conn:
            db_conn.close()
        _send_locks.pop(f'rem_{batch_id}', None)


@batch_bp.route('/<batch_id>/send-reminders', methods=['POST'])
def send_reminders(batch_id):
    """POST /api/batches/:id/send-reminders — Send reminders to selected parties (async with progress)."""
    progress_key = f'rem_{batch_id}'
    try:
        if _send_locks.get(progress_key):
            return _error('Reminders are already being sent for this batch.', 409)

        batch = BatchModel.get(batch_id)
        if not batch:
            return _error('Batch not found', 404)

        if batch.get('status') == 'finalized':
            return _error('Cannot send reminders for a finalized batch. Re-open it first.', 403)

        data = request.get_json() or {}
        party_ids = data.get('party_ids', [])

        if not party_ids:
            return _error('No parties selected. Please select at least one party.')

        current_user = get_current_user()
        if not current_user:
            return _error('Not authenticated. Please log in again.', 401)

        settings = _get_merged_settings()

        from backend.services.auth import _decrypt_creds
        creds = _decrypt_creds(current_user.get('encrypted_creds', ''))
        if not creds or not creds.get('email') or not creds.get('app_password'):
            return _error(
                'Email credentials not configured. '
                'Go to Settings → Email Configuration to set up your email address and App Password.',
                400
            )
        settings['gmail_address'] = creds['email']
        settings['gmail_app_password'] = creds['app_password']
        settings['smtp_host'] = current_user.get('smtp_host', 'smtp.gmail.com')
        settings['smtp_port'] = int(current_user.get('smtp_port', 587))

        # Initialize progress and start background thread
        _send_locks[progress_key] = True
        _send_progress[progress_key] = {
            'status': 'sending',
            'total': len(party_ids),
            'sent': 0,
            'failed': 0,
            'skipped': 0,
            'current_index': 0,
            'current_party': '',
            'results': [],
            'cancelled': False,
            'error': None,
            'is_reminder': True,
        }

        thread = threading.Thread(
            target=_do_send_reminders,
            args=(batch_id, party_ids, batch, settings),
            daemon=True,
        )
        thread.start()

        return _success({
            'status': 'started',
            'total': len(party_ids),
            'progress_key': progress_key,
        })

    except Exception as e:
        _send_locks.pop(progress_key, None)
        logger.error(f"Error starting reminder send for batch {batch_id}: {e}")
        return _error(str(e), 500)


@batch_bp.route('/<batch_id>/reminder-progress', methods=['GET'])
def reminder_progress(batch_id):
    """GET /api/batches/:id/reminder-progress — Poll reminder send progress."""
    progress = _send_progress.get(f'rem_{batch_id}')
    if not progress:
        return _success({'status': 'idle'})
    return _success(progress)


@batch_bp.route('/<batch_id>/cancel-reminders', methods=['POST'])
def cancel_reminders(batch_id):
    """POST /api/batches/:id/cancel-reminders — Cancel an in-progress reminder send."""
    progress = _send_progress.get(f'rem_{batch_id}')
    if progress and progress['status'] == 'sending':
        progress['cancelled'] = True
        return _success({'message': 'Cancellation requested'})
    return _error('No active reminder send to cancel', 400)


@batch_bp.route('/<batch_id>/parties/<party_id>/reconciliation-action', methods=['POST'])
def reconciliation_action(batch_id, party_id):
    """POST /api/batches/:id/parties/:party_id/reconciliation-action — User action on reconciliation."""
    try:
        data = request.get_json()
        action = data.get('action')  # 'approve', 'reject', 're_escalate'
        notes = data.get('notes', '')
        escalation_message = data.get('escalation_message', '')

        if not action:
            return _error('action is required')

        from backend.models import BatchModel, PartyModel, ActivityLogModel
        from backend.services.auth import get_current_user
        from datetime import datetime

        user = get_current_user()
        user_email = user['email'] if user else ''

        batch = BatchModel.get(batch_id)
        party = PartyModel.get(party_id)

        if not all([batch, party]):
            return _error('Batch or Party not found')

        party_reconciliation_status = party.get('reconciliation_status') if party else ''
        party_reco_approved = party.get('reconciliation_approved') if party else 0

        # Validate action based on current state
        if action == 'approve' and party_reconciliation_status != 'pending':
            return _error('Party is not in reconciliation pending state')
        elif action == 'reject' and party_reconciliation_status not in ('pending', 'resolved'):
            return _error('Party is not in a valid state to be rejected')
        elif action == 're_escalate' and not (party_reconciliation_status == 'resolved' and party_reco_approved == 0):
            return _error('Re-escalation is only allowed after a reconciliation has been rejected.')

        if action == 'approve':
            # Approve reconciliation - mark as confirmed
            PartyModel.update(party_id, 
                reconciliation_status='resolved',
                reconciliation_approved=1,
                reconciliation_notes=notes,
                status='confirmed'
            )
            message = 'Reconciliation approved and party confirmed'
            
        elif action == 'reject':
            # Reject reconciliation - keep as disputed but mark reconciliation resolved
            PartyModel.update(party_id, 
                reconciliation_status='resolved',
                reconciliation_approved=0,
                reconciliation_notes=notes,
                status='disputed'
            )
            message = 'Reconciliation rejected - party remains disputed'
            
        elif action == 're_escalate':
            # Handle sending a new re-escalation email threaded to management
            from backend.models import EmailLogModel, SettingsModel
            from backend.services.email_sender import _get_smtp_credentials, _create_message
            import smtplib
            
            mgmt_email = batch.get('management_email', '').strip()
            if not mgmt_email:
                return _error('No management email configured in batch settings. Please check batch settings.')
            
            settings = SettingsModel.get_all()
            
            # Decrypt credentials for SMTP
            from backend.services.auth import _decrypt_creds
            creds_data = _decrypt_creds(user.get('encrypted_creds', ''))
            if not creds_data or not creds_data.get('email') or not creds_data.get('app_password'):
                return _error('Email credentials not configured. Setup in Settings first.')
                
            settings['gmail_address'] = creds_data['email']
            settings['gmail_app_password'] = creds_data['app_password']
            settings['smtp_host'] = user.get('smtp_host', 'smtp.gmail.com')
            settings['smtp_port'] = int(user.get('smtp_port', 587))
            
            # Find the original reconciliation email Message-ID for threading
            email_logs = EmailLogModel.list_by_party(party_id)
            reco_logs = [log for log in email_logs if log and log.get('email_type') in ('dispute_forward', 'reconciliation_reply', 'reconciliation', 'Reply to dispute_forward email')]
            
            # Sort chronologically (oldest to newest) to build full References chain
            reco_logs.sort(key=lambda e: e.get('created_at', ''))
            
            # Default fallback for subject if no reco log found
            subject = f"Re-Escalation: Dispute for {party.get('party_name', 'Unknown Party')}"
            in_reply_to = None
            references = ""
            
            if reco_logs:
                # Latest log is last in sorted list
                latest_log = reco_logs[-1]
                in_reply_to = latest_log.get('message_id')
                
                # Build references chain of all relevant Message-IDs
                ref_list = [log.get('message_id') for log in reco_logs if log.get('message_id')]
                references = " ".join(ref_list)
                
                subject = latest_log.get('subject', subject)
                if not subject.lower().startswith('re:'):
                    subject = f"Re: {subject}"
            
            body = (
                f"RE-ESCALATION: {party.get('party_name', '')}\n"
                f"{'═'*60}\n\n"
                f"{escalation_message.strip()}"
            )
            
            # Send Email
            smtp_creds = _get_smtp_credentials(settings)
            msg = _create_message(
                from_email=smtp_creds['email'],
                to_email=mgmt_email,
                cc_email='',
                subject=subject,
                body=body,
                attachments=[],
                in_reply_to=in_reply_to,
                references=references

            )

            try:
                from backend.services.email_sender import _open_smtp_connection
                with _open_smtp_connection(smtp_creds['smtp_host'], smtp_creds['smtp_port']) as server:
                    server.login(smtp_creds['email'], smtp_creds['password'])
                    server.sendmail(smtp_creds['email'], [mgmt_email], msg.as_string())
            except Exception as smtperr:
                logger.error(f"Failed to send re-escalation email: {smtperr}")
                return _error(f"Failed to send email to management: {smtperr}")

            # Log to EmailLogModel
            log_id = EmailLogModel.create(
                party_id=party_id,
                batch_id=batch_id,
                direction='outbound',
                email_type='reconciliation_reply',
                from_email=smtp_creds['email'],
                to_email=mgmt_email,
                subject=subject,
                body_preview=body[:500],
                body=body,
                message_id=msg.get('Message-ID', ''),
                in_reply_to=in_reply_to or '',
                has_attachments=False,
                attachment_count=0,
                status='sent'
            )

            # Re-escalate - reset reconciliation status to pending and CLEAR response_at so UI flips back to Requested
            PartyModel.update(party_id, 
                reconciliation_status='pending',
                reconciliation_response_at=None,
                reconciliation_notes=notes
            )
            message = 'Re-escalation email sent to management successfully.'
        else:
            return _error('Invalid action. Must be approve, reject, or re_escalate')

        # Log the action
        ActivityLogModel.log(
            batch_id=batch_id,
            party_id=party_id,
            action=f'RECONCILIATION_{action.upper()}',
            category='reconciliation',
            details=json.dumps({
                'action': action,
                'notes': notes,
                'escalation_message': escalation_message if action == 're_escalate' else ''
            }),
            actor='user',
            user_email=user_email
        )

        final_status = party.get('status') if party and action != 're_escalate' else 'disputed'
        return _success({
            'message': message,
            'action': action,
            'party_status': final_status
        })

    except Exception as e:
        logger.error(f"Error handling reconciliation action: {e}")
        return _error(str(e), 500)


# ── FINALIZE BATCH ──────────────────────────────────────────

@batch_bp.route('/<batch_id>/finalize', methods=['POST'])
def finalize_batch(batch_id):
    """
    POST /api/batches/:id/finalize
    Lock the batch and generate a full audit-ready documentation package (ZIP).
    """
    try:
        batch = BatchModel.get(batch_id)
        if not batch:
            return _error('Batch not found', 404)

        if batch.get('status') == 'finalized':
            return _success({
                'batch_id': batch_id,
                'status': 'finalized',
                'finalized_at': batch.get('finalized_at'),
                'finalized_by': batch.get('finalized_by'),
                'finalization_notes': batch.get('finalization_notes'),
                'package_exists': bool(batch.get('finalization_package_path')),
                'download_url': f'/api/batches/{batch_id}/download-package',
                'already_finalized': True,
            })

        data         = request.get_json() or {}
        notes        = data.get('notes', '')
        force        = bool(data.get('force', False))

        sent_count = batch.get('sent_count', 0)
        if sent_count == 0 and not force:
            return _error(
                'No emails have been sent in this batch. '
                'Send at least one confirmation email before finalizing. '
                'Use force=true to override.', 400
            )

        current_user = get_current_user()
        finalized_by = current_user['email'] if current_user else 'user'
        now = _now()

        BatchModel.update(
            batch_id,
            status='finalized',
            finalized_at=now,
            finalized_by=finalized_by,
            finalization_notes=notes,
        )

        try:
            from backend.services.finalization_service import finalize_batch as _finalize
            result = _finalize(batch_id, finalized_by, notes)
            zip_path = result.get('zip_path', '')
        except Exception as pkg_err:
            logger.error(f'Finalization package generation failed for {batch_id}: {pkg_err}')
            zip_path = ''
            result = {}

        if zip_path:
            BatchModel.update(batch_id, finalization_package_path=zip_path)

        ActivityLogModel.log(
            batch_id=batch_id,
            action='BATCH_FINALIZED',
            category='batch',
            details=json.dumps({
                'finalized_by': finalized_by,
                'notes': notes,
                'zip_path': zip_path,
                'email_trails': result.get('email_trails_generated', 0),
                'attachments': result.get('attachments_included', 0),
            }),
            actor=finalized_by,
        )

        logger.info(f'Batch {batch_id} finalized by {finalized_by}')

        return _success({
            'batch_id': batch_id,
            'status': 'finalized',
            'finalized_at': now,
            'finalized_by': finalized_by,
            'finalization_notes': notes,
            'zip_path': zip_path,
            'download_url': f'/api/batches/{batch_id}/download-package',
            'summary': {
                'total_parties':          result.get('total_parties', 0),
                'confirmed_count':        result.get('confirmed_count', 0),
                'disputed_count':         result.get('disputed_count', 0),
                'pending_count':          result.get('pending_count', 0),
                'not_sent_count':         result.get('not_sent_count', 0),
                'email_trails_generated': result.get('email_trails_generated', 0),
                'attachments_included':   result.get('attachments_included', 0),
            },
        })

    except Exception as e:
        logger.error(f'Error finalizing batch {batch_id}: {e}')
        return _error(str(e), 500)


# ── DOWNLOAD FINALIZATION PACKAGE ───────────────────────────

@batch_bp.route('/<batch_id>/download-package', methods=['GET'])
def download_finalization_package(batch_id):
    """GET /api/batches/:id/download-package — Download the audit ZIP package."""
    import os
    from flask import send_file

    try:
        batch = BatchModel.get(batch_id)
        if not batch:
            return _error('Batch not found', 404)

        if batch.get('status') != 'finalized':
            return _error('Batch is not finalized. Finalize it first to generate the download package.', 400)

        zip_path = batch.get('finalization_package_path', '')
        if not zip_path or not os.path.exists(zip_path):
            from backend.services.evidence_manager import get_batch_folder, get_evidence_root
            from pathlib import Path
            batch_folder = Path(get_batch_folder(batch_id))
            zips = list(batch_folder.glob(f'{batch_id}_AuditPackage_*.zip'))
            if zips:
                zips.sort(key=lambda z: z.stat().st_mtime, reverse=True)
                zip_path = str(zips[0])
                BatchModel.update(batch_id, finalization_package_path=zip_path)
            else:
                return _error(
                    'Audit package file not found on server. '
                    'Re-finalize the batch to regenerate it.', 404
                )

        zip_name = os.path.basename(zip_path)
        return send_file(
            zip_path,
            as_attachment=True,
            download_name=zip_name,
            mimetype='application/zip',
        )

    except Exception as e:
        logger.error(f'Error downloading package for batch {batch_id}: {e}')
        return _error(str(e), 500)


# ── FINALIZATION STATUS ─────────────────────────────────────

@batch_bp.route('/<batch_id>/finalization-status', methods=['GET'])
def finalization_status(batch_id):
    """GET /api/batches/:id/finalization-status — Check finalization details."""
    import os

    try:
        batch = BatchModel.get(batch_id)
        if not batch:
            return _error('Batch not found', 404)

        is_finalized = batch.get('status') == 'finalized'
        pkg_path     = batch.get('finalization_package_path', '')
        pkg_exists   = bool(pkg_path and os.path.exists(pkg_path))
        pkg_size_mb  = 0

        if pkg_exists:
            try:
                pkg_size_mb = round(os.path.getsize(pkg_path) / (1024 * 1024), 2)
            except Exception:
                pass

        return _success({
            'batch_id':           batch_id,
            'is_finalized':       is_finalized,
            'finalized_at':       batch.get('finalized_at'),
            'finalized_by':       batch.get('finalized_by'),
            'finalization_notes': batch.get('finalization_notes'),
            'package_exists':     pkg_exists,
            'package_size_mb':    pkg_size_mb,
            'download_url':       f'/api/batches/{batch_id}/download-package' if pkg_exists else None,
        })

    except Exception as e:
        logger.error(f'Error getting finalization status for {batch_id}: {e}')
        return _error(str(e), 500)

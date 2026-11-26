"""
Party management API routes.
Handles CRUD for individual parties within batches.
"""

import json
import logging
import os
import smtplib
from flask import Blueprint, request, jsonify, g, send_file
from typing import Dict, Any, List, Optional, Union

from backend.models import PartyModel, EmailLogModel, ActivityLogModel, BatchModel, SettingsModel, TemplateModel
from backend.services.auth import get_current_user, DEFAULT_SETTINGS
from backend.services.email_sender import _create_message, _get_smtp_credentials

logger = logging.getLogger(__name__)

party_bp = Blueprint('parties', __name__)

# Startup verification
logger.info("=" * 80)
logger.info("PARTY ROUTES MODULE LOADED - PDF AUTO-GENERATION ENABLED")
logger.info("=" * 80)


def _generate_party_pdf(party, batch):
    """
    Generate PDF for a single party if the batch template has include_pdf enabled.
    Returns the PDF path if generated, None otherwise.
    """
    try:
        logger.info(f"Starting PDF generation for party {party.get('party_id')} - {party.get('party_name')}")
        
        # Get template settings
        template_id = batch.get('template_id')
        if not template_id:
            logger.warning(f"No template_id found in batch {batch.get('batch_id')} - skipping PDF generation")
            return None
            
        template = TemplateModel.get(template_id)
        if not template:
            logger.warning(f"Template {template_id} not found - skipping PDF generation")
            return None
            
        # Check if PDF generation is enabled for this template (default is enabled)
        include_pdf = template.get('include_pdf', 1)
        logger.info(f"Template {template_id} include_pdf setting: {include_pdf}")
        
        if not include_pdf:
            logger.info(f"Skipping PDF generation for party {party.get('party_id')} - template has include_pdf=0")
            return None
        
        # Get merged settings
        from backend.services.auth import get_current_user, DEFAULT_SETTINGS
        settings_model = SettingsModel.get_all()
        user = get_current_user()
        user_settings = user.get('settings_json', {}) if user else {}
        
        # Ensure settings_model is a dict
        if not isinstance(settings_model, dict):
            settings_model = {}
        if not isinstance(user_settings, dict):
            user_settings = {}
            
        settings = {**DEFAULT_SETTINGS, **settings_model, **user_settings}
        
        # Merge template settings into settings
        if template:
            settings['pdf_header_title'] = template.get('header_title', settings.get('pdf_header_title', ''))
            settings['pdf_body_template'] = template.get('body_template', settings.get('pdf_body_template', ''))
            settings['balance_section_title'] = template.get('balance_section_title', 'BALANCE DETAILS')
            settings['response_section_title'] = template.get('response_section_title', 'YOUR RESPONSE')
            settings['response_instruction'] = template.get('response_instruction', '')
            settings['response_closing'] = template.get('response_closing', 'Kindly confirm the above balance by completing the confirmation below and returning this document duly signed to us.')
            settings['confirm_text'] = template.get('confirm_text', '')
            settings['disagree_text'] = template.get('disagree_text', '')
            settings['show_balance_section'] = template.get('show_balance_section', 1)
            settings['show_response_section'] = template.get('show_response_section', 1)
            settings['show_signature_section'] = template.get('show_signature_section', 1)
            settings['signature_labels'] = template.get('signature_labels', '')
            settings['footer_note'] = template.get('footer_note', '')
            settings['pdf_color'] = template.get('pdf_color', settings.get('pdf_primary_color', '#1e2c4d'))
            settings['pdf_primary_color'] = settings['pdf_color']
            settings['pdf_font_size'] = template.get('pdf_font_size', settings.get('pdf_font_size', 'medium'))
            settings['pdf_show_address'] = template.get('pdf_show_address', settings.get('pdf_show_address', 1))
            settings['pdf_attachment_name'] = template.get('pdf_attachment_name', 'Balance_Confirmation_{{party_name}}')
            settings['balance_table_columns'] = template.get('balance_table_columns', '')
            settings['balance_table_rows'] = template.get('balance_table_rows', '')
        
        # Determine output directory using new party-based structure
        from backend.services.evidence_manager import get_party_type_folder
        logger.info(f"Getting output directory for batch {batch.get('batch_id')}, party {party.get('party_name')}")
        
        output_dir = get_party_type_folder(
            batch.get('batch_id'), 
            party.get('party_id'), 
            party.get('party_name'),
            'Sent'
        )
        logger.info(f"Output directory: {output_dir}")
        
        # Generate PDF
        from backend.services.pdf_generator import generate_confirmation_pdf
        from pathlib import Path
        output_dir = Path(output_dir)
        output_dir.mkdir(parents=True, exist_ok=True)
        
        logger.info(f"Calling generate_confirmation_pdf for party {party.get('party_name')}")
        pdf_path = generate_confirmation_pdf(party, batch, settings, output_dir)
        logger.info(f"✓ Successfully generated PDF for party {party.get('party_id')}: {pdf_path}")
        return pdf_path
        
    except Exception as e:
        logger.error(f"✗ Error generating PDF for party {party.get('party_id')}: {e}", exc_info=True)
        return None


def _success(data=None, status=200):
    return jsonify({'success': True, 'data': data}), status


def _error(message, status=400):
    return jsonify({'success': False, 'error': message}), status


# ── LIST PARTIES BY BATCH ───────────────────────────────────

@party_bp.route('/batch/<batch_id>', methods=['GET'])
def list_parties(batch_id):
    """GET /api/parties/batch/:batch_id — List all parties in a batch."""
    try:
        status_filter = request.args.get('status')
        parties = PartyModel.list_by_batch(batch_id, status=status_filter)
        return _success(parties)
    except Exception as e:
        logger.error(f"Error listing parties for batch {batch_id}: {e}")
        return _error(str(e), 500)


# ── LIST ALL PARTIES (VENDOR MASTER) ────────────────────────

@party_bp.route('/all', methods=['GET'])
def list_all_parties():
    """GET /api/parties/all — List all parties across all batches."""
    try:
        user = get_current_user()
        user_email: Optional[str] = user['email'] if user else None
        
        parties = PartyModel.list_all(user_email=user_email)
        return _success(parties)
    except Exception as e:
        logger.error(f"Error listing all parties: {e}")
        return _error(str(e), 500)


# ── GET SINGLE PARTY ────────────────────────────────────────

@party_bp.route('/<party_id>', methods=['GET'])
def get_party(party_id):
    """GET /api/parties/:id — Get party details with email history."""
    try:
        party = PartyModel.get(party_id)
        if not party:
            return _error('Party not found', 404)

        # Include email history
        email_logs = EmailLogModel.list_by_party(party_id)
        party['email_logs'] = email_logs

        return _success(party)
    except Exception as e:
        logger.error(f"Error getting party {party_id}: {e}")
        return _error(str(e), 500)


# ── CREATE PARTY ────────────────────────────────────────────

@party_bp.route('', methods=['POST'])
def create_party():
    """POST /api/parties — Create a new party."""
    try:
        data = request.get_json()
        if not data:
            return _error('Request body is required')

        if not data.get('batch_id'):
            return _error("'batch_id' is required")
        if not data.get('party_name'):
            return _error("'party_name' is required")

        # Check if batch is finalized
        from backend.models import BatchModel
        batch = BatchModel.get(data['batch_id'])
        if batch and batch.get('status') == 'finalized':
            return _error('Cannot add parties to a finalized batch. Re-open it first.', 403)

        party_id = PartyModel.create(
            batch_id=data['batch_id'],
            party_name=data['party_name'],
            email=data.get('email'),
            balance_amount=data.get('balance_amount', 0),
            balance_type=data.get('balance_type', 'Dr'),
            gstin=data.get('gstin'),
            pan=data.get('pan'),
            address=data.get('address'),
            email_cc=data.get('email_cc'),
            notes=data.get('notes'),
            custom_fields=data.get('custom_fields'),
        )

        party = PartyModel.get(party_id)
        if party:
            logger.info(f"Party created: {party_id} - {party.get('party_name')}")
        else:
            logger.error(f"Failed to retrieve party after creation: {party_id}")
            return _error("Party created but could not be retrieved", 500)
        
        # Auto-generate PDF if template has include_pdf enabled
        if batch:
            logger.info(f"Attempting auto-PDF generation for party {party_id}")
            pdf_path = _generate_party_pdf(party, batch)
            if pdf_path:
                logger.info(f"PDF generated successfully, updating party record with path: {pdf_path}")
                PartyModel.update(party_id, sent_pdf_path=pdf_path)
                party = PartyModel.get(party_id)  # Refresh to get updated PDF path
                logger.info(f"Party record updated with PDF path")
            else:
                logger.warning(f"PDF generation returned None for party {party_id}")
        else:
            logger.warning(f"Batch not found for party {party_id}, skipping PDF generation")
        
        return _success(party, 201)

    except Exception as e:
        logger.error(f"Error creating party: {e}")
        return _error(str(e), 500)



# ── BULK CREATE PARTIES ─────────────────────────────────────

@party_bp.route('/bulk', methods=['POST'])
def bulk_create_parties():
    """POST /api/parties/bulk — Create multiple parties at once."""
    try:
        data = request.get_json()
        if not data:
            return _error('Request body is required')

        batch_id = data.get('batch_id')
        parties = data.get('parties', [])

        if not batch_id:
            return _error("'batch_id' is required")
        if not parties:
            return _error("'parties' is required")

        # Check if batch is finalized
        from backend.models import BatchModel
        batch = BatchModel.get(batch_id)
        if batch and batch.get('status') == 'finalized':
            return _error('Cannot add parties to a finalized batch. Re-open it first.', 403)

        count = PartyModel.bulk_create(batch_id, parties)
        logger.info(f"Bulk created {count} parties in batch {batch_id}")
        
        # Auto-generate PDFs for all newly created parties if template has include_pdf enabled
        if batch:
            template_id = batch.get('template_id')
            if template_id:
                template = TemplateModel.get(template_id)
                include_pdf = template.get('include_pdf', 1) if template else 1
                logger.info(f"Bulk party creation - template {template_id}, include_pdf: {include_pdf}")
                
                if template and include_pdf:
                    # Get all parties in the batch to generate PDFs for newly added ones
                    all_parties = PartyModel.list_by_batch(batch_id)
                    pdf_count = 0
                    for party in all_parties:
                        if party and not party.get('sent_pdf_path'):  # Only generate if PDF doesn't exist
                            logger.info(f"Generating PDF for party {party.get('party_name')}")
                            pdf_path = _generate_party_pdf(party, batch)
                            if pdf_path:
                                PartyModel.update(party.get('party_id'), sent_pdf_path=pdf_path)
                                pdf_count += 1
                    logger.info(f"✓ Auto-generated {pdf_count} PDFs for bulk party creation in batch {batch_id}")
                else:
                    logger.info(f"Skipping bulk PDF generation - template include_pdf is {include_pdf}")
        
        return _success({'count': count}, 201)

    except Exception as e:
        logger.error(f"Error bulk creating parties: {e}")
        return _error(str(e), 500)


# ── UPDATE PARTY ────────────────────────────────────────────

@party_bp.route('/<party_id>', methods=['PUT'])
def update_party(party_id):
    """PUT /api/parties/:id — Update party data."""
    try:
        party = PartyModel.get(party_id)
        if not party:
            return _error('Party not found', 404)

        # Check if batch is finalized
        from backend.models import BatchModel
        batch = BatchModel.get(party['batch_id'])
        if batch and batch.get('status') == 'finalized':
            return _error('Cannot update party in a finalized batch. Re-open it first.', 403)

        data = request.get_json()
        if not data:
            return _error('Request body is required')

        allowed_fields = [
            'party_name', 'email', 'email_cc', 'balance_amount',
            'balance_type', 'gstin', 'pan', 'address', 'status',
            'notes', 'is_excluded', 'reply_status', 'reply_balance',
            'reply_remarks', 'custom_fields'
        ]
        update_data = {k: v for k, v in data.items() if k in allowed_fields}

        if 'balance_amount' in update_data:
            update_data['balance_amount'] = float(update_data['balance_amount'])

        if update_data:
            # Log status change if applicable
            if 'status' in update_data and update_data['status'] != party['status']:
                ActivityLogModel.log(
                    batch_id=party['batch_id'],
                    party_id=party_id,
                    action='PARTY_STATUS_CHANGED',
                    category='party',
                    details=f'{{"from": "{party["status"]}", "to": "{update_data["status"]}", "manual": true}}',
                    actor='user'
                )

            PartyModel.update(party_id, **update_data)

        party = PartyModel.get(party_id)
        return _success(party)

    except Exception as e:
        logger.error(f"Error updating party {party_id}: {e}")
        return _error(str(e), 500)


# ── MANUAL CONFIRMATION ACTIONS ─────────────────────────────────

@party_bp.route('/<party_id>/confirm', methods=['POST'])
def confirm_party(party_id):
    """POST /api/parties/:id/confirm — Manually confirm balance after reviewing reply."""
    try:
        party = PartyModel.get(party_id)
        if not party:
            return _error('Party not found', 404)

        # Check if batch is finalized
        batch = BatchModel.get(party['batch_id'])
        if batch and batch.get('status') == 'finalized':
            return _error('Cannot update party in a finalized batch. Re-open it first.', 403)

        data = request.get_json() or {}
        remarks = data.get('remarks', '')

        # Update party status to confirmed
        PartyModel.update(party_id, 
                         status='confirmed', 
                         reply_status='confirmed',
                         reply_remarks=remarks)

        # Log the manual confirmation action
        ActivityLogModel.log(
            batch_id=party['batch_id'],
            party_id=party_id,
            action='MANUAL_CONFIRMATION',
            category='party',
            details=json.dumps({
                'from_status': party['status'],
                'to_status': 'confirmed',
                'remarks': remarks,
                'manual_action': True
            }),
            actor='user'
        )

        party = PartyModel.get(party_id)
        return _success(party)

    except Exception as e:
        logger.error(f"Error confirming party {party_id}: {e}")
        return _error(str(e), 500)


@party_bp.route('/<party_id>/dispute', methods=['POST'])
def dispute_party(party_id):
    """POST /api/parties/:id/dispute — Manually mark balance as disputed after reviewing reply."""
    try:
        party = PartyModel.get(party_id)
        if not party:
            return _error('Party not found', 404)

        # Check if batch is finalized
        batch = BatchModel.get(party['batch_id'])
        if batch and batch.get('status') == 'finalized':
            return _error('Cannot update party in a finalized batch. Re-open it first.', 403)

        data = request.get_json() or {}
        remarks = data.get('remarks', '')
        disputed_balance = data.get('disputed_balance')

        update_data = {
            'status': 'disputed',
            'reply_status': 'disputed',
            'reply_remarks': remarks
        }
        
        if disputed_balance is not None:
            update_data['reply_balance'] = float(disputed_balance)

        # Update party status to disputed
        PartyModel.update(party_id, **update_data)

        # Log the manual dispute action
        ActivityLogModel.log(
            batch_id=party['batch_id'],
            party_id=party_id,
            action='MANUAL_DISPUTE',
            category='party',
            details=json.dumps({
                'from_status': party['status'],
                'to_status': 'disputed',
                'remarks': remarks,
                'disputed_balance': disputed_balance,
                'manual_action': True
            }),
            actor='user'
        )

        party = PartyModel.get(party_id)
        return _success(party)

    except Exception as e:
        logger.error(f"Error disputing party {party_id}: {e}")
        return _error(str(e), 500)


# ── UPLOAD RECONCILIATION DOCS ──────────────────────────────

@party_bp.route('/<party_id>/upload-reco-docs', methods=['POST'])
def upload_reco_docs(party_id):
    """POST /api/parties/:id/upload-reco-docs — Upload reconciliation documents for a party."""
    try:
        from backend.models import PartyModel, BatchModel
        party = PartyModel.get(party_id)
        if not party:
            return _error('Party not found', 404)

        if 'file' not in request.files:
            return _error('No file provided', 400)

        file = request.files['file']
        if not file.filename:
            return _error('No file selected', 400)

        batch = BatchModel.get(party['batch_id'])
        if not batch:
            return _error('Batch not found', 404)

        from backend.services.evidence_manager import get_party_type_folder
        reco_folder = get_party_type_folder(
            party['batch_id'], 
            party_id, 
            party['party_name'],
            'Reconciliation'
        )
        
        import os
        file_path = os.path.join(reco_folder, file.filename)
        file.save(file_path)
        
        # Mark as resolved and confirmed — uploading reco docs = reconciliation complete
        PartyModel.update(party_id, reconciliation_status='resolved', reconciliation_approved=1, status='confirmed')
        
        party = PartyModel.get(party_id)
        return _success(party)
        
    except Exception as e:
        logger.error(f"Error uploading reco docs for party {party_id}: {e}")
        return _error(str(e), 500)


# ── DELETE PARTY ────────────────────────────────────────────

@party_bp.route('/<party_id>', methods=['DELETE'])
def delete_party(party_id):
    """DELETE /api/parties/:id — Delete a party."""
    try:
        party = PartyModel.get(party_id)
        if not party:
            return _error('Party not found', 404)

        # Check if batch is finalized
        from backend.models import BatchModel
        batch = BatchModel.get(party['batch_id'])
        if batch and batch.get('status') == 'finalized':
            return _error('Cannot delete party from a finalized batch. Re-open it first.', 403)

        PartyModel.delete(party_id)
        return _success({'deleted': party_id})

    except Exception as e:
        logger.error(f"Error deleting party {party_id}: {e}")
        return _error(str(e), 500)


# ── BULK UPDATE STATUS ──────────────────────────────────────

@party_bp.route('/bulk-update', methods=['POST'])
def bulk_update_parties():
    """POST /api/parties/bulk-update — Update multiple parties at once."""
    try:
        data = request.get_json()
        if not data:
            return _error('Request body is required')

        party_ids = data.get('party_ids', [])
        updates = data.get('updates', {})

        if not party_ids or not updates:
            return _error('party_ids and updates are required')

        allowed_fields = ['status', 'is_excluded', 'notes']
        filtered_updates = {k: v for k, v in updates.items() if k in allowed_fields}

        # For bulk-update, we need to check if any party belongs to a finalized batch
        # To be safe, we'll just check the first party's batch (assuming they all belong to the same batch)
        # In this app, bulk selection usually happens within one batch view.
        if party_ids:
            first_party: Optional[Dict[str, Any]] = PartyModel.get(party_ids[0])
            if first_party:
                batch: Optional[Dict[str, Any]] = BatchModel.get(first_party['batch_id'])
                if batch and batch.get('status') == 'finalized':
                    return _error('Cannot update parties in a finalized batch. Re-open it first.', 403)

        processed_parties: List[bool] = [PartyModel.update(pid, **filtered_updates) for pid in party_ids]
        count: int = len([x for x in processed_parties if x])

        return _success({'updated_count': count})

    except Exception as e:
        logger.error(f"Error bulk updating parties: {e}")
        return _error(str(e), 500)

# ── GET PARTY REPLY EMAILS ─────────────────────────────────

@party_bp.route('/<party_id>/replies', methods=['GET'])
def get_party_replies(party_id):
    """GET /api/parties/:id/replies — Get all inbound emails (replies) for a party."""
    try:
        party = PartyModel.get(party_id)
        if not party:
            return _error('Party not found', 404)

        all_logs = EmailLogModel.list_by_party(party_id)
        # Only return inbound emails (replies from party, or management)
        inbound = [log for log in all_logs if log and log.get('direction') == 'inbound']
        return _success(inbound)
    except Exception as e:
        logger.error(f"Error getting replies for party {party_id}: {e}")
        return _error(str(e), 500)


# ── GET PARTY PDF ───────────────────────────────────────────

@party_bp.route('/<party_id>/pdf', methods=['GET'])
def get_party_pdf(party_id):
    """GET /api/parties/:id/pdf — Get the generated PDF for a party."""
    try:
        party = PartyModel.get(party_id)
        if not party:
            return _error('Party not found', 404)

        pdf_path = party.get('sent_pdf_path')
        if not pdf_path:
            return _error('PDF not generated for this party yet.', 404)

        import os
        if not os.path.exists(pdf_path):
            return _error('PDF file not found on disk. Please regenerate PDFs.', 404)

        return send_file(
            pdf_path, 
            mimetype='application/pdf',
            as_attachment=False,
            download_name=os.path.basename(pdf_path)
        )
    except Exception as e:
        logger.error(f"Error getting PDF for party {party_id}: {e}")
        return _error(str(e), 500)


# ── GET FULL EMAIL TRAIL (chronological) ────────────────────

@party_bp.route('/<party_id>/email-trail', methods=['GET'])
def get_party_email_trail(party_id):
    """GET /api/parties/:id/email-trail — Full chronological email trail (sent + received)."""
    try:
        party = PartyModel.get(party_id)
        if not party:
            return _error('Party not found', 404)

        all_logs = EmailLogModel.list_by_party(party_id)
        # Sort oldest-first for chronological display
        all_logs.sort(key=lambda e: e.get('created_at', '') if e else '')
        return _success(all_logs)
    except Exception as e:
        logger.error(f"Error getting email trail for party {party_id}: {e}")
        return _error(str(e), 500)


# ── SEND CUSTOM MAIL TO PARTY ────────────────────────────────

@party_bp.route('/<party_id>/send-mail', methods=['POST'])
def send_custom_mail(party_id):
    """POST /api/parties/:id/send-mail — Send a custom email to a party."""
    try:
        from backend.models import BatchModel, SettingsModel
        from backend.services.auth import get_current_user, DEFAULT_SETTINGS
        from backend.services.email_sender import _create_message, _get_smtp_credentials
        import smtplib

        party = PartyModel.get(party_id)
        if not party:
            return _error('Party not found', 404)

        batch = BatchModel.get(party['batch_id'])
        if not batch:
            return _error('Batch not found', 404)

        data = request.get_json() or {}
        subject = data.get('subject', '').strip()
        body = data.get('body', '').strip()
        mail_type = data.get('mail_type', 'custom')  # 'custom' or 'reconciliation'

        if not subject or not body:
            return _error('subject and body are required')

        if not party.get('email'):
            return _error('This party has no email address configured.', 400)

        # Use the same settings-merge pattern as all other send operations
        user = get_current_user()
        all_settings: Dict[str, Any] = SettingsModel.get_all()
        settings: Dict[str, Any] = {**DEFAULT_SETTINGS, **all_settings}
        
        if user:
            # Use direct assignments which analyzers handle better than .update() for mixed types
            u_json_str: str = str(user.get('settings_json', '{}'))
            u_data: Dict[str, Any] = json.loads(u_json_str)
            for k, v in u_data.items():
                settings[k] = v
            
            # Decrypt stored credentials for SMTP auth
            from backend.services.auth import _decrypt_creds
            creds_data = _decrypt_creds(user.get('encrypted_creds', ''))
            if not creds_data or not creds_data.get('app_password'):
                return _error(
                    'Email credentials not configured. '
                    'Go to Settings → Email Configuration to set up your credentials.',
                    400
                )

            settings['gmail_address'] = creds_data['email']
            settings['gmail_app_password'] = creds_data['app_password']
            settings['smtp_host'] = str(user.get('smtp_host', 'smtp.gmail.com'))
            settings['smtp_port'] = int(user.get('smtp_port', 587))

        smtp_creds = _get_smtp_credentials(settings)

        # Collect attachment (sent PDF if available and requested)
        attachments = []
        if data.get('attach_pdf', False):
            import os
            pdf_path = party.get('sent_pdf_path', '')
            if pdf_path and os.path.exists(pdf_path):
                attachments.append(pdf_path)

        # Ensure the custom mail is threaded to the original party email trail
        from backend.models import EmailLogModel
        email_logs = EmailLogModel.list_by_party(party_id)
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

        subject_reply = subject
        if in_reply_to and not subject.lower().startswith('re:'):
             # Try to prefix 'Re:' if adding to a thread
             subject_reply = f"Re: {subject}"
             
        msg = _create_message(
            from_email=smtp_creds['email'],
            to_email=party['email'],
            cc_email=party.get('email_cc', ''),
            subject=subject_reply,
            body=body,
            attachments=attachments,
            in_reply_to=in_reply_to,
            references=references
        )

        # ── FIX: Capture Message-ID BEFORE sending so it can be stored in
        # email_logs. Without this, the listener has no Message-ID to match
        # against when a reply to this custom/reco mail arrives in the inbox.
        sent_message_id = msg['Message-ID'] or ''

        from backend.services.email_sender import _open_smtp_connection
        with _open_smtp_connection(smtp_creds['smtp_host'], smtp_creds['smtp_port']) as server:
            server.login(smtp_creds['email'], smtp_creds['password'])
            server.sendmail(smtp_creds['email'], [party['email']], msg.as_string())

        # Log the sent email — message_id is now stored so the listener can
        # match replies via In-Reply-To → email_logs.message_id.
        action_label = 'RECONCILIATION_MAIL_SENT' if mail_type == 'reconciliation' else 'CUSTOM_MAIL_SENT'
        log_id = EmailLogModel.create(
            party_id=party_id,
            batch_id=party['batch_id'],
            direction='outbound',
            email_type=mail_type,
            from_email=smtp_creds['email'],
            to_email=party['email'],
            cc_email=str(party.get('email_cc', '')),
            subject=subject,
            body_preview=str(body)[0:500],
            body=str(body),
            message_id=sent_message_id,
            has_attachments=len(attachments) > 0,
            attachment_count=len(attachments),
            status='sent',
        )

        # If we attached a PDF, create an attachment record linked to this log
        if attachments:
            from backend.models import AttachmentModel
            import os
            for pdf_path in attachments:
                orig_filename = os.path.basename(pdf_path)
                file_size = os.path.getsize(pdf_path)
                AttachmentModel.create(
                    party_id=party_id,
                    batch_id=party['batch_id'],
                    original_filename=orig_filename,
                    stored_filename=orig_filename,
                    file_path=pdf_path,
                    direction='outbound',
                    attachment_type='confirmation_pdf',
                    email_log_id=log_id,
                    file_size=file_size,
                    version=1
                )

        ActivityLogModel.log(
            batch_id=party['batch_id'],
            party_id=party_id,
            action=action_label,
            category='email',
            details=json.dumps({'to': party['email'], 'subject': subject, 'type': mail_type}),
            actor='user',
            user_email=user.get('email', '') if user else '',
        )

        return _success({'message': 'Email sent successfully'})

    except Exception as e:
        logger.error(f"Error sending custom mail to party {party_id}: {e}")
        return _error(str(e), 500)

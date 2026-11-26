"""
PDF Scraper — Downloads and files PDF attachments from reply emails.
Validates PDF magic bytes, standardizes filenames, and manages versioning.
"""

import os
import logging
from pathlib import Path
from datetime import datetime

from backend.config import Config

logger = logging.getLogger(__name__)

# PDF magic bytes
PDF_MAGIC = b'%PDF'


def validate_pdf(file_path):
    """
    Validate that a file is a genuine PDF by checking magic bytes.

    Args:
        file_path: Path to the file.

    Returns:
        dict with 'valid' bool and 'error' message if invalid.
    """
    path = Path(file_path)

    if not path.exists():
        return {'valid': False, 'error': 'File does not exist'}

    if path.stat().st_size == 0:
        return {'valid': False, 'error': 'File is empty'}

    try:
        with open(path, 'rb') as f:
            header = f.read(5)

        if header[:4] == PDF_MAGIC:
            return {'valid': True, 'error': None}
        else:
            return {
                'valid': False,
                'error': f'Invalid PDF header: {header[:4]!r} (expected {PDF_MAGIC!r})'
            }
    except Exception as e:
        return {'valid': False, 'error': str(e)}


def standardize_filename(batch_id, party_name, status, version=1):
    """
    Generate a standardized filename for a reply PDF.

    Format: {BatchID}_{PartyName}_{Status}_{Date}_v{N}.pdf

    Args:
        batch_id: Batch ID
        party_name: Party name (will be sanitized)
        status: Reply status (confirmed/disputed/replied)
        version: File version number

    Returns:
        Standardized filename string
    """
    # Sanitize party name
    safe_name = ''.join(c if c.isalnum() or c in (' ', '-', '_') else '_' for c in party_name)
    safe_name = safe_name.strip().replace(' ', '_')[:50]

    date_str = datetime.now().strftime('%Y%m%d')
    status_label = status.title()

    if version > 1:
        return f"{batch_id}_{safe_name}_{status_label}_{date_str}_v{version}.pdf"
    return f"{batch_id}_{safe_name}_{status_label}_{date_str}.pdf"


def get_next_version(target_dir, base_pattern):
    """
    Find the next available version number for a file in a directory.

    Args:
        target_dir: Directory to check
        base_pattern: Base filename pattern (without version suffix)

    Returns:
        Next version number (1 if no existing files)
    """
    target_path = Path(target_dir)
    if not target_path.exists():
        return 1

    existing = list(target_path.glob(f"{base_pattern}*"))
    return len(existing) + 1


def save_attachment(attachment_data, filename, target_dir):
    """
    Save an attachment to a target directory.

    Args:
        attachment_data: Raw bytes of the attachment
        filename: Target filename
        target_dir: Directory to save to

    Returns:
        dict with 'path', 'size', 'valid' keys
    """
    target_path = Path(target_dir)
    target_path.mkdir(parents=True, exist_ok=True)

    file_path = target_path / filename

    # Write file
    with open(file_path, 'wb') as f:
        f.write(attachment_data)

    # Validate PDF
    validation = validate_pdf(str(file_path))

    return {
        'path': str(file_path),
        'filename': filename,
        'size': len(attachment_data),
        'valid': validation['valid'],
        'error': validation.get('error'),
    }


def process_reply_attachments(parsed_email, party, batch, settings, db_conn=None):
    """
    Process all PDF attachments from a reply email.

    Downloads, validates, standardizes names, and files them in the evidence vault.

    Args:
        parsed_email: Parsed email dict (from email_listener)
        party: Party dict
        batch: Batch dict with batch_id, client_name
        settings: App settings dict
        db_conn: Optional database connection for background use

    Returns:
        dict with processed_count, valid_count, invalid_count, files list
    """
    attachments = parsed_email.get('attachments', [])
    if not attachments:
        return {
            'processed_count': 0,
            'valid_count': 0,
            'invalid_count': 0,
            'files': [],
        }

    # Determine target directory
    from backend.services.evidence_manager import get_status_folder

    batch_id = party.get('batch_id', batch.get('batch_id', ''))
    client_name = batch.get('client_name', '')
    status = party.get('status', 'replied')

    # Map status to evidence folder
    folder_map = {
        'confirmed': 'confirmed',
        'disputed': 'disputed',
        'replied': 'pending',
    }
    folder_status = folder_map.get(status, 'pending')

    try:
        target_dir = get_status_folder(batch_id, client_name, folder_status)
    except Exception:
        # Fallback to a default path
        evidence_root = settings.get('evidence_root_path', '')
        if evidence_root:
            target_dir = str(Path(evidence_root) / client_name / batch_id / folder_status.title())
            Path(target_dir).mkdir(parents=True, exist_ok=True)
        else:
            target_dir = str(Config.DATA_DIR / 'evidence' / batch_id / folder_status)
            Path(target_dir).mkdir(parents=True, exist_ok=True)

    result = {
        'processed_count': 0,
        'valid_count': 0,
        'invalid_count': 0,
        'files': [],
    }

    for attachment in attachments:
        original_filename = attachment.get('filename', 'unknown.pdf')
        data = attachment.get('data')

        if not data:
            continue

        # Only process PDFs (or files without extension — might be PDFs)
        ext = Path(original_filename).suffix.lower()
        if ext and ext not in ('.pdf', '.PDF'):
            logger.info(f"Skipping non-PDF attachment: {original_filename}")
            continue

        result['processed_count'] += 1

        # Generate standardized filename with versioning
        base_name = f"{batch_id}_{party.get('party_name', 'Unknown')}_{status.title()}"
        safe_base = ''.join(c if c.isalnum() or c in (' ', '-', '_') else '_' for c in base_name)
        version = get_next_version(target_dir, safe_base)

        std_filename = standardize_filename(
            batch_id, party.get('party_name', 'Unknown'), status, version
        )

        # Save and validate
        saved = save_attachment(data, std_filename, target_dir)

        if saved['valid']:
            result['valid_count'] += 1

            # Update party reply PDF path
            if db_conn:
                db_conn.execute(
                    "UPDATE parties SET reply_pdf_path = ? WHERE party_id = ?",
                    (saved['path'], party['party_id'])
                )
                db_conn.commit()
            else:
                from backend.models import PartyModel
                PartyModel.update(party['party_id'], reply_pdf_path=saved['path'])

            # Create attachment record
            if db_conn:
                import uuid
                att_id = str(uuid.uuid4())
                db_conn.execute("""
                    INSERT INTO attachments
                    (attachment_id, party_id, batch_id, original_filename,
                     stored_filename, file_path, file_size, direction,
                     attachment_type, is_valid_pdf, version, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, (att_id, party['party_id'], batch_id,
                      original_filename, std_filename, saved['path'],
                      saved['size'], 'inbound', 'reply_pdf',
                      1, version, datetime.now().isoformat()))
                db_conn.commit()
            else:
                from backend.models import AttachmentModel
                AttachmentModel.create(
                    party_id=party['party_id'],
                    batch_id=batch_id,
                    original_filename=original_filename,
                    stored_filename=std_filename,
                    file_path=saved['path'],
                    direction='inbound',
                    attachment_type='reply_pdf',
                    file_size=saved['size'],
                    is_valid_pdf=True,
                    version=version,
                )

        else:
            result['invalid_count'] += 1
            logger.warning(
                f"Invalid PDF from {party.get('party_name')}: {saved['error']}"
            )

        result['files'].append(saved)

    logger.info(
        f"Processed {result['processed_count']} attachments for "
        f"{party.get('party_name')}: {result['valid_count']} valid, "
        f"{result['invalid_count']} invalid"
    )

    return result

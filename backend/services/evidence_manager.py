"""
Evidence Manager — Manage the local audit evidence folder structure.
Creates and organizes the evidence vault hierarchy for each batch.
"""

import os
import shutil
import logging
from pathlib import Path
from datetime import datetime

from backend.config import Config

logger = logging.getLogger(__name__)

# Standard subfolder structure under each party
PARTY_FOLDERS = [
    'Sent',           # Original confirmation PDFs sent to party
    'Received',       # Reply PDFs and attachments from party
    'Reconciliation', # Reconciliation-related documents
]


def get_evidence_root():
    """
    Get the evidence vault root path.
    Falls back to a default under the data directory.
    """
    try:
        root = Config.get_evidence_root()
        if root:
            logger.info(f"Using configured evidence root: {root}")
            return root
        else:
            logger.warning(f"Config.get_evidence_root() returned None or empty")
    except Exception as e:
        logger.error(f"Could not get evidence root from config: {e}", exc_info=True)

    # Fallback: use data/evidence
    fallback = Config.DATA_DIR / 'evidence'
    logger.warning(f"Using fallback evidence root: {fallback}")
    return fallback


def ensure_evidence_root():
    """Create the evidence root directory if it does not exist."""
    root = get_evidence_root()
    root.mkdir(parents=True, exist_ok=True)
    logger.info(f"Evidence root: {root}")
    return root


def migrate_evidence_root(old_root, new_root):
    """Copy existing evidence data to a new root directory."""
    new_root = Path(new_root).expanduser()
    old_root_path = Path(old_root).expanduser() if old_root else None

    if old_root_path and old_root_path.resolve() == new_root.resolve():
        logger.info("Evidence root unchanged; skipping migration")
        return

    new_root.mkdir(parents=True, exist_ok=True)

    if old_root_path and old_root_path.exists():
        for item in old_root_path.iterdir():
            dest = new_root / item.name
            try:
                if item.is_dir():
                    shutil.copytree(item, dest, dirs_exist_ok=True)
                else:
                    shutil.copy2(item, dest)
                logger.info(f"Copied {item} → {dest}")
            except Exception as err:
                logger.error(f"Failed to copy {item} to {dest}: {err}")

    logger.info(f"Evidence root migrated to: {new_root}")


def create_batch_folders(batch_id, client_name=None):
    """
    Create the batch folder structure.

    Structure:
        {evidence_root}/{batch_id}/

    Args:
        batch_id: The batch ID (e.g., 'BC-2026-001')
        client_name: Client name (optional, for backward compatibility)

    Returns:
        Path to the batch folder.
    """
    root = ensure_evidence_root()

    # Sanitize folder name
    safe_batch = _safe_folder_name(batch_id)
    batch_dir = root / safe_batch
    batch_dir.mkdir(parents=True, exist_ok=True)

    logger.info(f"Created batch evidence folder: {batch_dir}")
    return batch_dir


def create_party_folders(batch_id, party_id, party_name):
    """
    Create the full folder structure for a party within a batch.

    Structure:
        {evidence_root}/{batch_id}/{party_name}/
            Sent/
            Received/
            Reconciliation/

    Args:
        batch_id: The batch ID
        party_id: The party ID (not used in folder name, kept for API compatibility)
        party_name: Party name for folder naming

    Returns:
        Path to the party folder.
    """
    batch_dir = create_batch_folders(batch_id)

    # Sanitize folder name - use only party name, not party_id
    safe_party_name = _safe_folder_name(party_name)
    party_dir = batch_dir / safe_party_name

    for folder in PARTY_FOLDERS:
        folder_path = party_dir / folder
        folder_path.mkdir(parents=True, exist_ok=True)
        logger.debug(f"Created folder: {folder_path}")

    logger.info(f"Created party evidence structure: {party_dir}")
    return party_dir


def get_batch_folder(batch_id, client_name=None):
    """Get the path to a batch's evidence folder (creates if needed)."""
    return create_batch_folders(batch_id, client_name)


def get_party_folder(batch_id, party_id, party_name):
    """Get the path to a party's evidence folder (creates if needed)."""
    return create_party_folders(batch_id, party_id, party_name)


def get_party_type_folder(batch_id, party_id, party_name, folder_type):
    """
    Get the evidence subfolder path for a specific type (Sent/Received/Reconciliation).

    Args:
        batch_id: Batch ID
        party_id: Party ID
        party_name: Party name
        folder_type: 'Sent', 'Received', or 'Reconciliation'

    Returns:
        Path to the type subfolder.
    """
    party_dir = get_party_folder(batch_id, party_id, party_name)
    type_dir = party_dir / folder_type
    type_dir.mkdir(parents=True, exist_ok=True)
    return type_dir


def get_status_folder(batch_id, client_name, status):
    """
    DEPRECATED: Legacy function for backward compatibility.
    Use get_party_type_folder instead.
    """
    batch_dir = get_batch_folder(batch_id, client_name)
    folder_map = {
        'not_sent':       'Pending',
        'sent':           'Sent',
        'confirmed':      'Confirmed',
        'disputed':       'Disputed',
        'pending':        'Pending',
        'reminder_sent':  'Pending',
        'replied':        'Attachments',
        'send_failed':    'Pending',
    }
    folder_name = folder_map.get(status, 'Attachments')
    status_dir = batch_dir / folder_name
    status_dir.mkdir(parents=True, exist_ok=True)
    return status_dir


def file_pdf(source_path, batch_id, client_name, party_name, status, direction='sent'):
    """
    Copy/move a PDF to the correct evidence folder with standardized naming.

    Args:
        source_path: Path to the source PDF file
        batch_id: Batch ID
        client_name: Client name
        party_name: Party name
        status: Party status
        direction: 'sent' or 'received'

    Returns:
        Path to the filed PDF.
    """
    source_path = Path(source_path)
    if not source_path.exists():
        raise FileNotFoundError(f"Source file not found: {source_path}")

    dest_dir = get_status_folder(batch_id, client_name, status)

    # Standardized filename
    safe_party = _safe_folder_name(party_name)[:40]
    date_str = datetime.now().strftime('%Y%m%d')
    ext = source_path.suffix or '.pdf'

    filename = f"{batch_id}_{safe_party}_{status}_{date_str}{ext}"

    # Handle duplicates with version suffix
    dest_path = dest_dir / filename
    version = 1
    while dest_path.exists():
        version += 1
        filename = f"{batch_id}_{safe_party}_{status}_{date_str}_v{version}{ext}"
        dest_path = dest_dir / filename

    # Copy (not move) to preserve the original
    shutil.copy2(str(source_path), str(dest_path))
    logger.info(f"Filed PDF: {dest_path}")
    return dest_path


def move_pdf_on_status_change(batch_id, client_name, party_name, old_status, new_status):
    """
    Move a party's PDF to a different folder when their status changes.
    Finds the most recent PDF in the old folder and moves it.

    Returns:
        New path, or None if no file was found.
    """
    old_dir = get_status_folder(batch_id, client_name, old_status)
    new_dir = get_status_folder(batch_id, client_name, new_status)

    if old_dir == new_dir:
        return None

    safe_party = _safe_folder_name(party_name)[:40]

    # Find files matching the party
    matches = []
    for f in old_dir.iterdir():
        if f.is_file() and safe_party.lower() in f.name.lower():
            matches.append(f)

    if not matches:
        logger.debug(f"No PDFs found for {party_name} in {old_dir}")
        return None

    # Move the most recent one
    matches.sort(key=lambda f: f.stat().st_mtime, reverse=True)
    source = matches[0]
    dest = new_dir / source.name

    shutil.move(str(source), str(dest))
    logger.info(f"Moved PDF: {source.name} from {old_status} → {new_status}")
    return dest


def get_vault_stats():
    """
    Get statistics about the evidence vault.

    Returns:
        dict with total_files, total_size_mb, batch_count, etc.
    """
    root = get_evidence_root()

    if not root.exists():
        return {
            'configured': False,
            'exists': False,
            'path': str(root),
            'total_files': 0,
            'total_size_mb': 0,
            'batch_count': 0,
        }

    total_files = 0
    total_size = 0
    batch_count = 0

    for client_dir in root.iterdir():
        if client_dir.is_dir():
            for batch_dir in client_dir.iterdir():
                if batch_dir.is_dir():
                    batch_count += 1
                    for root_path, dirs, files in os.walk(str(batch_dir)):
                        for f in files:
                            total_files += 1
                            total_size += os.path.getsize(os.path.join(root_path, f))

    return {
        'configured': True,
        'exists': True,
        'path': str(root),
        'total_files': total_files,
        'total_size_mb': round(total_size / (1024 * 1024), 2),
        'batch_count': batch_count,
    }


def _safe_folder_name(name):
    """Sanitize a string for use as a folder name."""
    if not name:
        return 'Unknown'
    # Remove/replace invalid characters
    safe = "".join(c for c in name if c.isalnum() or c in ' _-.()')
    return safe.strip() or 'Unknown'

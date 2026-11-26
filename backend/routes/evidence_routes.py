"""
Audit Evidence Vault API routes.
Browse and manage filed documents in the local evidence folder.
"""

import os
import logging
from pathlib import Path
from flask import Blueprint, jsonify, request, send_file

from backend.models import SettingsModel, AttachmentModel, ActivityLogModel

logger = logging.getLogger(__name__)

evidence_bp = Blueprint('evidence', __name__)


def _success(data=None, status=200):
    return jsonify({'success': True, 'data': data}), status


def _error(message, status=400):
    return jsonify({'success': False, 'error': message}), status


# ── BROWSE EVIDENCE FOLDER ──────────────────────────────────

@evidence_bp.route('/browse', methods=['GET'])
def browse_evidence():
    """GET /api/evidence/browse?path= — Browse the evidence folder tree."""
    try:
        # Use evidence_manager's get_evidence_root which has fallback logic
        from backend.services.evidence_manager import get_evidence_root
        root_path = get_evidence_root()
        
        logger.info(f"Evidence browse - root_path: {root_path}")
        
        if not root_path.exists():
            # Create it if it doesn't exist
            root_path.mkdir(parents=True, exist_ok=True)
            logger.info(f"Created evidence root: {root_path}")

        # Get relative sub-path from query param
        sub_path = request.args.get('path', '')
        # Convert forward slashes to OS-specific path separator
        if sub_path:
            sub_path = sub_path.replace('/', os.sep)
        target_path = root_path / sub_path
        
        logger.info(f"Evidence browse - sub_path: {sub_path}, target_path: {target_path}, exists: {target_path.exists()}")

        if not target_path.exists():
            logger.error(f"Path does not exist - root: {root_path}, sub_path: {sub_path}, target: {target_path}")
            return _error(f'Path does not exist: {sub_path}', 404)

        # Security: ensure we're not navigating outside the root
        try:
            target_path.resolve().relative_to(root_path.resolve())
        except ValueError:
            return _error('Access denied: path is outside the evidence vault', 403)

        items = []
        if target_path.is_dir():
            for entry in sorted(target_path.iterdir()):
                try:
                    # Skip system/protected folders that we can't access
                    if not os.access(str(entry), os.R_OK):
                        logger.debug(f"Skipping inaccessible folder: {entry.name}")
                        continue
                    
                    item = {
                        'name': entry.name,
                        'type': 'directory' if entry.is_dir() else 'file',
                        'path': str(entry.relative_to(root_path)).replace('\\', '/'),
                        'size': entry.stat().st_size if entry.is_file() else None,
                        'modified': entry.stat().st_mtime if entry.exists() else None
                    }
                    
                    if entry.is_dir():
                        try:
                            item['children_count'] = len(list(entry.iterdir()))
                        except (PermissionError, OSError):
                            # Can't read directory contents, set count to 0
                            item['children_count'] = 0
                    
                    items.append(item)
                except (PermissionError, OSError) as e:
                    # Skip files/folders we can't access (like System Volume Information)
                    logger.debug(f"Skipping {entry.name}: {e}")
                    continue

        return _success({
            'current_path': sub_path or '/',
            'root': str(root_path),
            'items': items
        })

    except Exception as e:
        logger.error(f"Error browsing evidence: {e}")
        return _error(str(e), 500)


# ── DOWNLOAD ATTACHMENT BY ID ───────────────────────────────
@evidence_bp.route('/download/<attachment_id>', methods=['GET'])
def download_attachment(attachment_id):
    """GET /api/evidence/download/:id — Download an attachment by its ID."""
    try:
        attachment = AttachmentModel.get(attachment_id)
        if not attachment:
            return _error('Attachment not found', 404)
        
        file_path = Path(attachment['file_path'])
        if not file_path.exists():
            return _error('File not found on server', 404)
            
        return send_file(
            str(file_path),
            as_attachment=True,
            download_name=attachment['original_filename']
        )
    except Exception as e:
        logger.error(f"Error downloading attachment {attachment_id}: {e}")
        return _error(str(e), 500)


# ── DOWNLOAD FILE (LEGACY/BROWSER) ──────────────────────────
@evidence_bp.route('/download', methods=['GET'])
def download_file():
    """GET /api/evidence/download?path= — Download a specific file by its relative path."""
    try:
        from backend.services.evidence_manager import get_evidence_root
        root_path = get_evidence_root()

        file_path_str = request.args.get('path', '')
        if not file_path_str:
            return _error('File path is required', 400)

        # Convert forward slashes to OS-specific path separator
        file_path_str = file_path_str.replace('/', os.sep)
        file_path = root_path / file_path_str

        # Security check
        try:
            file_path.resolve().relative_to(root_path.resolve())
        except ValueError:
            return _error('Access denied', 403)

        if not file_path.exists() or not file_path.is_file():
            return _error('File not found', 404)

        return send_file(
            str(file_path),
            as_attachment=True,
            download_name=file_path.name
        )
    except Exception as e:
        logger.error(f"Error downloading file: {e}")
        return _error(str(e), 500)


# ── LIST ATTACHMENTS BY BATCH ───────────────────────────────

@evidence_bp.route('/batch/<batch_id>', methods=['GET'])
def list_batch_attachments(batch_id):
    """GET /api/evidence/batch/:id — List all filed documents for a batch."""
    try:
        attachments = AttachmentModel.list_by_batch(batch_id)
        return _success(attachments)
    except Exception as e:
        logger.error(f"Error listing attachments for batch {batch_id}: {e}")
        return _error(str(e), 500)


# ── GET VAULT STATISTICS ────────────────────────────────────

@evidence_bp.route('/stats', methods=['GET'])
def get_vault_stats():
    """GET /api/evidence/stats — Get evidence vault statistics."""
    try:
        from backend.services.evidence_manager import get_evidence_root
        root_path = get_evidence_root()
        
        if not root_path.exists():
            # Create it if it doesn't exist
            root_path.mkdir(parents=True, exist_ok=True)
            return _success({
                'configured': True,
                'path': str(root_path),
                'exists': True,
                'total_files': 0,
                'total_size_bytes': 0,
                'total_size_mb': 0,
                'batch_count': 0
            })

        # Count PDF files
        pdf_files = list(root_path.rglob('*.pdf'))
        total_size = sum(f.stat().st_size for f in pdf_files)
        batch_dirs = [d for d in root_path.iterdir() if d.is_dir()]

        return _success({
            'configured': True,
            'path': str(root_path),
            'exists': True,
            'total_files': len(pdf_files),
            'total_size_bytes': total_size,
            'total_size_mb': round(total_size / (1024 * 1024), 2),
            'batch_count': len(batch_dirs)
        })

    except Exception as e:
        logger.error(f"Error getting vault stats: {e}")
        return _error(str(e), 500)


# ── OPEN FOLDER IN EXPLORER ─────────────────────────────────

@evidence_bp.route('/open-folder', methods=['POST'])
def open_folder():
    """POST /api/evidence/open-folder — Open evidence root in system file explorer."""
    import os
    import subprocess
    import platform

    try:
        from backend.services.evidence_manager import get_evidence_root
        root_path = get_evidence_root()
        
        if not root_path.exists():
            # Create it if it doesn't exist
            root_path.mkdir(parents=True, exist_ok=True)

        system = platform.system()
        if system == 'Windows':
            os.startfile(str(root_path))
        elif system == 'Darwin':
            subprocess.Popen(['open', str(root_path)])
        else:
            subprocess.Popen(['xdg-open', str(root_path)])

        return _success({'opened': str(root_path)})

    except Exception as e:
        logger.error(f"Error opening folder: {e}")
        return _error(str(e), 500)

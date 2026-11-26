"""
Configuration management for Confirmexa.
Handles application paths, defaults, and runtime configuration.
"""

import os
import sys
import json
import logging
from pathlib import Path

logger = logging.getLogger(__name__)


def _get_app_dirs():
    """
    Resolve correct base and data directories for both normal and
    PyInstaller-frozen execution modes.

    When frozen (packaged EXE):
      - BASE_DIR  → folder containing the EXE  (read-only resources live here
                    because electron-builder copies them via extraResources)
      - DATA_DIR  → %APPDATA%/Confirmexa/data  (user-writable persistent data)

    When running as a plain Python script (dev mode):
      - BASE_DIR  → project root (two levels up from this file)
      - DATA_DIR  → backend/data  (local dev data)
    """
    if getattr(sys, 'frozen', False):
        # PyInstaller sets sys.executable to the actual .exe path
        base = Path(sys.executable).parent.resolve()
        # User-writable data goes in %APPDATA%/Confirmexa
        appdata = Path(os.environ.get('APPDATA', Path.home())) / 'Confirmexa'
        return base, appdata / 'data'
    else:
        base = Path(__file__).parent.parent.resolve()
        return base, Path(__file__).parent / 'data'


class Config:
    """Central configuration for the application."""

    # --- Paths ---
    # Resolved at import time; handles both dev and PyInstaller-frozen modes.
    BASE_DIR, DATA_DIR = _get_app_dirs()

    # When frozen, backend resources (templates) are bundled inside the EXE
    # folder under _internal/ (PyInstaller 6+) or beside the EXE.
    # We locate them relative to BASE_DIR in both cases.
    if getattr(sys, 'frozen', False):
        # PyInstaller unpacks data files to sys._MEIPASS
        _bundle_dir = Path(getattr(sys, '_MEIPASS', BASE_DIR))
        BACKEND_DIR  = _bundle_dir / 'backend'
        TEMPLATES_DIR = _bundle_dir / 'backend' / 'templates'
        FRONTEND_DIR  = _bundle_dir / 'frontend'
    else:
        BACKEND_DIR   = Path(__file__).parent.resolve()
        TEMPLATES_DIR = BACKEND_DIR / 'templates'
        FRONTEND_DIR  = BASE_DIR / 'frontend'

    DB_PATH           = DATA_DIR / 'balance_confirmation.db'
    CONFIG_ENC_PATH   = DATA_DIR / 'config.enc'
    ENCRYPTION_KEY_PATH = DATA_DIR / '.key'
    BACKUP_DIR        = DATA_DIR / 'backups'

    # --- Flask ---
    HOST = '127.0.0.1'
    PORT = 5000
    DEBUG = False

    # --- Email Defaults ---
    SMTP_HOST = 'smtp.gmail.com'
    SMTP_PORT = 587
    IMAP_HOST = 'imap.gmail.com'
    IMAP_PORT = 993

    # --- Sending ---
    SEND_DELAY_SECONDS = 3
    MAX_RETRIES = 3

    # --- Listener ---
    POLLING_INTERVAL_MINUTES = 5
    AUTO_START_LISTENER = False

    # --- Reminders ---
    MAX_REMINDERS = 3
    REMINDER_DAY_1 = 7
    REMINDER_DAY_2 = 14
    REMINDER_DAY_3 = 21

    @classmethod
    def ensure_directories(cls):
        """Create all required directories if they don't exist."""
        dirs = [cls.DATA_DIR, cls.TEMPLATES_DIR, cls.BACKUP_DIR]
        for d in dirs:
            d.mkdir(parents=True, exist_ok=True)
            logger.info(f"Ensured directory: {d}")

    @classmethod
    def get_evidence_root(cls):
        """Get the evidence vault root path from app settings.
        
        Works both inside Flask request context and outside it
        (e.g., from the background scheduler).
        """
        db = None
        try:
            from backend.database import get_db
            db = get_db()
        except RuntimeError:
            # Outside Flask application context (background scheduler)
            from backend.database import get_db_direct
            db = get_db_direct()

        try:
            cursor = db.execute(
                "SELECT value FROM app_settings WHERE key = 'evidence_root_path'"
            )
            row = cursor.fetchone()
            if row and row['value']:
                path = json.loads(row['value'])
                if path:
                    return Path(path)
        finally:
            # Only close if we opened a direct connection (not Flask-managed)
            try:
                from flask import g
                # If we're in Flask context, don't close — Flask manages it
                if 'db' in g:
                    pass
            except RuntimeError:
                # Outside Flask — close the direct connection
                if db:
                    db.close()

        return None

    @classmethod
    def to_dict(cls):
        """Return configuration as a dictionary (non-sensitive values only)."""
        return {
            'host': cls.HOST,
            'port': cls.PORT,
            'smtp_host': cls.SMTP_HOST,
            'smtp_port': cls.SMTP_PORT,
            'imap_host': cls.IMAP_HOST,
            'imap_port': cls.IMAP_PORT,
            'send_delay_seconds': cls.SEND_DELAY_SECONDS,
            'max_retries': cls.MAX_RETRIES,
            'polling_interval_minutes': cls.POLLING_INTERVAL_MINUTES,
            'max_reminders': cls.MAX_REMINDERS,
            'reminder_days': [cls.REMINDER_DAY_1, cls.REMINDER_DAY_2, cls.REMINDER_DAY_3],
        }

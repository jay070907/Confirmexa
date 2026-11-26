# -*- mode: python ; coding: utf-8 -*-
"""
PyInstaller spec for Confirmexa.

Build command (run from project root with venv active):
    pyinstaller confirmexa.spec --clean

Output: dist/confirmexa-server/  ← this folder gets embedded in the Electron installer
"""

import sys
from pathlib import Path

block_cipher = None
PROJECT_ROOT = Path(SPECPATH).resolve()

a = Analysis(
    [str(PROJECT_ROOT / 'run.py')],
    pathex=[str(PROJECT_ROOT)],
    binaries=[],
    datas=[
        # Frontend SPA
        (str(PROJECT_ROOT / 'frontend'), 'frontend'),
        # Email templates & Excel templates
        (str(PROJECT_ROOT / 'backend' / 'templates'), 'backend/templates'),
    ],
    hiddenimports=[
        # Waitress WSGI server
        'waitress',
        'waitress.adjustments',
        'waitress.buffers',
        'waitress.channel',
        'waitress.compat',
        'waitress.server',
        'waitress.task',
        'waitress.utilities',
        # Flask & ecosystem
        'flask',
        'flask.cli',
        'flask_cors',
        'jinja2',
        'jinja2.ext',
        'markupsafe',
        'werkzeug',
        'werkzeug.serving',
        'werkzeug.debug',
        # APScheduler
        'apscheduler',
        'apscheduler.schedulers.background',
        'apscheduler.triggers.interval',
        'apscheduler.triggers.cron',
        'apscheduler.triggers.date',
        'apscheduler.executors.pool',
        'apscheduler.jobstores.base',
        'apscheduler.jobstores.memory',
        # Cryptography
        'cryptography',
        'cryptography.fernet',
        'cryptography.hazmat.primitives',
        # Excel
        'openpyxl',
        'openpyxl.styles',
        'openpyxl.utils',
        # PDF
        'reportlab',
        'reportlab.lib',
        'reportlab.platypus',
        'reportlab.pdfgen',
        'PyPDF2',
        # Date utilities
        'dateutil',
        'dateutil.parser',
        'dateutil.relativedelta',
        # Email (standard library — ensure included)
        'email',
        'email.mime',
        'email.mime.multipart',
        'email.mime.text',
        'email.mime.base',
        'email.mime.application',
        'imaplib',
        'smtplib',
        # DB
        'sqlite3',
        # All backend modules (explicit, to avoid missed imports)
        'backend',
        'backend.app',
        'backend.config',
        'backend.database',
        'backend.models',
        'backend.routes',
        'backend.routes.auth_routes',
        'backend.routes.batch_routes',
        'backend.routes.party_routes',
        'backend.routes.settings_routes',
        'backend.routes.listener_routes',
        'backend.routes.evidence_routes',
        'backend.routes.template_routes',
        'backend.routes.merge_field_routes',
        'backend.services',
        'backend.services.auth',
        'backend.services.create_template',
        'backend.services.email_listener',
        'backend.services.email_sender',
        'backend.services.email_templates',
        'backend.services.encryption',
        'backend.services.evidence_manager',
        'backend.services.excel_parser',
        'backend.services.finalization_service',
        'backend.services.pdf_generator',
        'backend.services.pdf_scraper',
        'backend.services.reminder_engine',
        'backend.services.scheduler',
    ],
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=[
        # Trim unused heavy libraries
        'tkinter',
        'matplotlib',
        'numpy',
        'pandas',
        'scipy',
        
        'cv2',
        'torch',
        'tensorflow',
        'IPython',
        'notebook',
        'pytest',
    ],
    win_no_prefer_redirects=False,
    win_private_assemblies=False,
    cipher=block_cipher,
    noarchive=False,
)

pyz = PYZ(a.pure, a.zipped_data, cipher=block_cipher)

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name='confirmexa-server',
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=True,
    console=False,          # No console window — Electron manages the UI
    icon=str(PROJECT_ROOT / 'frontend' / 'assets' / 'logo.ico'),
)

coll = COLLECT(
    exe,
    a.binaries,
    a.zipfiles,
    a.datas,
    strip=False,
    upx=True,
    upx_exclude=[],
    name='confirmexa-server',
)

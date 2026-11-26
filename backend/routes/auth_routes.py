"""
Auth API routes.
POST /api/auth/login    — verify connection & create session
POST /api/auth/logout   — clear session
GET  /api/auth/me       — return current user (used by frontend on startup)
POST /api/auth/verify   — test connection without logging in
GET  /api/auth/accounts — list all known accounts (for account switcher)
"""

import json
import logging
from flask import Blueprint, request, jsonify, session, g

from backend.services.auth import (
    login, logout, get_current_user, verify_connection,
    build_user_context, require_auth, DEFAULT_SETTINGS, _decrypt_creds,
    quick_login,
)
from backend.database import get_db
from backend.models import _now, ActivityLogModel

logger = logging.getLogger(__name__)
auth_bp = Blueprint('auth', __name__)


def _success(data=None, status=200):
    return jsonify({'success': True, 'data': data}), status


def _error(message, status=400):
    return jsonify({'success': False, 'error': message}), status


# ── LOGIN ────────────────────────────────────────────────────────

@auth_bp.route('/login', methods=['POST'])
def auth_login():
    """POST /api/auth/login — Test connection and create session."""
    data = request.get_json() or {}

    email = (data.get('email') or data.get('email_address') or '').strip().lower()
    password = data.get('app_password') or data.get('password') or ''

    if not email or not password:
        return _error('Email and App Password are required.')

    smtp_host = data.get('smtp_host', 'smtp.gmail.com')
    smtp_port = int(data.get('smtp_port', 587))
    imap_host = data.get('imap_host', 'imap.gmail.com')
    imap_port = int(data.get('imap_port', 993))
    email_provider = data.get('email_provider', 'gmail')

    try:
        user = login(
            email=email, app_password=password,
            smtp_host=smtp_host, smtp_port=smtp_port,
            imap_host=imap_host, imap_port=imap_port,
            email_provider=email_provider,
        )

        ActivityLogModel.log(
            action='USER_LOGIN',
            category='auth',
            details=json.dumps({'email': email}),
            actor=email,
        )

        return _success(build_user_context(user))

    except ValueError as e:
        logger.warning(f"Login failed for {email}: {e}")
        return _error(str(e), 401)
    except Exception as e:
        logger.error(f"Login error for {email}: {e}")
        return _error('An unexpected error occurred during login.', 500)


# ── LOGOUT ───────────────────────────────────────────────────────

@auth_bp.route('/logout', methods=['POST'])
def auth_logout():
    """POST /api/auth/logout — Clear session."""
    email = session.get('user_email', '')
    logout()
    if email:
        ActivityLogModel.log(
            action='USER_LOGOUT', category='auth',
            details=json.dumps({'email': email}), actor=email,
        )
    return _success({'message': 'Logged out.'})


# ── ME ────────────────────────────────────────────────────────────

@auth_bp.route('/me', methods=['GET'])
def auth_me():
    """GET /api/auth/me — Return current user. 401 if not logged in."""
    user = get_current_user()
    if not user:
        return _error('Not authenticated.', 401)
    return _success(build_user_context(user))


# ── VERIFY (background connection test) ──────────────────────────

@auth_bp.route('/verify', methods=['POST'])
def auth_verify():
    """
    POST /api/auth/verify — Test SMTP+IMAP without creating a session.
    Can supply credentials in body, or uses saved credentials for current user.
    """
    data = request.get_json() or {}

    email = (data.get('email') or '').strip()
    password = data.get('app_password') or data.get('password') or ''

    # If no credentials supplied, use saved ones for current session user
    if not email or not password:
        user = get_current_user()
        if not user:
            return _error('Not authenticated and no credentials provided.', 401)
        creds = _decrypt_creds(user.get('encrypted_creds', ''))
        if not creds:
            return _error('No saved credentials to verify.', 400)
        email = creds['email']
        password = creds['app_password']
        smtp_host = user.get('smtp_host', 'smtp.gmail.com')
        smtp_port = int(user.get('smtp_port', 587))
        imap_host = user.get('imap_host', 'imap.gmail.com')
        imap_port = int(user.get('imap_port', 993))
    else:
        smtp_host = data.get('smtp_host', 'smtp.gmail.com')
        smtp_port = int(data.get('smtp_port', 587))
        imap_host = data.get('imap_host', 'imap.gmail.com')
        imap_port = int(data.get('imap_port', 993))

    result = verify_connection(email, password, smtp_host, smtp_port, imap_host, imap_port)
    return _success(result)


# ── ACCOUNTS (requires auth) ──────────────────────────────

@auth_bp.route('/accounts', methods=['GET'])
@require_auth
def auth_accounts():
    """GET /api/auth/accounts — List all known user accounts with batch counts."""
    current_email = g.current_user['email'] if hasattr(g, 'current_user') and g.current_user else ''
    db = get_db()
    rows = db.execute('SELECT email, last_login_at FROM users ORDER BY last_login_at DESC').fetchall()
    accounts = []
    for row in rows:
        email = row['email']
        count = db.execute(
            'SELECT COUNT(*) as c FROM batches WHERE user_email = ?', (email,)
        ).fetchone()['c']
        accounts.append({
            'email': email,
            'batch_count': count,
            'is_current': email == current_email,
            'last_login_at': row['last_login_at'],
        })
    return _success(accounts)


# ── SAVED ACCOUNTS (public — for login page) ───────────────

@auth_bp.route('/saved-accounts', methods=['GET'])
def auth_saved_accounts():
    """
    GET /api/auth/saved-accounts — Return list of known emails (public).
    No passwords or sensitive data returned. Used by the login page to show
    previously-logged-in accounts for quick login.
    """
    try:
        db = get_db()
        rows = db.execute(
            'SELECT email, email_provider, last_login_at FROM users ORDER BY last_login_at DESC'
        ).fetchall()
        accounts = []
        for row in rows:
            accounts.append({
                'email': row['email'],
                'provider': row['email_provider'] or 'gmail',
                'last_login_at': row['last_login_at'],
                'has_saved_password': True,  # they're in the DB
            })
        return _success(accounts)
    except Exception as e:
        logger.error(f"Error listing saved accounts: {e}")
        return _success([])  # graceful fallback


# ── QUICK LOGIN (uses saved credentials) ───────────────────

@auth_bp.route('/quick-login', methods=['POST'])
def auth_quick_login():
    """
    POST /api/auth/quick-login — Log in using saved credentials.
    """
    data = request.get_json() or {}
    email = (data.get('email') or '').strip().lower()
    if not email:
        return _error('Email is required.')

    try:
        user = quick_login(email)
        ActivityLogModel.log(
            action='USER_QUICK_LOGIN',
            category='auth',
            details=json.dumps({'email': email}),
            actor=email,
        )
        return _success(build_user_context(user))
    except ValueError as e:
        logger.warning(f"Quick-login failed for {email}: {e}")
        return _error(str(e), 401)
    except Exception as e:
        logger.error(f"Quick-login error for {email}: {e}")
        return _error('An unexpected error occurred.', 500)

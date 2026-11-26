"""
Auth service: connection verification, login, logout, and Flask route guard.

The email address IS the user identity. A login is only accepted after
SMTP + IMAP connection test passes. All data is scoped to the logged-in user.
"""

import json
import smtplib
import imaplib
import logging
from functools import wraps
from flask import session, g, jsonify

from backend.database import get_db
from backend.services.encryption import _get_fernet

logger = logging.getLogger(__name__)

# ── Default settings applied to every new / missing-key lookup ──
DEFAULT_SETTINGS = {
    'email_provider': 'gmail',
    'smtp_host': 'smtp.gmail.com',
    'smtp_port': 587,
    'imap_host': 'imap.gmail.com',
    'imap_port': 993,
    'send_delay_seconds': 3,
    'max_retries': 3,
    'polling_interval_minutes': 5,
    'max_reminders': 3,
    'reminder_day_1': 7,
    'reminder_day_2': 14,
    'reminder_day_3': 21,
    'profile_type': '',
    'organization_name': '',
    'contact_person': '',
    'designation': '',
    'frn': '',
    'membership_no': '',
    'organization_address': '',
    'organization_logo': '',
    'evidence_root_path': '',
    'auto_start_listener': 0,
    'email_signature': '',
    'default_pdf_template': 'initial_business',
    'pdf_header_title': '',
    'pdf_body_template': '',
    'pdf_primary_color': '#1e2c4d',
    'pdf_font_size': 'medium',
    'pdf_show_gstin': 1,
    'pdf_show_address': 1,
}


# ── Credential helpers ─────────────────────────────────────────────

def _encrypt_creds(email: str, password: str) -> str:
    """Encrypt credentials and return as a base64 string."""
    f = _get_fernet()
    payload = json.dumps({'email': email, 'app_password': password})
    return f.encrypt(payload.encode()).decode()


def _decrypt_creds(encrypted: str) -> dict | None:
    """Decrypt a credential string. Returns dict or None."""
    if not encrypted:
        return None
    try:
        f = _get_fernet()
        return json.loads(f.decrypt(encrypted.encode()).decode())
    except Exception:
        return None


# ── Connection verification ────────────────────────────────────────

def verify_connection(email: str, app_password: str,
                      smtp_host: str = 'smtp.gmail.com',
                      smtp_port: int = 587,
                      imap_host: str = 'imap.gmail.com',
                      imap_port: int = 993) -> dict:
    """
    Test SMTP + IMAP with the supplied credentials.
    Returns {'ok': True/False, 'smtp': {...}, 'imap': {...}}.
    """
    results = {
        'smtp': {'status': 'untested', 'message': ''},
        'imap': {'status': 'untested', 'message': ''},
    }

    # SMTP test
    try:
        if smtp_port == 465:
            smtp = smtplib.SMTP_SSL(smtp_host, smtp_port, timeout=15)
            smtp.ehlo()
        else:
            smtp = smtplib.SMTP(smtp_host, smtp_port, timeout=15)
            smtp.ehlo()
            smtp.starttls()
        smtp.login(email, app_password)
        smtp.quit()
        results['smtp'] = {'status': 'success', 'message': 'SMTP connected successfully'}
    except smtplib.SMTPAuthenticationError:
        results['smtp'] = {'status': 'error',
                           'message': 'Authentication failed. Check your email and App Password. Make sure 2-Step Verification is enabled and you are using a valid App Password.'}
    except smtplib.SMTPConnectError:
        results['smtp'] = {'status': 'error',
                           'message': f'Could not connect to SMTP server {smtp_host}:{smtp_port}. Check the server address and port.'}
    except TimeoutError:
        results['smtp'] = {'status': 'error',
                           'message': f'Connection to {smtp_host}:{smtp_port} timed out. Check your internet connection or firewall settings.'}
    except ConnectionRefusedError:
        results['smtp'] = {'status': 'error',
                           'message': f'Connection refused by {smtp_host}:{smtp_port}. The server may be down or the port may be wrong.'}
    except OSError as e:
        results['smtp'] = {'status': 'error',
                           'message': f'Network error connecting to SMTP: {e}'}
    except Exception as e:
        results['smtp'] = {'status': 'error', 'message': f'SMTP error: {e}'}

    # IMAP test
    try:
        imap = imaplib.IMAP4_SSL(imap_host, imap_port)
        imap.login(email, app_password)
        imap.select('INBOX')
        imap.close()
        imap.logout()
        results['imap'] = {'status': 'success', 'message': 'IMAP connected successfully'}
    except imaplib.IMAP4.error as e:
        err_str = str(e)
        if 'AUTHENTICATIONFAILED' in err_str.upper() or 'Invalid credentials' in err_str:
            results['imap'] = {'status': 'error',
                               'message': 'IMAP authentication failed. The App Password may be incorrect or IMAP access may be disabled in your email settings.'}
        else:
            results['imap'] = {'status': 'error', 'message': f'IMAP error: {err_str}'}
    except TimeoutError:
        results['imap'] = {'status': 'error',
                           'message': f'Connection to {imap_host}:{imap_port} timed out. Check your internet connection.'}
    except ConnectionRefusedError:
        results['imap'] = {'status': 'error',
                           'message': f'Connection refused by {imap_host}:{imap_port}. Check server address and port.'}
    except OSError as e:
        results['imap'] = {'status': 'error',
                           'message': f'Network error connecting to IMAP: {e}'}
    except Exception as e:
        results['imap'] = {'status': 'error', 'message': f'IMAP error: {e}'}

    smtp_ok = results['smtp']['status'] == 'success'
    imap_ok = results['imap']['status'] == 'success'

    return {
        'ok': smtp_ok and imap_ok,
        'smtp_ok': smtp_ok,
        'imap_ok': imap_ok,
        'smtp': results['smtp'],
        'imap': results['imap'],
    }


# ── User DB helpers ───────────────────────────────────────────────

def _get_user(email: str) -> dict | None:
    db = get_db()
    row = db.execute('SELECT * FROM users WHERE email = ?', (email,)).fetchone()
    return dict(row) if row else None


def _upsert_user(email: str, encrypted_creds: str,
                 smtp_host: str, smtp_port: int,
                 imap_host: str, imap_port: int,
                 email_provider: str = 'gmail') -> None:
    """Insert user if not exists; update credentials and SMTP/IMAP config."""
    from backend.models import _now
    db = get_db()
    now = _now()
    db.execute("""
        INSERT INTO users (email, encrypted_creds, smtp_host, smtp_port,
                           imap_host, imap_port, email_provider,
                           last_login_at, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(email) DO UPDATE SET
            encrypted_creds = excluded.encrypted_creds,
            smtp_host       = excluded.smtp_host,
            smtp_port       = excluded.smtp_port,
            imap_host       = excluded.imap_host,
            imap_port       = excluded.imap_port,
            email_provider  = excluded.email_provider,
            last_login_at   = excluded.last_login_at,
            updated_at      = excluded.updated_at
    """, (email, encrypted_creds, smtp_host, smtp_port,
          imap_host, imap_port, email_provider, now, now, now))
    db.commit()


def _stamp_unclaimed(email: str) -> None:
    """
    Claim any rows created before this feature (user_email = '') by assigning
    them to the first user logging in. Runs only when unclaimed rows exist.
    """
    db = get_db()
    for table in ('batches', 'attachment_templates', 'custom_merge_fields', 'activity_log'):
        try:
            db.execute(
                f"UPDATE {table} SET user_email = ? WHERE user_email = '' OR user_email IS NULL",
                (email,)
            )
        except Exception:
            pass
    db.commit()


# ── Login / Logout ────────────────────────────────────────────────

def login(email: str, app_password: str,
          smtp_host: str = 'smtp.gmail.com',
          smtp_port: int = 587,
          imap_host: str = 'imap.gmail.com',
          imap_port: int = 993,
          email_provider: str = 'gmail') -> dict:
    """
    1. Verify SMTP + IMAP connection (raises ValueError on failure).
    2. Upsert the user row with fresh encrypted credentials.
    3. Stamp any unclaimed existing data rows with this user's email.
    4. Set Flask session.
    Returns the user dict on success.
    """
    result = verify_connection(email, app_password, smtp_host, smtp_port,
                               imap_host, imap_port)
    if not result['ok']:
        # Build a useful error message
        errors = []
        if not result['smtp_ok']:
            errors.append(result['smtp']['message'])
        if not result['imap_ok']:
            errors.append(result['imap']['message'])
        raise ValueError(' | '.join(errors))

    encrypted = _encrypt_creds(email, app_password)
    _upsert_user(email, encrypted, smtp_host, smtp_port, imap_host, imap_port, email_provider)
    _stamp_unclaimed(email)

    session['user_email'] = email
    session.permanent = True

    user = _get_user(email)
    logger.info(f"Login successful: {email}")
    return user


def quick_login(email: str) -> dict:
    """
    Log in using saved credentials.
    Looks up the user in DB, decrypts stored password, tests connection.
    Raises ValueError on failure.
    """
    user = _get_user(email)
    if not user:
        raise ValueError('No saved account found for this email.')

    creds = _decrypt_creds(user.get('encrypted_creds', ''))
    if not creds:
        raise ValueError('Saved credentials could not be decrypted. Please log in with your password.')

    password = creds.get('app_password', '')
    smtp_host = user.get('smtp_host', 'smtp.gmail.com')
    smtp_port = int(user.get('smtp_port', 587))
    imap_host = user.get('imap_host', 'imap.gmail.com')
    imap_port = int(user.get('imap_port', 993))

    result = verify_connection(email, password, smtp_host, smtp_port, imap_host, imap_port)
    if not result['ok']:
        errors = []
        if not result['smtp_ok']:
            errors.append(result['smtp']['message'])
        if not result['imap_ok']:
            errors.append(result['imap']['message'])
        raise ValueError(
            'Saved password no longer works. ' + ' | '.join(errors)
        )

    # Update last login timestamp
    from backend.models import _now
    db = get_db()
    db.execute('UPDATE users SET last_login_at = ? WHERE email = ?', (_now(), email))
    db.commit()

    session['user_email'] = email
    session.permanent = True

    user = _get_user(email)
    logger.info(f"Quick-login successful: {email}")
    return user


def logout() -> None:
    """Clear the Flask session."""
    session.clear()
    logger.info("User logged out.")


# ── get_current_user ──────────────────────────────────────────────

def get_current_user() -> dict | None:
    """Return the logged-in user dict (with decrypted email) or None."""
    email = session.get('user_email')
    if not email:
        return None
    return _get_user(email)


def build_user_context(user: dict) -> dict:
    """
    Return a safe, public dict from a user row (no password).
    """
    settings = {**DEFAULT_SETTINGS, **json.loads(user.get('settings_json') or '{}')}
    return {
        'email': user['email'],
        'smtp_host': user.get('smtp_host', 'smtp.gmail.com'),
        'smtp_port': user.get('smtp_port', 587),
        'imap_host': user.get('imap_host', 'imap.gmail.com'),
        'imap_port': user.get('imap_port', 993),
        'email_provider': user.get('email_provider', 'gmail'),
        'last_login_at': user.get('last_login_at'),
        'settings': settings,
        # Expose credential status
        'credentials_configured': bool(user.get('encrypted_creds')),
        'email_address': user['email'],
    }


# ── Route decorator ───────────────────────────────────────────────

def require_auth(f):
    """
    Flask route decorator: return 401 if no valid session.
    Sets g.current_user for use inside the route.
    """
    @wraps(f)
    def decorated(*args, **kwargs):
        user = get_current_user()
        if not user:
            return jsonify({'success': False, 'error': 'Authentication required.'}), 401
        g.current_user = user
        return f(*args, **kwargs)
    return decorated

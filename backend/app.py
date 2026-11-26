"""
Flask application factory for Confirmexa.
Creates the app, registers blueprints, and configures the database.
"""

import os
import logging
import secrets
from datetime import timedelta
from flask import Flask, send_from_directory, session
from flask_cors import CORS

from backend.config import Config
from backend.database import init_db, close_db

logger = logging.getLogger(__name__)


def create_app():
    """Create and configure the Flask application."""

    # Configure logging
    logging.basicConfig(
        level=logging.INFO,
        format='%(asctime)s [%(levelname)s] %(name)s: %(message)s',
        datefmt='%Y-%m-%d %H:%M:%S'
    )

    app = Flask(
        __name__,
        static_folder=str(Config.FRONTEND_DIR),
        static_url_path=''
    )

    # Secret key for Flask sessions (persistent cookie-based auth)
    _key_file = Config.DATA_DIR / '.flask_secret'
    if _key_file.exists():
        app.secret_key = _key_file.read_bytes()
    else:
        _key = secrets.token_bytes(32)
        Config.ensure_directories()
        _key_file.write_bytes(_key)
        app.secret_key = _key

    # Sessions last 7 days ("remember me" equivalent)
    app.permanent_session_lifetime = timedelta(days=7)

    # Enable CORS for local development
    CORS(app)

    # Ensure data directories exist
    Config.ensure_directories()

    # Initialize database
    with app.app_context():
        init_db()

    # Register teardown
    app.teardown_appcontext(close_db)

    # ── Register Blueprints ─────────────────────────────────
    from backend.routes.auth_routes import auth_bp
    from backend.routes.batch_routes import batch_bp
    from backend.routes.party_routes import party_bp
    from backend.routes.settings_routes import settings_bp
    from backend.routes.listener_routes import listener_bp
    from backend.routes.evidence_routes import evidence_bp
    from backend.routes.template_routes import template_bp
    from backend.routes.merge_field_routes import merge_field_bp

    app.register_blueprint(auth_bp, url_prefix='/api/auth')
    app.register_blueprint(batch_bp, url_prefix='/api/batches')
    app.register_blueprint(party_bp, url_prefix='/api/parties')
    app.register_blueprint(settings_bp, url_prefix='/api/settings')
    app.register_blueprint(listener_bp, url_prefix='/api/listener')
    app.register_blueprint(evidence_bp, url_prefix='/api/evidence')
    app.register_blueprint(template_bp, url_prefix='/api/templates')
    app.register_blueprint(merge_field_bp, url_prefix='/api/merge-fields')

    # Disable Flask's built-in static file cache (default is 12 hours)
    app.config['SEND_FILE_MAX_AGE_DEFAULT'] = 0

    @app.route('/')
    def serve_index():
        """Serve the main SPA index.html — always fresh."""
        response = send_from_directory(str(Config.FRONTEND_DIR), 'index.html')
        response.headers['Cache-Control'] = 'no-cache, no-store, must-revalidate'
        response.headers['Pragma'] = 'no-cache'
        response.headers['Expires'] = '0'
        return response

    @app.route('/<path:path>')
    def serve_static(path):
        """Serve static files (CSS, JS, images) — JS/CSS always fresh."""
        file_path = Config.FRONTEND_DIR / path
        if file_path.exists() and file_path.is_file():
            response = send_from_directory(str(Config.FRONTEND_DIR), path)
            # Never cache JS or CSS — version strings in filenames handle cache-busting
            if path.endswith(('.js', '.css', '.html')):
                response.headers['Cache-Control'] = 'no-cache, no-store, must-revalidate'
                response.headers['Pragma'] = 'no-cache'
                response.headers['Expires'] = '0'
            return response
        # For SPA routing, return index.html for non-file paths
        return send_from_directory(str(Config.FRONTEND_DIR), 'index.html')

    # ── Health Check ────────────────────────────────────────

    @app.route('/api/health')
    def health_check():
        """API health check endpoint."""
        return {
            'success': True,
            'data': {
                'status': 'running',
                'version': '1.0.0',
                'app': 'Confirmexa'
            }
        }

    # ── Dashboard Summary ───────────────────────────────────

    @app.route('/api/dashboard/summary')
    def dashboard_summary():
        """Get aggregated dashboard summary (scoped to current user)."""
        from backend.models import BatchModel, ActivityLogModel
        from backend.database import get_db
        from backend.services.auth import get_current_user
        try:
            current_user = get_current_user()
            user_email = current_user['email'] if current_user else None

            summary = BatchModel.get_summary(user_email=user_email)
            recent_activity = ActivityLogModel.get_recent(
                limit=10,
                category=None,
                user_email=user_email
            )
            batches = BatchModel.list_all(user_email=user_email)

            # ── Extra aggregates (new) ─────────────────────────
            db = get_db()

            # Count of active batches
            active_q = "SELECT COUNT(*) as c FROM batches WHERE status = 'active'"
            active_params = []
            if user_email:
                active_q += " AND (user_email = ? OR user_email = '' OR user_email IS NULL)"
                active_params.append(user_email)
            active_row = db.execute(active_q, active_params).fetchone()
            active_batches = active_row['c'] if active_row else 0

            # Replies received today (any inbound activity_log today)
            today_q = """
                SELECT COUNT(*) as c FROM activity_log
                WHERE action IN ('REPLY_RECEIVED', 'RECONCILIATION_REPLY_RECEIVED')
                  AND date(created_at) = date('now')
            """
            today_params = []
            if user_email:
                today_q += " AND (user_email = ? OR user_email = '' OR user_email IS NULL)"
                today_params.append(user_email)
            today_row = db.execute(today_q, today_params).fetchone()
            replied_today = today_row['c'] if today_row else 0

            # Dispute rate across all active/finalized batches
            total_confirmed = summary.get('total_confirmed') or 0
            total_disputed  = summary.get('total_disputed') or 0
            responded = total_confirmed + total_disputed
            dispute_rate = round((total_disputed / responded) * 100) if responded > 0 else 0

            summary['active_batches']  = active_batches
            summary['replied_today']   = replied_today
            summary['dispute_rate']    = dispute_rate

            return {
                'success': True,
                'data': {
                    'summary': summary,
                    'recent_activity': recent_activity,
                    'batches': batches
                }
            }
        except Exception as e:
            logger.error(f"Dashboard summary error: {e}")
            return {'success': False, 'error': str(e)}, 500

    logger.info("Confirmexa initialized successfully.")
    return app

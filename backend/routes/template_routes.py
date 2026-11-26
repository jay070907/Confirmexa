"""
Template management API routes.
CRUD operations for attachment templates (defaults + user-created).
Supports categories: 'initial' (confirmation) and 'reminder'.
"""

import json
import logging
from flask import Blueprint, request, jsonify

from backend.models import TemplateModel, ActivityLogModel

logger = logging.getLogger(__name__)

template_bp = Blueprint('templates', __name__)


def _success(data=None, status=200):
    return jsonify({'success': True, 'data': data}), status


def _error(message, status=400):
    return jsonify({'success': False, 'error': message}), status


# ── LIST ALL TEMPLATES ──────────────────────────────────────

@template_bp.route('', methods=['GET'])
def list_templates():
    """GET /api/templates?category=initial — List templates, optionally by category."""
    try:
        from backend.services.auth import get_current_user
        user = get_current_user()
        user_email = user['email'] if user else None

        category = request.args.get('category')  # 'initial', 'reminder', or None (all)
        templates = TemplateModel.list_all(category=category, user_email=user_email)
        return _success(templates)
    except Exception as e:
        logger.error(f"Error listing templates: {e}")
        return _error(str(e), 500)


# ── GET SINGLE TEMPLATE ────────────────────────────────────

@template_bp.route('/<template_id>', methods=['GET'])
def get_template(template_id):
    """GET /api/templates/:id — Get a single template."""
    try:
        tpl = TemplateModel.get(template_id)
        if not tpl:
            return _error('Template not found', 404)
        return _success(tpl)
    except Exception as e:
        logger.error(f"Error getting template: {e}")
        return _error(str(e), 500)


# ── CREATE TEMPLATE ─────────────────────────────────────────

@template_bp.route('', methods=['POST'])
def create_template():
    """POST /api/templates — Create a new user template."""
    try:
        data = request.get_json()
        if not data:
            return _error('Request body is required')

        name = data.get('name', '').strip()
        if not name:
            return _error('Template name is required')

        from backend.services.auth import get_current_user
        user = get_current_user()
        user_email = user['email'] if user else None

        category = data.get('category', 'initial')
        if category not in ('initial', 'reminder', 'auditor_only'):
            return _error('Category must be "initial", "reminder" or "auditor_only"')

        template_id = TemplateModel.create(
            name=name,
            user_email=user_email,
            category=category,
            description=data.get('description', ''),
            email_subject=data.get('email_subject', ''),
            email_body=data.get('email_body', ''),
            header_title=data.get('header_title', 'Balance Confirmation Request'),
            body_template=data.get('body_template', ''),
            include_pdf=data.get('include_pdf', 1),
        )

        tpl = TemplateModel.get(template_id)

        ActivityLogModel.log(
            action='TEMPLATE_CREATED',
            category='settings',
            details=json.dumps({'template_id': template_id, 'name': name, 'template_category': category}),
            actor='user'
        )

        return _success(tpl, 201)

    except Exception as e:
        logger.error(f"Error creating template: {e}")
        return _error(str(e), 500)


# ── UPDATE TEMPLATE ─────────────────────────────────────────

@template_bp.route('/<template_id>', methods=['PUT'])
def update_template(template_id):
    """PUT /api/templates/:id — Update a template."""
    try:
        data = request.get_json()
        if not data:
            return _error('Request body is required')

        tpl = TemplateModel.get(template_id)
        if not tpl:
            return _error('Template not found', 404)

        from backend.services.auth import get_current_user
        user = get_current_user()
        user_email = user['email'] if user else None

        allowed_keys = [
            'name', 'description',
            'email_subject', 'email_body',
            'header_title', 'body_template',
            'balance_section_title', 'response_section_title',
            'balance_table_columns', 'balance_table_rows',
            'response_instruction', 'confirm_text', 'disagree_text',
            'response_closing',
            'show_balance_section', 'show_response_section',
            'show_signature_section', 'signature_labels', 'footer_note',
            # Per-template PDF appearance
            'pdf_color', 'pdf_font_size', 'pdf_show_gstin', 'pdf_show_address',
            # PDF attachment filename
            'pdf_attachment_name',
            'include_pdf',
        ]
        update_data = {k: v for k, v in data.items() if k in allowed_keys}

        if update_data:
            template_id = TemplateModel.update(template_id, user_email=user_email, **update_data)

        updated = TemplateModel.get(template_id)

        ActivityLogModel.log(
            action='TEMPLATE_UPDATED',
            category='settings',
            details=json.dumps({
                'template_id': template_id,
                'fields': list(update_data.keys())
            }),
            actor='user'
        )

        return _success(updated)

    except Exception as e:
        logger.error(f"Error updating template: {e}")
        return _error(str(e), 500)


# ── RESET DEFAULT TEMPLATE ─────────────────────────────────

@template_bp.route('/<template_id>/reset', methods=['POST'])
def reset_template(template_id):
    """POST /api/templates/:id/reset — Reset a default template to original values."""
    try:
        TemplateModel.reset_default(template_id)
        updated = TemplateModel.get(template_id)

        ActivityLogModel.log(
            action='TEMPLATE_RESET',
            category='settings',
            details=json.dumps({'template_id': template_id}),
            actor='user'
        )

        return _success(updated)

    except ValueError as e:
        return _error(str(e))
    except Exception as e:
        logger.error(f"Error resetting template: {e}")
        return _error(str(e), 500)


# ── DELETE TEMPLATE ─────────────────────────────────────────

@template_bp.route('/<template_id>', methods=['DELETE'])
def delete_template(template_id):
    """DELETE /api/templates/:id — Delete a user-created template."""
    try:
        TemplateModel.delete(template_id)

        ActivityLogModel.log(
            action='TEMPLATE_DELETED',
            category='settings',
            details=json.dumps({'template_id': template_id}),
            actor='user'
        )

        return _success({'message': 'Template deleted'})

    except ValueError as e:
        return _error(str(e))
    except Exception as e:
        logger.error(f"Error deleting template: {e}")
        return _error(str(e), 500)

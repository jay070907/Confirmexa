"""
Merge Field management API routes.
Handles listing all fields (built-in + custom) and CRUD for user-defined custom merge fields.
"""

import logging
from flask import Blueprint, request, jsonify

from backend.database import get_db
from backend.services.email_templates import get_available_fields

logger = logging.getLogger(__name__)

merge_field_bp = Blueprint('merge_fields', __name__)


def _success(data=None, status=200):
    return jsonify({'success': True, 'data': data}), status


def _error(message, status=400):
    return jsonify({'success': False, 'error': message}), status


# ── LIST ALL FIELDS (built-in + custom) ────────────────────

@merge_field_bp.route('', methods=['GET'])
def list_merge_fields():
    """GET /api/merge-fields — List all built-in and custom merge fields."""
    try:
        built_in = get_available_fields()
        # Mark each as built-in
        for f in built_in:
            f['is_builtin'] = True

        from backend.services.auth import get_current_user
        user = get_current_user()
        user_email = user['email'] if user else None

        db = get_db()
        rows = db.execute(
            """SELECT * FROM custom_merge_fields 
               WHERE (user_email = ? OR user_email = '' OR user_email IS NULL) 
               ORDER BY created_at ASC""",
            (user_email,)
        ).fetchall()
        custom = []
        for row in rows:
            custom.append({
                'id':          row['id'],
                'field':       row['field_name'],
                'label':       row['label'],
                'description': row['description'],
                'example':     row['example'],
                'default_value': row['default_value'],
                'is_builtin':  False,
            })

        return _success({'builtin': built_in, 'custom': custom})
    except Exception as e:
        logger.error(f"Error listing merge fields: {e}")
        return _error(str(e), 500)


# ── CREATE CUSTOM MERGE FIELD ───────────────────────────────

@merge_field_bp.route('', methods=['POST'])
def create_merge_field():
    """POST /api/merge-fields — Create a new custom merge field."""
    try:
        data = request.get_json()
        if not data:
            return _error('Request body is required')

        field_name = (data.get('field') or '').strip().lower().replace(' ', '_')
        label      = (data.get('label') or '').strip()

        if not field_name:
            return _error('field name is required')
        if not label:
            return _error('label is required')

        # Validate: alphanumeric + underscore only
        import re
        if not re.match(r'^[a-z][a-z0-9_]*$', field_name):
            return _error('Field name must start with a letter and contain only lowercase letters, numbers, and underscores')

        # Check uniqueness across built-in fields
        builtin_names = {f['field'] for f in get_available_fields()}
        if field_name in builtin_names:
            return _error(f'"{field_name}" is a reserved built-in merge field name')

        from backend.services.auth import get_current_user
        user = get_current_user()
        user_email = user['email'] if user else None

        from backend.models import MergeFieldModel
        # Check uniqueness across custom fields for this user
        db = get_db()
        existing = db.execute(
            """SELECT 1 FROM custom_merge_fields 
               WHERE field_name = ? AND (user_email = ? OR user_email = '' OR user_email IS NULL)""", 
            (field_name, user_email)
        ).fetchone()
        if existing:
            return _error(f'A custom merge field named "{field_name}" already exists')

        MergeFieldModel.create(
            field_name=field_name,
            label=label,
            description=data.get('description', ''),
            example=data.get('example', ''),
            default_value=data.get('default_value', ''),
            user_email=user_email or ''
        )

        row = db.execute(
            """SELECT * FROM custom_merge_fields 
               WHERE field_name = ? AND (user_email = ? OR user_email = '' OR user_email IS NULL)""", 
            (field_name, user_email)
        ).fetchone()

        return _success({
            'id':            row['id'],
            'field':         row['field_name'],
            'label':         row['label'],
            'description':   row['description'],
            'example':       row['example'],
            'default_value': row['default_value'],
            'is_builtin':    False,
        }, 201)

    except Exception as e:
        logger.error(f"Error creating merge field: {e}")
        return _error(str(e), 500)


# ── UPDATE CUSTOM MERGE FIELD ───────────────────────────────

@merge_field_bp.route('/<int:field_id>', methods=['PUT'])
def update_merge_field(field_id):
    """PUT /api/merge-fields/:id — Update a custom merge field."""
    try:
        data = request.get_json()
        if not data:
            return _error('Request body is required')

        from backend.services.auth import get_current_user
        user = get_current_user()
        user_email = user['email'] if user else None

        db = get_db()
        row = db.execute(
            """SELECT * FROM custom_merge_fields 
               WHERE id = ? AND (user_email = ? OR user_email = '' OR user_email IS NULL)""", 
            (field_id, user_email)
        ).fetchone()
        if not row:
            return _error('Merge field not found', 404)

        label         = (data.get('label') or row['label']).strip()
        description   = data.get('description', row['description'])
        example       = data.get('example', row['example'])
        default_value = data.get('default_value', row['default_value'])

        db.execute(
            """UPDATE custom_merge_fields
               SET label=?, description=?, example=?, default_value=?, updated_at=datetime('now')
               WHERE id=? AND (user_email = ? OR user_email = '' OR user_email IS NULL)""",
            (label, description, example, default_value, field_id, user_email)
        )
        db.commit()

        updated = db.execute(
            """SELECT * FROM custom_merge_fields 
               WHERE id = ? AND (user_email = ? OR user_email = '' OR user_email IS NULL)""", 
            (field_id, user_email)
        ).fetchone()

        return _success({
            'id':            updated['id'],
            'field':         updated['field_name'],
            'label':         updated['label'],
            'description':   updated['description'],
            'example':       updated['example'],
            'default_value': updated['default_value'],
            'is_builtin':    False,
        })

    except Exception as e:
        logger.error(f"Error updating merge field: {e}")
        return _error(str(e), 500)


# ── DELETE CUSTOM MERGE FIELD ───────────────────────────────

@merge_field_bp.route('/<int:field_id>', methods=['DELETE'])
def delete_merge_field(field_id):
    """DELETE /api/merge-fields/:id — Delete a custom merge field."""
    try:
        from backend.services.auth import get_current_user
        user = get_current_user()
        user_email = user['email'] if user else None

        db = get_db()
        row = db.execute(
            """SELECT * FROM custom_merge_fields 
               WHERE id = ? AND (user_email = ? OR user_email = '' OR user_email IS NULL)""", 
            (field_id, user_email)
        ).fetchone()
        if not row:
            return _error('Merge field not found', 404)

        from backend.models import MergeFieldModel
        MergeFieldModel.delete(row['field_name'], user_email=user_email)
        return _success({'deleted': field_id})

    except Exception as e:
        logger.error(f"Error deleting merge field: {e}")
        return _error(str(e), 500)

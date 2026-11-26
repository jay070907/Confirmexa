"""
Excel Parser — Parse trial balance / party list .xlsx files.
Uses openpyxl to read, auto-detect headers, map columns, and validate rows.
"""

import os
import logging
from openpyxl import load_workbook

logger = logging.getLogger(__name__)

# Canonical column names (lowercase) → DB field mapping
COLUMN_MAP = {
    # Party Name variations
    'party name':       'party_name',
    'party_name':       'party_name',
    'name':             'party_name',
    'vendor name':      'party_name',
    'vendor':           'party_name',
    'customer name':    'party_name',
    'customer':         'party_name',
    'debtor name':      'party_name',
    'creditor name':    'party_name',
    'ledger name':      'party_name',
    'ledger':           'party_name',

    # Email variations
    'email':            'email',
    'email id':         'email',
    'email address':    'email',
    'e-mail':           'email',
    'mail':             'email',
    'contact email':    'email',

    # CC Email variations
    'cc':               'email_cc',
    'cc email':         'email_cc',
    'email cc':         'email_cc',

    # Balance Amount variations
    'balance':          'balance_amount',
    'balance amount':   'balance_amount',
    'amount':           'balance_amount',
    'closing balance':  'balance_amount',
    'outstanding':      'balance_amount',
    'outstanding amount': 'balance_amount',
    'net balance':      'balance_amount',
    'balance as per books': 'balance_amount',

    # Balance Type variations
    'type':             'balance_type',
    'balance type':     'balance_type',
    'dr/cr':            'balance_type',
    'dr / cr':          'balance_type',
    'debit/credit':     'balance_type',

    # Address variations
    'address':          'address',
    'postal address':   'address',
    'mailing address':  'address',
    'city':             'address',

    # New system overrides
    'confirmation date': 'confirmation_date',
    'conf date':         'confirmation_date',
    'notes':             'notes',
    'internal notes':    'notes',
    'remarks':           'notes',
}


def _normalize_header(header):
    """Normalize a header string for matching."""
    if header is None:
        return ''
    return str(header).strip().lower().replace('_', ' ')


def _detect_header_row(ws, max_scan=20):
    """
    Scan the first N rows to find the header row.
    The header row is the one with the most recognizable column names.
    """
    best_row = 1
    best_score = 0

    for row_idx in range(1, min(max_scan + 1, ws.max_row + 1)):
        score = 0
        for cell in ws[row_idx]:
            normalized = _normalize_header(cell.value)
            if normalized in COLUMN_MAP:
                score += 1
        if score > best_score:
            best_score = score
            best_row = row_idx

    logger.info(f"Detected header row: {best_row} (score: {best_score})")
    return best_row, best_score


def _map_columns(ws, header_row):
    """
    Map column indices to DB field names using the header row.
    Returns:
        col_map: {col_index: field_name} for known columns
        extra_map: {col_index: raw_header} for unknown columns (custom merge fields)
    """
    col_map = {}
    extra_map = {}

    for cell in ws[header_row]:
        if cell.value is None:
            continue
        normalized = _normalize_header(cell.value)
        if normalized in COLUMN_MAP:
            field = COLUMN_MAP[normalized]
            col_map[cell.column] = field
            logger.debug(f"Column {cell.column} '{cell.value}' -> {field}")
        else:
            # Preserve unknown columns — may match custom merge fields
            extra_map[cell.column] = normalized.replace(' ', '_')

    if extra_map:
        logger.info(f"Extra columns (potential custom merge fields): {list(extra_map.values())}")

    return col_map, extra_map


def _parse_balance(value):
    """Parse a balance value — supports strings with commas, signs, Dr/Cr suffix."""
    if value is None:
        return 0.0

    if isinstance(value, (int, float)):
        return float(value)

    text = str(value).strip()
    # Remove currency symbols and commas
    text = text.replace('₹', '').replace('$', '').replace(',', '').strip()

    # Handle parenthesized negatives: (1234) → -1234
    if text.startswith('(') and text.endswith(')'):
        text = '-' + text[1:-1]

    # Handle trailing Dr/Cr
    text_lower = text.lower()
    multiplier = 1.0
    for suffix in [' dr', ' cr', ' dr.', ' cr.']:
        if text_lower.endswith(suffix):
            text = text[:len(text) - len(suffix)].strip()
            break

    try:
        return float(text) * multiplier
    except ValueError:
        return 0.0


def _detect_balance_type(value, amount_value=None):
    """Detect balance type from explicit column or from amount sign."""
    if value is not None:
        text = str(value).strip().lower()
        if text in ('dr', 'dr.', 'debit', 'd'):
            return 'Dr'
        if text in ('cr', 'cr.', 'credit', 'c'):
            return 'Cr'

    # Check if amount string had Dr/Cr suffix
    if amount_value is not None:
        text = str(amount_value).strip().lower()
        if text.endswith((' cr', ' cr.')):
            return 'Cr'
        if text.endswith((' dr', ' dr.')):
            return 'Dr'

    return 'Dr'  # Default


def _validate_row(party_dict, row_num):
    """
    Validate a parsed row. Returns (is_valid, errors).
    """
    errors = []

    # Party name is required
    name = party_dict.get('party_name', '').strip()
    if not name:
        errors.append(f"Row {row_num}: Party name is empty")
        return False, errors

    # Email format check (basic)
    email = party_dict.get('email', '').strip()
    if email and '@' not in email:
        errors.append(f"Row {row_num}: Invalid email '{email}'")

    # Balance should be numeric
    try:
        float(party_dict.get('balance_amount', 0))
    except (ValueError, TypeError):
        errors.append(f"Row {row_num}: Invalid balance amount")

    return len(errors) == 0, errors


def parse_trial_balance(file_path, expected_headers=None, duplicate_checker=None):
    """
    Parse a trial balance Excel file and return structured data.

    Args:
        file_path: Path to the .xlsx file.
        expected_headers: Optional list of labels expected in the header row.
                         If provided, validation will be stricter.
        duplicate_checker: Optional function (party_dict) -> bool that returns True if
                           the party already exists in the database.

    Returns:
        dict with:
            - parties: List of party dicts ready for bulk_create
            - total_rows: Total data rows found
            - valid_count: Number of valid rows (excluding duplicates and errors)
            - error_count: Number of invalid rows
            - duplicate_count: Number of rows that already exist in the DB
            - errors: List of validation error strings
            - columns_detected: List of mapped column names
            - header_row: Detected header row number
            - column_mismatches: List of missing or unexpected columns
    """
    if not os.path.exists(file_path):
        raise FileNotFoundError(f"File not found: {file_path}")

    wb = load_workbook(file_path, read_only=True, data_only=True)
    ws = wb.active

    if ws.max_row is None or ws.max_row < 2:
        wb.close()
        raise ValueError("The file appears to be empty or has no data rows.")

    # Step 1: Detect header row
    header_row, score = _detect_header_row(ws)
    if score == 0:
        wb.close()
        raise ValueError(
            "Could not detect column headers. "
            "Please ensure the file has headers like: Party Name, Email, Balance, GSTIN"
        )

    # Step 2: Map columns
    col_map, extra_map = _map_columns(ws, header_row)

    # Strict validation if expected_headers is provided
    column_mismatches = []
    if expected_headers:
        actual_headers = [_normalize_header(cell.value) for cell in ws[header_row] if cell.value is not None]
        expected_normalized = [_normalize_header(h) for h in expected_headers]

        missing = [h for h in expected_headers if _normalize_header(h) not in actual_headers]
        if missing:
            column_mismatches.append(f"Missing required columns: {', '.join(missing)}")

        # Optional: warn about extra columns
        # extras = [h for h in actual_headers if h not in expected_normalized and h not in COLUMN_MAP]
        # if extras:
        #     column_mismatches.append(f"Unexpected columns found: {', '.join(extras)}")

    if 'party_name' not in col_map.values():
        wb.close()
        raise ValueError(
            "Could not find a 'Party Name' column. "
            "Please ensure the file has a column named 'Party Name', 'Name', 'Vendor Name', etc."
        )

    columns_detected = list(set(col_map.values()))

    # Step 3: Parse data rows
    parties = []
    all_errors = []
    total_rows = 0
    duplicate_count = 0

    # If we have column mismatches, we'll still try to parse what we can, but report the errors
    if column_mismatches:
        all_errors.extend(column_mismatches)

    for row_idx in range(header_row + 1, ws.max_row + 1):
        # Read the row into a dict using the known column map
        row_data = {}
        raw_values = {}

        for col_idx, field_name in col_map.items():
            cell = ws.cell(row=row_idx, column=col_idx)
            raw_values[field_name] = cell.value
            row_data[field_name] = cell.value

        # Also capture extra (custom merge field) columns
        extra_data = {}
        for col_idx, col_key in extra_map.items():
            cell = ws.cell(row=row_idx, column=col_idx)
            if cell.value is not None and str(cell.value).strip():
                extra_data[col_key] = str(cell.value).strip()

        # Skip completely empty rows
        if all(v is None or str(v).strip() == '' for v in row_data.values()):
            continue

        total_rows += 1

        # Process specific fields
        party = {
            'party_name': str(row_data.get('party_name', '')).strip(),
            'email': str(row_data.get('email', '')).strip() if row_data.get('email') else '',
            'email_cc': str(row_data.get('email_cc', '')).strip() if row_data.get('email_cc') else '',
            'balance_amount': _parse_balance(row_data.get('balance_amount')),
            'balance_type': _detect_balance_type(
                row_data.get('balance_type'),
                raw_values.get('balance_amount')
            ),
            'address': str(row_data.get('address', '')).strip() if row_data.get('address') else '',
            'notes': str(row_data.get('notes', '')).strip() if row_data.get('notes') else '',
            'extra_fields': extra_data,
        }

        # Override confirmation_date if provided in a dedicated column
        if row_data.get('confirmation_date'):
            party['extra_fields']['confirmation_date'] = str(row_data['confirmation_date']).strip()

        # Validate format
        is_valid, errors = _validate_row(party, row_idx)
        if not is_valid:
            all_errors.extend(errors)
            continue

        # Check for duplicates if valid
        if duplicate_checker and duplicate_checker(party):
            duplicate_count += 1
            # We skip duplicates from the 'parties' list so they aren't imported again
            continue

        parties.append(party)

    wb.close()

    result = {
        'parties': parties,
        'total_rows': total_rows,
        'valid_count': len(parties),
        'error_count': total_rows - len(parties) - duplicate_count,
        'duplicate_count': duplicate_count,
        'errors': all_errors,
        'columns_detected': columns_detected,
        'header_row': header_row,
        'column_mismatches': column_mismatches,
    }

    logger.info(
        f"Parsed Excel: {total_rows} rows, {len(parties)} valid, "
        f"{duplicate_count} duplicates, {result['error_count']} errors"
    )

    return result

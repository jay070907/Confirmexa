from io import BytesIO
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from pathlib import Path

from backend.config import Config


def get_template_headers(custom_fields=None, include_confirmation_date=True):
    """Returns the list of labels used for headers in the template."""
    headers = [
        'Party Name',
        'Email',
        'CC Email',
        'Balance Amount',
        'Balance Type',
        'Address',
    ]

    if custom_fields:
        for cf in custom_fields:
            if isinstance(cf, dict):
                label = cf.get('label') or cf.get('field_name') or 'Unknown'
            else:
                label = str(cf) if cf is not None else 'Unknown'
            headers.append(label)
    return headers


def create_template(custom_fields=None, include_confirmation_date=True):
    """
    Create the Data Import Excel template.

    Args:
        custom_fields: List of dicts with 'field_name' and 'label'
        include_confirmation_date: Kept for backward compatibility (unused)
    """
    wb = Workbook()
    ws = wb.active
    if ws is not None:
        ws.title = "Data_Import"

    # ── Headers ─────────────────────────────────
    header_labels = get_template_headers(custom_fields, include_confirmation_date)
    
    # Map labels to widths
    widths = {
        'Party Name': 35,
        'Email': 30,
        'CC Email': 25,
        'Balance Amount': 18,
        'Balance Type': 14,
        'Address': 40,
    }
    
    headers = [(h, widths.get(h, 25)) for h in header_labels]

    # Header styling
    header_font = Font(name='Calibri', bold=True, size=11, color='FFFFFF')
    header_fill = PatternFill(start_color='4338CA', end_color='4338CA', fill_type='solid')
    header_align = Alignment(horizontal='center', vertical='center', wrap_text=True)
    thin_border = Border(
        left=Side(style='thin', color='D0D0D0'),
        right=Side(style='thin', color='D0D0D0'),
        top=Side(style='thin', color='D0D0D0'),
        bottom=Side(style='thin', color='D0D0D0'),
    )

    for col_idx, (header_name, width) in enumerate(headers, 1):
        if ws is not None:
            cell = ws.cell(row=1, column=col_idx, value=header_name)
            if cell is not None:
                cell.font = header_font
                cell.fill = header_fill
                cell.alignment = header_align
                cell.border = thin_border
            if ws.column_dimensions is not None:
                ws.column_dimensions[cell.column_letter].width = width

    # ── Sample Data ─────────────────────────────
    sample_data = [
        ('ABC Corporation Pvt Ltd', 'accounts@abccorp.com', '', 1250000, 'Dr', 'Mumbai, Maharashtra'),
        ('XYZ Traders', 'finance@xyztraders.in', 'manager@xyztraders.in', 875000, 'Cr', 'Bangalore, Karnataka'),
    ]

    data_font = Font(name='Calibri', size=11, color='555555')
    data_align = Alignment(vertical='center')
    alt_fill = PatternFill(start_color='F8FAFC', end_color='F8FAFC', fill_type='solid')

    for row_idx, row_data in enumerate(sample_data, 2):
        for col_idx, value in enumerate(row_data, 1):
            if ws is not None:
                cell = ws.cell(row=row_idx, column=col_idx, value=value)
                if cell is not None:
                    cell.font = data_font
                    cell.alignment = data_align
                    cell.border = thin_border
                    if row_idx % 2 == 0:
                        cell.fill = alt_fill

    # ── Instructions Sheet ──────────────────────
    ws2 = wb.create_sheet("Instructions")
    ws2.column_dimensions['A'].width = 80

    instructions = [
        "CONFIRMEXA — Data Import Instructions",
        "",
        "1. Use the 'Data_Import' sheet to enter your party data.",
        "2. The 'Party Name' column is REQUIRED. All other columns are optional.",
        "3. Column headers are flexible — the parser recognizes many variations:",
        "   • Party Name: 'Name', 'Vendor Name', 'Customer Name', 'Ledger Name'",
        "   • Email: 'Email', 'Email ID', 'Email Address', 'Contact Email'",
        "   • Balance: 'Balance', 'Amount', 'Closing Balance', 'Outstanding'",
        "",
        "4. Balance amounts can include commas (1,25,000) or currency symbols (₹).",
        "5. Balance Type can be 'Dr', 'Cr', 'Debit', or 'Credit'.",
        "6. Headers can be on any row — the parser auto-detects them.",
        "7. Custom Columns: Any column you add here will be stored and can be used in your email templates.",
        "   For example, you can add a column named 'Reference No' and use {{reference_no}} in your email.",
        "8. Empty rows are automatically skipped.",
        "",
        "9. Delete the sample data before uploading your actual data.",
    ]

    inst_font = Font(name='Calibri', size=11)
    title_font = Font(name='Calibri', size=13, bold=True, color='4338CA')

    for idx, line in enumerate(instructions, 1):
        cell = ws2.cell(row=idx, column=1, value=line)
        cell.font = title_font if idx == 1 else inst_font

    # ── Return as BytesIO ───────────────────────
    output = BytesIO()
    wb.save(output)
    output.seek(0)
    return output


if __name__ == '__main__':
    # Local test saves to file
    Config.ensure_directories()
    out = create_template()
    with open(Config.TEMPLATES_DIR / 'data_import_template.xlsx', 'wb') as f:
        f.write(out.read())
    print(f"Template created in {Config.TEMPLATES_DIR}")

"""
PDF Generator — Premium balance confirmation letters using ReportLab.

Layout:
  1.  Full-width brand-color header banner  (title + date)
  2.  Darker sub-bar                        (org name + FY)
  3.  Addressee card                        (left accent + light bg)
  4.  Body text                             (template-driven)
  5.  "Kindly confirm..." closing sentence
  6.  Balance details table                 (coloured header, branded amount)
  7.  Dashed separator
  8.  Confirmation card  [KeepTogether]     (coloured title bar + light body)
       - Addressed to firm
       - Response instruction
       - Checkboxes + difference lines
       - Signature block
  9.  Footer rule + note
"""

import logging
from datetime import datetime
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.enums import TA_LEFT, TA_CENTER, TA_RIGHT, TA_JUSTIFY
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle,
    HRFlowable, KeepTogether,
)

from backend.config import Config

logger = logging.getLogger(__name__)
DEFAULT_PRIMARY = '#1e2c4d'


# ── colour helpers ───────────────────────────────────────────────────────────

def _hex(h):
    try:    return colors.HexColor(h)
    except: return colors.HexColor(DEFAULT_PRIMARY)


def _tint(h, f=0.91):
    try:
        c = colors.HexColor(h)
        return colors.Color(min(c.red   + (1 - c.red)   * f, 1),
                            min(c.green + (1 - c.green) * f, 1),
                            min(c.blue  + (1 - c.blue)  * f, 1))
    except:
        return colors.HexColor('#E0E7FF')


def _darken(h, f=0.70):
    try:
        c = colors.HexColor(h)
        return colors.Color(c.red * f, c.green * f, c.blue * f)
    except:
        return colors.HexColor('#1E1B4B')


# ── font scale ───────────────────────────────────────────────────────────────

_SCALES = {
    'small':  dict(body=9,  title=15, sub=7,  label=8,  val=11, sec=9),
    'medium': dict(body=10, title=17, sub=8,  label=9,  val=12, sec=10),
    'large':  dict(body=11, title=19, sub=9,  label=10, val=13, sec=11),
}


def _fs(k):
    return _SCALES.get(k, _SCALES['medium'])


# ── date / currency ──────────────────────────────────────────────────────────

def _fmt_date(d):
    if not d:
        return datetime.now().strftime('%d-%b-%Y')
    try:
        return datetime.strptime(str(d)[:10], '%Y-%m-%d').strftime('%d-%b-%Y')
    except:
        return str(d)


def _fmt_amt(v):
    try:
        v = float(v)
        return f'({abs(v):,.2f})' if v < 0 else f'{v:,.2f}'
    except:
        return '0.00'


# ── merge ────────────────────────────────────────────────────────────────────

def _merge(text, ctx):
    for k, v in ctx.items():
        text = text.replace('{{' + k + '}}', str(v) if v else '')
    return text


def _merge_html(text, ctx):
    return _merge(text, ctx).replace('\\n', '<br/>').replace('\n', '<br/>')


# ── style factory ────────────────────────────────────────────────────────────

def _build_styles(primary_hex, size_key):
    P   = _hex(primary_hex)
    PD  = _darken(primary_hex, 0.72)
    PLT = _tint(primary_hex, 0.91)
    W   = colors.white
    DK  = colors.HexColor('#1E293B')
    GY  = colors.HexColor('#64748B')
    BDR = colors.HexColor('#CBD5E1')

    fs  = _fs(size_key)
    ss  = getSampleStyleSheet()

    def a(name, **kw):
        ss.add(ParagraphStyle(name, parent=ss['Normal'], **kw))

    a('HdrTitle',  fontName='Helvetica-Bold', fontSize=fs['title'],     textColor=W,  spaceBefore=0, spaceAfter=0)
    a('HdrDate',   fontName='Helvetica',      fontSize=fs['label'],     textColor=W,  spaceBefore=0, spaceAfter=0, alignment=TA_RIGHT)
    a('HdrSub',    fontName='Helvetica',      fontSize=fs['sub'],       textColor=colors.HexColor('#C7D2FE'), spaceBefore=0, spaceAfter=0)
    a('HdrSubR',   fontName='Helvetica',      fontSize=fs['sub'],       textColor=colors.HexColor('#C7D2FE'), spaceBefore=0, spaceAfter=0, alignment=TA_RIGHT)
    a('Body',      fontName='Helvetica',      fontSize=fs['body'],      textColor=DK, leading=fs['body']+5, alignment=TA_JUSTIFY, spaceBefore=2*mm, spaceAfter=2*mm)
    a('BL',        fontName='Helvetica',      fontSize=fs['body'],      textColor=DK, leading=fs['body']+4, spaceBefore=1*mm, spaceAfter=1*mm)
    a('SGrey',     fontName='Helvetica',      fontSize=fs['sub'],       textColor=GY)
    a('SDark',     fontName='Helvetica',      fontSize=fs['sub'],       textColor=DK)
    a('SecHdr',    fontName='Helvetica-Bold', fontSize=fs['sec'],       textColor=P,  spaceBefore=0, spaceAfter=0)
    a('ConfHdr',   fontName='Helvetica-Bold', fontSize=fs['sec'] + 1,   textColor=W,  alignment=TA_CENTER, spaceBefore=0, spaceAfter=0)
    a('ChkTxt',    fontName='Helvetica',      fontSize=fs['body'],      textColor=DK, leading=fs['body']+4)
    a('SigLbl',    fontName='Helvetica-Bold', fontSize=fs['label'],     textColor=GY)
    a('Footer',    fontName='Helvetica',      fontSize=fs['sub'],       textColor=GY, alignment=TA_CENTER)

    return ss, fs, P, PD, PLT, W, DK, GY, BDR


# ── cell helpers ─────────────────────────────────────────────────────────────

def _th(text, ss, fs):
    return Paragraph(f'<b>{text}</b>',
        ParagraphStyle('_th', parent=ss['Normal'], fontName='Helvetica-Bold',
                       fontSize=fs['label'], textColor=colors.white,
                       spaceBefore=0, spaceAfter=0))


def _td_amt(text, ss, fs, primary):
    return Paragraph(text,
        ParagraphStyle('_tdamt', parent=ss['Normal'], fontName='Helvetica-Bold',
                       fontSize=fs['val'], textColor=primary,
                       alignment=TA_RIGHT, spaceBefore=0, spaceAfter=0))


def _td_ctr(text, ss, fs):
    return Paragraph(text,
        ParagraphStyle('_tdctr', parent=ss['Normal'], fontName='Helvetica',
                       fontSize=fs['body'], textColor=colors.HexColor('#1E293B'),
                       alignment=TA_CENTER, spaceBefore=0, spaceAfter=0))


# ── main generator ───────────────────────────────────────────────────────────

def generate_confirmation_pdf(party_data, batch_data, settings, output_dir=None):
    """Generate a single premium confirmation PDF for a party."""

    primary_hex  = settings.get('pdf_primary_color') or settings.get('pdf_color') or DEFAULT_PRIMARY
    size_key     = settings.get('pdf_font_size') or 'medium'
    show_addr_fl = settings.get('pdf_show_address', True) not in (False, 0)

    ss, fs, P, PD, PLT, W, DK, GY, BDR = _build_styles(primary_hex, size_key)
    DGREY = colors.HexColor('#94A3B8')

    # output path
    if output_dir is None:
        output_dir = Config.TEMPLATES_DIR / 'generated'
    output_dir = Path(output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)

    # ── resolve PDF filename ─────────────────────────────────────────────────
    # Build a lightweight context for filename resolution (same keys as full ctx later)
    _fname_ctx = {
        'party_name':    party_data.get('party_name', ''),
        'client_name':   batch_data.get('client_name', '') or 'client',
        'batch_id':      batch_data.get('batch_id', 'BATCH'),
        'financial_year': batch_data.get('financial_year', ''),
        'confirmation_date': _fmt_date(batch_data.get('confirmation_date')),
        'balance_date':  _fmt_date(batch_data.get('confirmation_date')),
        'balance_amount': _fmt_amt(party_data.get('balance_amount', 0)),
        'balance_type':  party_data.get('balance_type', 'Dr'),
        # Added organization fields
        'organization_name': settings.get('organization_name', '') or settings.get('firm_name', ''),
        'contact_person':    settings.get('contact_person', ''),
        'sender_email':      settings.get('gmail_address', '') or settings.get('email_address', ''),
    }

    fname_pattern = (settings.get('pdf_attachment_name') or '').strip()
    if fname_pattern:
        # Resolve merge fields in the pattern
        for k, v in _fname_ctx.items():
            fname_pattern = fname_pattern.replace('{{' + k + '}}', str(v) if v else '')
        # Sanitise: keep alphanumeric, spaces, dash, underscore, dot
        safe_name = ''.join(c for c in fname_pattern if c.isalnum() or c in ' _-.')
        safe_name = safe_name.strip().rstrip('.')[:120]  # cap length, no trailing dot
        if not safe_name:
            safe_name = f'{_fname_ctx["batch_id"]}_{_fname_ctx["party_name"]}_Confirmation'
        # Ensure .pdf extension
        if not safe_name.lower().endswith('.pdf'):
            safe_name += '.pdf'
    else:
        # Legacy fallback: original naming scheme
        safe_party = ''.join(c for c in party_data['party_name'] if c.isalnum() or c in ' _-').strip()[:60]
        safe_name = f'{batch_data.get("batch_id", "BATCH")}_{safe_party}_Confirmation.pdf'

    fpath = output_dir / safe_name

    doc = SimpleDocTemplate(str(fpath), pagesize=A4,
                            leftMargin=18*mm, rightMargin=18*mm,
                            topMargin=12*mm,  bottomMargin=18*mm)

    # ── derived values ───────────────────────────────────────────────────────
    org      = settings.get('organization_name') or settings.get('firm_name') or 'Organization'
    contact  = settings.get('contact_person')    or settings.get('auditor_name') or ''
    desig    = settings.get('designation')       or ''
    org_addr = settings.get('organization_address') or ''
    frn      = settings.get('frn')               or ''
    mno      = settings.get('membership_no')     or ''
    s_email  = settings.get('gmail_address')     or ''

    client  = batch_data.get('client_name')    or 'our client'
    fy      = batch_data.get('financial_year') or ''
    cdate   = _fmt_date(batch_data.get('confirmation_date'))

    pname   = party_data.get('party_name')     or ''
    paddr   = party_data.get('address')        or ''
    bamt    = _fmt_amt(party_data.get('balance_amount', 0))
    # Fetch balance type from the individual party record (set via dropdown or bulk import)
    btype = party_data.get('balance_type') or 'Dr'
    
    bfull = 'Debit' if btype == 'Dr' else 'Credit'

    ctx = {
        'party_name':        pname,
        'party_address':     paddr,
        'client_name':       client,
        'financial_year':    fy,
        'confirmation_date': cdate,
        'balance_date':      cdate,
        'balance_amount':    f'Rs. {bamt}',
        'balance_type':      btype,
        'balance_type_full': bfull,
        'gstin':             party_data.get('gstin') or '',
        'pan':               party_data.get('pan')   or '',
        'organization_name': org,
        'firm_name':         org,
        'audit_firm_name':   org,
        'contact_person':    contact,
        'auditor_name':      contact,
        'auditor_email':     s_email,
        'auditor_address':   org_addr,
        'designation':       desig,
        'batch_id':          _fname_ctx['batch_id'],
        'current_date':      datetime.now().strftime('%d-%b-%Y'),
    }

    PW = 174 * mm   # usable page width
    el = []

    # ════════════════════════════════════════════════════════════════════════
    # 1.  HEADER BANNER
    # ════════════════════════════════════════════════════════════════════════
    hdr_title = (settings.get('pdf_header_title') or 'BALANCE CONFIRMATION').upper()

    banner = Table(
        [[Paragraph(f'<b>{hdr_title}</b>', ss['HdrTitle']),
          Paragraph(f'<b>Date:</b><br/>{cdate}', ss['HdrDate'])]],
        colWidths=[126 * mm, 48 * mm]
    )
    banner.setStyle(TableStyle([
        ('BACKGROUND',    (0, 0), (-1, -1), P),
        ('VALIGN',        (0, 0), (-1, -1), 'MIDDLE'),
        ('TOPPADDING',    (0, 0), (-1, -1), 14),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 14),
        ('LEFTPADDING',   (0, 0), (0,  0),  16),
        ('RIGHTPADDING',  (0, 0), (-1, -1), 12),
        ('ALIGN',         (1, 0), (1,  0),  'RIGHT'),
    ]))
    el.append(banner)

    # Sub-bar: org name + FY
    cred = ' | '.join(x for x in [frn and f'FRN: {frn}', mno and f'M.No: {mno}'] if x)
    sub_left  = org + (f'  ·  {cred}' if cred else '')
    sub_right = f'FY: {fy}' if fy else ''
    subbar = Table(
        [[Paragraph(sub_left, ss['HdrSub']),
          Paragraph(sub_right, ss['HdrSubR'])]],
        colWidths=[126 * mm, 48 * mm]
    )
    subbar.setStyle(TableStyle([
        ('BACKGROUND',    (0, 0), (-1, -1), PD),
        ('TOPPADDING',    (0, 0), (-1, -1), 5),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 5),
        ('LEFTPADDING',   (0, 0), (0,  0),  16),
        ('RIGHTPADDING',  (0, 0), (-1, -1), 12),
        ('ALIGN',         (1, 0), (1,  0),  'RIGHT'),
    ]))
    el.append(subbar)
    el.append(Spacer(1, 6 * mm))

    # ════════════════════════════════════════════════════════════════════════
    # 2.  ADDRESSEE CARD  (left accent + light bg)
    # ════════════════════════════════════════════════════════════════════════
    addr_lines = ['<b>To,</b>', f'<b>{pname}</b>']
    if show_addr_fl and paddr:
        for ln in paddr.replace('\\n', '\n').split('\n'):
            if ln.strip():
                addr_lines.append(f'<font color="#64748B">{ln.strip()}</font>')

    addr_card = Table(
        [['', Paragraph('<br/>'.join(addr_lines), ss['BL'])]],
        colWidths=[4 * mm, PW - 4 * mm]
    )
    addr_card.setStyle(TableStyle([
        ('BACKGROUND',    (0, 0), (0, -1),  P),
        ('BACKGROUND',    (1, 0), (1, -1),  PLT),
        ('BOX',           (0, 0), (-1, -1), 0.75, P),
        ('TOPPADDING',    (0, 0), (-1, -1), 10),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 10),
        ('LEFTPADDING',   (0, 0), (0, -1),  0),
        ('LEFTPADDING',   (1, 0), (1, -1),  12),
        ('RIGHTPADDING',  (0, 0), (-1, -1), 10),
    ]))
    el.append(addr_card)
    el.append(Spacer(1, 6 * mm))

    # ════════════════════════════════════════════════════════════════════════
    # 3.  BODY TEXT  (template-driven)
    # ════════════════════════════════════════════════════════════════════════
    cbody = (settings.get('pdf_body_template') or '').strip()
    if cbody:
        body_html = _merge_html(cbody, ctx)
    else:
        body_html = (
            f'Dear Sir/Madam,<br/><br/>'
            f'We are conducting an audit of the financial statements of <b>{client}</b> '
            f'for the financial year ended <b>{fy}</b>. As part of our audit procedures, '
            f'we seek your independent confirmation of the balance outstanding in your '
            f'account as at <b>{cdate}</b>.<br/><br/>'
            f'As per the books of account of <b>{client}</b>, the position of your account '
            f'as at the above date is as follows:'
        )
    el.append(Paragraph(body_html, ss['Body']))
    el.append(Spacer(1, 3 * mm))

    # ════════════════════════════════════════════════════════════════════════
    # 4.  BALANCE TABLE  (fully customisable)
    # ════════════════════════════════════════════════════════════════════════
    if settings.get('show_balance_section', True) not in (False, 0):
        btitle_raw = settings.get('balance_section_title') or f'Balance as per Books of {client}'
        btitle = _merge(btitle_raw, ctx).upper()

        # Section label
        sec_lbl = Table(
            [['', Paragraph(f'<b>{btitle}</b>', ss['SecHdr'])]],
            colWidths=[4 * mm, PW - 4 * mm]
        )
        sec_lbl.setStyle(TableStyle([
            ('BACKGROUND',    (0, 0), (0, -1), P),
            ('TOPPADDING',    (0, 0), (-1, -1), 3),
            ('BOTTOMPADDING', (0, 0), (-1, -1), 3),
            ('LEFTPADDING',   (0, 0), (0,  -1), 0),
            ('LEFTPADDING',   (1, 0), (1,  -1), 10),
        ]))
        el.append(sec_lbl)
        el.append(Spacer(1, 2 * mm))

        # ── Determine columns ──────────────────────────────────────────────
        cols_raw = (settings.get('balance_table_columns') or '').strip()
        rows_raw = (settings.get('balance_table_rows')    or '').strip()

        if cols_raw:
            # User-defined columns (pipe-separated header names)
            col_headers = [c.strip() for c in cols_raw.split('|') if c.strip()]
        else:
            # Default 3 columns
            col_headers = ['Particulars', 'Amount (\u20b9)', 'Type of Balance (Dr/Cr)']

        n_cols = len(col_headers)

        # ── Determine data rows ────────────────────────────────────────────
        if rows_raw:
            # User-defined rows — one row per line, cells pipe-separated, merge-field aware
            data_rows = []
            for line in rows_raw.split('\n'):
                if not line.strip():
                    continue
                cells = [_merge(c.strip(), ctx) for c in line.split('|')]
                # Pad or trim to match n_cols
                while len(cells) < n_cols:
                    cells.append('')
                data_rows.append(cells[:n_cols])
        else:
            # Default single row from party data
            default_cells = []
            for i, hdr in enumerate(col_headers):
                hdr_lower = hdr.lower()
                if i == 0 or 'particular' in hdr_lower or 'name' in hdr_lower:
                    default_cells.append(pname)
                elif 'type' in hdr_lower or 'dr' in hdr_lower or 'cr' in hdr_lower:
                    default_cells.append(f'{btype} ({bfull})')
                elif 'amount' in hdr_lower or '\u20b9' in hdr_lower or 'balance' in hdr_lower:
                    default_cells.append(f'\u20b9 {bamt}')
                else:
                    default_cells.append('')
            data_rows = [default_cells]

        # ── Build table ────────────────────────────────────────────────────
        # Distribute column widths evenly (can be improved per-column later)
        col_width = PW / n_cols

        # Header row paragraphs
        hdr_row = [_th(h, ss, fs) for h in col_headers]

        # Data row paragraphs — detect amount/type columns by header hint for styling
        def _cell_para(text, col_idx):
            hdr_lower = col_headers[col_idx].lower()
            if 'amount' in hdr_lower or '\u20b9' in hdr_lower:
                return _td_amt(text, ss, fs, P)
            elif 'type' in hdr_lower or 'dr' in hdr_lower or 'cr' in hdr_lower:
                return _td_ctr(text, ss, fs)
            return Paragraph(text, ss['BL'])

        bal_data = [hdr_row]
        for dr in data_rows:
            bal_data.append([_cell_para(cell, ci) for ci, cell in enumerate(dr)])

        btable = Table(bal_data, colWidths=[col_width] * n_cols)
        n_data = len(bal_data) - 1  # number of data rows

        ts = [
            ('BACKGROUND',    (0, 0), (-1, 0),        P),
            ('LINEBELOW',     (0, 0), (-1, 0),         1.5, PD),
            ('BOX',           (0, 0), (-1, -1),        1.5, P),
            ('INNERGRID',     (0, 0), (-1, -1),        0.5, BDR),
            ('TOPPADDING',    (0, 0), (-1, -1),        9),
            ('BOTTOMPADDING', (0, 0), (-1, -1),        9),
            ('LEFTPADDING',   (0, 0), (-1, -1),        11),
            ('RIGHTPADDING',  (0, 0), (-1, -1),        11),
            ('VALIGN',        (0, 0), (-1, -1),        'MIDDLE'),
        ]
        # Alternate row shading for multi-row tables
        for ri in range(1, len(bal_data)):
            bg = PLT if ri % 2 == 1 else colors.white
            ts.append(('BACKGROUND', (0, ri), (-1, ri), bg))
        btable.setStyle(TableStyle(ts))
        el.append(btable)
        el.append(Spacer(1, 5 * mm))

        # Closing sentence (CTA)
        closing_txt = settings.get('response_closing') or 'Kindly confirm the above balance by completing the confirmation below and returning this document duly signed to us.'
        el.append(Paragraph(_merge_html(closing_txt, ctx), ss['Body']))
        el.append(Spacer(1, 5 * mm))


    # ════════════════════════════════════════════════════════════════════════
    # 5.  DASHED SEPARATOR
    # ════════════════════════════════════════════════════════════════════════
    el.append(HRFlowable(width='100%', thickness=1, color=DGREY,
                         dash=(4, 5), spaceBefore=2 * mm, spaceAfter=6 * mm))

    # ════════════════════════════════════════════════════════════════════════
    # 6.  CONFIRMATION CARD  — kept together on one page
    # ════════════════════════════════════════════════════════════════════════
    show_resp = settings.get('show_response_section',  True) not in (False, 0)
    show_sig  = settings.get('show_signature_section', True) not in (False, 0)

    if show_resp or show_sig:
        conf_rows = []

        # card header
        conf_rows.append([Paragraph('<b>CONFIRMATION</b>', ss['ConfHdr'])])

        # To: firm address
        to_lines = ['<b>To,</b>', f'<b>{org}</b>']
        if desig:
            to_lines.append(desig)
        if settings.get('designation') and settings.get('designation') == 'Chartered Accountants':
            pass  # already in desig
        else:
            to_lines.append('Chartered Accountants')
        if org_addr:
            for ln in org_addr.replace('\\n', '\n').split('\n'):
                if ln.strip():
                    to_lines.append(f'<font color="#64748B">{ln.strip()}</font>')
        conf_rows.append([Paragraph('<br/>'.join(to_lines), ss['BL'])])

        if show_resp:
            # Response instruction
            rinst = (settings.get('response_instruction') or
                     f'Dear Sir/Madam,<br/><br/>'
                     f'We have examined the above statement of account relating to '
                     f'<b>{client}</b> as at <b>{cdate}</b> and confirm as follows:')
            conf_rows.append([Paragraph(_merge_html(rinst, ctx), ss['Body'])])

            ctxt = (settings.get('confirm_text') or
                    'The balance stated above is correct as per our books of account.')
            dtxt = (settings.get('disagree_text') or
                    'The balance stated above does not agree with our books.')

            CB = ParagraphStyle('_cb', parent=ss['Normal'],
                                fontName='Helvetica', fontSize=16,
                                textColor=W, leading=20)

            cb_rows = [
                [Paragraph('\u2610', CB), Paragraph(_merge(ctxt, ctx), ss['ChkTxt'])],
                [Paragraph('',      CB), Paragraph('', ss['SGrey'])],
                [Paragraph('\u2610', CB), Paragraph(_merge(dtxt, ctx), ss['ChkTxt'])],
                [Paragraph('',      CB), Paragraph(
                    'The balance as per our records is \u20b9 ___________________________.', ss['SDark'])],
                [Paragraph('',      CB), Paragraph('Details of differences are attached.', ss['SGrey'])],
            ]
            cbtable = Table(cb_rows, colWidths=[10 * mm, PW - 10 * mm])
            cbtable.setStyle(TableStyle([
                ('VALIGN',        (0, 0), (-1, -1), 'TOP'),
                ('TOPPADDING',    (0, 0), (-1, -1), 3),
                ('BOTTOMPADDING', (0, 0), (-1, -1), 3),
                ('LEFTPADDING',   (0, 0), (-1, -1), 0),
                ('RIGHTPADDING',  (0, 0), (-1, -1), 0),
            ]))
            conf_rows.append([cbtable])

        if show_sig:
            slabels = (settings.get('signature_labels') or
                       'For {{party_name}}||Authorized Signatory|Signature|Name|Designation|Date|Company Seal')
            
            # Parse new format: "prefix||label1|label2..."
            if '||' in slabels:
                prefix, labels_str = slabels.split('||', 1)
            else:
                prefix = 'For {{party_name}}'
                labels_str = slabels

            sl = [x.strip() for x in labels_str.split('|') if x.strip()]

            # Handle placeholder replacement in prefix - support both party and client tags
            final_prefix = prefix.replace('{{party_name}}', pname).replace('{{client_name}}', client)

            conf_rows.append([Paragraph(
                f'<font color="#CBD5E1">{"_" * 80}</font>', ss['SGrey'])])
            conf_rows.append([Paragraph(f'<b>{final_prefix}</b>', ss['BL'])])

            sig_data = []
            # Render labels in pairs (2 per row)
            for i in range(0, len(sl), 2):
                row = []
                for j in range(2):
                    if i + j < len(sl):
                        lbl = sl[i + j]
                        lo = lbl.lower()
                        
                        # Smart styling based on label content
                        is_title = any(x in lo for x in ['signatory', 'authoris', 'authoriz'])
                        is_sign  = any(x in lo for x in ['signature', 'sign'])
                        is_seal  = any(x in lo for x in ['seal', 'stamp'])
                        
                        if is_title or is_sign:
                            # Above the line label
                            row.append(Paragraph(
                                f'<font size="2">&nbsp;</font><br/>'
                                f'<font color="#94A3B8">{"_" * 25}</font><br/>'
                                f'{"<b>" if is_title else ""}{lbl}{"</b>" if is_title else ""}', 
                                ss['SigLbl']))
                        elif is_seal:
                            # Box for seal
                            row.append(Paragraph(
                                f'<font size="5">&nbsp;</font><br/>'
                                f'<font color="#CBD5E1">[ {lbl} ]</font>',
                                ss['SigLbl']))
                        else:
                            # Standard "Label: _________" format
                            row.append(Paragraph(
                                f'<b>{lbl}:</b>'
                                f'<font color="#94A3B8"> {"_" * 20}</font>', 
                                ss['SDark']))
                    else:
                        row.append(Paragraph('', ss['SDark']))
                sig_data.append(row)

            if sig_data:
                sigtable = Table(sig_data, colWidths=[100 * mm, 74 * mm])
                sigtable.setStyle(TableStyle([
                    ('TOPPADDING',    (0, 0), (-1, -1), 8),
                    ('BOTTOMPADDING', (0, 0), (-1, -1), 8),
                    ('LEFTPADDING',   (0, 0), (-1, -1), 0),
                    ('VALIGN',        (0, 0), (-1, -1), 'TOP'),
                ]))
                conf_rows.append([sigtable])


        # Build card + wrap in KeepTogether
        card = Table(conf_rows, colWidths=[PW])
        n    = len(conf_rows) - 1
        card.setStyle(TableStyle([
            ('BACKGROUND',    (0, 0), (-1, 0),  P),
            ('TEXTCOLOR',     (0, 0), (-1, 0),  W),
            ('LINEBELOW',     (0, 0), (-1, 0),  2, PD),
            ('TOPPADDING',    (0, 0), (-1, 0),  11),
            ('BOTTOMPADDING', (0, 0), (-1, 0),  11),
            ('BACKGROUND',    (0, 1), (-1, n),  PLT),
            ('TOPPADDING',    (0, 1), (-1, n),  7),
            ('BOTTOMPADDING', (0, 1), (-1, n),  7),
            ('BOX',           (0, 0), (-1, n),  2, P),
            ('LEFTPADDING',   (0, 0), (-1, -1), 14),
            ('RIGHTPADDING',  (0, 0), (-1, -1), 14),
        ]))
        el.append(KeepTogether(card))
        el.append(Spacer(1, 6 * mm))

    # ════════════════════════════════════════════════════════════════════════
    # 7.  FOOTER
    # ════════════════════════════════════════════════════════════════════════
    el.append(HRFlowable(width='100%', thickness=0.5, color=BDR,
                         spaceBefore=2 * mm, spaceAfter=3 * mm))
    fnote = (settings.get('footer_note') or
             'This letter is issued for balance confirmation purposes only. '
             'Please return the duly signed confirmation slip directly to the sender.')
    el.append(Paragraph(f'<i>{_merge(fnote, ctx)}</i>', ss['Footer']))

    doc.build(el)
    logger.info(f'PDF generated: {fpath}')
    return str(fpath)


# ── bulk ─────────────────────────────────────────────────────────────────────

def bulk_generate_pdfs(batch, parties, settings, output_dir=None):
    """Generate PDFs for all parties in a batch using party-based folder structure."""
    from backend.services.evidence_manager import get_party_type_folder
    
    paths, errors = [], []
    batch_id = batch.get('batch_id', 'unknown')
    
    for p in parties:
        try:
            # Get party-specific output directory
            party_output_dir = get_party_type_folder(
                batch_id,
                p.get('party_id'),
                p.get('party_name'),
                'Sent'
            )
            
            path = generate_confirmation_pdf(p, batch, settings, party_output_dir)
            paths.append({'party_id': p.get('party_id'),
                          'party_name': p.get('party_name'),
                          'pdf_path': path})
        except Exception as e:
            logger.error(f'PDF failed for {p.get("party_name")}: {e}')
            errors.append({'party_name': p.get('party_name'), 'error': str(e)})

    logger.info(f'Bulk PDF: {len(paths)} ok, {len(errors)} failed — batch {batch_id}')
    
    # Get batch folder as output_dir for backward compatibility
    from backend.services.evidence_manager import get_batch_folder
    batch_folder = get_batch_folder(batch_id)
    
    return {
        'generated_count': len(paths),
        'failed_count':    len(errors),
        'output_dir':      str(batch_folder),
        'paths':           paths,
        'errors':          errors,
    }

"""
Finalization Service — Generates audit-ready documentation when a batch is finalized.

Produces a structured ZIP package containing:
  - Per-party Email Trail PDFs (chronological, timestamped)
  - Batch Summary Report PDF
  - Activity Log (JSON + TXT)
  - Finalization Certificate PDF
  - All evidence attachments (Sent / Received / Reconciliation)

FIXES:
  - Status was showing raw Paragraph repr — now stored as plain string in data list
  - Rs. used instead of ₹ (Helvetica doesn't support Unicode Rupee symbol)
  - None values now guarded with `or '—'`
  - Confirmed Balance uses book balance of confirmed parties (reply_balance often not set)
  - GSTIN / PAN / Remarks removed from Email Trail PDF per user request
"""

import io
import json
import logging
import os
import shutil
import zipfile
from datetime import datetime
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.enums import TA_LEFT, TA_CENTER, TA_RIGHT
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle,
    HRFlowable, KeepTogether,
)

logger = logging.getLogger(__name__)

# ── Brand colours ────────────────────────────────────────────────────────────
_PRIMARY    = '#1e2c4d'
_PRIMARY_DK = '#16213a'
_ACCENT     = '#2563EB'
_SUCCESS    = '#16A34A'
_WARNING    = '#D97706'
_DANGER     = '#DC2626'
_GREY_TEXT  = '#64748B'
_DARK_TEXT  = '#1E293B'
_BORDER     = '#CBD5E1'

def _hex(h):
    try:    return colors.HexColor(h)
    except: return colors.HexColor(_PRIMARY)

def _tint(h, f=0.91):
    try:
        c = colors.HexColor(h)
        return colors.Color(
            min(c.red   + (1 - c.red)   * f, 1),
            min(c.green + (1 - c.green) * f, 1),
            min(c.blue  + (1 - c.blue)  * f, 1),
        )
    except:
        return colors.HexColor('#E0E7FF')

P  = _hex(_PRIMARY)
PD = _hex(_PRIMARY_DK)
AC = _hex(_ACCENT)
SU = _hex(_SUCCESS)
WA = _hex(_WARNING)
DA = _hex(_DANGER)
WH = colors.white
GY = _hex(_GREY_TEXT)
DK = _hex(_DARK_TEXT)
BD = _hex(_BORDER)
LB = _tint(_ACCENT, 0.92)


# ─────────────────────────────────────────────────────────────────────────────
# CURRENCY HELPER  (Rs. instead of ₹ — Helvetica only supports Latin-1)
# ─────────────────────────────────────────────────────────────────────────────
def _cur(v, show_prefix=True):
    """Format a monetary value as 'Rs. 1,23,456.00' (or '—' if blank/None)."""
    if v is None or v == '' or v == 0 and not show_prefix:
        return '—'
    try:
        v = float(v)
        fmt = f'({abs(v):,.2f})' if v < 0 else f'{v:,.2f}'
        return f'Rs. {fmt}' if show_prefix else fmt
    except Exception:
        return '—'


# ═══════════════════════════════════════════════════════════════════════════════
# MAIN ENTRY POINT
# ═══════════════════════════════════════════════════════════════════════════════

def finalize_batch(batch_id: str, finalized_by: str, notes: str = '') -> dict:
    """
    Orchestrate full batch finalization.

    Returns dict with zip_path, summary stats, and generated file list.
    """
    from backend.models import BatchModel, PartyModel, EmailLogModel, ActivityLogModel
    from backend.services.evidence_manager import get_batch_folder

    batch   = BatchModel.get(batch_id)
    if not batch:
        raise ValueError(f'Batch {batch_id} not found')

    parties  = PartyModel.list_by_batch(batch_id)
    activity = ActivityLogModel.get_recent(limit=2000, batch_id=batch_id)

    # ── Output directories ───────────────────────────────────────────────────
    batch_folder   = Path(get_batch_folder(batch_id))
    finalize_dir   = batch_folder / '_Finalization'
    email_dir      = finalize_dir / 'EmailTrails'
    evidence_out   = finalize_dir / 'Evidence'

    for d in (finalize_dir, email_dir, evidence_out):
        d.mkdir(parents=True, exist_ok=True)

    generated_files   = []
    email_trail_count = 0

    # Step 1: Party-wise Email Trail PDFs
    logger.info(f'[Finalize {batch_id}] Generating email trail PDFs…')
    for party in parties:
        if not party:
            continue
        try:
            trail_logs = EmailLogModel.list_by_party(party['party_id'])
            trail_logs.sort(key=lambda e: e.get('created_at', '') if e else '')
            path = _generate_party_email_trail_pdf(batch, party, trail_logs, email_dir)
            generated_files.append(path)
            email_trail_count += 1
        except Exception as ex:
            logger.error(f'  Trail PDF failed for {party.get("party_name")}: {ex}')

    # Step 2: Batch Summary Report
    logger.info(f'[Finalize {batch_id}] Generating batch summary report…')
    try:
        path = _generate_batch_summary_report(batch, parties, finalize_dir)
        generated_files.append(path)
    except Exception as ex:
        logger.error(f'  Summary report failed: {ex}')

    # Step 3: Copy evidence attachments
    logger.info(f'[Finalize {batch_id}] Copying evidence attachments…')
    attachment_count = _copy_all_attachments(batch_id, batch_folder, evidence_out)

    # Step 4: Activity log export
    logger.info(f'[Finalize {batch_id}] Exporting activity log…')
    try:
        lj, lt = _export_activity_log(batch_id, activity, finalize_dir)
        generated_files += [lj, lt]
    except Exception as ex:
        logger.error(f'  Activity log export failed: {ex}')

    # Step 5: Finalization Certificate
    logger.info(f'[Finalize {batch_id}] Generating finalization certificate…')
    try:
        path = _generate_finalization_certificate(batch, parties, finalized_by, notes, finalize_dir)
        generated_files.append(path)
    except Exception as ex:
        logger.error(f'  Certificate failed: {ex}')

    # Step 6: ZIP everything
    logger.info(f'[Finalize {batch_id}] Building ZIP package…')
    date_str = datetime.now().strftime('%Y%m%d')
    zip_name = f'{batch_id}_AuditPackage_{date_str}.zip'
    zip_path = batch_folder / zip_name
    _create_zip_package(finalize_dir, zip_path)

    logger.info(f'[Finalize {batch_id}] Done → {zip_path}')

    return {
        'zip_path':               str(zip_path),
        'zip_name':               zip_name,
        'finalize_dir':           str(finalize_dir),
        'email_trails_generated': email_trail_count,
        'attachments_included':   attachment_count,
        'total_parties':          len(parties),
        'confirmed_count':        sum(1 for p in parties if p and p.get('status') == 'confirmed'),
        'disputed_count':         sum(1 for p in parties if p and p.get('status') == 'disputed'),
        'pending_count':          sum(1 for p in parties if p and p.get('status') in ('sent', 'reminder_sent', 'replied')),
        'not_sent_count':         sum(1 for p in parties if p and p.get('status') in ('not_sent', 'send_failed')),
    }


# ═══════════════════════════════════════════════════════════════════════════════
# STEP 1 — PARTY-WISE EMAIL TRAIL PDF
# ═══════════════════════════════════════════════════════════════════════════════

def _generate_party_email_trail_pdf(batch, party, email_logs, output_dir: Path) -> str:
    """Generate a comprehensive email trail PDF for one party."""

    party_name = party.get('party_name') or 'Unknown'
    batch_id   = batch.get('batch_id') or 'BATCH'
    safe_name  = _safe(party_name)[:50]
    filename   = f'EmailTrail_{safe_name}_{batch_id}.pdf'
    fpath      = output_dir / filename

    ss  = _base_styles()
    PW  = 174 * mm
    el  = []

    # ── Header ───────────────────────────────────────────────────────────────
    hdr = Table(
        [[Paragraph('<b>EMAIL TRAIL</b>', _s(ss, 'HdrTitle')),
          Paragraph(f'<b>Batch:</b> {batch_id}', _s(ss, 'HdrRight'))]],
        colWidths=[100*mm, 74*mm],
    )
    hdr.setStyle(_banner_style(P))
    el.append(hdr)

    sub = Table(
        [[Paragraph(f'{batch.get("client_name") or ""} | FY: {batch.get("financial_year") or ""}',
                    _s(ss, 'SubLeft')),
          Paragraph(f'Confirmation Date: {_fmtd(batch.get("confirmation_date"))}',
                    _s(ss, 'SubRight'))]],
        colWidths=[100*mm, 74*mm],
    )
    sub.setStyle(_subbar_style(PD))
    el.append(sub)
    el.append(Spacer(1, 5*mm))

    # ── Party Info Card ───────────────────────────────────────────────────────
    el.append(_section_label('PARTY DETAILS', ss, PW))
    el.append(Spacer(1, 2*mm))

    status      = party.get('status') or 'not_sent'
    reco_status = (party.get('reconciliation_status') or '').upper().replace('_', ' ') or '—'
    bal_type    = party.get('balance_type') or 'Dr'
    bal_amt     = party.get('balance_amount') or 0
    reply_bal   = party.get('reply_balance')

    # Use plain strings for all table cells — avoids Paragraph-inside-Paragraph bug
    status_label  = status.upper().replace('_', ' ')
    bal_str       = f'Rs. {_fmta_plain(bal_amt)} ({bal_type})'
    reply_bal_str = _cur(reply_bal) if reply_bal is not None else '—'

    # Only include fields the user wants (GSTIN / PAN / Remarks removed per request)
    info_rows = [
        ('Party Name',   party_name,      'Email',         _nv(party.get('email'))),
        ('Balance',      bal_str,         'Reply Balance', reply_bal_str),
        ('Status',       status_label,    'Reconciliation', reco_status),
    ]

    def _info_cell(text, style_name, bold=False):
        txt = f'<b>{text}</b>' if bold else str(text)
        return Paragraph(txt, _s(ss, style_name))

    info_data = []
    for r in info_rows:
        label_a  = _info_cell(r[0], 'Label', bold=True)
        val_a    = _info_cell(r[1], 'Val')
        label_b  = _info_cell(r[2], 'Label', bold=True)
        val_b    = _info_cell(r[3], 'Val')

        # Colour the status value differently
        if r[0] == 'Status':
            st_color = _status_color(status)
            val_a = Paragraph(f'<b>{status_label}</b>',
                              ParagraphStyle('_sc', parent=ss['Normal'], fontSize=9,
                                             textColor=st_color, fontName='Helvetica-Bold'))
        info_data.append([label_a, val_a, label_b, val_b])

    info_table = Table(info_data, colWidths=[32*mm, 55*mm, 32*mm, 55*mm])
    info_table.setStyle(TableStyle([
        ('BACKGROUND',    (0, 0), (-1, -1), LB),
        ('BACKGROUND',    (0, 0), (0, -1),  _tint(_ACCENT, 0.80)),
        ('BACKGROUND',    (2, 0), (2, -1),  _tint(_ACCENT, 0.80)),
        ('BOX',           (0, 0), (-1, -1), 1,   BD),
        ('INNERGRID',     (0, 0), (-1, -1), 0.5, BD),
        ('TOPPADDING',    (0, 0), (-1, -1), 5),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 5),
        ('LEFTPADDING',   (0, 0), (-1, -1), 8),
        ('VALIGN',        (0, 0), (-1, -1), 'MIDDLE'),
    ]))
    el.append(info_table)
    el.append(Spacer(1, 6*mm))

    # ── Email Thread Timeline ────────────────────────────────────────────────
    el.append(_section_label(f'EMAIL THREAD TIMELINE  ({len(email_logs)} emails)', ss, PW))
    el.append(Spacer(1, 2*mm))

    if email_logs:
        tl_hdr = [
            _th('#', ss),   _th('Date & Time', ss),  _th('Direction', ss),
            _th('Type', ss), _th('From', ss),         _th('To', ss),
            _th('Attachments', ss),
        ]
        tl_rows = [tl_hdr]
        for idx, log in enumerate(email_logs, 1):
            if not log:
                continue
            direction   = log.get('direction') or 'outbound'
            dir_color   = SU if direction == 'inbound' else AC
            dir_label   = '  IN' if direction == 'inbound' else 'OUT'
            to_cc       = _nv(log.get('to_email'))
            if log.get('cc_email'):
                to_cc += f'\nCC: {log["cc_email"]}'
            att_str     = f'{log.get("attachment_count", 0)} file(s)' if log.get('has_attachments') else '—'
            email_type  = (log.get('email_type') or '').replace('_', ' ').title()

            tl_rows.append([
                Paragraph(str(idx), _s(ss, 'Cell')),
                Paragraph(_fmtdt(log.get('created_at')), _s(ss, 'Cell')),
                Paragraph(f'<b>{dir_label}</b>',
                          ParagraphStyle('_dir', parent=ss['Normal'], fontSize=8,
                                         textColor=dir_color, fontName='Helvetica-Bold')),
                Paragraph(email_type, _s(ss, 'Cell')),
                Paragraph(_nv(log.get('from_email')), _s(ss, 'Cell')),
                Paragraph(to_cc, _s(ss, 'Cell')),
                Paragraph(att_str, _s(ss, 'Cell')),
            ])

        tl_table = Table(
            tl_rows,
            colWidths=[8*mm, 30*mm, 14*mm, 25*mm, 42*mm, 42*mm, 13*mm],
        )
        tl_table.setStyle(_timeline_style(P, LB))
        el.append(tl_table)
    else:
        el.append(Paragraph('No email records found for this party.', _s(ss, 'Note')))

    el.append(Spacer(1, 5*mm))

    # ── Email Detail Blocks ───────────────────────────────────────────────────
    el.append(_section_label('EMAIL CONTENT DETAIL', ss, PW))
    el.append(Spacer(1, 2*mm))

    if email_logs:
        for idx, log in enumerate(email_logs, 1):
            if not log:
                continue
            direction  = log.get('direction') or 'outbound'
            dir_label  = 'INBOUND' if direction == 'inbound' else 'OUTBOUND'
            email_type = (log.get('email_type') or '').replace('_', ' ').title()
            hdr_bg     = SU if direction == 'inbound' else AC
            txt_color  = DK if direction == 'inbound' else WH

            card_hdr = Table(
                [[Paragraph(f'<b>#{idx}  {dir_label}  —  {email_type}</b>',
                            ParagraphStyle('_ch', parent=ss['Normal'], fontSize=9,
                                           fontName='Helvetica-Bold', textColor=txt_color)),
                  Paragraph(_fmtdt(log.get('created_at')),
                            ParagraphStyle('_ct', parent=ss['Normal'], fontSize=8,
                                           textColor=txt_color, alignment=TA_RIGHT))]],
                colWidths=[120*mm, 54*mm],
            )
            card_hdr.setStyle(TableStyle([
                ('BACKGROUND',    (0, 0), (-1, -1), hdr_bg),
                ('TOPPADDING',    (0, 0), (-1, -1), 7),
                ('BOTTOMPADDING', (0, 0), (-1, -1), 7),
                ('LEFTPADDING',   (0, 0), (-1, -1), 10),
                ('RIGHTPADDING',  (0, 0), (-1, -1), 10),
                ('VALIGN',        (0, 0), (-1, -1), 'MIDDLE'),
            ]))

            meta_bg   = _tint(_SUCCESS, 0.93) if direction == 'inbound' else _tint(_ACCENT, 0.93)
            label_bg  = _tint(_SUCCESS, 0.85) if direction == 'inbound' else _tint(_ACCENT, 0.85)

            meta_rows = [
                ('Subject', _nv(log.get('subject'))),
                ('From',    _nv(log.get('from_email'))),
                ('To',      _nv(log.get('to_email'))),
            ]
            if log.get('cc_email'):
                meta_rows.append(('CC', log['cc_email']))
            atts = log.get('attachments') or []
            if atts:
                att_names = ', '.join(a.get('original_filename', '?') for a in atts if a)
                meta_rows.append(('Attachments', att_names))

            meta_table = Table(
                [[Paragraph(f'<b>{r[0]}:</b>', _s(ss, 'MetaLabel')),
                  Paragraph(str(r[1]), _s(ss, 'MetaVal'))]
                 for r in meta_rows],
                colWidths=[22*mm, 152*mm],
            )
            meta_table.setStyle(TableStyle([
                ('BACKGROUND',    (0, 0), (-1, -1), meta_bg),
                ('BACKGROUND',    (0, 0), (0, -1),  label_bg),
                ('TOPPADDING',    (0, 0), (-1, -1), 4),
                ('BOTTOMPADDING', (0, 0), (-1, -1), 4),
                ('LEFTPADDING',   (0, 0), (-1, -1), 8),
                ('INNERGRID',     (0, 0), (-1, -1), 0.3, BD),
                ('VALIGN',        (0, 0), (-1, -1), 'TOP'),
            ]))

            body_text    = log.get('body') or log.get('body_preview') or ''
            body_display = body_text[:2000] + ('…' if len(body_text) > 2000 else '')
            body_esc     = (body_display
                            .replace('&', '&amp;')
                            .replace('<', '&lt;')
                            .replace('>', '&gt;')
                            .replace('\n', '<br/>'))

            body_para = Paragraph(
                body_esc or '<i>No body content recorded</i>',
                _s(ss, 'BodyText'),
            )
            body_box = Table([[body_para]], colWidths=[PW])
            body_box.setStyle(TableStyle([
                ('BACKGROUND',    (0, 0), (-1, -1), colors.white),
                ('BOX',           (0, 0), (-1, -1), 0.5, BD),
                ('TOPPADDING',    (0, 0), (-1, -1), 8),
                ('BOTTOMPADDING', (0, 0), (-1, -1), 8),
                ('LEFTPADDING',   (0, 0), (-1, -1), 10),
                ('RIGHTPADDING',  (0, 0), (-1, -1), 10),
            ]))

            el.append(KeepTogether([card_hdr, meta_table, body_box, Spacer(1, 4*mm)]))
    else:
        el.append(Paragraph('No email content available.', _s(ss, 'Note')))

    el.append(Spacer(1, 4*mm))
    el.append(HRFlowable(width='100%', thickness=0.5, color=BD, spaceBefore=2*mm, spaceAfter=3*mm))
    el.append(Paragraph(
        f'Generated by Confirmexa on {datetime.now().strftime("%d-%b-%Y %H:%M")} | '
        f'Batch: {batch_id} | Party: {party_name} | For audit evidence purposes only.',
        _s(ss, 'Footer'),
    ))

    doc = SimpleDocTemplate(
        str(fpath), pagesize=A4,
        leftMargin=18*mm, rightMargin=18*mm, topMargin=12*mm, bottomMargin=16*mm,
    )
    doc.build(el)
    logger.debug(f'  Trail PDF: {filename}')
    return str(fpath)


# ═══════════════════════════════════════════════════════════════════════════════
# STEP 2 — BATCH SUMMARY REPORT
# ═══════════════════════════════════════════════════════════════════════════════

def _generate_batch_summary_report(batch, parties, output_dir: Path) -> str:
    """Generate a PDF summarising the entire batch outcome."""

    batch_id    = batch.get('batch_id') or 'BATCH'
    client_name = batch.get('client_name') or ''
    fy          = batch.get('financial_year') or ''
    conf_date   = _fmtd(batch.get('confirmation_date'))
    filename    = f'BatchSummaryReport_{batch_id}.pdf'
    fpath       = output_dir / filename

    ss = _base_styles()
    PW = 174 * mm
    el = []

    # Header
    hdr = Table(
        [[Paragraph('<b>BATCH SUMMARY REPORT</b>', _s(ss, 'HdrTitle')),
          Paragraph(f'<b>Generated:</b> {datetime.now().strftime("%d-%b-%Y")}',
                    _s(ss, 'HdrRight'))]],
        colWidths=[120*mm, 54*mm],
    )
    hdr.setStyle(_banner_style(P))
    el.append(hdr)

    sub = Table(
        [[Paragraph(f'<b>{client_name}</b>  |  FY: {fy}  |  Confirmation Date: {conf_date}',
                    _s(ss, 'SubLeft')),
          Paragraph(f'Batch ID: <b>{batch_id}</b>', _s(ss, 'SubRight'))]],
        colWidths=[120*mm, 54*mm],
    )
    sub.setStyle(_subbar_style(PD))
    el.append(sub)
    el.append(Spacer(1, 6*mm))

    # ── Counts ───────────────────────────────────────────────────────────────
    total         = len(parties)
    confirmed     = sum(1 for p in parties if p and p.get('status') == 'confirmed')
    disputed      = sum(1 for p in parties if p and p.get('status') == 'disputed')
    pending       = sum(1 for p in parties if p and p.get('status') in ('sent', 'reminder_sent', 'replied'))
    not_sent      = sum(1 for p in parties if p and p.get('status') in ('not_sent', 'send_failed'))
    reco_pending  = sum(1 for p in parties if p and p.get('reconciliation_status') == 'pending')
    reco_resolved = sum(1 for p in parties if p and p.get('reconciliation_status') == 'resolved')
    conf_rate     = f'{(confirmed / total * 100):.1f}%' if total else '—'

    el.append(_section_label('SUMMARY STATISTICS', ss, PW))
    el.append(Spacer(1, 2*mm))

    stats_rows = [
        [_stat_cell('Total Parties',   str(total),         P,  ss),
         _stat_cell('Confirmed',       str(confirmed),     SU, ss),
         _stat_cell('Disputed',        str(disputed),      DA, ss)],
        [_stat_cell('Pending',         str(pending),       WA, ss),
         _stat_cell('Not Sent',        str(not_sent),      GY, ss),
         _stat_cell('Confirm Rate',    conf_rate,          AC, ss)],
        [_stat_cell('Reco. Pending',   str(reco_pending),  WA, ss),
         _stat_cell('Reco. Resolved',  str(reco_resolved), SU, ss),
         _stat_cell('Batch Type',
                    (batch.get('confirmation_type') or '—').title(), P, ss)],
    ]
    stats_table = Table(stats_rows, colWidths=[58*mm, 58*mm, 58*mm])
    stats_table.setStyle(TableStyle([
        ('TOPPADDING',    (0, 0), (-1, -1), 0),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 4),
        ('LEFTPADDING',   (0, 0), (-1, -1), 2),
        ('RIGHTPADDING',  (0, 0), (-1, -1), 2),
    ]))
    el.append(stats_table)
    el.append(Spacer(1, 6*mm))

    # ── Financial Reconciliation Summary ─────────────────────────────────────
    #
    # Total Book Balance   = sum of all parties' balance_amount
    # Confirmed Balance    = sum of book balance for confirmed parties
    #                        (reply_balance is often not captured; book balance is
    #                        the value that was confirmed by the counterparty)
    # Reply Balance Total  = sum of reply_balance where it has actually been entered
    # Net Difference       = Total Book Balance – Confirmed Balance
    #
    total_book = sum((p.get('balance_amount') or 0) for p in parties if p)
    conf_book  = sum((p.get('balance_amount') or 0)
                     for p in parties if p and p.get('status') == 'confirmed')
    difference = total_book - conf_book

    el.append(_section_label('FINANCIAL RECONCILIATION SUMMARY', ss, PW))
    el.append(Spacer(1, 2*mm))

    fin_data = [
        [_th('Particulars', ss),                               _th('Amount (Rs.)', ss),   _th('Notes', ss)],
        [Paragraph('Total Book Balance (all parties)',          _s(ss, 'Cell')),
         Paragraph(f'Rs. {_fmta_plain(total_book)}',           _s(ss, 'CellAmt')),
         Paragraph(f'{total} parties',                         _s(ss, 'Note'))],
        [Paragraph('Confirmed Balance (confirmed parties)',     _s(ss, 'Cell')),
         Paragraph(f'Rs. {_fmta_plain(conf_book)}',            _s(ss, 'CellAmt')),
         Paragraph(f'{confirmed} confirmed',                   _s(ss, 'Note'))],
        [Paragraph('<b>Net Difference (Book vs Confirmed)</b>', _s(ss, 'Cell')),
         Paragraph(f'<b>Rs. {_fmta_plain(difference)}</b>',   _s(ss, 'CellAmtDiff')),
         Paragraph('',                                         _s(ss, 'Note'))],
    ]

    fin_table = Table(fin_data, colWidths=[85*mm, 45*mm, 44*mm])
    fin_table.setStyle(TableStyle([
        ('BACKGROUND',    (0, 0), (-1, 0),  P),
        ('BACKGROUND',    (0, 1), (-1, 1),  LB),
        ('BACKGROUND',    (0, 2), (-1, 2),  colors.white),
        ('BACKGROUND',    (0, 3), (-1, 3),  _tint(_WARNING, 0.85)),
        ('BOX',           (0, 0), (-1, -1), 1,   P),
        ('INNERGRID',     (0, 0), (-1, -1), 0.5, BD),
        ('TOPPADDING',    (0, 0), (-1, -1), 7),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 7),
        ('LEFTPADDING',   (0, 0), (-1, -1), 10),
        ('RIGHTPADDING',  (0, 0), (-1, -1), 10),
        ('VALIGN',        (0, 0), (-1, -1), 'MIDDLE'),
    ]))
    el.append(fin_table)
    el.append(Spacer(1, 6*mm))

    # ── Party-wise Status Table ───────────────────────────────────────────────
    el.append(_section_label('PARTY-WISE STATUS', ss, PW))
    el.append(Spacer(1, 2*mm))

    pw_hdr = [
        _th('#', ss), _th('Party Name', ss), _th('Email', ss),
        _th('Book Balance', ss), _th('Dr/Cr', ss),
        _th('Status', ss), _th('Reco.', ss), _th('Reply Balance', ss),
    ]
    pw_rows = [pw_hdr]
    for idx, p in enumerate(parties, 1):
        if not p:
            continue
        st       = p.get('status') or 'not_sent'
        st_color = _status_color(st)
        rb       = p.get('reply_balance')

        pw_rows.append([
            Paragraph(str(idx), _s(ss, 'CellSm')),
            Paragraph(_nv(p.get('party_name')), _s(ss, 'CellSm')),
            Paragraph(_nv(p.get('email')), _s(ss, 'CellSm')),
            Paragraph(f'Rs. {_fmta_plain(p.get("balance_amount") or 0)}', _s(ss, 'CellSmAmt')),
            Paragraph(_nv(p.get('balance_type')) or 'Dr', _s(ss, 'CellSm')),
            Paragraph(st.upper().replace('_', ' '),
                      ParagraphStyle('_pst', parent=ss['Normal'], fontSize=7,
                                     fontName='Helvetica-Bold', textColor=st_color)),
            Paragraph((_nv(p.get('reconciliation_status')) or '—').upper().replace('_', ' '),
                      _s(ss, 'CellSm')),
            Paragraph(_cur(rb) if rb is not None else '—', _s(ss, 'CellSmAmt')),
        ])

    pw_table = Table(
        pw_rows,
        colWidths=[8*mm, 38*mm, 42*mm, 24*mm, 12*mm, 20*mm, 14*mm, 16*mm],
    )
    pw_table.setStyle(_data_table_style(P, LB))
    el.append(pw_table)

    el.append(Spacer(1, 5*mm))
    el.append(HRFlowable(width='100%', thickness=0.5, color=BD, spaceBefore=2*mm, spaceAfter=3*mm))
    el.append(Paragraph(
        f'Generated by Confirmexa on {datetime.now().strftime("%d-%b-%Y %H:%M:%S")} | '
        'This report is auto-generated for audit documentation purposes.',
        _s(ss, 'Footer'),
    ))

    doc = SimpleDocTemplate(
        str(fpath), pagesize=A4,
        leftMargin=18*mm, rightMargin=18*mm, topMargin=12*mm, bottomMargin=16*mm,
    )
    doc.build(el)
    logger.info(f'  Summary report: {filename}')
    return str(fpath)


# ═══════════════════════════════════════════════════════════════════════════════
# STEP 3 — COPY EVIDENCE ATTACHMENTS
# ═══════════════════════════════════════════════════════════════════════════════

def _copy_all_attachments(batch_id: str, batch_folder: Path, evidence_out_dir: Path) -> int:
    count = 0
    try:
        for entry in batch_folder.iterdir():
            if not entry.is_dir() or entry.name.startswith('_'):
                continue
            dest = evidence_out_dir / entry.name
            try:
                shutil.copytree(str(entry), str(dest), dirs_exist_ok=True)
                for _, _, files in os.walk(str(dest)):
                    count += len(files)
            except Exception as ex:
                logger.warning(f'  Could not copy {entry.name}: {ex}')
    except Exception as ex:
        logger.error(f'Attachment copy failed: {ex}')
    logger.info(f'  Copied {count} evidence files')
    return count


# ═══════════════════════════════════════════════════════════════════════════════
# STEP 4 — ACTIVITY LOG EXPORT
# ═══════════════════════════════════════════════════════════════════════════════

def _export_activity_log(batch_id: str, activity_rows: list, output_dir: Path):
    json_path = output_dir / f'ActivityLog_{batch_id}.json'
    txt_path  = output_dir / f'ActivityLog_{batch_id}.txt'

    clean = []
    for row in activity_rows:
        if row:
            clean.append({k: str(v) if v is not None else '' for k, v in row.items()})

    json_path.write_text(json.dumps(clean, indent=2, ensure_ascii=False), encoding='utf-8')

    lines = [
        f'ACTIVITY LOG — Batch: {batch_id}',
        f'Exported: {datetime.now().strftime("%d-%b-%Y %H:%M:%S")}',
        '=' * 80,
        '',
    ]
    for row in activity_rows:
        if not row:
            continue
        ts     = row.get('created_at', '')
        action = row.get('action', '')
        actor  = row.get('actor', 'system')
        pname  = row.get('party_name') or ''
        detail_raw = row.get('details') or ''
        try:
            detail_obj = json.loads(detail_raw)
            detail_str = '  ' + ', '.join(f'{k}={v}' for k, v in detail_obj.items())
        except Exception:
            detail_str = f'  {detail_raw}'

        party_str = f' | Party: {pname}' if pname else ''
        lines.append(f'[{ts}]  {action:<35} by {actor}{party_str}')
        if detail_str.strip():
            lines.append(detail_str)

    txt_path.write_text('\n'.join(lines), encoding='utf-8')
    logger.info(f'  Activity log: {json_path.name}, {txt_path.name}')
    return str(json_path), str(txt_path)


# ═══════════════════════════════════════════════════════════════════════════════
# STEP 5 — FINALIZATION CERTIFICATE
# ═══════════════════════════════════════════════════════════════════════════════

def _generate_finalization_certificate(batch, parties, finalized_by, notes, output_dir: Path) -> str:
    batch_id    = batch.get('batch_id') or 'BATCH'
    client_name = batch.get('client_name') or ''
    fy          = batch.get('financial_year') or ''
    conf_date   = _fmtd(batch.get('confirmation_date'))
    now_str     = datetime.now().strftime('%d-%b-%Y %H:%M:%S')

    filename = f'FinalizationCertificate_{batch_id}.pdf'
    fpath    = output_dir / filename

    ss = _base_styles()
    PW = 174 * mm
    el = []

    hdr = Table(
        [[Paragraph('<b>BATCH FINALIZATION CERTIFICATE</b>', _s(ss, 'HdrTitle')),
          Paragraph(f'<b>Date:</b><br/>{datetime.now().strftime("%d-%b-%Y")}',
                    _s(ss, 'HdrRight'))]],
        colWidths=[120*mm, 54*mm],
    )
    hdr.setStyle(_banner_style(P))
    el.append(hdr)

    sub = Table(
        [[Paragraph('Audit Evidence Documentation — Confirmexa', _s(ss, 'SubLeft')),
          Paragraph(f'Batch: <b>{batch_id}</b>', _s(ss, 'SubRight'))]],
        colWidths=[120*mm, 54*mm],
    )
    sub.setStyle(_subbar_style(PD))
    el.append(sub)
    el.append(Spacer(1, 8*mm))

    # Batch Details
    el.append(_section_label('BATCH DETAILS', ss, PW))
    el.append(Spacer(1, 2*mm))

    details = [
        ('Batch ID',            batch_id),
        ('Client / Batch Name', client_name or '—'),
        ('Financial Year',      fy or '—'),
        ('Confirmation Type',   (batch.get('confirmation_type') or '').title() or '—'),
        ('Confirmation Date',   conf_date),
        ('Batch Status',        'FINALIZED'),
    ]
    det_table = Table(
        [[Paragraph(f'<b>{r[0]}</b>', _s(ss, 'Label')),
          Paragraph(str(r[1]), _s(ss, 'Val'))]
         for r in details],
        colWidths=[55*mm, 119*mm],
    )
    det_table.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (0, -1), _tint(_PRIMARY, 0.88)),
        ('BACKGROUND', (1, 0), (1, -1), LB),
        ('BOX',        (0, 0), (-1, -1), 1, P),
        ('INNERGRID',  (0, 0), (-1, -1), 0.5, BD),
        ('TOPPADDING',    (0, 0), (-1, -1), 6),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 6),
        ('LEFTPADDING',   (0, 0), (-1, -1), 10),
        ('VALIGN',        (0, 0), (-1, -1), 'MIDDLE'),
    ]))
    el.append(det_table)
    el.append(Spacer(1, 5*mm))

    # Finalization Details
    el.append(_section_label('FINALIZATION DETAILS', ss, PW))
    el.append(Spacer(1, 2*mm))

    total     = len(parties)
    confirmed = sum(1 for p in parties if p and p.get('status') == 'confirmed')
    disputed  = sum(1 for p in parties if p and p.get('status') == 'disputed')
    pending   = sum(1 for p in parties if p and p.get('status') in ('sent', 'reminder_sent', 'replied'))
    not_sent  = sum(1 for p in parties if p and p.get('status') in ('not_sent', 'send_failed'))
    conf_rate = f'{(confirmed / total * 100):.1f}%' if total else '—'

    fin_details = [
        ('Finalized By',       finalized_by or '—'),
        ('Finalized On',       now_str),
        ('Total Parties',      str(total)),
        ('Confirmed',          f'{confirmed} ({conf_rate})'),
        ('Disputed',           str(disputed)),
        ('Pending / Not Sent', f'{pending} / {not_sent}'),
        ('Finalization Notes', notes or '— No remarks provided —'),
    ]
    fin_table = Table(
        [[Paragraph(f'<b>{r[0]}</b>', _s(ss, 'Label')),
          Paragraph(str(r[1]), _s(ss, 'Val'))]
         for r in fin_details],
        colWidths=[55*mm, 119*mm],
    )
    fin_table.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (0, -1), _tint(_PRIMARY, 0.88)),
        ('BACKGROUND', (1, 0), (1, -1), colors.white),
        ('BOX',        (0, 0), (-1, -1), 1, P),
        ('INNERGRID',  (0, 0), (-1, -1), 0.5, BD),
        ('TOPPADDING',    (0, 0), (-1, -1), 6),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 6),
        ('LEFTPADDING',   (0, 0), (-1, -1), 10),
        ('VALIGN',        (0, 0), (-1, -1), 'MIDDLE'),
    ]))
    el.append(fin_table)

    # Unresolved alert
    unresolved = disputed + pending
    if unresolved > 0:
        el.append(Spacer(1, 4*mm))
        warn_box = Table(
            [[Paragraph(
                f'WARNING: This batch contains {unresolved} unresolved parties '
                f'({disputed} disputed + {pending} pending). These have been included '
                f'in the audit package as-is. Further follow-up may be required.',
                ParagraphStyle('_warn', parent=ss['Normal'], fontSize=9,
                               textColor=_hex('#92400E'), fontName='Helvetica'),
            )]],
            colWidths=[PW],
        )
        warn_box.setStyle(TableStyle([
            ('BACKGROUND',    (0, 0), (-1, -1), _tint(_WARNING, 0.85)),
            ('BOX',           (0, 0), (-1, -1), 1, WA),
            ('TOPPADDING',    (0, 0), (-1, -1), 10),
            ('BOTTOMPADDING', (0, 0), (-1, -1), 10),
            ('LEFTPADDING',   (0, 0), (-1, -1), 12),
            ('RIGHTPADDING',  (0, 0), (-1, -1), 12),
        ]))
        el.append(warn_box)

    el.append(Spacer(1, 8*mm))

    # Signature block
    el.append(_section_label('AUTHORIZED SIGNATORY', ss, PW))
    el.append(Spacer(1, 2*mm))

    sig_data = [
        [Paragraph('_' * 42, _s(ss, 'SigLine')), Paragraph('_' * 42, _s(ss, 'SigLine'))],
        [Paragraph('<b>Signature</b>', _s(ss, 'SigLabel')), Paragraph('<b>Name & Designation</b>', _s(ss, 'SigLabel'))],
        [Paragraph('', _s(ss, 'SigLabel')), Paragraph('', _s(ss, 'SigLabel'))],
        [Paragraph('_' * 42, _s(ss, 'SigLine')), Paragraph('_' * 32, _s(ss, 'SigLine'))],
        [Paragraph('<b>Organisation / Firm Name</b>', _s(ss, 'SigLabel')), Paragraph('<b>Date</b>', _s(ss, 'SigLabel'))],
    ]
    sig_table = Table(sig_data, colWidths=[87*mm, 87*mm])
    sig_table.setStyle(TableStyle([
        ('TOPPADDING',    (0, 0), (-1, -1), 8),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 8),
        ('LEFTPADDING',   (0, 0), (-1, -1), 0),
        ('VALIGN',        (0, 0), (-1, -1), 'BOTTOM'),
    ]))
    el.append(sig_table)

    el.append(Spacer(1, 6*mm))
    el.append(HRFlowable(width='100%', thickness=0.5, color=BD, spaceBefore=2*mm, spaceAfter=3*mm))
    el.append(Paragraph(
        'This certificate was auto-generated by Confirmexa. '
        'It is part of the audit evidence package and should be signed and retained for the audit file.',
        _s(ss, 'Footer'),
    ))

    doc = SimpleDocTemplate(
        str(fpath), pagesize=A4,
        leftMargin=18*mm, rightMargin=18*mm, topMargin=12*mm, bottomMargin=16*mm,
    )
    doc.build(el)
    logger.info(f'  Certificate: {filename}')
    return str(fpath)


# ═══════════════════════════════════════════════════════════════════════════════
# STEP 6 — CREATE ZIP PACKAGE
# ═══════════════════════════════════════════════════════════════════════════════

def _create_zip_package(source_dir: Path, zip_path: Path):
    with zipfile.ZipFile(str(zip_path), 'w', zipfile.ZIP_DEFLATED, allowZip64=True) as zf:
        for root, dirs, files in os.walk(str(source_dir)):
            root_path = Path(root)
            for fname in files:
                fpath   = root_path / fname
                arcname = fpath.relative_to(source_dir)
                zf.write(str(fpath), str(arcname))
    logger.info(f'  ZIP: {zip_path.name} ({zip_path.stat().st_size / 1024:.1f} KB)')


# ═══════════════════════════════════════════════════════════════════════════════
# PDF STYLE HELPERS
# ═══════════════════════════════════════════════════════════════════════════════

def _base_styles():
    ss = getSampleStyleSheet()

    def a(name, **kw):
        try:   ss.add(ParagraphStyle(name, parent=ss['Normal'], **kw))
        except Exception:
            pass  # style already registered in this process

    a('HdrTitle',    fontName='Helvetica-Bold', fontSize=14, textColor=WH)
    a('HdrRight',    fontName='Helvetica',      fontSize=8,  textColor=WH, alignment=TA_RIGHT)
    a('SubLeft',     fontName='Helvetica',      fontSize=8,  textColor=_hex('#C7D2FE'))
    a('SubRight',    fontName='Helvetica',      fontSize=8,  textColor=_hex('#C7D2FE'), alignment=TA_RIGHT)
    a('SectionHdr',  fontName='Helvetica-Bold', fontSize=9,  textColor=P)
    a('Label',       fontName='Helvetica-Bold', fontSize=8,  textColor=DK)
    a('Val',         fontName='Helvetica',      fontSize=8,  textColor=DK, leading=11)
    a('MetaLabel',   fontName='Helvetica-Bold', fontSize=8,  textColor=DK)
    a('MetaVal',     fontName='Helvetica',      fontSize=8,  textColor=DK, leading=11)
    a('Cell',        fontName='Helvetica',      fontSize=8,  textColor=DK, leading=10)
    a('CellAmt',     fontName='Helvetica-Bold', fontSize=8,  textColor=AC, alignment=TA_RIGHT, leading=10)
    a('CellAmtDiff', fontName='Helvetica-Bold', fontSize=9,  textColor=DA, alignment=TA_RIGHT, leading=11)
    a('CellSm',      fontName='Helvetica',      fontSize=7,  textColor=DK, leading=9)
    a('CellSmAmt',   fontName='Helvetica-Bold', fontSize=7,  textColor=AC, alignment=TA_RIGHT, leading=9)
    a('Note',        fontName='Helvetica',      fontSize=7,  textColor=GY, leading=10)
    a('BodyText',    fontName='Helvetica',      fontSize=7.5, textColor=DK, leading=10)
    a('Footer',      fontName='Helvetica',      fontSize=7,  textColor=GY, alignment=TA_CENTER)
    a('SigLine',     fontName='Helvetica',      fontSize=8,  textColor=GY)
    a('SigLabel',    fontName='Helvetica-Bold', fontSize=8,  textColor=GY)
    return ss


def _s(ss, name):
    try:   return ss[name]
    except: return ss['Normal']


def _th(text, ss):
    """Table header cell (white bold on dark background)."""
    return Paragraph(f'<b>{text}</b>',
                     ParagraphStyle('_th', parent=ss['Normal'],
                                    fontName='Helvetica-Bold', fontSize=8,
                                    textColor=WH, leading=10))


def _banner_style(bg=None):
    bg = bg or P
    return TableStyle([
        ('BACKGROUND',    (0, 0), (-1, -1), bg),
        ('VALIGN',        (0, 0), (-1, -1), 'MIDDLE'),
        ('TOPPADDING',    (0, 0), (-1, -1), 12),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 12),
        ('LEFTPADDING',   (0, 0), (0,  0),  16),
        ('RIGHTPADDING',  (0, 0), (-1, -1), 12),
    ])


def _subbar_style(bg=None):
    bg = bg or PD
    return TableStyle([
        ('BACKGROUND',    (0, 0), (-1, -1), bg),
        ('VALIGN',        (0, 0), (-1, -1), 'MIDDLE'),
        ('TOPPADDING',    (0, 0), (-1, -1), 5),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 5),
        ('LEFTPADDING',   (0, 0), (0,  0),  16),
        ('RIGHTPADDING',  (0, 0), (-1, -1), 12),
    ])


def _section_label(text, ss, PW):
    tbl = Table(
        [['', Paragraph(f'<b>{text}</b>', _s(ss, 'SectionHdr'))]],
        colWidths=[4*mm, PW - 4*mm],
    )
    tbl.setStyle(TableStyle([
        ('BACKGROUND',    (0, 0), (0, -1), P),
        ('TOPPADDING',    (0, 0), (-1, -1), 4),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 4),
        ('LEFTPADDING',   (1, 0), (1,  -1), 8),
        ('LEFTPADDING',   (0, 0), (0,  -1), 0),
    ]))
    return tbl


def _timeline_style(hdr_bg, row_bg):
    return TableStyle([
        ('BACKGROUND',     (0, 0), (-1,  0), hdr_bg),
        ('BOX',            (0, 0), (-1, -1), 1, hdr_bg),
        ('INNERGRID',      (0, 0), (-1, -1), 0.3, BD),
        ('TOPPADDING',     (0, 0), (-1, -1), 4),
        ('BOTTOMPADDING',  (0, 0), (-1, -1), 4),
        ('LEFTPADDING',    (0, 0), (-1, -1), 5),
        ('RIGHTPADDING',   (0, 0), (-1, -1), 5),
        ('VALIGN',         (0, 0), (-1, -1), 'TOP'),
        ('ROWBACKGROUNDS', (0, 1), (-1, -1), [row_bg, colors.white]),
    ])


def _data_table_style(hdr_bg, row_bg):
    return TableStyle([
        ('BACKGROUND',     (0, 0), (-1,  0), hdr_bg),
        ('BOX',            (0, 0), (-1, -1), 1, hdr_bg),
        ('INNERGRID',      (0, 0), (-1, -1), 0.3, BD),
        ('TOPPADDING',     (0, 0), (-1, -1), 4),
        ('BOTTOMPADDING',  (0, 0), (-1, -1), 4),
        ('LEFTPADDING',    (0, 0), (-1, -1), 5),
        ('RIGHTPADDING',   (0, 0), (-1, -1), 5),
        ('VALIGN',         (0, 0), (-1, -1), 'MIDDLE'),
        ('ROWBACKGROUNDS', (0, 1), (-1, -1), [row_bg, colors.white]),
    ])


def _stat_cell(label, value, color, ss):
    tbl = Table(
        [[Paragraph(f'<b>{value}</b>',
                    ParagraphStyle('_sv', parent=ss['Normal'], fontSize=18,
                                   fontName='Helvetica-Bold', textColor=color,
                                   alignment=TA_CENTER))],
         [Paragraph(label,
                    ParagraphStyle('_sl', parent=ss['Normal'], fontSize=8,
                                   textColor=GY, alignment=TA_CENTER))]],
        colWidths=[54*mm],
    )
    tbl.setStyle(TableStyle([
        ('BOX',           (0, 0), (-1, -1), 1, BD),
        ('TOPPADDING',    (0, 0), (-1, -1), 8),
        ('BOTTOMPADDING', (0, -1), (-1, -1), 8),
        ('LEFTPADDING',   (0, 0), (-1, -1), 4),
        ('RIGHTPADDING',  (0, 0), (-1, -1), 4),
        ('BACKGROUND',    (0, 0), (-1, -1), LB),
    ]))
    return tbl


def _status_color(status):
    return {
        'confirmed':    SU,
        'disputed':     DA,
        'sent':         AC,
        'reminder_sent': WA,
        'replied':      WA,
        'not_sent':     GY,
        'send_failed':  DA,
    }.get(status, GY)


# ── Value / formatting helpers ────────────────────────────────────────────────

def _nv(v, default='—'):
    """Return value or default if None / empty."""
    if v is None or v == '':
        return default
    return str(v)


def _fmta_plain(v) -> str:
    """Format a number with commas and 2 dp, no currency prefix."""
    try:
        v = float(v)
        return f'({abs(v):,.2f})' if v < 0 else f'{v:,.2f}'
    except Exception:
        return '0.00'


def _fmtd(d) -> str:
    if not d:
        return '—'
    try:
        return datetime.strptime(str(d)[:10], '%Y-%m-%d').strftime('%d-%b-%Y')
    except Exception:
        return str(d)


def _fmtdt(d) -> str:
    if not d:
        return '—'
    for fmt in ('%Y-%m-%dT%H:%M:%S', '%Y-%m-%d %H:%M:%S'):
        try:
            return datetime.strptime(str(d)[:19], fmt).strftime('%d-%b-%Y %H:%M')
        except Exception:
            pass
    return str(d)


def _safe(name: str) -> str:
    if not name:
        return 'Unknown'
    cleaned = ''.join(c for c in name if c.isalnum() or c in ' _-.()').strip()
    return cleaned or 'Unknown'

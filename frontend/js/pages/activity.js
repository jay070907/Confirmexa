/**
 * Activity Log Page — Email communication tracking logic.
 */

const ActivityPage = {
    async render() {
        const content = document.getElementById('page-content');
        content.innerHTML = Components.loadingState();

        try {
            // Fetch activities and filter to focus purely on mail operations (including reconciliation replies)
            const allActivities = await API.getActivity(500);
            const mailActions = ['EMAILS_SENT', 'BATCH_EMAIL_SENT', 'REPLY_RECEIVED', 'REMINDER_SENT', 'RECONCILIATION_REPLY_RECEIVED'];
            const activities = allActivities.filter(a => mailActions.includes(a.action));

            content.innerHTML = `
                <div class="animate-fadeIn" style="display:flex; flex-direction:column; gap:24px;">
                    <!-- Sleek Page Header -->
                    <div style="background: linear-gradient(to right, var(--color-primary-50), transparent); padding: 16px 24px; border-radius: 12px; border: 1px solid var(--color-primary-100);">
                        <p style="margin:0; font-size:0.95rem; color:var(--color-neutral-600); line-height:1.5;">
                            A comprehensive trail of all outbound mail, received replies, and reminders across your batches.
                        </p>
                    </div>

                    <!-- Activity Log Table Card -->
                    <div class="card" style="padding:0; overflow:hidden; border: 1px solid var(--color-neutral-200); box-shadow: 0 4px 12px -2px rgba(0,0,0,0.03);">
                        <div style="display:flex; justify-content:space-between; align-items:center; padding:16px 24px; border-bottom:1px solid var(--color-neutral-100); background:var(--color-neutral-50);">
                            <div style="display:flex; align-items:center; gap:10px;">
                                <h3 style="margin:0; font-size:1.05rem; font-weight:600; color:var(--color-neutral-800);">Activity Stream</h3>
                                <span style="background:white; border:1px solid var(--color-neutral-200); padding:2px 8px; border-radius:12px; font-size:0.75rem; font-weight:600; color:var(--color-neutral-600); box-shadow:0 1px 2px rgba(0,0,0,0.02);">${activities?.length || 0} Events</span>
                            </div>
                            <button id="btn-poll-now" class="btn btn-secondary btn-sm" onclick="ActivityPage.handlePollNow(this)" title="Fetch New Replies" style="background:white; border:1px solid var(--color-neutral-200); color:var(--color-neutral-700); box-shadow: 0 1px 2px rgba(0,0,0,0.03);">
                                <i data-lucide="refresh-cw" style="width:14px;height:14px;"></i> Sync & Poll
                            </button>
                        </div>
                        
                        <div class="data-table-wrapper" style="max-height:650px; overflow-y:auto; scrollbar-width: thin; scrollbar-color: var(--color-neutral-300) transparent;">
                            <table class="data-table" id="activity-table" style="width:100%; border-collapse:collapse;">
                                <thead style="position:sticky; top:0; background:var(--color-neutral-50); z-index:10; border-bottom:2px solid var(--color-neutral-200);">
                                    <tr>
                                        <th style="padding:16px 24px; font-size:0.75rem; font-weight:600; color:var(--color-neutral-500); text-transform:uppercase; letter-spacing:0.05em; text-align:left; width:160px;">Date & Time</th>
                                        <th style="padding:16px 24px; font-size:0.75rem; font-weight:600; color:var(--color-neutral-500); text-transform:uppercase; letter-spacing:0.05em; text-align:left; width:180px;">Event Type</th>
                                        <th style="padding:16px 24px; font-size:0.75rem; font-weight:600; color:var(--color-neutral-500); text-transform:uppercase; letter-spacing:0.05em; text-align:left;">Batch Reference</th>
                                        <th style="padding:16px 24px; font-size:0.75rem; font-weight:600; color:var(--color-neutral-500); text-transform:uppercase; letter-spacing:0.05em; text-align:left;">Party</th>
                                        <th style="padding:16px 24px; font-size:0.75rem; font-weight:600; color:var(--color-neutral-500); text-transform:uppercase; letter-spacing:0.05em; text-align:left;">Activity Details</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${this._renderActivityRows(activities)}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            `;

            lucide.createIcons();

        } catch (err) {
            content.innerHTML = Components.emptyState('alert-circle', 'Error loading activities', err.message);
            lucide.createIcons();
        }
    },

    async handlePollNow(btn) {
        btn.disabled = true;
        const originalHtml = btn.innerHTML;
        btn.innerHTML = '<div class="spinner" style="width:14px;height:14px;border-width:2px;display:inline-block;margin-right:6px;vertical-align:middle;"></div><span style="vertical-align:middle;">Polling...</span>';
        
        try {
            const result = await API.pollNow();
            const pr = result.last_poll_result || {};
            Toast.success('Poll Complete', `${pr.total || 0} emails found, ${pr.matched || 0} matched.`);
            await this.render();
        } catch (err) {
            Toast.error('Poll Error', err.message);
            btn.disabled = false;
            btn.innerHTML = originalHtml;
            lucide.createIcons();
        }
    },

    _renderActivityRows(activities) {
        if (!activities || !activities.length) {
            return `<tr><td colspan="5" style="padding:64px 24px; text-align:center;">
                <div style="display:flex; flex-direction:column; align-items:center; gap:16px;">
                    <div style="background:var(--color-neutral-50); padding:20px; border-radius:50%; border:1px dashed var(--color-neutral-300);">
                        <i data-lucide="wind" style="width:40px; height:40px; color:var(--color-neutral-400);"></i>
                    </div>
                    <div style="display:flex; flex-direction:column; gap:4px;">
                        <span style="font-size:1.1rem; font-weight:600; color:var(--color-neutral-800);">No Mail Activity Yet</span>
                        <span style="font-size:0.9rem; color:var(--color-neutral-500);">Sent emails and received replies will appear here.</span>
                    </div>
                </div>
            </td></tr>`;
        }

        const actionMeta = {
            'EMAILS_SENT': { icon: 'send', label: 'Mail Sent', color: 'var(--color-success-700)', bg: 'var(--color-success-50)', border: 'var(--color-success-200)' },
            'REPLY_RECEIVED': { icon: 'corner-down-left', label: 'Reply Received', color: 'var(--color-primary-700)', bg: 'var(--color-primary-50)', border: 'var(--color-primary-200)' },
            'RECONCILIATION_REPLY_RECEIVED': { icon: 'corner-down-left', label: 'Reco Reply', color: 'var(--color-primary-700)', bg: 'var(--color-primary-50)', border: 'var(--color-primary-200)' },
            'REMINDER_SENT': { icon: 'bell-ring', label: 'Reminder', color: 'var(--color-warning-700)', bg: 'var(--color-warning-50)', border: 'var(--color-warning-200)' },
            'BATCH_EMAIL_SENT': { icon: 'send', label: 'Mail Sent', color: 'var(--color-success-700)', bg: 'var(--color-success-50)', border: 'var(--color-success-200)' },
        };

        return activities.map(a => {
            const meta = actionMeta[a.action] || { icon: 'activity', label: (a.action || 'Event').replace(/_/g, ' '), color: 'var(--color-neutral-700)', bg: 'var(--color-neutral-50)', border: 'var(--color-neutral-200)' };

            // Format UI details from JSON
            let detailHtml = '';
            if (a.details) {
                try {
                    const d = typeof a.details === 'string' ? JSON.parse(a.details) : a.details;
                    
                    if (a.action === 'EMAILS_SENT' || a.action === 'BATCH_EMAIL_SENT') {
                         detailHtml = `
                             <div style="display:flex; gap:8px; flex-wrap:wrap;">
                                <div style="display:flex; align-items:center; gap:6px; padding:4px 10px; border-radius:8px; background:var(--color-success-50); border:1px solid var(--color-success-100); color:var(--color-success-800); font-size:0.8rem; font-weight:600; box-shadow:0 1px 2px rgba(0,0,0,0.02);">
                                    <i data-lucide="check-circle-2" style="width:14px;height:14px; color:var(--color-success-600);"></i> Sent: ${d.sent || 0}
                                </div>
                                <div style="display:flex; align-items:center; gap:6px; padding:4px 10px; border-radius:8px; background:var(--color-danger-50); border:1px solid var(--color-danger-100); color:var(--color-danger-800); font-size:0.8rem; font-weight:600; box-shadow:0 1px 2px rgba(0,0,0,0.02);">
                                    <i data-lucide="x-circle" style="width:14px;height:14px; color:var(--color-danger-600);"></i> Failed: ${d.failed || 0}
                                </div>
                                <div style="display:flex; align-items:center; gap:6px; padding:4px 10px; border-radius:8px; background:var(--color-neutral-50); border:1px solid var(--color-neutral-200); color:var(--color-neutral-700); font-size:0.8rem; font-weight:600; box-shadow:0 1px 2px rgba(0,0,0,0.02);">
                                    <i data-lucide="skip-forward" style="width:14px;height:14px; color:var(--color-neutral-500);"></i> Skipped: ${d.skipped || 0}
                                </div>
                             </div>
                         `;
                    } else if (a.action === 'REPLY_RECEIVED' || a.action === 'RECONCILIATION_REPLY_RECEIVED') {
                         detailHtml = `
                             <div style="display:flex;flex-direction:column;gap:8px;">
                                 <div style="font-size:0.85rem; color:var(--color-neutral-700); display:flex; align-items:center; gap:6px;">
                                     <div style="background:var(--color-neutral-100); padding:4px; border-radius:4px;"><i data-lucide="user" style="width:12px;height:12px;color:var(--color-neutral-600);"></i></div>
                                     <span style="font-weight:600; color:var(--color-neutral-900);">${d.from || 'Unknown'}</span>
                                 </div>
                                 <div style="display:flex; gap:8px;">
                                    <span style="display:flex; align-items:center; gap:4px; padding:2px 10px; border-radius:12px; background:var(--color-primary-50); border:1px solid var(--color-primary-100); color:var(--color-primary-800); font-size:0.75rem; font-weight:600; text-transform:capitalize;">
                                        <i data-lucide="info" style="width:12px;height:12px; color:var(--color-primary-600);"></i> ${d.status || 'replied'}
                                    </span>
                                    ${d.has_attachments ? `
                                    <span style="display:flex; align-items:center; gap:4px; padding:2px 10px; border-radius:12px; background:var(--color-neutral-50); border:1px solid var(--color-neutral-200); color:var(--color-neutral-700); font-size:0.75rem; font-weight:600;">
                                        <i data-lucide="paperclip" style="width:12px;height:12px; color:var(--color-neutral-500);"></i> Attached
                                    </span>
                                    ` : ''}
                                 </div>
                             </div>
                         `;
                    } else if (a.action === 'REMINDER_SENT') {
                         const ordinals = ['Initial', 'First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh'];
                         const levelText = (d.level > 0 && d.level < ordinals.length) ? ordinals[d.level] + ' Reminder' : 'Level ' + (d.level || 1) + ' Reminder';
                         detailHtml = `
                             <div style="display:flex; align-items:center; gap:10px;">
                                 <span style="display:flex; align-items:center; gap:4px; padding:4px 10px; border-radius:8px; background:var(--color-warning-50); border:1px solid var(--color-warning-200); color:var(--color-warning-800); font-size:0.8rem; font-weight:700; box-shadow:0 1px 2px rgba(0,0,0,0.02);">
                                     <i data-lucide="bell" style="width:14px;height:14px; color:var(--color-warning-600);"></i> ${levelText}
                                 </span>
                                 <span style="font-size:0.85rem; color:var(--color-neutral-600); display:flex; align-items:center; gap:6px;">
                                     <i data-lucide="arrow-right" style="width:14px;height:14px;color:var(--color-neutral-400);"></i>
                                     <span style="font-weight:500;">${d.to || 'Unknown'}</span>
                                 </span>
                             </div>
                         `;
                    } else {
                         const str = JSON.stringify(d);
                         detailHtml = `<div style="font-size:0.85rem; color:var(--color-neutral-600); max-width:300px; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; font-family:var(--font-mono, monospace); padding:6px 10px; background:var(--color-neutral-50); border:1px solid var(--color-neutral-200); border-radius:6px;">${str}</div>`;
                    }
                } catch { 
                    const str = String(a.details);
                    detailHtml = `<div style="font-size:0.8rem; color:var(--color-neutral-600);">${str}</div>`;
                }
            } else {
                detailHtml = '<span style="font-size:0.8rem; color:var(--color-neutral-400); font-style:italic;">No details added</span>';
            }

            // Format timestamp into Date and Time parts
            const dateObj = new Date(a.created_at);
            const dateStr = dateObj.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
            const timeStr = dateObj.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });

            return `
                <tr style="border-bottom: 1px solid var(--color-neutral-100); transition: background-color 0.15s ease;">
                    <td style="padding:16px 24px; vertical-align:top;">
                        <div style="display:flex; flex-direction:column; gap:4px;">
                            <span style="font-size:0.875rem; font-weight:600; color:var(--color-neutral-800);">${dateStr}</span>
                            <span style="font-size:0.75rem; color:var(--color-neutral-500); display:flex; align-items:center; gap:4px;">
                                <i data-lucide="clock" style="width:12px; height:12px;"></i> ${timeStr}
                            </span>
                        </div>
                    </td>
                    <td style="padding:16px 24px; vertical-align:top;">
                        <div style="display:flex; align-items:center; gap:6px; padding:4px 10px; border-radius:16px; background:${meta.bg}; border:1px solid ${meta.border}; width:fit-content; box-shadow:0 1px 2px rgba(0,0,0,0.02);">
                            <i data-lucide="${meta.icon}" style="width:14px;height:14px;color:${meta.color}"></i>
                            <span style="font-size:0.8rem; font-weight:600; color:${meta.color};">${meta.label}</span>
                        </div>
                    </td>
                    <td style="padding:16px 24px; vertical-align:top;">
                        <div style="display:flex; flex-direction:column; gap:6px;">
                            <span style="font-size:0.875rem; font-weight:600; color:var(--color-neutral-900);">${a.client_name || '—'}</span>
                            ${a.batch_id ? `<span style="font-size:0.7rem; font-family:var(--font-mono, monospace); color:var(--color-neutral-600); background:var(--color-neutral-100); padding:2px 8px; border-radius:4px; width:fit-content; border:1px solid var(--color-neutral-200);">${a.batch_id}</span>` : ''}
                        </div>
                    </td>
                    <td style="padding:16px 24px; vertical-align:top;">
                        <div style="display:flex; align-items:center; gap:8px;">
                            <div style="width:28px; height:28px; border-radius:50%; background:var(--color-primary-50); border:1px solid var(--color-primary-100); display:flex; align-items:center; justify-content:center; color:var(--color-primary-700);">
                                <i data-lucide="building" style="width:14px;height:14px;"></i>
                            </div>
                            <span style="font-size:0.875rem; font-weight:500; color:var(--color-neutral-800);">
                                ${a.party_name || '—'}
                            </span>
                        </div>
                    </td>
                    <td style="padding:16px 24px; vertical-align:top;">
                        ${detailHtml}
                    </td>
                </tr>
            `;
        }).join('');
    }
};

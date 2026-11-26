/**
 * Dashboard Page — Command Center overview.
 *
 * Widgets rendered:
 *  1. Welcome header
 *  2. Quick Actions Strip         (Widget 4)
 *  3. Extended KPI Cards          (Widget 2 — Active Batches, Total Parties,
 *                                  Sent, Replied Today, Confirmed, Disputed, Dispute Rate)
 *  4. Middle row:
 *       Left  (60%) — Confirmation Health per Batch (Widget 5)
 *       Right (40%) — Recent Activity Feed (Widget 3) + Response Rate Ring
 */

const DashboardPage = {

    async render() {
        const content = document.getElementById('page-content');
        content.innerHTML = Components.loadingState();

        try {
            const data = await API.dashboardSummary();

            const s = data.summary || {};
            const batches = data.batches || [];
            const activity = data.recent_activity || [];

            content.innerHTML = `
                <div class="animate-fadeIn">
                    ${this._renderHeader()}
                    <div class="db-mid-layout">
                        ${this._renderHealthChart(batches)}
                        <div class="db-right-col">
                            ${this._renderActivityFeed(activity)}
                            ${this._renderResponseRing(s)}
                        </div>
                    </div>
                </div>
            `;

            lucide.createIcons();
        } catch (err) {
            content.innerHTML = Components.emptyState(
                'wifi-off',
                'Connection Error',
                `Could not load dashboard data. ${err.message}`
            );
            lucide.createIcons();
        }
    },


    // ──────────────────────────────────────────────
    // Header — Greeting + Action Pills
    // ──────────────────────────────────────────────
    _renderHeader() {
        return `
            <div class="dashboard-welcome" style="margin-bottom:24px; align-items:flex-start;">
                <div class="welcome-text">
                    <h2>Good ${this._getGreeting()} 👋</h2>
                    <p style="font-size:0.875rem;color:var(--color-neutral-500);margin-top:2px;">Here's your confirmation command center</p>
                </div>
                <div class="db-header-actions">
                    <button class="db-header-btn db-header-btn--primary"
                            onclick="App.navigate('/batches'); setTimeout(() => BatchesPage.openNewBatchModal(), 350)">
                        <i data-lucide="plus"></i> New Batch
                    </button>
                    <button class="db-header-btn" id="db-poll-btn" onclick="DashboardPage.handlePollNow(this)">
                        <i data-lucide="refresh-cw"></i> Poll Replies
                    </button>
                    <button class="db-header-btn" onclick="App.navigate('/evidence')">
                        <i data-lucide="folder-archive"></i> Evidence
                    </button>
                    <button class="db-header-btn" onclick="if(typeof ConfigurationPage !== 'undefined'){ConfigurationPage._activeTab = 'pdf';} App.navigate('/configuration')">
                        <i data-lucide="layout-template"></i> Templates
                    </button>
                </div>
            </div>
        `;
    },

    // ──────────────────────────────────────────────
    // WIDGET 5 — Confirmation Health per Batch
    // ──────────────────────────────────────────────
    _renderHealthChart(batches) {
        const legend = `
            <div class="db-health-legend">
                <span class="db-health-legend-item">
                    <span class="db-health-legend-dot" style="background:var(--color-success-500)"></span>Confirmed
                </span>
                <span class="db-health-legend-item">
                    <span class="db-health-legend-dot" style="background:var(--color-danger-500)"></span>Disputed
                </span>
                <span class="db-health-legend-item">
                    <span class="db-health-legend-dot" style="background:#f59e0b"></span>Reminder
                </span>
                <span class="db-health-legend-item">
                    <span class="db-health-legend-dot" style="background:#7dd3fc"></span>Sent
                </span>
                <span class="db-health-legend-item">
                    <span class="db-health-legend-dot" style="background:var(--color-neutral-200)"></span>Not Sent
                </span>
            </div>
        `;

        let body;
        if (!batches.length) {
            body = `
                <div style="padding:48px 20px; text-align:center; color:var(--color-neutral-400);">
                    <i data-lucide="layers" style="width:32px;height:32px;opacity:0.3;display:block;margin:0 auto 12px;"></i>
                    <div style="font-size:0.875rem;">No batches yet — create one to get started.</div>
                </div>`;
        } else {
            body = batches.map(b => this._renderHealthRow(b)).join('');
        }

        return `
            <div class="db-health-card">
                <div class="db-health-header">
                    <div class="db-health-title">
                        <i data-lucide="bar-chart-2" style="width:16px;height:16px;color:var(--color-primary-500)"></i>
                        Confirmation Health
                        <span style="background:var(--color-neutral-100);border:1px solid var(--color-neutral-200);padding:2px 8px;border-radius:var(--radius-full);font-size:0.7rem;font-weight:600;color:var(--color-neutral-500);">${batches.length} batches</span>
                    </div>
                    ${legend}
                </div>
                <div class="db-health-body">
                    ${body}
                </div>
            </div>
        `;
    },

    _renderHealthRow(b) {
        const total = b.total_parties || 0;
        const confirmed = b.confirmed_count || 0;
        const disputed = b.disputed_count || 0;
        const pending = b.pending_count || 0;   // sent + reminder_sent (awaiting reply)
        const sent = (b.sent_count || 0) - confirmed - disputed - pending;
        const notSent = total - (b.sent_count || 0);
        const responded = confirmed + disputed;
        const pctResp = total > 0 ? Math.round((responded / total) * 100) : 0;

        const pct = v => total > 0 ? ((v / total) * 100).toFixed(1) : 0;

        // Clamp reminder_sent inside pending if we can't distinguish (use pending as reminder proxy)
        const reminderPct = pct(pending);
        const sentPct = pct(Math.max(sent, 0));
        const notSentPct = pct(Math.max(notSent, 0));

        const typeLabel = (b.confirmation_type || 'debtors').charAt(0).toUpperCase() +
            (b.confirmation_type || 'debtors').slice(1);

        const statColor = confirmed > 0
            ? 'var(--color-success-600)'
            : (disputed > 0 ? 'var(--color-danger-600)' : 'var(--color-neutral-300)');
        const statLabel = confirmed > 0 ? 'confirmed' : (disputed > 0 ? 'disputed' : 'no reply');
        const statVal = confirmed > 0 ? confirmed : (disputed > 0 ? disputed : pending);

        return `
            <div class="db-health-row" onclick="App.navigate('/batches/${b.batch_id}')">
                <div class="db-health-info">
                    <div class="db-health-batch-name" title="${b.client_name}">${b.client_name}</div>
                    <div class="db-health-batch-meta">
                        <span>${b.batch_id}</span>
                        <span>·</span>
                        <span>FY ${b.financial_year}</span>
                        <span class="db-health-batch-badge">${typeLabel}</span>
                    </div>
                </div>
                <div class="db-health-bar-col">
                    <div class="db-health-bar">
                        <div class="db-health-seg db-health-seg--confirmed" style="width:${pct(confirmed)}%" title="${confirmed} confirmed"></div>
                        <div class="db-health-seg db-health-seg--disputed"  style="width:${pct(disputed)}%"  title="${disputed} disputed"></div>
                        <div class="db-health-seg db-health-seg--reminder"  style="width:${reminderPct}%"    title="${pending} pending/reminder"></div>
                        <div class="db-health-seg db-health-seg--sent"      style="width:${sentPct}%"        title="Sent, awaiting reply"></div>
                        <div class="db-health-seg db-health-seg--notsent"   style="width:${notSentPct}%"     title="${notSent} not sent"></div>
                    </div>
                    <div class="db-health-bar-labels">
                        <span class="db-health-pct">${pctResp}% responded</span>
                        <span class="db-health-counts">${responded} / ${total} parties</span>
                    </div>
                </div>
                <div class="db-health-stat">
                    <div class="db-health-stat-val" style="color:${statColor}">${statVal}</div>
                    <div class="db-health-stat-lbl">${statLabel}</div>
                </div>
            </div>
        `;
    },

    // ──────────────────────────────────────────────
    // WIDGET 3 — Recent Activity Feed
    // ──────────────────────────────────────────────
    _renderActivityFeed(activities) {
        const actionMeta = {
            'EMAILS_SENT': { icon: 'send', badge: 'Mail Sent', badgeClass: 'sent', iconClass: 'sent' },
            'BATCH_EMAIL_SENT': { icon: 'send', badge: 'Mail Sent', badgeClass: 'sent', iconClass: 'sent' },
            'REPLY_RECEIVED': { icon: 'corner-down-left', badge: 'Reply', badgeClass: 'reply', iconClass: 'reply' },
            'RECONCILIATION_REPLY_RECEIVED': { icon: 'corner-down-left', badge: 'Reco Reply', badgeClass: 'reco', iconClass: 'reco' },
            'REMINDER_SENT': { icon: 'bell-ring', badge: 'Reminder', badgeClass: 'reminder', iconClass: 'reminder' },
            'BATCH_CREATED': { icon: 'plus-circle', badge: 'New Batch', badgeClass: 'system', iconClass: 'system' },
            'PARTY_STATUS_CHANGED': { icon: 'refresh-cw', badge: 'Status Update', badgeClass: 'system', iconClass: 'system' },
        };

        // Filter to meaningful events only (show last 8)
        const feedActions = ['EMAILS_SENT', 'BATCH_EMAIL_SENT', 'REPLY_RECEIVED',
            'RECONCILIATION_REPLY_RECEIVED', 'REMINDER_SENT',
            'BATCH_CREATED'];
        const items = (activities || [])
            .filter(a => feedActions.includes(a.action))
            .slice(0, 8);

        let bodyHtml;
        if (!items.length) {
            bodyHtml = `
                <div class="db-feed-empty">
                    <i data-lucide="inbox" style="width:28px;height:28px;display:block;margin:0 auto 10px;opacity:0.3;"></i>
                    No recent email activity
                </div>`;
        } else {
            bodyHtml = items.map(a => {
                const meta = actionMeta[a.action] || {
                    icon: 'activity', badge: a.action.replace(/_/g, ' '),
                    badgeClass: 'system', iconClass: 'system'
                };

                // Build detail line from JSON details
                let detailLine = '';
                if (a.details) {
                    try {
                        const d = typeof a.details === 'string' ? JSON.parse(a.details) : a.details;
                        if (a.action === 'EMAILS_SENT' || a.action === 'BATCH_EMAIL_SENT') {
                            detailLine = `Sent ${d.sent || 0}, Failed ${d.failed || 0}`;
                        } else if (a.action === 'REPLY_RECEIVED') {
                            detailLine = d.from ? `From: ${d.from}` : '';
                        } else if (a.action === 'REMINDER_SENT') {
                            const levels = ['', 'First', 'Second', 'Third', 'Fourth'];
                            detailLine = `${levels[d.level] || 'Level ' + d.level} reminder`;
                        }
                    } catch (_) { }
                }

                const partyName = a.party_name || (a.action === 'EMAILS_SENT' ? 'Batch send' : '—');
                const batchRef = a.client_name || '';

                return `
                    <div class="db-feed-item">
                        <div class="db-feed-icon-wrap db-icon--${meta.iconClass}">
                            <i data-lucide="${meta.icon}"></i>
                        </div>
                        <div class="db-feed-content">
                            <div class="db-feed-top-row">
                                <span class="db-feed-party">${partyName}</span>
                                <span class="db-feed-badge db-badge--${meta.badgeClass}">${meta.badge}</span>
                            </div>
                            <div class="db-feed-detail">
                                ${batchRef ? `<span style="font-weight:500;color:var(--color-neutral-600);">${batchRef}</span>` : ''}
                                ${detailLine ? `<span style="color:var(--color-neutral-400);">${detailLine}</span>` : ''}
                            </div>
                        </div>
                        <div class="db-feed-time">${Components.timeAgo(a.created_at)}</div>
                    </div>
                `;
            }).join('');
        }

        return `
            <div class="db-feed-card">
                <div class="db-feed-header">
                    <div class="db-feed-title">
                        <i data-lucide="activity" style="width:15px;height:15px;color:var(--color-primary-500)"></i>
                        Recent Activity
                    </div>
                    <button class="btn btn-ghost btn-sm" onclick="App.navigate('/activity')" style="font-size:0.75rem;">
                        View All <i data-lucide="arrow-right" style="width:12px;height:12px;"></i>
                    </button>
                </div>
                <div class="db-feed-body">
                    ${bodyHtml}
                </div>
            </div>
        `;
    },

    // ──────────────────────────────────────────────
    // Response Rate Ring (existing, kept as-is)
    // ──────────────────────────────────────────────
    _renderResponseRing(s) {
        // sent_count = everyone emailed (includes confirmed + disputed + still-awaiting)
        // confirmed_count / disputed_count = subsets of sent_count
        const totalEmailed = s.total_sent || 0;
        const totalConfirmed = s.total_confirmed || 0;
        const totalDisputed = s.total_disputed || 0;
        const totalResponded = totalConfirmed + totalDisputed;
        const totalAwaiting = totalEmailed - totalResponded;   // sent but no reply yet

        const responseRate = totalEmailed > 0 ? Math.round((totalResponded / totalEmailed) * 100) : 0;
        const confirmPct = totalResponded > 0 ? Math.round((totalConfirmed / totalResponded) * 100) : 0;
        const disputePct = totalResponded > 0 ? (100 - confirmPct) : 0;
        const awaitingPct = totalEmailed > 0 ? Math.round((totalAwaiting / totalEmailed) * 100) : 0;

        // Ring colour: green if high response, amber if mid, red if low
        const ringColor = responseRate >= 70
            ? 'var(--color-success-500)'
            : responseRate >= 40
                ? '#f59e0b'
                : 'var(--color-danger-500)';

        const circumference = 326.7; // 2π × r52

        const absConfirmed = totalEmailed > 0 ? totalConfirmed : 0;
        const absDisputed = totalEmailed > 0 ? totalDisputed : 0;
        const absAwaiting = totalEmailed > 0 ? totalAwaiting : 0;

        return `
            <div class="info-card">
                <div class="info-card-header">
                    <h3 class="info-card-title" style="display:flex;align-items:center;gap:7px;">
                        <i data-lucide="pie-chart" style="width:15px;height:15px;color:var(--color-primary-500)"></i>
                        Response Rate
                    </h3>
                    <span style="font-size:0.7rem;color:var(--color-neutral-400);">${totalEmailed} emailed</span>
                </div>
                <div class="rate-display">
                    <div class="rate-ring" style="--ring-color:${ringColor}">
                        <svg viewBox="0 0 120 120" class="rate-ring-svg">
                            <circle class="rate-ring-bg"   cx="60" cy="60" r="52" />
                            <circle class="rate-ring-fill" cx="60" cy="60" r="52"
                                    style="stroke-dasharray:${responseRate * (circumference / 100)} ${circumference};stroke:${ringColor}" />
                        </svg>
                        <div class="rate-ring-value">${responseRate}%</div>
                    </div>
                    <div class="rate-breakdown">
                        <div class="rate-item">
                            <span class="rate-dot" style="background:var(--color-success-500)"></span>
                            <span class="text-sm">Confirmed</span>
                            <span class="text-sm font-semibold">${absConfirmed} &nbsp;<span style="color:var(--color-neutral-400);font-weight:400;">(${confirmPct}%)</span></span>
                        </div>
                        <div class="rate-item">
                            <span class="rate-dot" style="background:var(--color-danger-500)"></span>
                            <span class="text-sm">Disputed</span>
                            <span class="text-sm font-semibold">${absDisputed} &nbsp;<span style="color:var(--color-neutral-400);font-weight:400;">(${disputePct}%)</span></span>
                        </div>
                        <div class="rate-item">
                            <span class="rate-dot" style="background:var(--color-neutral-300)"></span>
                            <span class="text-sm">No Reply</span>
                            <span class="text-sm font-semibold">${absAwaiting} &nbsp;<span style="color:var(--color-neutral-400);font-weight:400;">(${awaitingPct}%)</span></span>
                        </div>
                    </div>
                </div>
            </div>
        `;
    },

    // ──────────────────────────────────────────────
    // Quick Action: Poll for Replies
    // ──────────────────────────────────────────────
    async handlePollNow(btn) {
        const orig = btn.innerHTML;
        btn.disabled = true;
        btn.innerHTML = `<div class="spinner" style="width:13px;height:13px;border-width:2px;display:inline-block;vertical-align:middle;margin-right:4px;"></div> Polling…`;

        try {
            const result = await API.pollNow();
            const pr = result.last_poll_result || {};
            Toast.success('Poll Complete', `${pr.total || 0} emails checked, ${pr.matched || 0} matched.`);
            await this.render();
        } catch (err) {
            Toast.error('Poll Error', err.message);
            btn.disabled = false;
            btn.innerHTML = orig;
            lucide.createIcons({ nodes: [btn] });
        }
    },

    // ──────────────────────────────────────────────
    // Helpers
    // ──────────────────────────────────────────────
    _getGreeting() {
        const h = new Date().getHours();
        if (h < 12) return 'Morning';
        if (h < 17) return 'Afternoon';
        return 'Evening';
    },
};

/**
 * Configuration Page — Tabbed interface for all app configuration.
 * Sections: Organization Profile, Template, Evidence Vault.
 * (Email credentials are handled by the Login screen.)
 */

const ConfigurationPage = {
    _activeTab: 'firm',

    async render() {
        const content = document.getElementById('page-content');
        content.innerHTML = Components.loadingState();

        try {
            const settings = await API.getSettings();
            this._settings = settings;

            // Compute per-tab pending counts
            const pending = App._countPendingConfig(settings);
            const tabDot = (tab) => pending.tabs[tab] > 0
                ? `<span class="tab-pending-dot" title="${pending.tabs[tab]} item(s) need attention"></span>`
                : '';

            content.innerHTML = `
                <div class="animate-fadeIn">

                    <!-- Page sub-header: description + save action -->
                    <div class="config-subheader">
                        <p class="config-subheader-desc">Manage your organization profile, confirmation template, and evidence preferences</p>
                        <button class="btn btn-primary btn-sm" id="btn-save-config">
                            <i data-lucide="save"></i> Save Configuration
                        </button>
                    </div>

                    <!-- Tab Bar -->
                    <div class="config-tabs" id="config-tabs">
                        <button class="config-tab active" data-tab="firm">
                            <i data-lucide="building-2"></i>
                            <span>Profile</span>
                            ${tabDot('firm')}
                        </button>
                        <button class="config-tab" data-tab="pdf">
                            <i data-lucide="layout-template"></i>
                            <span>Template</span>
                            ${tabDot('pdf')}
                        </button>
                        <button class="config-tab" data-tab="evidence">
                            <i data-lucide="folder-archive"></i>
                            <span>Evidence Vault</span>
                            ${tabDot('evidence')}
                        </button>
                        <div class="tab-slider" id="tab-slider"></div>
                    </div>

                    <!-- Tab Panels -->
                    <div class="config-panel-container">
                        ${this._renderFirmTab(settings)}
                        ${this._renderPDFTab(settings)}
                        ${this._renderEvidenceTab(settings)}
                    </div>
                </div>

                <!-- Merge Fields Modal (global, outside config-card) -->
                <div class="mf-modal-overlay" id="mf-modal-overlay" onclick="if(event.target===this)ConfigurationPage._closeMergeFieldsModal()">
                    <div class="mf-modal" id="mf-modal">
                        <div class="mf-modal-header">
                            <div class="mf-modal-title">
                                <i data-lucide="braces" style="width:16px;height:16px;"></i>
                                Merge Fields
                            </div>
                            <button class="mf-modal-close" onclick="ConfigurationPage._closeMergeFieldsModal()">
                                <i data-lucide="x" style="width:16px;height:16px;"></i>
                            </button>
                        </div>
                        <div class="mf-modal-body" id="mf-modal-body">
                            <div class="text-muted text-sm">Loading…</div>
                        </div>
                        <div class="mf-modal-footer" id="mf-modal-footer">
                            <i data-lucide="info" style="width:14px;height:14px;color:var(--color-neutral-400);"></i>
                            <div class="mf-src-legend">
                                <span class="mf-src-badge mf-src-profile">Profile</span> Configuration &rarr; Profile &nbsp;&middot;&nbsp;
                                <span class="mf-src-badge mf-src-batch">Batch</span> Set at batch creation &nbsp;&middot;&nbsp;
                                <span class="mf-src-badge mf-src-party">Excel</span> Imported per party &nbsp;&middot;&nbsp;
                                <span class="mf-src-badge mf-src-auto">Auto</span> Generated at send time
                            </div>
                        </div>
                    </div>
                </div>
            `;

            lucide.createIcons();
            this._bindEvents();
            this._showTab(this._activeTab);
            this._initTabSlider();
        } catch (err) {
            content.innerHTML = Components.emptyState('alert-circle', 'Error', err.message);
            lucide.createIcons();
        }
    },

    /* ── Email Provider (Gmail Only) ─────────────────────────────── */

    _EMAIL_PROVIDERS: {
        gmail: { label: 'Gmail', smtp_host: 'smtp.gmail.com', smtp_port: 587, imap_host: 'imap.gmail.com', imap_port: 993, hint: 'Use a <a href="https://myaccount.google.com/apppasswords" target="_blank">Google App Password</a> (16 chars)', placeholder: 'you@gmail.com' },
    },

    _detectProvider(s) {
        return 'gmail';
    },

    /* ── Tab Renderers ────────────────────────────────────────── */

    _renderEmailTab(s) {
        const providerData = this._EMAIL_PROVIDERS['gmail'];
        const isConfigured = !!s.credentials_configured;

        return `
            <div class="config-panel" data-panel="email">
                <div class="config-section">

                    <!-- ======= CONFIGURED VIEW (summary) ======= -->
                    <div id="email-configured-view" class="email-view ${isConfigured ? 'active' : ''}">
                        ${this._renderEmailSummary(s, currentProvider)}
                    </div>

                    <!-- ======= SETUP VIEW (form) ======= -->
                    <div id="email-setup-view" class="email-view ${isConfigured ? '' : 'active'}">
                        <div class="config-section-header">
                            <div class="config-section-icon" style="background: var(--color-primary-50); color: var(--color-primary-600);">
                                <i data-lucide="mail"></i>
                            </div>
                            <div>
                                <h3>Email Setup</h3>
                                <p class="text-sm text-muted">Connect your email account for sending and receiving confirmations</p>
                            </div>
                            <span class="config-badge badge-danger" id="email-status-badge">
                                ● Not configured
                            </span>
                        </div>

                        <!-- Provider (Gmail Only) -->
                        <div class="config-card">
                            <div class="config-card-label">
                                <i data-lucide="globe" class="config-card-icon"></i>
                                <span>Email Provider</span>
                            </div>
                            <div class="provider-selector">
                                <div class="provider-gmail-badge">
                                    <svg viewBox="0 0 24 24" width="20" height="20"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/><path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/><path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/></svg>
                                    <span style="font-weight:600;color:var(--color-neutral-200);">Gmail</span>
                                    <span class="text-xs text-muted">— Only Gmail is supported</span>
                                </div>
                                <input type="hidden" id="cfg-provider" value="gmail">
                                <div class="provider-features" id="provider-features">
                                    ${this._renderProviderFeatures('gmail')}
                                </div>
                            </div>
                        </div>

                        <!-- Credentials -->
                        <div class="config-card">
                            <div class="config-card-label">
                                <i data-lucide="key" class="config-card-icon"></i>
                                <span>Credentials</span>
                            </div>
                            <div class="form-row">
                                <div class="form-group">
                                    <label class="form-label">Email Address</label>
                                    <input type="email" class="form-input" id="cfg-email"
                                           value="${s.email_address || ''}"
                                           placeholder="${providerData.placeholder}">
                                </div>
                                <div class="form-group">
                                    <label class="form-label">Password / App Password</label>
                                    <input type="password" class="form-input" id="cfg-password"
                                           placeholder="${s.credentials_configured ? '••••••••••••' : 'Enter password'}">
                                    <span class="form-hint" id="cfg-password-hint">${providerData.hint}</span>
                                </div>
                            </div>
                        </div>

                        <!-- Advanced Server Settings -->
                        <div class="config-card">
                            <button class="advanced-toggle" id="btn-advanced-toggle" type="button">
                                <div class="advanced-toggle-left">
                                    <i data-lucide="settings" class="config-card-icon"></i>
                                    <span>Advanced Server Settings</span>
                                </div>
                                <div class="advanced-toggle-right">
                                    <span class="text-xs text-muted" id="advanced-summary">
                                        SMTP: ${s.smtp_host || providerData.smtp_host}:${s.smtp_port || providerData.smtp_port}
                                        · IMAP: ${s.imap_host || providerData.imap_host}:${s.imap_port || providerData.imap_port}
                                    </span>
                                    <i data-lucide="chevron-down" class="advanced-chevron"></i>
                                </div>
                            </button>
                            <div class="advanced-body" id="advanced-body">
                                <div class="advanced-inner">
                                    <p class="text-xs text-muted mb-4">
                                        <i data-lucide="info" style="width:14px;height:14px;display:inline;vertical-align:middle;margin-right:4px;"></i>
                                        These are auto-configured based on your selected provider. Only change if you know what you're doing.
                                    </p>
                                    <div class="form-row">
                                        <div class="form-group">
                                            <label class="form-label">SMTP Host</label>
                                            <input type="text" class="form-input" id="cfg-smtp-host"
                                                   value="${s.smtp_host || providerData.smtp_host}">
                                        </div>
                                        <div class="form-group">
                                            <label class="form-label">SMTP Port</label>
                                            <input type="number" class="form-input" id="cfg-smtp-port"
                                                   value="${s.smtp_port || providerData.smtp_port}">
                                        </div>
                                    </div>
                                    <div class="form-row" style="margin-top:12px;">
                                        <div class="form-group">
                                            <label class="form-label">IMAP Host</label>
                                            <input type="text" class="form-input" id="cfg-imap-host"
                                                   value="${s.imap_host || providerData.imap_host}">
                                        </div>
                                        <div class="form-group">
                                            <label class="form-label">IMAP Port</label>
                                            <input type="number" class="form-input" id="cfg-imap-port"
                                                   value="${s.imap_port || providerData.imap_port}">
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div class="config-actions-row">
                            <button class="btn btn-primary btn-sm" id="btn-test-conn">
                                <i data-lucide="wifi"></i> Test & Connect
                            </button>
                            <button class="btn btn-ghost btn-sm" id="btn-cancel-reconfig" style="display:${isConfigured ? 'inline-flex' : 'none'};">
                                Cancel
                            </button>
                            <div id="conn-result"></div>
                        </div>
                    </div>

                </div>

                    <div class="config-card" style="margin-top: var(--space-3);">
                        <div class="config-card-label">
                            <i data-lucide="timer" class="config-card-icon"></i>
                            <span>Delivery Settings</span>
                        </div>
                        <div class="form-group">
                            <label class="form-label">Send Delay (seconds)</label>
                            <input type="number" class="form-input" id="cfg-delay"
                                   value="${s.send_delay_seconds || 3}" min="1" max="30">
                            <span class="form-hint">Pause between each email to respect rate limits. Listener polling interval can be configured in <a href="#/settings" style="color:var(--color-primary-600);">Settings</a>.</span>
                        </div>
                    </div>

            </div>
        `;
    },

    /**
     * Render the configured email summary card.
     */
    _renderEmailSummary(s, providerKey) {
        const provider = this._EMAIL_PROVIDERS[providerKey || this._detectProvider(s)];
        const email = s?.email_address || '';
        const smtpHost = s?.smtp_host || provider?.smtp_host || '';
        const smtpPort = s?.smtp_port || provider?.smtp_port || 587;
        const imapHost = s?.imap_host || provider?.imap_host || '';
        const imapPort = s?.imap_port || provider?.imap_port || 993;
        const providerLabel = provider?.label || 'Email';

        return `
            <div class="email-summary-card">
                <div class="email-summary-header">
                    <div class="email-summary-icon">
                        <i data-lucide="shield-check"></i>
                    </div>
                    <div class="email-summary-title">
                        <h3>Email Connected</h3>
                        <span class="email-summary-provider-badge">${providerLabel}</span>
                    </div>
                    <span class="config-badge badge-success">
                        <i data-lucide="check-circle" style="width:12px;height:12px;"></i> Active
                    </span>
                </div>

                <div class="email-summary-details">
                    <div class="email-summary-row">
                        <div class="email-summary-label">
                            <i data-lucide="mail" style="width:14px;height:14px;"></i>
                            Account
                        </div>
                        <div class="email-summary-value">${email}</div>
                    </div>
                    <div class="email-summary-row">
                        <div class="email-summary-label">
                            <i data-lucide="send" style="width:14px;height:14px;"></i>
                            SMTP (Outgoing)
                        </div>
                        <div class="email-summary-value">
                            <span class="email-summary-server">${smtpHost}:${smtpPort}</span>
                            <span class="email-summary-status-ok"><i data-lucide="check-circle" style="width:12px;height:12px;"></i> Connected</span>
                        </div>
                    </div>
                    <div class="email-summary-row">
                        <div class="email-summary-label">
                            <i data-lucide="inbox" style="width:14px;height:14px;"></i>
                            IMAP (Incoming)
                        </div>
                        <div class="email-summary-value">
                            <span class="email-summary-server">${imapHost}:${imapPort}</span>
                            <span class="email-summary-status-ok"><i data-lucide="check-circle" style="width:12px;height:12px;"></i> Connected</span>
                        </div>
                    </div>
                </div>

                <div class="email-summary-footer">
                    <button class="btn btn-ghost btn-sm" id="btn-reconfigure">
                        <i data-lucide="pencil"></i> Reconfigure
                    </button>
                </div>
            </div>
        `;
    },

    _renderProviderFeatures(providerKey) {
        const items = ['TLS encryption', 'App Password required', 'IMAP must be enabled'];
        return items.map(f => `<span class="provider-feature"><i data-lucide="check" style="width:12px;height:12px;"></i> ${f}</span>`).join('');
    },

    _renderFirmTab(s) {
        return `
            <div class="config-panel" data-panel="firm">
                <div class="config-section">
                    <div class="config-section-header">
                        <div class="config-section-icon" style="background: var(--color-info-50); color: var(--color-info-600);">
                            <i data-lucide="building-2"></i>
                        </div>
                        <div>
                            <h3>Organization Profile</h3>
                            <p class="text-sm text-muted">Your identity used in emails, PDFs, and letterheads</p>
                        </div>
                    </div>

                    <div class="config-card">
                        <div class="config-card-label">
                            <i data-lucide="building" class="config-card-icon"></i>
                            <span>Organization Details</span>
                        </div>

                        <div class="form-group">
                            <label class="form-label">Organization / Firm Name <span class="text-danger">*</span></label>
                            <input type="text" class="form-input" id="cfg-org-name"
                                   value="${s.organization_name || ''}" placeholder="e.g. Smith & Associates or Acme Corp Pvt Ltd">
                        </div>

                        <div class="form-row" style="margin-top:12px;">
                            <div class="form-group">
                                <label class="form-label">Contact Person <span class="text-danger">*</span></label>
                                <input type="text" class="form-input" id="cfg-contact-person"
                                       value="${s.contact_person || ''}" placeholder="e.g. Rajesh Kumar">
                            </div>
                            <div class="form-group">
                                <label class="form-label">Designation</label>
                                <input type="text" class="form-input" id="cfg-designation"
                                       value="${s.designation || ''}" placeholder="e.g. Finance Manager">
                            </div>
                        </div>

                        <div class="form-group" style="margin-top:12px;">
                            <label class="form-label">Address</label>
                            <textarea class="form-textarea" id="cfg-org-address" rows="3"
                                      placeholder="e.g. 101, ABC Tower, MG Road, Mumbai - 400001">${s.organization_address || ''}</textarea>
                        </div>
                    </div>
                </div>
            </div>
        `;
    },

    /* ── Attachment Templates (loaded from DB) ─────────────── */
    _templates: [],
    _selectedTemplateId: null,
    _activeCategory: 'initial',

    _renderPDFTab(s) {
        const color = s.pdf_primary_color || '#1e2c4d';
        const fontSize = s.pdf_font_size || 'medium';

        return `
            <div class="config-panel" data-panel="pdf">
                <div class="config-section">
                    <div class="config-section-header">
                        <div class="config-section-icon" style="background: var(--color-warning-50); color: var(--color-warning-600);">
                            <i data-lucide="layout-template"></i>
                        </div>
                        <div>
                            <h3>Confirmation Template</h3>
                            <p class="text-sm text-muted">Select a template, customize it, or create your own</p>
                        </div>
                    </div>

                    <!-- Category Sub-tabs -->
                    <div class="template-category-tabs" id="template-category-tabs">
                        <button class="template-category-tab ${this._activeCategory === 'initial' ? 'active' : ''}" data-category="initial">
                            <i data-lucide="file-text"></i> Initial Confirmation
                        </button>
                        <button class="template-category-tab ${this._activeCategory === 'reminder' ? 'active' : ''}" data-category="reminder">
                            <i data-lucide="bell"></i> Reminders
                        </button>
                        <button class="template-category-tab ${this._activeCategory === 'auditor_only' ? 'active' : ''}" data-category="auditor_only">
                            <i data-lucide="shield-check"></i> Auditor Only Templates
                        </button>
                        <div class="template-category-slider" id="template-category-slider"></div>
                    </div>

                    <div class="template-cards-wrapper">
                        <div class="template-cards" id="template-cards-container">
                            <div class="text-muted text-sm" style="padding:16px;">Loading templates...</div>
                        </div>
                        <div style="display:flex; justify-content:space-between; align-items:center; margin-top: 10px;">
                            <button class="btn btn-ghost btn-sm" id="btn-create-template">
                                <i data-lucide="plus"></i> Create New Template
                            </button>
                            <!-- Merge Fields relocated here -->
                            <button class="btn btn-ghost btn-sm" id="btn-open-merge-fields" title="View and manage merge fields">
                                <i data-lucide="braces"></i> Merge Fields
                            </button>
                        </div>
                    </div>

                    <!-- Template Editor (shown when a card is selected) -->
                    <div class="config-card template-editor" id="template-editor" style="display:none;">
                        <div class="template-editor-header">
                            <div style="display:flex;align-items:center;gap:8px;">
                                <i data-lucide="edit-3" class="config-card-icon"></i>
                                <span id="template-editor-label" style="font-weight:600;">Edit Template</span>
                                <span class="badge badge-default" id="template-default-badge" style="display:none;">Default</span>
                            </div>
                            <div style="display:flex;align-items:center;gap:6px;">
                                <!-- Split Preview Button -->
                                <div class="preview-split-btn" id="preview-split-btn">
                                    <button class="btn btn-ghost btn-sm" id="btn-preview-email" title="Preview the full email (subject + body + attachment chip)">
                                        <i data-lucide="mail"></i> Email Preview
                                    </button>
                                    <div class="preview-split-divider"></div>
                                    <button class="btn btn-ghost btn-sm" id="btn-preview-template" title="Preview the PDF attachment">
                                        <i data-lucide="file-text"></i> PDF
                                    </button>
                                </div>
                                <button class="btn btn-primary btn-sm" id="btn-save-template">
                                    <i data-lucide="save"></i> Save
                                </button>
                                <button class="btn btn-ghost btn-sm" id="btn-reset-template" style="display:none;" title="Reset to default content">
                                    <i data-lucide="rotate-ccw"></i> Reset
                                </button>
                                <button class="btn btn-ghost btn-sm btn-danger" id="btn-delete-template" style="display:none;" title="Delete this template">
                                    <i data-lucide="trash-2"></i>
                                </button>
                            </div>
                        </div>
                        <div class="form-row" style="margin-top:12px;">
                            <div class="form-group">
                                <label class="form-label">Template Name</label>
                                <input type="text" class="form-input" id="tpl-name" placeholder="My Custom Template">
                            </div>
                            <div class="form-group">
                                <label class="form-label">Short Description</label>
                                <input type="text" class="form-input" id="tpl-description" placeholder="Brief description">
                            </div>
                        </div>

                        <hr style="border:none;border-top:1px solid var(--color-neutral-200);margin:16px 0 12px;">

                        <!-- ═══ EMAIL SECTION ═══ -->
                        <!-- Reminder info banner (shown only for reminder category) -->
                        <div id="tpl-reminder-banner" style="display:none;" class="reminder-mode-banner">
                            <i data-lucide="reply" style="width:16px;height:16px;flex-shrink:0;"></i>
                            <div>
                                <strong>Thread Reply Mode</strong>
                                <p>Reminders are sent as replies within the existing email thread — no new subject or PDF attachment is needed. Only the message body below will be sent.</p>
                            </div>
                        </div>

                        <div class="template-subsection-header tpl-email-header">
                            <span class="tpl-section-icon">
                                <i data-lucide="mail" style="width:14px;height:14px;"></i>
                            </span>
                            <span>Email Content</span>
                            <span class="text-xs" id="tpl-email-section-hint">— the email that gets sent to the party</span>
                            <span class="tpl-section-badge">✉ Email</span>
                        </div>

                        <div class="tpl-email-body-wrap">

                        <!-- Subject (hidden for reminders) -->
                        <div id="tpl-subject-wrap">
                            <div class="form-group">
                                <label class="form-label">Email Subject</label>
                                <input type="text" class="form-input" id="tpl-email-subject" placeholder="Balance Confirmation Request — {{client_name}}">
                                <span class="form-hint">Merge fields: {{client_name}}, {{financial_year}}, {{confirmation_date}} — click the <strong>Merge Fields</strong> bar above for all fields</span>
                            </div>
                        </div>

                        <div class="form-group">
                            <label class="form-label">Email Body</label>
                            <textarea class="form-textarea" id="tpl-email-body" rows="8"
                                      placeholder="Dear Sir/Madam,

Please find attached the Balance Confirmation Letter..."></textarea>
                            <span class="form-hint">Merge fields: {{client_name}}, {{party_name}}, {{contact_person}}, {{organization_name}}, {{financial_year}}, {{confirmation_date}}</span>
                        </div>

                        </div><!-- /.tpl-email-body-wrap -->

                        <!-- PDF section separator + content (hidden for reminders) -->
                        <div id="tpl-pdf-section">

                        <div class="tpl-section-divider">PDF Attachment</div>

                        <div class="form-group" style="margin: 14px 0; border: 1px dashed var(--color-neutral-300); padding: 12px; border-radius: 8px; background: var(--color-neutral-50);">
                            <div style="display: flex; align-items: center; gap: 10px;">
                                <input type="checkbox" id="tpl-include-pdf" checked style="width: 18px; height: 18px; cursor: pointer;">
                                <label class="form-label" for="tpl-include-pdf" style="margin-bottom: 0; cursor: pointer; font-weight: 600; color: var(--color-neutral-900);">
                                    Include PDF Attachment Letter
                                </label>
                            </div>
                            <p class="text-xs text-muted" style="margin: 4px 0 0 28px;">
                                When enabled, a formal balance confirmation PDF is generated and attached to the email. 
                                Uncheck this if you only want to send the email text.
                            </p>
                        </div>

                        <div id="tpl-pdf-config-fields">

                        <!-- ═══ PDF ATTACHMENT SECTION ═══ -->
                        <div class="template-subsection-header tpl-pdf-header">
                            <span class="tpl-section-icon">
                                <i data-lucide="file-text" style="width:14px;height:14px;"></i>
                            </span>
                            <span>PDF Attachment Letter Design</span>
                            <span class="text-xs">— visual layout of the PDF document</span>
                            <span class="tpl-section-badge">📄 PDF</span>
                        </div>

                        <div class="tpl-pdf-body-wrap">

                        <!-- PDF Map: what controls what -->
                        <div class="pdf-layout-map">
                            <div class="pdf-layout-map-title"><i data-lucide="layout" style="width:13px;height:13px;"></i> PDF Layout Map — what each field controls</div>
                            <div class="pdf-layout-map-rows">
                                <div class="pdf-map-row"><span class="pdf-map-zone header-zone">HEADER</span><span class="pdf-map-desc">PDF Header Title field below</span></div>
                                <div class="pdf-map-row"><span class="pdf-map-zone addr-zone">ADDRESSEE</span><span class="pdf-map-desc">Party name + address (auto-filled from batch)</span></div>
                                <div class="pdf-map-row"><span class="pdf-map-zone body-zone">BODY</span><span class="pdf-map-desc">Letter Body Template field below</span></div>
                                <div class="pdf-map-row"><span class="pdf-map-zone bal-zone">BALANCE TABLE</span><span class="pdf-map-desc">Balance Details section — toggle + title below</span></div>
                                <div class="pdf-map-row"><span class="pdf-map-zone sep-zone">- - - - -</span><span class="pdf-map-desc">Auto-generated separator</span></div>
                                <div class="pdf-map-row"><span class="pdf-map-zone conf-zone">CONFIRMATION</span><span class="pdf-map-desc">Response + Signature sections below</span></div>
                                <div class="pdf-map-row"><span class="pdf-map-zone footer-zone">FOOTER</span><span class="pdf-map-desc">Footer Note field below</span></div>
                            </div>
                        </div>

                        <div class="form-group" style="margin-top:14px;">
                            <label class="form-label">
                                PDF Attachment Filename
                                <span class="badge badge-success" style="font-size:10px;vertical-align:middle;">per party</span>
                            </label>
                            <input type="text" class="form-input" id="tpl-pdf-filename"
                                   placeholder="e.g. Balance_Confirmation_{{party_name}}">
                            <span class="form-hint">
                                Name of the PDF sent in the email. Omit <code>.pdf</code> — it is added automatically.
                                Merge fields: <code>{{party_name}}</code> <code>{{client_name}}</code>
                                <code>{{batch_id}}</code> <code>{{financial_year}}</code> <code>{{balance_date}}</code>
                            </span>
                        </div>

                        <div class="form-group" style="margin-top:14px;">
                            <label class="form-label">PDF Header Title <span class="badge badge-info" style="font-size:10px;vertical-align:middle;">HEADER zone</span></label>
                            <input type="text" class="form-input" id="tpl-header" placeholder="e.g. BALANCE CONFIRMATION REQUEST">
                            <span class="form-hint">Shown in the large coloured banner at the top of the PDF. Leave blank to use "BALANCE CONFIRMATION".</span>
                        </div>

                        <div class="form-group">
                            <label class="form-label">Letter Body Template <span class="badge badge-info" style="font-size:10px;vertical-align:middle;">BODY zone</span></label>
                            <textarea class="form-textarea" id="tpl-body" rows="10"
                                      placeholder="Dear Sir/Madam,

We are conducting an audit of the financial statements of {{client_name}} for the financial year ended {{financial_year}}. As part of our audit procedures, we seek your independent confirmation of the balance outstanding in your account as at {{balance_date}}.

As per the books of account of {{client_name}}, the position of your account as at the above date is as follows:"></textarea>
                            <span class="form-hint">This is the covering letter text. Use merge fields from the panel above. The "Kindly confirm…" closing sentence and the balance table appear automatically after this text.</span>
                        </div>

                        <hr style="border:none;border-top:1px solid var(--color-neutral-200);margin:16px 0 12px;">

                        <!-- Balance Details Section -->
                        <div class="template-section-config">
                            <div class="template-section-toggle">
                                <label class="form-label" style="display:flex;align-items:center;gap:8px;margin:0;font-weight:600;">
                                    <input type="checkbox" id="tpl-show-balance" checked>
                                    Balance Details Table <span class="badge badge-info" style="font-size:10px;">BALANCE TABLE zone</span>
                                </label>
                                <span class="text-xs text-muted">Edit like a spreadsheet — add/remove columns and rows freely</span>
                            </div>
                            <div id="tpl-balance-fields">

                                <!-- Section label -->
                                <div class="form-group">
                                    <label class="form-label">Section Label (above the table)</label>
                                    <input type="text" class="form-input" id="tpl-balance-title"
                                           placeholder="e.g. Balance as per Books of {{client_name}}">
                                    <span class="form-hint">Leave blank to use "Balance as per Books of [client_name]".</span>
                                </div>

                                <!-- Grid editor -->
                                <div class="form-group">
                                    <div class="tbl-grid-editor">
                                        <div class="tbl-grid-label">
                                            <i data-lucide="table" style="width:13px;height:13px;"></i>
                                            <span>Table Editor — <em>blue row = column headers, white rows = data values</em></span>
                                            <button type="button" class="btn btn-ghost btn-xs" id="btn-reset-tbl" title="Reset to default 3-column layout" style="margin-left:auto;">
                                                <i data-lucide="rotate-ccw" style="width:11px;height:11px;"></i> Reset
                                            </button>
                                        </div>

                                        <!-- The grid is rendered here by _TableBuilder.render() -->
                                        <div id="tbl-grid-wrap"></div>

                                        <!-- Add row / col controls (below grid) -->
                                        <div class="tbl-grid-add-bar">
                                            <button type="button" class="btn btn-ghost btn-xs" id="btn-add-row" onclick="_TableBuilder._addRow()">
                                                <i data-lucide="plus" style="width:11px;height:11px;"></i> Add Row
                                            </button>
                                            <button type="button" class="btn btn-ghost btn-xs" id="btn-add-col" onclick="_TableBuilder._addCol()">
                                                <i data-lucide="plus" style="width:11px;height:11px;"></i> Add Column
                                            </button>
                                            <span class="tbl-grid-hint">Merge fields: <code>{{party_name}}</code> <code>{{balance_amount}}</code> <code>{{balance_type}}</code></span>
                                        </div>
                                    </div>
                                    <!-- Hidden storage (serialised on flush) -->
                                    <input type="hidden" id="tpl-balance-columns">
                                    <input type="hidden" id="tpl-balance-rows">
                                </div>

                                <div class="form-group" style="margin-top:16px;">
                                    <label class="form-label">Closing Call-to-Action (Final Instruction)</label>
                                    <input type="text" class="form-input" id="tpl-response-closing"
                                           placeholder="e.g. Kindly confirm the above balance and return this document duly signed.">
                                    <span class="form-hint">One-line instruction shown directly above the tear-off Box. Supports merge fields.</span>
                                </div>
                            </div>
                        </div>

                        <!-- Confirmation / Response Section -->
                        <div class="template-section-config">
                            <div class="template-section-toggle">
                                <label class="form-label" style="display:flex;align-items:center;gap:8px;margin:0;font-weight:600;">
                                    <input type="checkbox" id="tpl-show-response" checked>
                                    Response / Confirmation Section <span class="badge badge-info" style="font-size:10px;">CONFIRMATION zone</span>
                                </label>
                                <span class="text-xs text-muted">The confirm/disagree checkboxes in the tear-off confirmation card</span>
                            </div>
                            <div id="tpl-response-fields">
                                <div class="form-group">
                                    <label class="form-label">Response Instruction Text</label>
                                    <textarea class="form-textarea" id="tpl-response-instruction" rows="3"
                                              placeholder="Dear Sir/Madam,

We have examined the above statement of account relating to {{client_name}} as at {{balance_date}} and confirm as follows:"></textarea>
                                    <span class="form-hint">Opening sentence inside the Confirmation card. Supports merge fields.</span>
                                </div>
                                <div class="form-row">
                                    <div class="form-group">
                                        <label class="form-label">✅ Confirm Checkbox Text</label>
                                        <input type="text" class="form-input" id="tpl-confirm-text"
                                               placeholder="The balance stated above is correct as per our books of account.">
                                        <span class="form-hint">Text next to the ☐ "agree" checkbox</span>
                                    </div>
                                    <div class="form-group">
                                        <label class="form-label">❌ Disagree Checkbox Text</label>
                                        <input type="text" class="form-input" id="tpl-disagree-text"
                                               placeholder="The balance stated above does not agree with our books.">
                                        <span class="form-hint">Text next to the ☐ "disagree" checkbox</span>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <!-- Signature Section -->
                        <div class="template-section-config">
                            <div class="template-section-toggle">
                                <label class="form-label" style="display:flex;align-items:center;gap:8px;margin:0;font-weight:600;">
                                    <input type="checkbox" id="tpl-show-signature" checked>
                                    Signature Block
                                </label>
                                <span class="text-xs text-muted">Directly manipulate the signature block as it will appear in the PDF. Drag to reorder, click to edit.</span>
                            </div>

                            <div id="tpl-signature-fields" class="form-group">
                                <div class="sig-card-builder">
                                    <div class="sig-card-header">
                                        <div class="sig-card-for">For {{party_name}}</div>
                                        <button type="button" class="btn btn-ghost btn-xs" onclick="_SigBuilder._reset()">
                                            <i data-lucide="rotate-ccw" style="width:11px;height:11px;"></i> Reset
                                        </button>
                                    </div>
                                    
                                    <!-- The unified interactive grid -->
                                    <div id="sig-interactive-grid" class="sig-grid"></div>

                                    <div class="sig-card-footer">
                                        <button type="button" class="btn btn-primary btn-sm" style="width:100%;" onclick="_SigBuilder._addField()">
                                            <i data-lucide="plus" style="width:14px;height:14px;"></i> Add New Label / Field
                                        </button>
                                    </div>
                                </div>

                                <!-- Hidden combined field -->
                                <input type="hidden" id="tpl-signature-labels">
                            </div>
                        </div>

                        <!-- Footer Note -->
                        <div class="template-section-config">
                            <div class="template-section-toggle">
                                <label class="form-label" style="margin:0;font-weight:600;">
                                    Footer Note <span class="badge badge-info" style="font-size:10px;">FOOTER zone</span>
                                </label>
                                <span class="text-xs text-muted">Italic disclaimer text at the very bottom of the PDF</span>
                            </div>
                            <div class="form-group">
                                <textarea class="form-textarea" id="tpl-footer-note" rows="2"
                                          placeholder="This letter is issued for balance confirmation purposes only. Please return the duly signed confirmation slip directly to the sender."></textarea>
                            </div>
                        </div>

                        <!-- PDF Appearance (per-template) -->
                        <div class="template-section-config" style="margin-top:16px;">
                            <div class="template-section-toggle">
                                <label class="form-label" style="display:flex;align-items:center;gap:8px;margin:0;font-weight:600;">
                                    <i data-lucide="palette" style="width:14px;height:14px;"></i>
                                    PDF Appearance <span class="badge badge-success" style="font-size:10px;">per template</span>
                                </label>
                                <span class="text-xs text-muted">Colour &amp; layout settings — each template can have its own look</span>
                            </div>
                            <div class="form-row" style="margin-top:12px;">
                                <div class="form-group">
                                    <label class="form-label">Primary / Brand Colour</label>
                                    <div style="display:flex;align-items:center;gap:10px;">
                                        <input type="color" id="tpl-pdf-color"
                                               style="width:48px;height:36px;border:1px solid var(--border-color);border-radius:var(--radius-sm);cursor:pointer;">
                                        <input type="text" class="form-input" id="tpl-pdf-color-text"
                                               style="width:120px;font-family:monospace;" placeholder="#1e2c4d">
                                    </div>
                                    <span class="form-hint">Controls header banner, sub-bar, balance table header, confirmation card border, and accent bars</span>
                                </div>
                                <div class="form-group">
                                    <label class="form-label">Font Size</label>
                                    <select class="form-input" id="tpl-pdf-fontsize">
                                        <option value="small">Small (9pt body)</option>
                                        <option value="medium" selected>Medium (10pt body)</option>
                                        <option value="large">Large (11pt body)</option>
                                    </select>
                                    <span class="form-hint">Affects all text in the PDF proportionally</span>
                                </div>
                            </div>
                            <div class="form-row" style="margin-top:8px;">
                                <div class="form-group">
                                    <label class="form-label" style="display:flex;align-items:center;gap:8px;">
                                        <input type="checkbox" id="tpl-pdf-show-address" checked>
                                        Show party address in PDF
                                    </label>
                                    <span class="form-hint" style="margin-top:2px;">Uncheck to hide address from the "To," block</span>
                                </div>
                            </div>
                        </div>
                        </div><!-- /.tpl-pdf-body-wrap -->
                        </div><!-- /#tpl-pdf-config-fields -->
                        </div><!-- /#tpl-pdf-section -->

                    </div>


                </div>
            </div>
        `;
    },


    _renderEvidenceTab(s) {
        const root = s.evidence_root_path || '';
        const displayRoot = root || 'D:\\AuditEvidence';
        const isValid = /^([A-Za-z]:\\|\/)/.test(root);
        const badgeHtml = root
            ? (isValid
                ? `<span class="ev-path-badge ev-path-ok"><i data-lucide="check-circle" style="width:11px;height:11px;"></i> Valid Path</span>`
                : `<span class="ev-path-badge ev-path-warn"><i data-lucide="alert-triangle" style="width:11px;height:11px;"></i> Check Path</span>`)
            : `<span class="ev-path-badge ev-path-empty"><i data-lucide="info" style="width:11px;height:11px;"></i> Not Set</span>`;

        return `
            <div class="config-panel" data-panel="evidence">
                <div class="config-section">
                    <div class="config-section-header">
                        <div class="config-section-icon" style="background: #FDF4FF; color: #A855F7;">
                            <i data-lucide="folder-archive"></i>
                        </div>
                        <div>
                            <h3>Evidence Vault</h3>
                            <p class="text-sm text-muted">Configure where audit evidence PDFs are stored on your system</p>
                        </div>
                    </div>

                    <div class="config-card">
                        <div class="config-card-label">
                            <i data-lucide="hard-drive" class="config-card-icon"></i>
                            <span>Storage Location</span>
                        </div>
                        <div class="form-group">
                            <label class="form-label">Evidence Root Path</label>
                            <div class="ev-path-input-wrap">
                                <input type="text" class="form-input" id="cfg-evidence-path"
                                       value="${root}"
                                       placeholder="D:\\AuditEvidence">
                                <div id="ev-path-badge-wrap">${badgeHtml}</div>
                            </div>
                            <span class="form-hint">All confirmation PDFs will be organized in subfolders under this path</span>
                        </div>

                        <!-- Premium Folder Tree -->
                        <div class="ev-tree-terminal">
                            <div class="ev-tree-chrome">
                                <div class="ev-tree-dots">
                                    <span class="ev-dot ev-dot-red"></span>
                                    <span class="ev-dot ev-dot-yellow"></span>
                                    <span class="ev-dot ev-dot-green"></span>
                                </div>
                                <span class="ev-tree-chrome-title">Evidence Folder Structure</span>
                            </div>
                            <div class="ev-tree-body">
                                <!-- Root -->
                                <div class="ev-node ev-node-root">
                                    <span class="ev-node-icon ev-icon-drive"><i data-lucide="hard-drive"></i></span>
                                    <span class="ev-node-name" id="ev-tree-root-name">${displayRoot}</span>
                                    <span class="ev-node-tag ev-tag-root">Root</span>
                                </div>
                                <!-- Level 1: Batch -->
                                <div class="ev-node ev-node-l1">
                                    <span class="ev-connector">└──</span>
                                    <span class="ev-node-icon ev-icon-batch"><i data-lucide="folder"></i></span>
                                    <span class="ev-node-name ev-name-placeholder">{Batch ID}</span>
                                    <span class="ev-node-tag ev-tag-batch">per batch</span>
                                </div>
                                <!-- Level 2: Party -->
                                <div class="ev-node ev-node-l2">
                                    <span class="ev-connector ev-connector-l2">└──</span>
                                    <span class="ev-node-icon ev-icon-party"><i data-lucide="folder"></i></span>
                                    <span class="ev-node-name ev-name-placeholder">{Party Name}</span>
                                    <span class="ev-node-tag ev-tag-party">per party</span>
                                </div>
                                <!-- Level 3: Sub-folders -->
                                <div class="ev-node ev-node-l3">
                                    <span class="ev-connector ev-connector-l3">├──</span>
                                    <span class="ev-node-icon ev-icon-sent"><i data-lucide="folder"></i></span>
                                    <span class="ev-node-name">Sent<span class="ev-node-slash">/</span></span>
                                    <span class="ev-node-desc">PDFs sent to party</span>
                                </div>
                                <div class="ev-node ev-node-l3">
                                    <span class="ev-connector ev-connector-l3">├──</span>
                                    <span class="ev-node-icon ev-icon-received"><i data-lucide="folder"></i></span>
                                    <span class="ev-node-name">Received<span class="ev-node-slash">/</span></span>
                                    <span class="ev-node-desc">Attachments from party</span>
                                </div>
                                <div class="ev-node ev-node-l3 ev-node-last">
                                    <span class="ev-connector ev-connector-l3">└──</span>
                                    <span class="ev-node-icon ev-icon-recon"><i data-lucide="folder"></i></span>
                                    <span class="ev-node-name">Reconciliation<span class="ev-node-slash">/</span></span>
                                    <span class="ev-node-desc">Reconciliation documents</span>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        `;
    },

    _updateEvidenceTree(pathValue) {
        const rootEl = document.getElementById('ev-tree-root-name');
        const badgeWrap = document.getElementById('ev-path-badge-wrap');
        if (!rootEl || !badgeWrap) return;

        const display = pathValue.trim() || 'D:\\AuditEvidence';
        rootEl.textContent = display;

        const isValid = /^([A-Za-z]:\\|\/)/.test(pathValue.trim());
        const hasValue = pathValue.trim().length > 0;

        if (!hasValue) {
            badgeWrap.innerHTML = `<span class="ev-path-badge ev-path-empty"><i data-lucide="info" style="width:11px;height:11px;"></i> Not Set</span>`;
        } else if (isValid) {
            badgeWrap.innerHTML = `<span class="ev-path-badge ev-path-ok"><i data-lucide="check-circle" style="width:11px;height:11px;"></i> Valid Path</span>`;
        } else {
            badgeWrap.innerHTML = `<span class="ev-path-badge ev-path-warn"><i data-lucide="alert-triangle" style="width:11px;height:11px;"></i> Check Path</span>`;
        }
        lucide.createIcons({ nodes: [badgeWrap] });
    },

    /* ── Merge Fields Modal ────────────────────────────────────── */

    _mergeFields: { builtin: [], custom: [] },

    async _openMergeFieldsModal(prefillField = '') {
        const overlay = document.getElementById('mf-modal-overlay');
        const body = document.getElementById('mf-modal-body');
        if (!overlay || !body) return;

        overlay.classList.add('open');
        document.body.style.overflow = 'hidden';

        body.innerHTML = '<div class="mf-modal-loading"><i data-lucide="loader" class="spin"></i> Loading…</div>';
        lucide.createIcons();

        try {
            const data = await API.listMergeFields();
            this._mergeFields = data;
            this._renderMergeFieldsModal(data);

            if (prefillField) {
                const input = document.getElementById('mf-new-field');
                if (input) {
                    input.value = prefillField.toLowerCase().replace(/[^a-z0-9_]/g, '');
                    const labelInput = document.getElementById('mf-new-label');
                    if (labelInput) {
                        labelInput.value = prefillField.split('_').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
                        labelInput.focus();
                    }
                }
            }
        } catch (err) {
            body.innerHTML = `<p class="text-muted text-sm" style="padding:16px;">Failed to load: ${err.message}</p>`;
        }
    },

    _closeMergeFieldsModal() {
        const overlay = document.getElementById('mf-modal-overlay');
        if (overlay) overlay.classList.remove('open');
        document.body.style.overflow = '';
        // If we closed after adding a field, re-validate
        this._validateMergeFields();
    },

    /**
     * Helper to get a Set of all valid {{token}} names.
     */
    _getKnownFields() {
        return new Set([
            ...(this._mergeFields.builtin || []).map(f => f.field),
            ...(this._mergeFields.custom || []).map(f => f.field)
        ]);
    },

    /**
     * Scan all template editor fields for {{merge_fields}} and check if they exist.
     * Shows inline warning indicators for each field with unknown tokens.
     */
    _validateMergeFields() {
        const editor = document.getElementById('template-editor');
        if (!editor || editor.style.display === 'none') return;

        this._clearInlineErrors();

        // 1. Identify all fields to scan
        _TableBuilder.flush();
        _SigBuilder.flush();

        const fieldsToScan = [
            'tpl-email-subject', 'tpl-email-body', 'tpl-pdf-filename',
            'tpl-header', 'tpl-body', 'tpl-balance-title', 'tpl-balance-columns',
            'tpl-balance-rows', 'tpl-response-closing', 'tpl-response-instruction',
            'tpl-confirm-text', 'tpl-disagree-text', 'tpl-footer-note', 'tpl-signature-labels'
        ];

        // 2. Map of known fields
        const known = new Set([
            ...(this._mergeFields.builtin || []).map(f => f.field),
            ...(this._mergeFields.custom || []).map(f => f.field)
        ]);

        const regex = /\{\{([a-zA-Z0-9_]+)\}\}/g;

        // 3. Scan each field individually
        fieldsToScan.forEach(id => {
            const el = document.getElementById(id);
            if (!el) return;

            const text = el.value || '';
            const usedFields = new Set();
            let match;

            // Re-reset regex because it's global
            regex.lastIndex = 0;
            while ((match = regex.exec(text)) !== null) {
                usedFields.add(match[1]);
            }

            const unknown = [...usedFields].filter(f => !known.has(f));
            if (unknown.length > 0) {
                this._showInlineFieldError(id, unknown);
            }
        });

        // 4. Update builders' visible inputs
        _TableBuilder.updateValidation();
        _SigBuilder.updateValidation();
    },

    _showInlineFieldError(id, unknownFields) {
        const el = document.getElementById(id);
        if (!el) return;

        const parent = el.closest('.form-group');
        if (!parent) return;

        el.classList.add('mf-field-error');

        // Special handling for builders: Highlight the visible container too
        if (id === 'tpl-balance-columns' || id === 'tpl-balance-rows') {
            const editor = parent.querySelector('.tbl-grid-editor');
            if (editor) editor.classList.add('builder-error-outline');
        }
        if (id === 'tpl-signature-labels') {
            const sig = parent.querySelector('.sig-card-builder');
            if (sig) sig.classList.add('builder-error-outline');
        }

        // Create indicator
        const indicator = document.createElement('div');
        indicator.className = 'mf-inline-warning';
        indicator.title = 'Click to see unknown fields';
        parent.appendChild(indicator);

        // Create popup
        const popup = document.createElement('div');
        popup.className = 'mf-error-popup';
        parent.appendChild(popup);

        const actionButtons = unknownFields.map(f => `
            <button class="btn-mf-quick" onclick="ConfigurationPage._quickCreateMergeField('${f}', '${id}')">
                <i data-lucide="plus"></i> Create {{${f}}}
            </button>
        `).join('');

        popup.innerHTML = `
            <div class="mf-popup-header">
                <i data-lucide="alert-triangle" style="width:14px;height:14px;"></i>
                Unknown Merge Fields
            </div>
            <div class="mf-popup-body">
                The tokens ${unknownFields.map(f => `<code>{{${f}}}</code>`).join(', ')} were not found.
                Create them now to avoid empty text in the final output.
            </div>
            <div class="mf-popup-actions">
                ${actionButtons}
                <button class="btn btn-ghost btn-xs mf-error-ghost" onclick="ConfigurationPage._openMergeFieldsModal('${unknownFields[0]}')">
                    Advanced Options...
                </button>
            </div>
        `;
        lucide.createIcons({ nodes: [popup] });

        indicator.onclick = (e) => {
            e.stopPropagation();
            const wasOpen = popup.classList.contains('show');
            // Close all other popups first
            document.querySelectorAll('.mf-error-popup').forEach(p => p.classList.remove('show'));
            if (!wasOpen) popup.classList.add('show');
        };

        // Close when clicking outside
        const closeHandler = (e) => {
            if (!popup.contains(e.target) && e.target !== indicator && !indicator.contains(e.target)) {
                popup.classList.remove('show');
                document.removeEventListener('click', closeHandler);
            }
        };
        document.addEventListener('click', closeHandler);
    },

    _clearInlineErrors() {
        document.querySelectorAll('.mf-field-error').forEach(el => el.classList.remove('mf-field-error'));
        document.querySelectorAll('.builder-error-outline').forEach(el => el.classList.remove('builder-error-outline'));
        document.querySelectorAll('.mf-inline-warning').forEach(el => el.remove());
        document.querySelectorAll('.mf-error-popup').forEach(el => el.remove());
    },

    async _quickCreateMergeField(fieldName, fieldId) {
        try {
            const label = fieldName.charAt(0).toUpperCase() + fieldName.slice(1).replace(/_/g, ' ');

            await API.createMergeField({
                field: fieldName,
                label: label,
                default_value: '',
                description: 'Auto-created via template editor validation'
            });

            Toast.success('Field Created', `{{${fieldName}}} is now registered.`);

            // Refresh fields and re-validate
            const data = await API.listMergeFields();
            this._mergeFields = data;
            this._validateMergeFields();

            // Notify picker it needs refresh
            const pb = document.getElementById('mf-picker-body');
            if (pb) pb.dataset.populated = '0';
        } catch (err) {
            Toast.error('Create Failed', err.message);
        }
    },

    _renderMergeFieldsModal(data) {
        const body = document.getElementById('mf-modal-body');
        if (!body) return;

        const { builtin = [], custom = [] } = data;

        // Source badge config
        const sourceBadge = {
            profile: { label: 'Profile', cls: 'mf-src-profile' },
            batch: { label: 'Batch', cls: 'mf-src-batch' },
            party: { label: 'Excel', cls: 'mf-src-party' },
            auto: { label: 'Auto', cls: 'mf-src-auto' },
        };

        // Reordered group order to balance heights (Tallest first, then smaller ones to fill gaps)
        const groupOrder = ['party', 'org', 'auto', 'batch'];
        const groupLabels = {
            party: '<i data-lucide="users" style="width:14px;height:14px;"></i> Party & Balance Fields',
            batch: '<i data-lucide="package" style="width:14px;height:14px;"></i> Batch Fields',
            org: '<i data-lucide="building-2" style="width:14px;height:14px;"></i> Organization Fields',
            auto: '<i data-lucide="calendar" style="width:14px;height:14px;"></i> Date & System Fields',
        };
        const groups = {};
        groupOrder.forEach(g => groups[g] = []);
        builtin.forEach(f => {
            const g = f.group === 'meta' ? 'auto' : f.group;
            if (groups[g]) groups[g].push(f);
        });

        const builtinHTML = groupOrder.map(grp => {
            const fields = groups[grp];
            if (!fields.length) return '';
            return `
                <div class="mf-modal-group mf-group-${grp}">
                    <div class="mf-modal-group-label">${groupLabels[grp]}</div>
                    <div class="mf-modal-chips">
                        ${fields.map(f => {
                const src = sourceBadge[f.source] || { label: '?', cls: 'mf-src-auto' };
                const tip = f.label + '\nExample: ' + (f.example || '—') + '\nSource: ' + (f.source_label || f.source);
                return '<button type="button" class="mf-chip" title="' + tip + '"' +
                    ' onclick="ConfigurationPage._insertOrCopyField(\'' + f.field + '\')">' +
                    '{{' + f.field + '}}' +
                    '<span class="mf-src-badge ' + src.cls + '">' + src.label + '</span>' +
                    '</button>';
            }).join('')}
                    </div>
                </div>`;
        }).join('');

        // Custom field rows - rendered as a group for the masonry
        const customListHTML = custom.length
            ? custom.map(f => {
                const defaultHtml = f.default_value
                    ? '<span class="mf-default-pill">' + f.default_value + '</span>'
                    : '<span class="mf-excel-pill">add col in Excel</span>';
                return '<div class="mf-custom-item">' +
                    '<code class="mf-chip mf-chip-custom" title="Click to insert" onclick="ConfigurationPage._insertOrCopyField(\'' + f.field + '\')">{{' + f.field + '}}</code>' +
                    '<span class="mf-custom-label">' + f.label + '</span>' +
                    '<span class="mf-custom-default">' + defaultHtml + '</span>' +
                    '<button class="btn btn-ghost btn-xs btn-danger" title="Delete" onclick="ConfigurationPage._deleteCustomField(' + f.id + ',\'' + f.field + '\')">' +
                    '<i data-lucide="trash-2" style="width:13px;height:13px;"></i></button>' +
                    '</div>';
            }).join('')
            : '<p class="text-muted text-xs" style="margin:2px 0;">No custom variables defined yet.</p>';

        body.innerHTML = `
            <div class="mf-modal-section-main">
                <div class="mf-modal-section-title">
                    <i data-lucide="layout-grid" style="width:14px;height:14px;"></i>
                    Variable Catalog
                </div>
                <div class="mf-category-grid">
                    ${builtinHTML}
                    
                    <!-- Custom Variables card integrated into masonry -->
                    <div class="mf-modal-group mf-group-custom">
                        <div class="mf-modal-group-label">
                            <i data-lucide="plus-circle" style="width:14px;height:14px;"></i>
                            Custom Variables
                        </div>
                        <div id="mf-custom-list">${customListHTML}</div>
                    </div>
                </div>
            </div>

            <div class="mf-modal-section-main" style="margin-top:10px;">
                <div class="mf-modal-section-title">
                    <i data-lucide="plus" style="width:14px;height:14px;"></i>
                    Define New Custom Field
                </div>
                <div class="mf-add-row-container">
                    <div class="mf-add-row">
                        <div class="mf-field-input-wrap">
                            <span class="mf-field-prefix">{{</span>
                            <input type="text" class="form-input mf-new-field-input" id="mf-new-field"
                                   placeholder="field_name" autocomplete="off"
                                   oninput="this.value=this.value.toLowerCase().replace(/[^a-z0-9_]/g,'')">
                            <span class="mf-field-suffix">}}</span>
                        </div>
                        <input type="text" class="form-input" id="mf-new-label" placeholder="Label" style="flex:1;">
                        <input type="text" class="form-input" id="mf-new-default"
                               placeholder="Default (blank = add col in Excel)" style="flex:1.3;"
                               title="Used when no matching column found in Excel file">
                        <button class="btn btn-primary btn-sm" id="btn-mf-add" 
                                style="background:#F59E0B;border-color:#D97706;height:34px;padding:0 16px;"
                                onclick="ConfigurationPage._addCustomField()">
                            <i data-lucide="plus" style="width:14px;height:14px;"></i> Add
                        </button>
                    </div>
                    <div class="mf-modal-tip">
                        <i data-lucide="lightbulb" style="width:13px;height:13px;color:#CA8A04;flex-shrink:0;"></i>
                        <span>Add a column with the exact field name in your Excel to provide per-party values.</span>
                    </div>
                </div>
            </div>
        `;

        lucide.createIcons();

        // Enter on last field triggers add
        document.getElementById('mf-new-default')?.addEventListener('keydown', e => {
            if (e.key === 'Enter') this._addCustomField();
        });
    },

    // Insert token at cursor in last focused template field, or copy to clipboard
    _insertOrCopyField(fieldName) {
        const token = `{{${fieldName}}}`;
        const el = this._lastFocusedTemplateField;
        if (el && document.body.contains(el)) {
            const s = el.selectionStart ?? el.value.length;
            const e = el.selectionEnd ?? el.value.length;
            el.value = el.value.slice(0, s) + token + el.value.slice(e);
            el.selectionStart = el.selectionEnd = s + token.length;
            el.focus();
            el.dispatchEvent(new Event('input'));
            this._closeMergeFieldsModal();
            Toast.success('Inserted', `${token}`);
        } else {
            navigator.clipboard?.writeText(token).catch(() => { });
            Toast.success('Copied', `${token} — focus a text field and paste`);
        }
    },

    _copyMergeField(fieldName, rowEl) {
        const token = `{{${fieldName}}}`;
        navigator.clipboard?.writeText(token).catch(() => { });
        if (rowEl) {
            rowEl.classList.add('mf-copied');
            setTimeout(() => rowEl.classList.remove('mf-copied'), 900);
        }
        Toast.success('Copied!', `${token} copied to clipboard`);
    },

    async _addCustomField() {
        const fieldEl = document.getElementById('mf-new-field');
        const labelEl = document.getElementById('mf-new-label');
        const defaultEl = document.getElementById('mf-new-default');

        const field = fieldEl?.value?.trim();
        const label = labelEl?.value?.trim();
        if (!field) { Toast.error('Validation', 'Field name is required'); fieldEl?.focus(); return; }
        if (!label) { Toast.error('Validation', 'Label is required'); labelEl?.focus(); return; }

        const btn = document.getElementById('btn-mf-add');
        if (btn) { btn.disabled = true; btn.innerHTML = '<i data-lucide="loader" class="spin" style="width:14px;height:14px;"></i>'; lucide.createIcons({ nodes: [btn] }); }

        try {
            await API.createMergeField({
                field,
                label,
                default_value: defaultEl?.value?.trim() || '',
                description: '',
            });
            Toast.success('Added', `{{${field}}} is now available in templates`);
            // Reload modal content in place
            const fresh = await API.listMergeFields();
            this._mergeFields = fresh;
            this._renderMergeFieldsModal(fresh);
            this._validateMergeFields();
            // Also invalidate the picker cache
            const pb = document.getElementById('mf-picker-body');
            if (pb) pb.dataset.populated = '0';
        } catch (err) {
            Toast.error('Error', err.message);
            if (btn) { btn.disabled = false; btn.innerHTML = '<i data-lucide="plus" style="width:14px;height:14px;"></i> Add'; lucide.createIcons({ nodes: [btn] }); }
        }
    },

    async _deleteCustomField(id, fieldName) {
        Modal.confirm({
            title: 'Delete Custom Field',
            message: `Delete {{${fieldName}}}?\n\nTemplates using this token will render an empty string for this field.`,
            icon: 'trash-2',
            iconType: 'danger',
            confirmText: 'Delete',
            confirmClass: 'btn-danger',
            onConfirm: async () => {
                try {
                    await API.deleteMergeField(id);
                    Toast.success('Deleted', `{{${fieldName}}} removed`);
                    const fresh = await API.listMergeFields();
                    this._mergeFields = fresh;
                    this._renderMergeFieldsModal(fresh);
                    this._validateMergeFields();
                    const pb = document.getElementById('mf-picker-body');
                    if (pb) pb.dataset.populated = '0';
                } catch (err) {
                    Toast.error('Error', err.message);
                }
            }
        });
    },

    _renderMergeFieldsPanel() {
        const container = document.getElementById('merge-fields-panel-content');
        if (!container) return;

        const { builtin, custom } = this._mergeFields;

        // Group built-ins
        const groupOrder = ['party', 'batch', 'org', 'auto'];
        const groupLabels = {
            party: { label: 'Party & Balance Data', icon: 'users' },
            batch: { label: 'Batch Configuration', icon: 'package' },
            org: { label: 'Organization Profile', icon: 'building-2' },
            auto: { label: 'System Generated', icon: 'calendar' }
        };
        const groups = { party: [], batch: [], org: [], auto: [] };
        builtin.forEach(f => {
            const g = f.group === 'meta' ? 'auto' : f.group;
            if (groups[g]) groups[g].push(f);
        });

        const builtinGroupsHTML = groupOrder.map(grp => {
            const fields = groups[grp];
            if (!fields.length) return '';
            const rows = fields.map(f => `
                <tr class="mf-row" onclick="ConfigurationPage._copyMergeField('${f.field}', this)">
                    <td class="mf-field"><code class="mf-code">{{${f.field}}}</code></td>
                    <td class="mf-label">${f.label}</td>
                    <td class="mf-example text-muted">${f.example || '—'}</td>
                    <td class="mf-copy-cell"><i data-lucide="copy"></i></td>
                </tr>
            `).join('');
            return `
                <div class="mf-group mf-group-${grp}">
                    <div class="mf-group-title">
                        <i data-lucide="${groupLabels[grp].icon}"></i>
                        ${groupLabels[grp].label}
                    </div>
                    <table class="mf-table">
                        <thead><tr>
                            <th style="width:160px;">Token</th><th>Description</th><th>Example</th><th style="width:30px;"></th>
                        </tr></thead>
                        <tbody>${rows}</tbody>
                    </table>
                </div>
            `;
        }).join('');

        const customRows = custom.length
            ? custom.map(f => `
                <tr class="mf-row mf-custom-row" data-id="${f.id}">
                    <td class="mf-field"><code class="mf-code mf-custom-code" title="Click to copy" onclick="ConfigurationPage._copyMergeField('${f.field}', this.closest('tr'))">{{${f.field}}}</code></td>
                    <td class="mf-label">
                        <span class="mf-custom-display" data-field="label">${f.label}</span>
                    </td>
                    <td class="mf-example">
                        <span class="mf-custom-display" data-field="default_value">${f.default_value || '<em class="text-muted">—</em>'}</span>
                    </td>
                    <td class="mf-example text-muted">
                        <span class="mf-custom-display" data-field="description">${f.description || '—'}</span>
                    </td>
                    <td class="mf-actions">
                        <button class="btn btn-ghost btn-xs mf-edit-btn" onclick="ConfigurationPage._editCustomField(${f.id})" title="Edit">
                            <i data-lucide="pencil"></i>
                        </button>
                        <button class="btn btn-ghost btn-xs btn-danger mf-delete-btn" onclick="ConfigurationPage._deleteCustomField(${f.id}, '${f.field}')" title="Delete">
                            <i data-lucide="trash-2"></i>
                        </button>
                    </td>
                </tr>
            `).join('')
            : `<tr><td colspan="5" class="text-muted text-sm" style="padding:16px;text-align:center;">No custom fields yet. Add one below.</td></tr>`;

        container.innerHTML = `
            <div class="config-section">
                <div class="config-section-header">
                    <div class="config-section-icon" style="background:#EEF2FF;color:#6366F1;">
                        <i data-lucide="braces"></i>
                    </div>
                    <div>
                        <h3>Universal Merge Variables</h3>
                        <p class="text-sm text-muted">Manage the dynamic tokens used across your templates for smart text substitution.</p>
                    </div>
                </div>

                <!-- Main Layout Grid -->
                <div style="display:grid; grid-template-columns: 1fr; gap:var(--space-5);">
                    <!-- Built-in reference -->
                    <div class="config-card">
                        <div class="config-card-label">
                            <i data-lucide="shield-check" class="config-card-icon"></i>
                            <span>Standard System Fields</span>
                            <span class="badge badge-default" style="margin-left:auto;font-size:10px;">Read-only reference</span>
                        </div>
                        <div class="mf-builtin-grid">
                            ${builtinGroupsHTML}
                        </div>
                    </div>

                    <!-- Custom variables manager -->
                    <div class="config-card">
                        <div class="config-card-label">
                            <i data-lucide="plus-circle" class="config-card-icon"></i>
                            <span>Custom Variables Dashboard</span>
                            <span class="text-xs text-muted" style="margin-left:8px;">User-defined template fields</span>
                        </div>

                    <table class="mf-table mf-custom-table">
                        <thead><tr>
                            <th>Field Token</th>
                            <th>Label</th>
                            <th>Default Value</th>
                            <th>Description</th>
                            <th></th>
                        </tr></thead>
                        <tbody id="mf-custom-tbody">
                            ${customRows}
                        </tbody>
                    </table>

                    <!-- Add new custom field form -->
                    <div class="mf-add-form" id="mf-add-form">
                        <div class="mf-add-form-title">
                            <i data-lucide="plus" style="width:14px;height:14px;"></i>
                            Add New Custom Field
                        </div>
                        <div class="form-row" style="margin-top:10px;">
                            <div class="form-group">
                                <label class="form-label">Field Name <span class="text-danger">*</span></label>
                                <div class="mf-field-input-wrap">
                                    <span class="mf-field-prefix">{{</span>
                                    <input type="text" class="form-input mf-new-field-input" id="mf-new-field"
                                           placeholder="my_custom_field" autocomplete="off"
                                           oninput="this.value=this.value.toLowerCase().replace(/[^a-z0-9_]/g,'')">
                                    <span class="mf-field-suffix">}}</span>
                                </div>
                                <span class="form-hint">Lowercase letters, numbers, underscores only</span>
                            </div>
                            <div class="form-group">
                                <label class="form-label">Label <span class="text-danger">*</span></label>
                                <input type="text" class="form-input" id="mf-new-label" placeholder="Human-readable name">
                            </div>
                        </div>
                        <div class="form-row">
                            <div class="form-group">
                                <label class="form-label">Default Value</label>
                                <input type="text" class="form-input" id="mf-new-default" placeholder="Value used when no data is available">
                                <span class="form-hint">Optional — shown in templates if no other value is provided</span>
                            </div>
                            <div class="form-group">
                                <label class="form-label">Description</label>
                                <input type="text" class="form-input" id="mf-new-description" placeholder="What is this field for?">
                            </div>
                        </div>
                        <div style="display:flex;gap:8px;margin-top:8px;">
                            <button class="btn btn-primary btn-sm" id="btn-mf-add">
                                <i data-lucide="plus"></i> Add Field
                            </button>
                        </div>
                    </div>
                </div>

                <!-- Usage note -->
                <div class="mf-usage-note">
                    <i data-lucide="lightbulb" style="width:16px;height:16px;flex-shrink:0;color:#CA8A04;"></i>
                    <div>
                        <strong>How custom fields work:</strong>
                        Use <code>{{my_custom_field}}</code> anywhere in your email or PDF templates.
                        The <em>Default Value</em> you set here will be substituted at send time.
                        To supply dynamic per-party values, add a matching column to your Excel import.
                    </div>
                </div>
            </div>
        `;

        lucide.createIcons();

        // Bind add button
        document.getElementById('btn-mf-add')?.addEventListener('click', () => this._addCustomField());

        // Enter key on the last input
        document.getElementById('mf-new-description')?.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') this._addCustomField();
        });
    },


    /* ── Events ───────────────────────────────────────────────── */

    _bindEvents() {
        // Tab switching
        document.querySelectorAll('.config-tab').forEach(tab => {
            tab.addEventListener('click', () => this._showTab(tab.dataset.tab));
        });

        // Save
        document.getElementById('btn-save-config')?.addEventListener('click', () => this._save());

        // Test connection
        document.getElementById('btn-test-conn')?.addEventListener('click', () => this._testConnection());

        // Reconfigure — switch from summary to form
        document.getElementById('btn-reconfigure')?.addEventListener('click', () => this._showEmailView('setup'));

        // Cancel reconfiguration — back to summary
        document.getElementById('btn-cancel-reconfig')?.addEventListener('click', () => this._showEmailView('configured'));

        // Provider is locked to Gmail — no dropdown event needed

        // Advanced toggle
        document.getElementById('btn-advanced-toggle')?.addEventListener('click', () => this._toggleAdvanced());

        // Color picker sync
        document.getElementById('cfg-pdf-color')?.addEventListener('input', (e) => {
            document.getElementById('cfg-pdf-color-text').value = e.target.value;
        });
        document.getElementById('cfg-pdf-color-text')?.addEventListener('input', (e) => {
            const v = e.target.value;
            if (/^#[0-9A-Fa-f]{6}$/.test(v)) {
                document.getElementById('cfg-pdf-color').value = v;
            }
        });

        // Track which template editor field was last focused (for merge-field insertion)
        const templateEditor = document.getElementById('template-editor');
        if (templateEditor) {
            templateEditor.addEventListener('focusin', (e) => {
                if (e.target.matches('input[type="text"], textarea')) {
                    this._lastFocusedTemplateField = e.target;
                }
            });

            // Validation on input
            templateEditor.addEventListener('input', (e) => {
                if (e.target.matches('input[type="text"], textarea')) {
                    this._validateMergeFields();
                }
            });
        }


        // Template management buttons
        document.getElementById('btn-create-template')?.addEventListener('click', () => this._createNewTemplate());
        document.getElementById('btn-save-template')?.addEventListener('click', () => this._saveTemplate());
        document.getElementById('btn-delete-template')?.addEventListener('click', () => this._deleteTemplate());
        document.getElementById('btn-preview-template')?.addEventListener('click', () => this._previewPDF());
        document.getElementById('btn-preview-email')?.addEventListener('click', () => this._previewEmail());
        document.getElementById('btn-reset-template')?.addEventListener('click', () => this._resetTemplate());

        // Merge Fields modal button
        document.getElementById('btn-open-merge-fields')?.addEventListener('click', () => this._openMergeFieldsModal());

        // Escape key closes merge-fields modal
        document.addEventListener('keydown', e => {
            if (e.key === 'Escape') this._closeMergeFieldsModal();
        });

        // Category tab switching
        document.querySelectorAll('.template-category-tab').forEach(tab => {
            tab.addEventListener('click', () => {
                document.querySelectorAll('.template-category-tab').forEach(t => t.classList.remove('active'));
                tab.classList.add('active');
                this._activeCategory = tab.dataset.category;
                this._selectedTemplateId = null;
                document.getElementById('template-editor').style.display = 'none';

                // Animate the cards area in — same fade-up feel as main config panel switches.
                // Remove, force reflow, re-add to replay the CSS animation from scratch.
                const cardsWrapper = document.querySelector('.template-cards-wrapper');
                if (cardsWrapper) {
                    cardsWrapper.classList.remove('template-content-animate');
                    void cardsWrapper.offsetWidth; // force reflow
                    cardsWrapper.classList.add('template-content-animate');
                }

                // Move slider immediately for a responsive feel, then re-confirm position
                // after templates finish loading — the editor appearing on _selectTemplate
                // shifts page height and can slightly misalign a measurement taken too early.
                this._moveCategorySlider();
                this._applyReminderMode();
                this._loadTemplates().then(() => {
                    requestAnimationFrame(() => this._moveCategorySlider());
                });
            });
        });
        // Only init the category slider when the PDF panel is already visible.
        // If the panel is hidden (user is on another tab), getBoundingClientRect()
        // returns zeros and the slider would animate 0,0 → correct position the
        // first time Template is opened — producing the glittery startup effect.
        requestAnimationFrame(() => {
            const pdfPanel = document.querySelector('.config-panel[data-panel="pdf"]');
            if (pdfPanel?.classList.contains('active')) {
                this._initCategorySlider();
            }
        });

        // Section visibility toggles
        document.getElementById('tpl-show-balance')?.addEventListener('change', (e) => {
            const fields = document.getElementById('tpl-balance-fields');
            if (fields) fields.style.display = e.target.checked ? '' : 'none';
        });
        document.getElementById('tpl-show-response')?.addEventListener('change', (e) => {
            const fields = document.getElementById('tpl-response-fields');
            if (fields) fields.style.display = e.target.checked ? '' : 'none';
        });
        document.getElementById('tpl-show-signature')?.addEventListener('change', (e) => {
            const fields = document.getElementById('tpl-signature-fields');
            if (fields) fields.style.display = e.target.checked ? '' : 'none';
        });

        // Include PDF toggle — hide/show the configuration fields
        document.getElementById('tpl-include-pdf')?.addEventListener('change', (e) => {
            const configFields = document.getElementById('tpl-pdf-config-fields');
            if (configFields) configFields.style.display = e.target.checked ? '' : 'none';
        });

        // Evidence path — live-update the folder tree preview
        document.getElementById('cfg-evidence-path')?.addEventListener('input', (e) => {
            this._updateEvidenceTree(e.target.value);
        });

        // Reposition sliders whenever the content area's WIDTH changes (sidebar collapse/expand,
        // window resize). Height-only changes — e.g. template cards loading asynchronously —
        // are intentionally ignored: tab positions are purely horizontal so height shifts
        // cannot affect where the slider needs to go, and acting on them would freeze the
        // slider's CSS transition mid-animation (the "glittery" effect on the Template tab).
        const pageContent = document.getElementById('page-content');
        if (pageContent && typeof ResizeObserver !== 'undefined') {
            this._resizeObserver?.disconnect();
            let _resizeSettleTimer = null;
            let _lastObservedWidth = pageContent.getBoundingClientRect().width;

            const _freezeSliders = () => {
                const tabSlider = document.getElementById('tab-slider');
                const catSlider = document.getElementById('template-category-slider');
                if (tabSlider) tabSlider.style.transition = 'none';
                if (catSlider) catSlider.style.transition = 'none';
            };

            const _thawSliders = () => {
                const tabSlider = document.getElementById('tab-slider');
                const catSlider = document.getElementById('template-category-slider');
                // Re-enable transitions (blank = whatever CSS defines)
                if (tabSlider) tabSlider.style.transition = '';
                if (catSlider) catSlider.style.transition = '';
            };

            this._resizeObserver = new ResizeObserver((entries) => {
                // Only react to WIDTH changes — height changes (e.g. content loading)
                // do not affect horizontal tab positions and must not interrupt animations.
                const newWidth = entries[0]?.contentRect.width ?? 0;
                if (Math.abs(newWidth - _lastObservedWidth) < 1) return;
                _lastObservedWidth = newWidth;

                // Genuine width change: freeze, snap, then thaw after settling.
                _freezeSliders();
                this._moveTabSlider();
                this._moveCategorySlider();
                clearTimeout(_resizeSettleTimer);
                _resizeSettleTimer = setTimeout(() => {
                    _thawSliders();
                }, 300);
            });
            this._resizeObserver.observe(pageContent);
        }
    },

    _onProviderChange(providerKey) {
        // Gmail-only — no provider switching needed
    },

    _toggleAdvanced() {
        const body = document.getElementById('advanced-body');
        const btn = document.getElementById('btn-advanced-toggle');
        body?.classList.toggle('open');
        btn?.classList.toggle('open');
    },

    _showTab(tabId) {
        this._activeTab = tabId;
        document.querySelectorAll('.config-tab').forEach(t => t.classList.toggle('active', t.dataset.tab === tabId));
        document.querySelectorAll('.config-panel').forEach(p => p.classList.toggle('active', p.dataset.panel === tabId));
        this._moveTabSlider();

        // Load merge fields if we go to Template tab, so validation works immediately
        if (tabId === 'pdf') {
            API.listMergeFields().then(data => {
                this._mergeFields = data;
                this._validateMergeFields();
            }).catch(() => { });
            requestAnimationFrame(() => this._initCategorySlider());
            this._loadTemplates();
        }
    },

    _moveTabSlider() {
        const tabs = document.getElementById('config-tabs');
        const slider = document.getElementById('tab-slider');
        const activeTab = tabs?.querySelector('.config-tab.active');
        if (!slider || !activeTab || !tabs) return;

        const tabsRect = tabs.getBoundingClientRect();
        const activeRect = activeTab.getBoundingClientRect();

        slider.style.width = activeRect.width + 'px';
        slider.style.left = (activeRect.left - tabsRect.left) + 'px';
    },

    _initTabSlider() {
        const slider = document.getElementById('tab-slider');
        if (!slider) return;
        // Position immediately without transition on first load
        slider.style.transition = 'none';
        this._moveTabSlider();
        // Re-enable transition after a frame
        requestAnimationFrame(() => {
            requestAnimationFrame(() => {
                slider.style.transition = '';
            });
        });
    },

    _moveCategorySlider() {
        const tabs = document.getElementById('template-category-tabs');
        const slider = document.getElementById('template-category-slider');
        const activeTab = tabs?.querySelector('.template-category-tab.active');
        if (!slider || !activeTab || !tabs) return;
        const tabsRect = tabs.getBoundingClientRect();
        const activeRect = activeTab.getBoundingClientRect();
        slider.style.width = activeRect.width + 'px';
        slider.style.left = (activeRect.left - tabsRect.left) + 'px';
    },

    _initCategorySlider() {
        const slider = document.getElementById('template-category-slider');
        if (!slider) return;
        slider.style.transition = 'none';
        this._moveCategorySlider();
        requestAnimationFrame(() => {
            requestAnimationFrame(() => {
                slider.style.transition = '';
            });
        });
    },

    /* ── Template Management ─────────────────────────────────────── */

    async _loadTemplates() {
        try {
            this._templates = await API.listTemplates(this._activeCategory);
            this._renderTemplateCards();

            // Auto-select the previously active template, or the first template in the list
            const match = this._selectedTemplateId ? this._templates.find(t => t.template_id === this._selectedTemplateId) : null;
            if (match) {
                this._selectTemplate(match.template_id);
            } else if (this._templates.length > 0) {
                this._selectTemplate(this._templates[0].template_id);
            }

            // Populate merge-field quick picker (lazy — only if not already populated)
            this._populateMergeFieldPicker();
        } catch (err) {
            console.error('Failed to load templates:', err);
            const container = document.getElementById('template-cards-container');
            if (container) container.innerHTML = '<div class="text-muted text-sm" style="padding:16px;">Failed to load templates</div>';
        }
    },

    async _populateMergeFieldPicker() {
        const pickerBody = document.getElementById('mf-picker-body');
        if (!pickerBody || pickerBody.dataset.populated === '1') return;

        try {
            const data = await API.listMergeFields();
            // Cache locally so the Merge Fields tab also uses fresh data
            this._mergeFields = data;

            const all = [...(data.builtin || []), ...(data.custom || []).map(f => ({ ...f, group: 'custom' }))];

            const groupLabels = { party: 'Party', batch: 'Batch', org: 'Org', meta: 'Meta', custom: 'Custom' };
            const groups = {};
            all.forEach(f => {
                const g = f.group || 'custom';
                if (!groups[g]) groups[g] = [];
                groups[g].push(f);
            });

            const groupsHTML = Object.entries(groups).map(([grp, fields]) => `
                <div class="mf-picker-group">
                    <span class="mf-picker-group-label">${groupLabels[grp] || grp}</span>
                    <div class="mf-picker-chips">
                        ${fields.map(f => `
                            <button type="button" class="mf-chip" title="${f.label}: ${f.example || ''}"
                                    onclick="ConfigurationPage._insertMergeField('${f.field}')">
                                {{${f.field}}}
                            </button>
                        `).join('')}
                    </div>
                </div>
            `).join('');

            pickerBody.innerHTML = groupsHTML || '<span class="text-muted text-sm">No fields available</span>';
            pickerBody.dataset.populated = '1';
        } catch (err) {
            pickerBody.innerHTML = '<span class="text-muted text-sm">Could not load fields</span>';
        }
    },

    // Last focused textarea/input inside the template editor
    _lastFocusedTemplateField: null,

    _insertMergeField(fieldName) {
        const token = `{{${fieldName}}}`;
        const el = this._lastFocusedTemplateField;
        if (!el) {
            // Fallback: just copy to clipboard
            navigator.clipboard?.writeText(token).catch(() => { });
            Toast.info('Copied', `${token} copied — focus a text field in the editor to insert`);
            return;
        }
        const start = el.selectionStart ?? el.value.length;
        const end = el.selectionEnd ?? el.value.length;
        el.value = el.value.slice(0, start) + token + el.value.slice(end);
        el.selectionStart = el.selectionEnd = start + token.length;
        el.focus();
        el.dispatchEvent(new Event('input'));
    },

    _renderTemplateCards() {
        const container = document.getElementById('template-cards-container');
        if (!container) return;

        if (this._templates.length === 0) {
            container.innerHTML = '<div class="text-muted text-sm" style="padding:16px;">No templates found. Create one below.</div>';
            return;
        }

        container.innerHTML = this._templates.map(t => `
            <div class="template-card ${this._selectedTemplateId === t.template_id ? 'active' : ''}"
                 data-template-id="${t.template_id}" title="${t.description || t.name}">
                <div class="template-card-name">
                    ${t.name}
                    ${t.is_default ? '<span class="template-card-badge">Default</span>' : ''}
                </div>
                <div class="template-card-desc">${t.description || 'No description'}</div>
            </div>
        `).join('');

        // Bind click events
        container.querySelectorAll('.template-card').forEach(card => {
            card.addEventListener('click', () => this._selectTemplate(card.dataset.templateId));
        });

        lucide.createIcons();
    },

    _selectTemplate(templateId) {
        this._selectedTemplateId = templateId;
        const tpl = this._templates.find(t => t.template_id === templateId);
        if (!tpl) return;

        // Highlight selected card
        document.querySelectorAll('.template-card').forEach(c => {
            c.classList.toggle('active', c.dataset.templateId === templateId);
        });

        // Show editor
        const editor = document.getElementById('template-editor');
        if (editor) editor.style.display = '';

        // Fill form fields
        const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = val || ''; };
        setVal('tpl-name', tpl.name);
        setVal('tpl-description', tpl.description);

        // Email fields
        setVal('tpl-email-subject', tpl.email_subject);
        setVal('tpl-email-body', tpl.email_body);

        // PDF fields
        setVal('tpl-header', tpl.header_title);
        setVal('tpl-body', tpl.body_template);

        // PDF attachment filename
        setVal('tpl-pdf-filename', tpl.pdf_attachment_name || 'Balance_Confirmation_{{party_name}}');

        // Include PDF attachment option
        const includePdfEl = document.getElementById('tpl-include-pdf');
        if (includePdfEl) {
            includePdfEl.checked = tpl.include_pdf !== 0 && tpl.include_pdf !== false;
            // Manual trigger of display logic
            const configFields = document.getElementById('tpl-pdf-config-fields');
            if (configFields) configFields.style.display = includePdfEl.checked ? '' : 'none';
        }

        // Balance section fields
        setVal('tpl-balance-title', tpl.balance_section_title);
        const showBal = tpl.show_balance_section !== 0 && tpl.show_balance_section !== false;
        const balCheckbox = document.getElementById('tpl-show-balance');
        if (balCheckbox) balCheckbox.checked = showBal;
        const balFields = document.getElementById('tpl-balance-fields');
        if (balFields) balFields.style.display = showBal ? '' : 'none';

        // Table builder — columns + rows
        _TableBuilder.load(
            tpl.balance_table_columns || 'Particulars|Amount (₹)|Type of Balance (Dr/Cr)',
            tpl.balance_table_rows || '{{party_name}}|₹ {{balance_amount}}|{{balance_type}} ({{balance_type_full}})'
        );

        // Response section fields

        setVal('tpl-response-instruction', tpl.response_instruction);
        const showResp = tpl.show_response_section !== 0 && tpl.show_response_section !== false;
        const respCheckbox = document.getElementById('tpl-show-response');
        if (respCheckbox) respCheckbox.checked = showResp;
        const respFields = document.getElementById('tpl-response-fields');
        if (respFields) respFields.style.display = showResp ? '' : 'none';

        // Confirm/Disagree text
        setVal('tpl-response-closing', tpl.response_closing);
        setVal('tpl-confirm-text', tpl.confirm_text);
        setVal('tpl-disagree-text', tpl.disagree_text);

        // Signature section
        _SigBuilder.load(tpl.signature_labels || '');
        const showSig = tpl.show_signature_section !== 0 && tpl.show_signature_section !== false;
        const sigCheckbox = document.getElementById('tpl-show-signature');
        if (sigCheckbox) sigCheckbox.checked = showSig;
        const sigFields = document.getElementById('tpl-signature-fields');
        if (sigFields) sigFields.style.display = showSig ? '' : 'none';

        // Footer note
        setVal('tpl-footer-note', tpl.footer_note);

        // PDF Appearance (per-template)
        const pdfColor = tpl.pdf_color || '#1e2c4d';
        const colorPicker = document.getElementById('tpl-pdf-color');
        const colorText = document.getElementById('tpl-pdf-color-text');
        if (colorPicker) colorPicker.value = pdfColor;
        if (colorText) colorText.value = pdfColor;
        // Sync picker ↔ text live (re-attach each time to avoid duplicates)
        if (colorPicker && colorText) {
            const newPicker = colorPicker.cloneNode(true);
            colorPicker.parentNode.replaceChild(newPicker, colorPicker);
            const newText = colorText.cloneNode(true);
            colorText.parentNode.replaceChild(newText, colorText);
            newPicker.value = pdfColor;
            newText.value = pdfColor;
            newPicker.addEventListener('input', () => { newText.value = newPicker.value; });
            newText.addEventListener('input', () => { if (/^#[0-9a-fA-F]{6}$/.test(newText.value)) newPicker.value = newText.value; });
        }
        const fontSizeEl = document.getElementById('tpl-pdf-fontsize');
        if (fontSizeEl) fontSizeEl.value = tpl.pdf_font_size || 'medium';
        const gstinEl = document.getElementById('tpl-pdf-show-gstin');
        if (gstinEl) gstinEl.checked = tpl.pdf_show_gstin !== 0 && tpl.pdf_show_gstin !== false;
        const addrEl = document.getElementById('tpl-pdf-show-address');
        if (addrEl) addrEl.checked = tpl.pdf_show_address !== 0 && tpl.pdf_show_address !== false;

        // Update label
        const label = document.getElementById('template-editor-label');
        if (label) label.textContent = `Edit: ${tpl.name}`;

        // Default badge
        const badge = document.getElementById('template-default-badge');
        if (badge) badge.style.display = tpl.is_default ? '' : 'none';

        // Reset btn — only for default templates
        const resetBtn = document.getElementById('btn-reset-template');
        if (resetBtn) resetBtn.style.display = tpl.is_default ? '' : 'none';

        // Delete btn — only for user-created templates
        const delBtn = document.getElementById('btn-delete-template');
        if (delBtn) delBtn.style.display = tpl.is_default ? 'none' : '';

        // (Removed mutation of default_pdf_template on select)

        // Show/hide reminder-specific sections
        this._applyReminderMode();

        // Validate merge fields
        this._validateMergeFields();
    },
    // Toggle editor sections based on whether we're in reminder mode
    _applyReminderMode() {
        const isReminder = this._activeCategory === 'reminder';
        const isAuditorOnly = this._activeCategory === 'auditor_only';
        const isSimpleMode = isReminder || isAuditorOnly;

        // Banner
        const banner = document.getElementById('tpl-reminder-banner');
        if (banner) {
            banner.style.display = isSimpleMode ? '' : 'none';
            // Update banner text for auditor only
            const bannerTitle = banner.querySelector('strong');
            const bannerDesc = banner.querySelector('p');
            if (bannerTitle && bannerDesc) {
                if (isAuditorOnly) {
                    bannerTitle.textContent = 'Email Only Mode';
                    bannerDesc.textContent = 'These templates are for emails only (e.g. forwarding to management). No PDF attachment is generated or configured for this category.';
                } else {
                    bannerTitle.textContent = 'Thread Reply Mode';
                    bannerDesc.textContent = 'Reminders are sent as replies within the existing email thread — no new subject or PDF attachment is needed. Only the message body below will be sent.';
                }
            }
        }

        // Subject field - hidden for reminders, but maybe useful for Auditor Only?
        // User asked for "simple template like reminder", and reminders have NO subject (thread reply).
        // But forwarding to management NEEDS a subject.
        const subjectWrap = document.getElementById('tpl-subject-wrap');
        if (subjectWrap) subjectWrap.style.display = isReminder ? 'none' : '';

        // Entire PDF section (separator + all PDF/section-config items)
        const pdfSection = document.getElementById('tpl-pdf-section');
        if (pdfSection) pdfSection.style.display = isSimpleMode ? 'none' : '';

        // PDF preview button (no PDF for reminders/auditor-only)
        const pdfBtn = document.getElementById('btn-preview-template');
        const divider = pdfBtn?.previousElementSibling; // the split divider
        if (pdfBtn) pdfBtn.style.display = isSimpleMode ? 'none' : '';
        if (divider && divider.classList.contains('preview-split-divider')) {
            divider.style.display = isSimpleMode ? 'none' : '';
        }

        // Global Appearance card is now inside pdf-section (handled by pdfSection toggle above)

        // Update email body hint
        const hint = document.getElementById('tpl-email-section-hint');
        if (hint) {
            if (isReminder) {
                hint.textContent = '— sent as a reply in the existing thread, no subject or attachment';
            } else if (isAuditorOnly) {
                hint.textContent = '— simple email template for auditor use (e.g. forwarding)';
            } else {
                hint.textContent = '— the email that gets sent to the party';
            }
        }

        // Also refresh icons for the banner
        if (isReminder) setTimeout(() => lucide.createIcons(), 30);
    },

    async _saveTemplate() {
        if (!this._selectedTemplateId) {
            Toast.warning('No Template', 'Please select a template first.');
            return;
        }

        const btn = document.getElementById('btn-save-template');
        const originalHTML = btn?.innerHTML;
        if (btn) {
            btn.innerHTML = '<i data-lucide="loader" class="spin"></i> Saving...';
            btn.disabled = true;
            lucide.createIcons({ nodes: [btn] });
        }

        try {
            // Flush builders to hidden inputs before reading
            _TableBuilder.flush();
            _SigBuilder.flush();

            // 1. Validate before saving
            this._validateMergeFields();
            const firstError = document.querySelector('.mf-field-error');
            if (firstError) {
                Toast.error('Cannot Save', 'Please resolve the unknown merge fields highlighted in red.');

                // Scroll to the error
                firstError.scrollIntoView({ behavior: 'smooth', block: 'center' });

                // Give it a little delay so scroll finishes then open the popup
                setTimeout(() => {
                    const indicator = firstError.closest('.form-group')?.querySelector('.mf-inline-warning');
                    if (indicator) indicator.click();
                    firstError.focus();
                }, 400);

                if (btn) {
                    btn.innerHTML = originalHTML;
                    btn.disabled = false;
                    lucide.createIcons({ nodes: [btn] });
                }
                return;
            }

            const data = {
                name: document.getElementById('tpl-name')?.value?.trim() || 'Untitled',
                description: document.getElementById('tpl-description')?.value?.trim() || '',
                // Email
                email_subject: document.getElementById('tpl-email-subject')?.value?.trim() || '',
                email_body: document.getElementById('tpl-email-body')?.value?.trim() || '',
                // PDF
                header_title: document.getElementById('tpl-header')?.value?.trim() || 'Balance Confirmation Request',
                body_template: document.getElementById('tpl-body')?.value?.trim() || '',
                balance_section_title: document.getElementById('tpl-balance-title')?.value?.trim() || '',
                balance_table_columns: document.getElementById('tpl-balance-columns')?.value?.trim() || '',
                balance_table_rows: document.getElementById('tpl-balance-rows')?.value?.trim() || '',
                response_section_title: document.getElementById('tpl-response-title')?.value?.trim() || 'YOUR RESPONSE',
                response_instruction: document.getElementById('tpl-response-instruction')?.value?.trim() || '',
                response_closing: document.getElementById('tpl-response-closing')?.value?.trim() || '',
                confirm_text: document.getElementById('tpl-confirm-text')?.value?.trim() || '',
                disagree_text: document.getElementById('tpl-disagree-text')?.value?.trim() || '',
                show_balance_section: document.getElementById('tpl-show-balance')?.checked ? 1 : 0,
                show_response_section: document.getElementById('tpl-show-response')?.checked ? 1 : 0,
                show_signature_section: document.getElementById('tpl-show-signature')?.checked ? 1 : 0,
                signature_labels: document.getElementById('tpl-signature-labels')?.value?.trim() || '',
                footer_note: document.getElementById('tpl-footer-note')?.value?.trim() || '',
                // PDF Appearance (per-template)
                pdf_color: document.getElementById('tpl-pdf-color-text')?.value?.trim() || '#1e2c4d',
                pdf_font_size: document.getElementById('tpl-pdf-fontsize')?.value || 'medium',
                pdf_show_gstin: document.getElementById('tpl-pdf-show-gstin')?.checked ? 1 : 0,
                pdf_show_address: document.getElementById('tpl-pdf-show-address')?.checked ? 1 : 0,
                // PDF attachment filename
                pdf_attachment_name: document.getElementById('tpl-pdf-filename')?.value?.trim() || 'Balance_Confirmation_{{party_name}}',
                include_pdf: document.getElementById('tpl-include-pdf') && document.getElementById('tpl-include-pdf').checked ? 1 : 0,
            };

            const response = await API.updateTemplate(this._selectedTemplateId, data);
            const oldId = this._selectedTemplateId;
            const newId = (response && response.template_id) ? response.template_id : oldId;

            Toast.success('Template Saved', `"${data.name}" has been updated.`);

            // If fork happened, update selected ID + global settings
            if (newId !== oldId) {
                this._selectedTemplateId = newId;
                await this._save({ silent: true, default_pdf_template: newId });
            } else {
                await this._save({ silent: true });
            }

            await this._loadTemplates();
            this._validateMergeFields();
        } catch (err) {
            Toast.error('Save Failed', err.message);
        } finally {
            if (btn) {
                btn.innerHTML = originalHTML;
                btn.disabled = false;
                lucide.createIcons({ nodes: [btn] });
            }
        }
    },

    async _createNewTemplate() {
        Modal.open({
            title: 'Create New Template',
            body: `
                <form id="new-template-form">
                    <div class="form-group">
                        <label class="form-label">Template Name <span class="required">*</span></label>
                        <input type="text" class="form-input" id="new-tpl-name" placeholder="e.g., My Custom Template" required>
                    </div>
                    <div class="form-group">
                        <label class="form-label">Description</label>
                        <input type="text" class="form-input" id="new-tpl-desc" placeholder="Brief description of this template">
                    </div>
                </form>
            `,
            footer: `
                <button class="btn btn-secondary" onclick="Modal.close()">Cancel</button>
                <button class="btn btn-primary" id="btn-confirm-create-tpl">
                    <i data-lucide="plus"></i> Create
                </button>
            `,
        });

        setTimeout(() => {
            document.getElementById('btn-confirm-create-tpl')?.addEventListener('click', async () => {
                const name = document.getElementById('new-tpl-name')?.value?.trim();
                if (!name) {
                    Toast.warning('Required', 'Please enter a template name.');
                    return;
                }
                const desc = document.getElementById('new-tpl-desc')?.value?.trim() || '';

                try {
                    const created = await API.createTemplate({
                        name,
                        category: this._activeCategory,
                        description: desc,
                        header_title: 'Balance Confirmation Request',
                        body_template: '',
                    });
                    Modal.close();
                    Toast.success('Template Created', `"${name}" is ready to customize.`);
                    this._selectedTemplateId = created.template_id;
                    await this._loadTemplates();
                } catch (err) {
                    Toast.error('Error', err.message);
                }
            });
            document.getElementById('new-tpl-name')?.focus();
        }, 100);
    },

    async _deleteTemplate() {
        if (!this._selectedTemplateId) return;
        const tpl = this._templates.find(t => t.template_id === this._selectedTemplateId);
        if (!tpl || tpl.is_default) return;

        Modal.dangerousConfirm({
            title: 'Delete Template',
            message: `Are you sure you want to delete the template "${tpl.name}"? This will remove it from all categories.`,
            keyword: 'DELETE',
            onConfirm: async () => {
                try {
                    await API.deleteTemplate(this._selectedTemplateId);
                    Toast.success('Deleted', `"${tpl.name}" has been removed.`);
                    this._selectedTemplateId = null;
                    document.getElementById('template-editor').style.display = 'none';
                    await this._loadTemplates();
                } catch (err) {
                    Toast.error('Error', err.message);
                }
            },
        });
    },

    async _resetTemplate() {
        if (!this._selectedTemplateId) return;
        const tpl = this._templates.find(t => t.template_id === this._selectedTemplateId);
        if (!tpl || !tpl.is_default) return;

        Modal.confirm({
            title: 'Reset to Default',
            message: `Are you sure you want to reset "${tpl.name}" to its original content? All your customizations will be lost.`,
            icon: 'rotate-ccw',
            iconType: 'warning',
            confirmText: 'Reset',
            confirmClass: 'btn-warning',
            onConfirm: async () => {
                try {
                    await API.resetTemplate(this._selectedTemplateId);
                    Toast.success('Template Reset', `"${tpl.name}" has been restored to its default content.`);
                    await this._loadTemplates();
                } catch (err) {
                    Toast.error('Error', err.message);
                }
            },
        });
    },

    /* ── Preview Email ─────────────────────────────────────────── */

    _previewEmail() {
        const tplName = document.getElementById('tpl-name')?.value || 'Template';
        const subject = document.getElementById('tpl-email-subject')?.value || 'Balance Confirmation Request — {{client_name}}';
        const body = document.getElementById('tpl-email-body')?.value || '';
        const orgName = document.getElementById('cfg-org-name')?.value?.trim()
            || this._settings?.organization_name || 'Your Organization';
        const fromEmail = this._settings?.email_address || 'you@yourfirm.com';
        const isReminder = this._activeCategory === 'reminder';

        const contactPerson = this._settings?.contact_person || 'Mr. Rajesh Kumar';
        const senderEmail = this._settings?.gmail_address || fromEmail;

        // Fill sample placeholder values for preview
        const sample = {
            '{{client_name}}': 'Acme Corp Pvt Ltd',
            '{{party_name}}': 'XYZ Suppliers Ltd',
            '{{contact_person}}': contactPerson,
            '{{organization_name}}': orgName,
            '{{financial_year}}': '2024-25',
            '{{confirmation_date}}': new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' }),
            '{{balance_amount}}': '₹1,24,500.00',
            '{{balance_type}}': 'Dr',
            // Audit template aliases
            '{{balance_date}}': new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' }),
            '{{auditor_email}}': senderEmail,
            '{{audit_firm_name}}': orgName,
            '{{auditor_name}}': contactPerson,
            '{{Number_of_reminder}}': isReminder ? 'Second' : 'Initial',
        };
        const fill = (str) => Object.entries(sample).reduce((s, [k, v]) => s.replaceAll(k, `<span class="email-preview-merge">${v}</span>`), str || '');
        const escapeHTML = (str) => (str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>');
        const fillEscaped = (str) => fill(escapeHTML(str || ''));

        const resolvedBody = fillEscaped(body);

        // Subject row — only for initial confirmations
        const subjectRow = isReminder ? `
            <div class="email-preview-field email-preview-thread-row">
                <span class="email-preview-field-label">Re:</span>
                <span class="email-preview-field-value email-preview-subject" style="opacity:.55;font-style:italic;">
                    Balance Confirmation Request — <span class="email-preview-merge">Acme Corp Pvt Ltd</span>
                    &nbsp;<span class="email-preview-thread-badge">thread reply</span>
                </span>
            </div>` : `
            <div class="email-preview-field">
                <span class="email-preview-field-label">Subject</span>
                <span class="email-preview-field-value email-preview-subject">${fillEscaped(subject)}</span>
            </div>`;

        // Attachment chip — only for initial confirmations
        // Compute the resolved attachment name from the current filename pattern
        const rawFname = document.getElementById('tpl-pdf-filename')?.value?.trim()
            || 'Balance_Confirmation_{{party_name}}';
        const resolvedFname = rawFname
            .replace('{{party_name}}', 'XYZ Suppliers Ltd')
            .replace('{{client_name}}', 'Acme Corp Pvt Ltd')
            .replace('{{batch_id}}', 'BC-2026-001')
            .replace('{{financial_year}}', '2024-25')
            .replace('{{balance_date}}', new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' }))
            .replace('{{confirmation_date}}', new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' }))
            + (rawFname.toLowerCase().endsWith('.pdf') ? '' : '.pdf');
        const includePdf = document.getElementById('tpl-include-pdf')?.checked ?? true;

        const attachmentBlock = (isReminder || !includePdf) ? `
            <div class="email-preview-no-attachment">
                <i data-lucide="${isReminder ? 'link' : 'slash'}" style="width:14px;height:14px;"></i>
                <span>${isReminder
                ? 'No attachment — this reply continues the existing email thread'
                : 'PDF Attachment disabled for this template'}</span>
            </div>` : `
            <div class="email-preview-attachments">
                <div class="email-preview-attachment-chip">
                    <div class="email-preview-attachment-icon"><i data-lucide="file-text"></i></div>
                    <div class="email-preview-attachment-info">
                        <span class="email-preview-attachment-name">${resolvedFname}</span>
                        <span class="email-preview-attachment-meta">PDF · ~120 KB</span>
                    </div>
                    <i data-lucide="paperclip" class="email-preview-attachment-paperclip"></i>
                </div>
            </div>`;

        // Chrome label
        const chromeLabel = isReminder ? `Reply — ${orgName}` : `New Message — ${orgName}`;

        // Footer switch button — only relevant for initial (reminders have no PDF)
        const switchBtn = isReminder ? '' : `
            <button class="btn btn-ghost btn-sm" onclick="Modal.close(); setTimeout(() => ConfigurationPage._previewPDF(), 100)">
                <i data-lucide="file-text"></i> Switch to PDF Preview
            </button>`;

        Modal.open({
            title: `Email Preview — ${tplName}`,
            size: 'xl',
            body: `
                <div class="email-preview-shell">
                    <div class="email-preview-chrome">
                        <span class="email-preview-dot" style="background:#ff5f57"></span>
                        <span class="email-preview-dot" style="background:#ffbd2e"></span>
                        <span class="email-preview-dot" style="background:#28c840"></span>
                        <span class="email-preview-url">${chromeLabel}</span>
                    </div>
                    <div class="email-preview-fields">
                        <div class="email-preview-field">
                            <span class="email-preview-field-label">From</span>
                            <span class="email-preview-field-value">${orgName} &lt;${fromEmail}&gt;</span>
                        </div>
                        <div class="email-preview-field">
                            <span class="email-preview-field-label">To</span>
                            <span class="email-preview-field-value">
                                <span class="email-preview-chip">Mr. Rajesh Kumar &lt;rajesh@xyzltd.com&gt;</span>
                            </span>
                        </div>
                        ${subjectRow}
                    </div>
                    <div class="email-preview-body-area">
                        <div class="email-preview-body-text">${resolvedBody || '<em style="color:var(--color-neutral-400)">No email body configured yet.</em>'}</div>
                        ${attachmentBlock}
                    </div>
                    <div class="email-preview-note">
                        <i data-lucide="info"></i>
                        <span>Merge fields shown with <span class="email-preview-merge">sample values</span> — real data fills in per batch/party at send time.</span>
                    </div>
                </div>
            `,
            footer: `
                ${switchBtn}
                <button class="btn btn-secondary" onclick="Modal.close()">Close</button>
            `,
            onOpen: () => lucide.createIcons(),
        });
        setTimeout(() => lucide.createIcons(), 80);
    },


    /* ── Preview PDF (was _previewTemplate) ─────────────────────── */

    async _previewPDF() {
        const btn = document.getElementById('btn-preview-template');
        const originalHTML = btn?.innerHTML;

        if (btn) {
            btn.innerHTML = '<i data-lucide="loader" class="spin"></i> PDF...';
            btn.disabled = true;
            lucide.createIcons({ nodes: [btn] });
        }

        try {
            // Sync builders to hidden inputs first
            _TableBuilder.flush();
            _SigBuilder.flush();


            // Use the currently edited template data from the form
            const previewData = {
                pdf_header_title: document.getElementById('tpl-header')?.value?.trim() || 'Balance Confirmation',
                pdf_body_template: document.getElementById('tpl-body')?.value?.trim() || '',
                // Per-template PDF appearance
                pdf_color: document.getElementById('tpl-pdf-color-text')?.value || '#1e2c4d',
                pdf_primary_color: document.getElementById('tpl-pdf-color-text')?.value || '#1e2c4d',
                pdf_font_size: document.getElementById('tpl-pdf-fontsize')?.value || 'medium',
                pdf_show_address: document.getElementById('tpl-pdf-show-address')?.checked ?? true,
                // Balance table (title + custom columns/rows)
                balance_section_title: document.getElementById('tpl-balance-title')?.value?.trim() || '',
                balance_table_columns: document.getElementById('tpl-balance-columns')?.value?.trim() || '',
                balance_table_rows: document.getElementById('tpl-balance-rows')?.value?.trim() || '',
                show_balance_section: document.getElementById('tpl-show-balance')?.checked ? 1 : 0,
                // Response / confirmation card
                response_section_title: document.getElementById('tpl-response-title')?.value?.trim() || '',
                response_instruction: document.getElementById('tpl-response-instruction')?.value?.trim() || '',
                response_closing: document.getElementById('tpl-response-closing')?.value?.trim() || '',
                confirm_text: document.getElementById('tpl-confirm-text')?.value?.trim() || '',
                disagree_text: document.getElementById('tpl-disagree-text')?.value?.trim() || '',
                show_response_section: document.getElementById('tpl-show-response')?.checked ? 1 : 0,
                // Signature & Footer
                show_signature_section: document.getElementById('tpl-show-signature')?.checked ? 1 : 0,
                signature_labels: document.getElementById('tpl-signature-labels')?.value?.trim() || '',
                footer_note: document.getElementById('tpl-footer-note')?.value?.trim() || '',
                // Organization / Profile (from settings cache or live form fields)
                organization_name: document.getElementById('cfg-org-name')?.value?.trim() || this._settings?.organization_name || '',
                contact_person: document.getElementById('cfg-contact-person')?.value?.trim() || this._settings?.contact_person || '',
                organization_address: document.getElementById('cfg-org-address')?.value?.trim() || this._settings?.organization_address || '',
                designation: document.getElementById('cfg-designation')?.value?.trim() || this._settings?.designation || '',
                frn: document.getElementById('cfg-frn')?.value?.trim() || this._settings?.frn || '',
                membership_no: document.getElementById('cfg-membership-no')?.value?.trim() || this._settings?.membership_no || '',
                gmail_address: this._settings?.gmail_address || '',
            };

            const response = await fetch('/api/settings/preview-pdf', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(previewData),
            });

            if (!response.ok) {
                const err = await response.json();
                throw new Error(err.error || 'Failed to generate preview');
            }

            const blob = await response.blob();
            const url = URL.createObjectURL(blob);

            const tplName = document.getElementById('tpl-name')?.value || 'Template';

            // Resolve preview filename from the template's pdf_attachment_name field
            const _rawFname = document.getElementById('tpl-pdf-filename')?.value?.trim()
                || 'Balance_Confirmation_{{party_name}}';
            const _previewFname = _rawFname
                .replace('{{party_name}}', 'XYZ Suppliers Ltd')
                .replace('{{client_name}}', 'Acme Corp Pvt Ltd')
                .replace('{{batch_id}}', 'BC-2026-001')
                .replace('{{financial_year}}', '2024-25')
                .replace('{{balance_date}}', new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' }))
                .replace('{{confirmation_date}}', new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' }))
                + (_rawFname.toLowerCase().endsWith('.pdf') ? '' : '.pdf');

            Modal.open({
                title: `PDF Preview — ${tplName}`,
                body: `
                    <div class="pdf-preview-container">
                        <div class="pdf-preview-toolbar">
                            <div class="pdf-preview-info">
                                <i data-lucide="eye"></i>
                                <span>This is how the PDF will look — highlighted items fill in per batch/party</span>
                            </div>
                            <a href="${url}" download="${_previewFname}" class="btn btn-ghost btn-sm">
                                <i data-lucide="download"></i> Download
                            </a>
                        </div>
                        <iframe src="${url}#toolbar=1&navpanes=0" class="pdf-preview-iframe"></iframe>
                    </div>
                `,
                footer: `
                    <button class="btn btn-ghost btn-sm" onclick="Modal.close(); setTimeout(() => ConfigurationPage._previewEmail(), 100)">
                        <i data-lucide="mail"></i> Switch to Email Preview
                    </button>
                    <button class="btn btn-secondary" onclick="Modal.close()">Close</button>
                `,
                size: 'xl',
                onClose: () => URL.revokeObjectURL(url),
            });
        } catch (err) {
            Toast.error('Preview Error', err.message || 'Could not generate preview');
        } finally {
            if (btn) {
                btn.innerHTML = originalHTML;
                btn.disabled = false;
                lucide.createIcons({ nodes: [btn] });
            }
        }
    },

    /* ── Save ──────────────────────────────────────────────────── */

    async _save(opts = {}) {
        const silent = opts.silent || false;

        // If 'Save Configuration' was clicked while editing a template, we should save the template too.
        if (!silent && this._activeTab === 'pdf' && this._selectedTemplateId && !opts.skipTemplateSave) {
            try {
                // _saveTemplate internally calls this._save({ silent: true }) already,
                // so we just defer to it and return to avoid double saves and toast collisons.
                await this._saveTemplate();
                return;
            } catch (err) {
                // If it fails, continue with saving the rest of the configuration
                console.error("Template save deferred failed:", err);
            }
        }

        const btn = document.getElementById('btn-save-config');
        const originalHTML = btn?.innerHTML;

        if (!silent && btn) {
            btn.innerHTML = '<i data-lucide="loader" class="spin"></i> Saving...';
            btn.disabled = true;
        }

        const data = {
            // Email
            email_provider: document.getElementById('cfg-provider')?.value || 'gmail',
            email_address: document.getElementById('cfg-email')?.value?.trim(),
            smtp_host: document.getElementById('cfg-smtp-host')?.value?.trim(),
            smtp_port: parseInt(document.getElementById('cfg-smtp-port')?.value) || 587,
            imap_host: document.getElementById('cfg-imap-host')?.value?.trim(),
            imap_port: parseInt(document.getElementById('cfg-imap-port')?.value) || 993,

            // Organization Profile
            organization_name: document.getElementById('cfg-org-name')?.value?.trim() || '',
            contact_person: document.getElementById('cfg-contact-person')?.value?.trim() || '',
            designation: document.getElementById('cfg-designation')?.value?.trim() || '',
            organization_address: document.getElementById('cfg-org-address')?.value?.trim() || '',

            // Default PDF template (only override if explicitly requested, otherwise keep existing)
            default_pdf_template: opts.default_pdf_template || this._settings?.default_pdf_template || 'initial_business',

            // Delivery
            send_delay_seconds: parseInt(document.getElementById('cfg-delay')?.value) || 3,

            // Evidence
            evidence_root_path: document.getElementById('cfg-evidence-path')?.value?.trim(),
        };

        // Include password only if changed
        const pw = document.getElementById('cfg-password')?.value;
        if (pw && pw.length > 0) {
            data.app_password = pw;
        }

        try {
            await API.updateSettings(data);
            if (!silent) {
                Toast.success('Configuration Saved', 'All settings have been updated successfully.');
            }

            // Refresh sidebar badge AND the in-page tab dots immediately,
            // so the user doesn't have to navigate away to see them clear.
            App._checkConfigStatus();
            this._refreshTabDots();
        } catch (err) {
            if (!silent) {
                Toast.error('Save Failed', err.message);
            } else {
                console.error('Auto-save failed:', err.message);
            }
        } finally {
            if (!silent && btn) {
                btn.innerHTML = originalHTML;
                btn.disabled = false;
                lucide.createIcons();
            }
        }

    },

    /**
     * Re-fetch settings from the API and update the tab-pending-dot spans
     * in the tab bar in-place — same logic and same data source as initial render.
     * Called after every successful save so dots appear/disappear immediately.
     */
    async _refreshTabDots() {
        try {
            const settings = await API.getSettings();
            // Keep cached settings fresh so subsequent calls are correct
            this._settings = settings;
            const pending = App._countPendingConfig(settings);

            document.querySelectorAll('.config-tab').forEach(tabBtn => {
                const tabId = tabBtn.dataset.tab;
                const count = pending.tabs[tabId] || 0;

                // Remove existing dot
                tabBtn.querySelector('.tab-pending-dot')?.remove();

                // Re-add if still pending
                if (count > 0) {
                    const dot = document.createElement('span');
                    dot.className = 'tab-pending-dot';
                    dot.title = `${count} item(s) need attention`;
                    tabBtn.appendChild(dot);
                }
            });
        } catch {
            // Silently fail — dots will correct themselves on next navigation
        }
    },

    /* ── Email View Switcher ───────────────────────────────────── */

    _showEmailView(view) {
        const configuredView = document.getElementById('email-configured-view');
        const setupView = document.getElementById('email-setup-view');
        if (!configuredView || !setupView) return;

        if (view === 'setup') {
            configuredView.classList.remove('active');
            setupView.classList.add('active');
        } else {
            setupView.classList.remove('active');
            configuredView.classList.add('active');
        }
        lucide.createIcons();
    },

    /* ── Test Connection ──────────────────────────────────────── */

    async _testConnection() {
        const btn = document.getElementById('btn-test-conn');
        const resultDiv = document.getElementById('conn-result');
        const originalHTML = btn.innerHTML;

        btn.innerHTML = '<i data-lucide="loader" class="spin"></i> Connecting...';
        btn.disabled = true;
        resultDiv.innerHTML = '';

        const data = {
            email_address: document.getElementById('cfg-email')?.value?.trim(),
            smtp_host: document.getElementById('cfg-smtp-host')?.value?.trim(),
            smtp_port: parseInt(document.getElementById('cfg-smtp-port')?.value),
            imap_host: document.getElementById('cfg-imap-host')?.value?.trim(),
            imap_port: parseInt(document.getElementById('cfg-imap-port')?.value),
        };

        const pw = document.getElementById('cfg-password')?.value;
        if (pw) data.app_password = pw;

        try {
            const result = await API.testConnection(data);
            const r = result.results;

            if (result.overall === 'success') {
                // Auto-save on successful connection
                await this._save({ silent: true });

                Toast.success('Connected & Saved', 'Email verified and credentials saved automatically.');

                // Build updated settings for the summary view
                const updatedSettings = {
                    credentials_configured: true,
                    email_address: data.email_address,
                    email_provider: document.getElementById('cfg-provider')?.value,
                    smtp_host: data.smtp_host,
                    smtp_port: data.smtp_port,
                    imap_host: data.imap_host,
                    imap_port: data.imap_port,
                };
                const provKey = this._detectProvider(updatedSettings);

                // Re-render the configured summary
                const configuredView = document.getElementById('email-configured-view');
                if (configuredView) {
                    configuredView.innerHTML = this._renderEmailSummary(updatedSettings, provKey);
                }

                // Show cancel button for future reconfigures
                const cancelBtn = document.getElementById('btn-cancel-reconfig');
                if (cancelBtn) cancelBtn.style.display = 'inline-flex';

                // Transition to the configured summary view
                this._showEmailView('configured');

                // Re-bind the reconfigure button in the new summary
                document.getElementById('btn-reconfigure')?.addEventListener('click', () => this._showEmailView('setup'));

                // Refresh sidebar badge AND clear the email tab dot immediately.
                // _refreshTabDots re-fetches fresh settings from the API so
                // credentials_configured=true is picked up correctly.
                App._checkConfigStatus();
                this._refreshTabDots();
            } else {
                // Partial success — show details
                resultDiv.innerHTML = `
                    <div class="conn-results">
                        <div class="conn-result-item ${r.smtp.status === 'success' ? 'success' : 'failure'}">
                            <span class="conn-icon">${r.smtp.status === 'success' ? '✅' : '❌'}</span>
                            <span><strong>SMTP:</strong> ${r.smtp.message}</span>
                        </div>
                        <div class="conn-result-item ${r.imap.status === 'success' ? 'success' : 'failure'}">
                            <span class="conn-icon">${r.imap.status === 'success' ? '✅' : '❌'}</span>
                            <span><strong>IMAP:</strong> ${r.imap.message}</span>
                        </div>
                    </div>
                `;
                Toast.warning('Partial', 'Some connections failed. Check details below.');
            }
        } catch (err) {
            resultDiv.innerHTML = `<div class="conn-result-item failure"><span class="conn-icon">❌</span> ${err.message}</div>`;
            Toast.error('Connection Failed', err.message);
        } finally {
            btn.innerHTML = originalHTML;
            btn.disabled = false;
            lucide.createIcons();
        }
    },
};

/* ============================================================
   _TableBuilder — spreadsheet-style balance table editor
   _grid[0]   = header row  (shown in blue)
   _grid[1..n] = data rows  (shown in white)
   ============================================================ */
const _TableBuilder = (() => {

    // Default 3-column layout
    const DEFAULT_GRID = [
        ['Particulars', 'Amount (\u20b9)', 'Type of Balance (Dr/Cr)'],
        ['{{party_name}}', '\u20b9 {{balance_amount}}', '{{balance_type}}'],
    ];

    let _grid = DEFAULT_GRID.map(r => [...r]);   // deep-copy

    const $ = id => document.getElementById(id);

    // ── Escape for HTML attr / text ───────────────────────────
    function _esc(s) {
        return String(s ?? '')
            .replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    // ── Default placeholder for a data cell ──────────────────
    function _placeholder(colIdx) {
        const h = (_grid[0][colIdx] || '').toLowerCase();
        if (h.includes('amount') || h.includes('\u20b9')) return '{{balance_amount}}';
        if (h.includes('type') || h.includes('dr')) return '{{balance_type}}';
        if (h.includes('name') || colIdx === 0) return '{{party_name}}';
        return '';
    }

    // ── Check if value contains unknown merge fields ─────
    function _cellErr(val) {
        const known = ConfigurationPage._getKnownFields();
        const regex = /\{\{([a-zA-Z0-9_]+)\}\}/g;
        let match;
        while ((match = regex.exec(val)) !== null) {
            if (!known.has(match[1])) return 'mf-field-error';
        }
        return '';
    }

    // ── Render the entire grid ────────────────────────────────
    function render() {
        const wrap = $('tbl-grid-wrap');
        if (!wrap) return;

        const nRows = _grid.length;
        const nCols = _grid[0]?.length || 0;
        const canDelCol = nCols > 1;
        const canDelRow = nRows > 2;  // keep at least 1 header + 1 data

        let html = '<div class="tbl-grid-scroll"><table class="tbl-sheet">';

        // ── Col-delete buttons row ─────────────────────────────
        html += '<tr class="tbl-sheet-ctrl-row">';
        html += '<td class="tbl-sheet-corner"></td>';               // row label col
        for (let c = 0; c < nCols; c++) {
            html += `<td class="tbl-sheet-col-ctrl">
                <button type="button" class="tbl-ctrl-btn tbl-del-col-btn"
                        onclick="_TableBuilder._delCol(${c})"
                        title="Remove column" ${canDelCol ? '' : 'disabled'}>×</button>
            </td>`;
        }
        html += '<td></td></tr>';   // spacer for + col button

        // ── Header row (row 0) ─────────────────────────────────
        html += '<tr class="tbl-sheet-row tbl-sheet-hdr-row">';
        html += '<td class="tbl-sheet-row-lbl">Header</td>';
        for (let c = 0; c < nCols; c++) {
            html += `<td class="tbl-sheet-cell tbl-sheet-hdr-cell">
                <input class="tbl-sheet-input tbl-hdr-input ${_cellErr(_grid[0][c])}"
                       value="${_esc(_grid[0][c])}"
                       placeholder="Column ${c + 1}"
                       oninput="_TableBuilder._set(0,${c},this.value)">
            </td>`;
        }
        html += '<td class="tbl-sheet-row-del"></td></tr>';

        // ── Data rows (rows 1..) ───────────────────────────────
        for (let r = 1; r < nRows; r++) {
            html += `<tr class="tbl-sheet-row tbl-sheet-data-row">`;
            html += `<td class="tbl-sheet-row-lbl">Row ${r}</td>`;
            for (let c = 0; c < nCols; c++) {
                html += `<td class="tbl-sheet-cell">
                    <input class="tbl-sheet-input ${_cellErr(_grid[r][c])}"
                           value="${_esc(_grid[r][c])}"
                           placeholder="${_esc(_placeholder(c))}"
                           oninput="_TableBuilder._set(${r},${c},this.value)">
                </td>`;
            }
            html += `<td class="tbl-sheet-row-del">
                <button type="button" class="tbl-ctrl-btn tbl-del-row-btn"
                        onclick="_TableBuilder._delRow(${r})"
                        title="Remove row" ${canDelRow ? '' : 'disabled'}>×</button>
            </td></tr>`;
        }

        html += '</table></div>';
        wrap.innerHTML = html;

        // Attach Reset button
        const resetBtn = $('btn-reset-tbl');
        if (resetBtn) resetBtn.onclick = () => {
            _grid = DEFAULT_GRID.map(r => [...r]);
            render();
        };

        // Re-init lucide inside wrap
        lucide.createIcons({ nodes: [wrap] });

        flush();   // keep hidden inputs in sync
    }

    // ── Encode _grid into hidden inputs ───────────────────────
    function flush() {
        const colEl = $('tpl-balance-columns');
        const rowEl = $('tpl-balance-rows');
        if (!_grid.length) return;
        const nCols = _grid[0].length;
        if (colEl) colEl.value = _grid[0].join('|');
        if (rowEl) rowEl.value = _grid.slice(1).map(r => {
            const row = [...r];
            while (row.length < nCols) row.push('');
            return row.join('|');
        }).join('\n');
    }

    // ── Load from stored pipe/newline strings ─────────────────
    function load(colsStr, rowsStr) {
        const cols = (colsStr || '').split('|').map(s => s.trim()).filter(Boolean);
        const rows = (rowsStr || '').split('\n').map(s => s.trim()).filter(Boolean);

        if (!cols.length) {
            _grid = DEFAULT_GRID.map(r => [...r]);
        } else {
            const hdr = cols;
            const nCols = hdr.length;
            const dataRows = rows.length ? rows : [DEFAULT_GRID[1].slice(0, nCols)];
            _grid = [hdr, ...dataRows.map(r => {
                const cells = r.split('|').map(s => s.trim());
                while (cells.length < nCols) cells.push('');
                return cells.slice(0, nCols);
            })];
        }
        render();
    }

    // ── Public mutation methods (called from inline onclick) ──
    return {
        load,
        flush,
        render,

        // Cell edit
        _set(r, c, v) {
            if (!_grid[r]) return;
            _grid[r][c] = v;
            flush();
            ConfigurationPage._validateMergeFields();
        },

        // Add / remove column
        _addCol() {
            _grid.forEach((row, ri) => {
                row.push(ri === 0 ? 'New Column' : '');
            });
            render();
        },
        _delCol(c) {
            if (_grid[0].length <= 1) return;
            _grid.forEach(row => row.splice(c, 1));
            render();
        },

        // Add / remove data row
        _addRow() {
            _grid.push(new Array(_grid[0].length).fill(''));
            render();
        },
        _delRow(r) {
            if (_grid.length <= 2) return;
            _grid.splice(r, 1);
            render();
        },

        // Update classes on visible inputs without re-rendering everything
        updateValidation() {
            const wrap = $('tbl-grid-wrap');
            if (!wrap) return;
            wrap.querySelectorAll('.tbl-sheet-input').forEach(input => {
                if (_cellErr(input.value)) input.classList.add('mf-field-error');
                else input.classList.remove('mf-field-error');
            });
        }
    };
})();


/* ============================================================
   _SigBuilder  v3 — UNIFIED INTERACTIVE CARD
   - Unified interface: No separate builder and preview.
   - Everything is directly editable and draggable in the grid.
   - 2-column layout matches PDF output perfectly.
   ============================================================ */
const _SigBuilder = (() => {

    const DEFAULTS = [
        'Authorized Signatory', 'Signature',
        'Name', 'Designation',
        'Date', 'Company Seal',
    ];
    const DEFAULT_PREFIX = 'For {{party_name}}';

    let _fields = [...DEFAULTS];
    let _prefix = DEFAULT_PREFIX;

    const $ = id => document.getElementById(id);
    const _esc = s => String(s ?? '')
        .replace(/&/g, '&amp;').replace(/</g, '&lt;')
        .replace(/>/g, '&gt;').replace(/"/g, '&quot;');

    function _cellErr(val) {
        const known = ConfigurationPage._getKnownFields();
        const regex = /\{\{([a-zA-Z0-9_]+)\}\}/g;
        let match;
        while ((match = regex.exec(val)) !== null) {
            if (!known.has(match[1])) return 'mf-field-error';
        }
        return '';
    }

    // ── Render the unified interactive grid ────────────────
    function render() {
        // 1. Update Header Prefix
        const headerContainer = document.querySelector('.sig-card-for');
        if (headerContainer) {
            headerContainer.innerHTML = `
                <input class="sig-header-input ${_cellErr(_prefix)}" 
                       value="${_esc(_prefix)}" 
                       placeholder="Header prefix (e.g. For {{party_name}})"
                       oninput="_SigBuilder._changePrefix(this.value)">
            `;
        }

        // 2. Update Grid Fields
        const grid = $('sig-interactive-grid');
        if (!grid) return;

        grid.innerHTML = _fields.map((f, i) => `
            <div class="sig-cell" draggable="true" data-idx="${i}">
                <div class="sig-cell-actions">
                    <span class="sig-drag-btn" title="Drag to reorder">⠿</span>
                    <button type="button" class="sig-del-btn" title="Remove" onclick="_SigBuilder._del(${i})">×</button>
                </div>
                ${_getCellInner(f, i)}
            </div>
        `).join('');

        _bindDrag(grid);
        flush();
    }

    function _getCellInner(lbl, idx) {
        const lo = lbl.toLowerCase();
        const isTitle = lo.includes('signatory') || lo.includes('authoris') || lo.includes('authoriz');
        const isSign = lo === 'signature' || lo.startsWith('sign');
        const isSeal = lo.includes('seal') || lo.includes('stamp');

        if (isSeal) {
            return `
                <div class="sig-cell-editor sig-type-seal">
                    <div class="sig-visual-seal">[ ${_esc(lbl)} ]</div>
                    <input class="sig-editor-input sig-lbl-seal ${_cellErr(lbl)}" 
                           value="${_esc(lbl)}" 
                           placeholder="Label..."
                           oninput="_SigBuilder._change(${idx}, this.value)">
                </div>
            `;
        }

        if (isTitle || isSign) {
            const cls = isTitle ? 'sig-lbl-title' : 'sig-lbl-sign';
            return `
                <div class="sig-cell-editor sig-type-stacked">
                    <div class="sig-visual-line"></div>
                    <input class="sig-editor-input ${cls} ${_cellErr(lbl)}" 
                           value="${_esc(lbl)}" 
                           oninput="_SigBuilder._change(${idx}, this.value)">
                </div>
            `;
        }

        // Standard: Label followed by line
        return `
            <div class="sig-cell-editor sig-type-inline">
                <div class="sig-inline-wrap">
                    <input class="sig-editor-input sig-lbl-standard ${_cellErr(lbl)}" 
                           value="${_esc(lbl)}" 
                           oninput="_SigBuilder._change(${idx}, this.value)">
                    <span class="sig-colon">:</span>
                </div>
                <div class="sig-visual-line-inline"></div>
            </div>
        `;
    }

    // ── Drag-to-reorder ────────────────────────────────────
    function _bindDrag(container) {
        let dragging = null;
        container.querySelectorAll('.sig-cell').forEach(cell => {
            cell.addEventListener('dragstart', (e) => {
                dragging = cell;
                cell.classList.add('dragging');
                const ghost = cell.cloneNode(true);
                ghost.style.opacity = '0';
                document.body.appendChild(ghost);
                e.dataTransfer.setDragImage(ghost, 0, 0);
                setTimeout(() => document.body.removeChild(ghost), 0);
            });

            cell.addEventListener('dragend', () => {
                cell.classList.remove('dragging');
                dragging = null;
                render();
            });

            cell.addEventListener('dragover', e => {
                e.preventDefault();
                if (!dragging || dragging === cell) return;
                const fromIdx = +dragging.dataset.idx;
                const toIdx = +cell.dataset.idx;
                const tmp = _fields.splice(fromIdx, 1)[0];
                _fields.splice(toIdx, 0, tmp);
                dragging.dataset.idx = toIdx;
                cell.dataset.idx = fromIdx;
                container.insertBefore(dragging, fromIdx < toIdx ? cell.nextSibling : cell);
            });
        });
    }

    // ── Serialize & Load ───────────────────────────────────
    function flush() {
        const hidden = $('tpl-signature-labels');
        // Format: prefix||label1|label2...
        if (hidden) hidden.value = `${_prefix}||${_fields.filter(Boolean).join('|')}`;
    }

    function load(pipe) {
        if (!pipe) {
            _fields = [...DEFAULTS];
            _prefix = DEFAULT_PREFIX;
        } else {
            const [p, labels] = pipe.split('||');
            if (labels) {
                _prefix = p || DEFAULT_PREFIX;
                _fields = labels.split('|').map(s => s.trim()).filter(Boolean);
            } else {
                // Fallback for old format
                _prefix = DEFAULT_PREFIX;
                _fields = pipe.split('|').map(s => s.trim()).filter(Boolean);
            }
        }
        render();
    }

    // ── Public API ─────────────────────────────────────────
    return {
        load,
        flush,
        sync: () => { },

        _changePrefix(v) {
            _prefix = v;
            flush();
            ConfigurationPage._validateMergeFields();
        },
        _change(i, v) {
            const prev = _fields[i] || '';
            _fields[i] = v;
            flush();
            ConfigurationPage._validateMergeFields();

            // Detect type changes to decide if we need a full re-render of this cell
            const getType = (s) => {
                const l = s.toLowerCase();
                if (l.includes('seal') || l.includes('stamp')) return 'seal';
                if (l.includes('signatory') || l.includes('authoris') || l.includes('authoriz') || l.startsWith('sign')) return 'stacked';
                return 'inline';
            };

            if (getType(prev) !== getType(v)) {
                // Structural change — must re-render the whole cell
                // We keep track of the cursor position to avoid jarring jump
                const cell = document.querySelectorAll('.sig-cell')[i];
                if (cell) {
                    const input = cell.querySelector('.sig-editor-input');
                    const start = input ? input.selectionStart : 0;
                    cell.innerHTML = `
                        <div class="sig-cell-actions">
                            <span class="sig-drag-btn" title="Drag to reorder">⠿</span>
                            <button type="button" class="sig-del-btn" title="Remove" onclick="_SigBuilder._del(${i})">×</button>
                        </div>
                        ${_getCellInner(v, i)}
                    `;
                    const newInput = cell.querySelector('.sig-editor-input');
                    if (newInput) {
                        newInput.focus();
                        newInput.setSelectionRange(start, start);
                    }
                }
            } else {
                // Just content change — surgical update
                const cell = document.querySelectorAll('.sig-cell')[i];
                if (cell) {
                    const sealVis = cell.querySelector('.sig-visual-seal');
                    if (sealVis) sealVis.textContent = `[ ${v} ]`;

                    const input = cell.querySelector('.sig-editor-input');
                    if (input) {
                        const l = v.toLowerCase();
                        input.classList.toggle('sig-lbl-title', l.includes('signatory') || l.includes('authoris') || l.includes('authoriz'));
                    }
                }
            }
        },
        _del(i) {
            if (_fields.length > 1) {
                _fields.splice(i, 1);
                render();
            }
        },
        _addField() {
            _fields.push('New Field');
            render();
        },
        _reset() {
            _fields = [...DEFAULTS];
            _prefix = DEFAULT_PREFIX;
            render();
            ConfigurationPage._validateMergeFields();
        },

        updateValidation() {
            // Prefix
            const prefixInput = document.querySelector('.sig-header-input');
            if (prefixInput) {
                if (_cellErr(prefixInput.value)) prefixInput.classList.add('mf-field-error');
                else prefixInput.classList.remove('mf-field-error');
            }
            // Fields
            const grid = document.getElementById('sig-interactive-grid');
            if (grid) {
                grid.querySelectorAll('.sig-editor-input').forEach(input => {
                    if (_cellErr(input.value)) input.classList.add('mf-field-error');
                    else input.classList.remove('mf-field-error');
                });
            }
        }
    };
})();

/**
 * Settings Page — System utilities, data management, and app info.
 * Configuration has moved to the dedicated Configuration page.
 */

const SettingsPage = {
    _settings: null,

    async render() {
        const content = document.getElementById('page-content');
        content.innerHTML = Components.loadingState();

        try {
            const settings = await API.getSettings();
            this._settings = settings;

            content.innerHTML = `
                <div class="settings-container animate-fadeIn">
                    
                    <!-- Hero Section -->
                    <div class="settings-hero">
                        <div class="settings-hero-content">
                            <h2 class="settings-hero-title">About Confirmexa</h2>
                            <p class="settings-hero-desc">
                                Confirmexa was built by <strong>Dhruv Patel</strong> and <strong>Jay Patel</strong> with a single mission: to make balance confirmations completely effortless. By turning scattered email threads and manual follow-ups into a clean, automated tracking system, we give finance and audit teams their valuable time back to focus on what truly matters.
                            </p>
                        </div>
                        <div class="settings-hero-figure">
                            <div class="hero-logo-container">
                                <img src="assets/logo.png" alt="Confirmexa" class="hero-figure-logo">
                            </div>
                            <div class="hero-version-badge">
                                <span>Version v1.0.0</span>
                            </div>
                        </div>
                    </div>

                    <!-- Developers Section -->
                    <div class="settings-section">
                        <h3 class="settings-section-title">
                            <i data-lucide="sparkles" style="color:var(--color-primary-500); width:20px;"></i>
                            Creators Behind Confirmexa
                        </h3>
                        <div class="developer-cards">
                            <!-- Dhruv -->
                            <div class="developer-card">
                                <div class="dev-card-header">
                                    <div class="dev-avatar">
                                        <i data-lucide="brain" style="width:28px;height:28px;"></i>
                                    </div>
                                    <div class="dev-info">
                                        <div class="dev-name">Dhruv Patel</div>
                                        <div class="dev-role">CA Student</div>
                                    </div>
                                </div>
                                <div class="dev-card-body">
                                    The Auditor Mind. Dhruv brings the essential CA perspective and design requirements to ensure Confirmexa seamlessly fits into professional audit workflows.
                                </div>
                                <div class="dev-card-footer">
                                    <a href="https://www.linkedin.com/in/patel-dhruv01" target="_blank" rel="noreferrer" class="dev-social-btn linkedin">
                                        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z"/><rect width="4" height="12" x="2" y="9"/><circle cx="4" cy="4" r="2"/></svg> LinkedIn
                                    </a>
                                    <a href="https://www.dhruvpatels.in/" target="_blank" rel="noreferrer" class="dev-social-btn website">
                                        <i data-lucide="globe" style="width:14px;height:14px;"></i> Website
                                    </a>
                                </div>
                            </div>

                            <!-- Jay -->
                            <div class="developer-card">
                                <div class="dev-card-header">
                                    <div class="dev-avatar" style="flex-shrink: 0;">
                                        <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m18 16 4-4-4-4"/><path d="m6 8-4 4 4 4"/><path d="m14.5 4-5 16"/></svg>
                                    </div>
                                    <div class="dev-info">
                                        <div class="dev-name">Jay Patel</div>
                                        <div class="dev-role">MSCIT</div>
                                    </div>
                                </div>
                                <div class="dev-card-body">
                                    Software Developer. Jay engineered the core architecture, email listeners, and automated workflows that power the Confirmexa platform.
                                </div>
                                <div class="dev-card-footer">
                                    <a href="https://www.linkedin.com/in/jaykumar-dekavadiya-05b9a3314" target="_blank" rel="noreferrer" class="dev-social-btn linkedin">
                                        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z"/><rect width="4" height="12" x="2" y="9"/><circle cx="4" cy="4" r="2"/></svg> LinkedIn
                                    </a>
                                </div>
                            </div>
                        </div>
                    </div>

                    <!-- Quick Actions Section -->
                    <div class="settings-section">
                        <h3 class="settings-section-title">
                            <i data-lucide="zap" style="color:var(--color-warning-500); width:20px;"></i>
                            Platform Utilities
                        </h3>
                        <div class="action-tiles">
                            <!-- Configuration -->
                            <a href="#/configuration" class="action-tile tile-primary">
                                <div class="action-tile-icon">
                                    <i data-lucide="sliders-horizontal"></i>
                                </div>
                                <div class="action-tile-content">
                                    <span class="action-tile-title">System Config</span>
                                    <span class="action-tile-desc">Manage firm details, PDF templates, and evidence structure.</span>
                                </div>
                                <i data-lucide="chevron-right" class="text-muted" style="width:16px;"></i>
                            </a>

                            <!-- Activity Log -->
                            <a href="#/activity" class="action-tile tile-info">
                                <div class="action-tile-icon">
                                    <i data-lucide="scroll-text"></i>
                                </div>
                                <div class="action-tile-content">
                                    <span class="action-tile-title">Audit Trail</span>
                                    <span class="action-tile-desc">Review all system activities, email logs, and batch history.</span>
                                </div>
                                <i data-lucide="chevron-right" class="text-muted" style="width:16px;"></i>
                            </a>

                            <!-- Evidence Folder -->
                            <div class="action-tile tile-success" id="btn-open-folder" style="cursor:pointer;">
                                <div class="action-tile-icon">
                                    <i data-lucide="folder-open"></i>
                                </div>
                                <div class="action-tile-content">
                                    <span class="action-tile-title">Browse Vault</span>
                                    <span class="action-tile-desc">Open the local evidence storage folder in File Explorer.</span>
                                </div>
                                <i data-lucide="external-link" class="text-muted" style="width:16px;"></i>
                            </div>

                            <!-- Replay Tour -->
                            <div class="action-tile tile-primary" id="btn-replay-tour" style="cursor:pointer;">
                                <div class="action-tile-icon">
                                    <i data-lucide="play-circle"></i>
                                </div>
                                <div class="action-tile-content">
                                    <span class="action-tile-title">First-Time Tour</span>
                                    <span class="action-tile-desc">Replay the introductory application walkthrough overlay.</span>
                                </div>
                                <i data-lucide="chevron-right" class="text-muted" style="width:16px;"></i>
                            </div>
                        </div>
                    </div>

                    <!-- Listener & Automation Section -->
                    <div class="settings-section" style="margin-bottom: var(--space-6);">
                        <h3 class="settings-section-title">
                            <i data-lucide="radio" style="color:var(--color-success-500); width:20px;"></i>
                            Listener & Automation
                        </h3>
                        <div class="listener-compact-card">
                            <div class="listener-compact-left">
                                <div class="listener-compact-badge">
                                    <span class="listener-pulse-dot"></span>
                                    <span>Active</span>
                                </div>
                                <div class="listener-compact-info">
                                    <span class="listener-compact-title">IMAP Polling Interval</span>
                                    <span class="listener-compact-meta" id="listener-last-poll-label">Checking…</span>
                                </div>
                            </div>
                            <div class="listener-compact-right">
                                <div class="listener-compact-stepper">
                                    <button class="compact-stepper-btn" id="btn-poll-decrease" title="Decrease">
                                        <i data-lucide="minus" style="width:14px;height:14px;"></i>
                                    </button>
                                    <div class="compact-stepper-value">
                                        <input type="number" class="compact-stepper-input" id="cfg-poll-interval"
                                               value="${settings.polling_interval_minutes || 5}" min="1" max="60">
                                        <span class="compact-stepper-unit">min</span>
                                    </div>
                                    <button class="compact-stepper-btn" id="btn-poll-increase" title="Increase">
                                        <i data-lucide="plus" style="width:14px;height:14px;"></i>
                                    </button>
                                </div>
                            </div>
                        </div>
                        <div class="listener-save-status" id="listener-save-status"></div>
                    </div>

                    <!-- Maintenance Section (Danger Zone) -->
                    <div class="maintenance-section">
                        <div class="maintenance-header">
                            <div style="display:flex; align-items:center; gap:12px;">
                                <i data-lucide="shield-alert" style="color:var(--color-danger-500);"></i>
                                <div>
                                    <h3 style="font-size:var(--font-size-base); font-weight:var(--font-weight-bold); margin:0;">Account Management</h3>
                                    <p style="font-size:var(--font-size-xs); color:var(--color-neutral-500); margin:0;">Reset data</p>
                                </div>
                            </div>
                            <button class="maintenance-toggle" id="maintenance-toggle">
                                <span id="maintenance-toggle-text">Show Actions</span>
                                <i data-lucide="chevron-down" id="maintenance-toggle-icon"></i>
                            </button>
                        </div>

                        <div class="maintenance-body" id="maintenance-body">
                            <div class="maintenance-card" style="border-left: 3px solid var(--color-danger-500);">
                                <div class="maintenance-card-info">
                                    <h4 class="text-danger">Total Factory Reset</h4>
                                    <p>WIPE ALL DATA. Removes all accounts, settings, templates, and history.</p>
                                </div>
                                <button class="btn btn-danger btn-sm" id="btn-clear-all" style="background:var(--color-danger-600);">
                                    <i data-lucide="alert-octagon"></i> Factory Reset
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            `;

            lucide.createIcons();
            this._bindEvents();
            this._bindListenerEvents();
        } catch (err) {
            content.innerHTML = Components.emptyState('alert-circle', 'Error loading settings', err.message);
            lucide.createIcons();
        }
    },

    _bindEvents() {
        // Toggle Maintenance
        const toggleBtn = document.getElementById('maintenance-toggle');
        const body = document.getElementById('maintenance-body');
        const toggleText = document.getElementById('maintenance-toggle-text');
        const toggleIcon = document.getElementById('maintenance-toggle-icon');

        toggleBtn?.addEventListener('click', () => {
            const isOpen = body.classList.toggle('open');
            toggleBtn.classList.toggle('active', isOpen);
            toggleText.textContent = isOpen ? 'Hide Actions' : 'Show Actions';
            toggleIcon.style.transform = isOpen ? 'rotate(180deg)' : 'rotate(0deg)';
        });

        // Open Folder
        document.getElementById('btn-open-folder')?.addEventListener('click', async () => {
            try {
                const res = await API.openEvidenceFolder();
                Toast.success('Explorer Opened', 'Successfully opened evidence folder.');
            } catch (err) {
                Toast.error('Error', err.message);
            }
        });

        // Replay Tour
        document.getElementById('btn-replay-tour')?.addEventListener('click', () => {
            // Clear the completion flag so the tour always runs
            localStorage.removeItem('confirmexa_tour_completed');

            // Use direct reference (const Onboarding) — window.Onboarding also works after the fix
            if (typeof Onboarding === 'undefined') {
                Toast.error('Tour Error', 'Onboarding script not loaded. Please refresh the app.');
                return;
            }

            Toast.info('Starting Tour', 'Taking you to the Dashboard…');
            Onboarding.startTour(true);
        });

        // Danger Actions
        document.getElementById('btn-clear-all')?.addEventListener('click', () => this._clearData('all'));
    },

    _bindListenerEvents() {
        const input = document.getElementById('cfg-poll-interval');
        const decreaseBtn = document.getElementById('btn-poll-decrease');
        const increaseBtn = document.getElementById('btn-poll-increase');
        let debounceTimer = null;

        const autoSave = () => {
            const val = parseInt(input.value) || 5;
            if (val < 1 || val > 60) return;
            clearTimeout(debounceTimer);
            debounceTimer = setTimeout(() => this._saveInterval(val), 600);
        };

        decreaseBtn?.addEventListener('click', () => {
            const val = parseInt(input.value) || 5;
            if (val > 1) { input.value = val - 1; autoSave(); }
        });

        increaseBtn?.addEventListener('click', () => {
            const val = parseInt(input.value) || 5;
            if (val < 60) { input.value = val + 1; autoSave(); }
        });

        input?.addEventListener('change', autoSave);

        // Fetch live status to populate the last-poll label
        this._fetchListenerStatus();
    },

    async _saveInterval(val) {
        const statusEl = document.getElementById('listener-save-status');
        if (statusEl) { statusEl.textContent = 'Saving…'; statusEl.className = 'listener-save-status saving'; }

        try {
            await API.updateSettings({ polling_interval_minutes: val });

            // Restart listener with new interval
            try {
                await API.stopListener();
                await API.startListener();
            } catch { /* ignore */ }

            if (statusEl) { statusEl.textContent = '✓ Saved'; statusEl.className = 'listener-save-status saved'; }
            setTimeout(() => { if (statusEl) { statusEl.textContent = ''; statusEl.className = 'listener-save-status'; } }, 2000);
        } catch {
            if (statusEl) { statusEl.textContent = '✗ Error'; statusEl.className = 'listener-save-status error'; }
            setTimeout(() => { if (statusEl) { statusEl.textContent = ''; statusEl.className = 'listener-save-status'; } }, 3000);
        }
    },

    async _fetchListenerStatus() {
        try {
            const status = await API.listenerStatus();
            const label = document.getElementById('listener-last-poll-label');
            if (!label) return;

            if (status.last_poll) {
                const ago = this._timeAgo(new Date(status.last_poll));
                label.innerHTML = `Last poll: <strong>${ago}</strong>`;
            } else {
                label.textContent = 'No polls yet';
            }
        } catch {
            const label = document.getElementById('listener-last-poll-label');
            if (label) label.textContent = 'Status unavailable';
        }
    },

    _timeAgo(date) {
        const seconds = Math.floor((new Date() - date) / 1000);
        if (seconds < 60) return 'just now';
        const minutes = Math.floor(seconds / 60);
        if (minutes < 60) return `${minutes}m ago`;
        const hours = Math.floor(minutes / 60);
        if (hours < 24) return `${hours}h ago`;
        const days = Math.floor(hours / 24);
        return `${days}d ago`;
    },

    _clearData(mode) {
        if (mode !== 'all') return;

        const executeClear = async () => {
            try {
                const btn = document.getElementById('btn-clear-all');
                if (btn) {
                    btn.disabled = true;
                    btn.innerHTML = '<i data-lucide="loader-2" class="spin"></i> Resetting...';
                    lucide.createIcons({ nodes: [btn] });
                }

                const result = await API.clearData('all');
                Toast.success('Factory Reset Complete', result.message);

                setTimeout(() => {
                    window.location.reload();
                }, 1000);
            } catch (err) {
                Toast.error('Action Failed', err.message);
                this.render();
            }
        };

        Modal.dangerousConfirm({
            title: 'Factory Reset',
            message: 'This will delete ALL accounts, settings, templates, and logs. This action is Permanent.',
            keyword: 'DELETE',
            onConfirm: executeClear
        });
    }
};

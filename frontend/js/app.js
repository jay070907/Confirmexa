/**
 * App — Main application controller with hash-based router.
 * Auth is checked first; login screen shown if no valid session.
 */

const App = {
    currentPage: null,
    currentUser: null,   // populated after login
    cachedSettings: null, // Global settings cache

    /**
     * Initialize: check auth FIRST, then either show login or boot.
     */
    async init() {
        Toast.init();
        Modal.init();

        // ── Auth gate ──────────────────────────────────────────
        let user = null;
        try {
            user = await API.getMe();
        } catch { /* 401 = not logged in */ }

        if (!user) {
            Auth.showLoginScreen();
            return;  // stop — don't render app UI
        }

        this.bootAfterLogin(user);
    },

    /**
     * Called after a successful login (either fresh or from existing session).
     */
    bootAfterLogin(user) {
        this.currentUser = user;
        Auth.recordKnownAccount(user.email);

        // Wire sidebar controls
        document.getElementById('sidebar-toggle')?.addEventListener('click', () => {
            const isMobile = window.innerWidth <= 1024;
            if (isMobile) {
                document.getElementById('sidebar')?.classList.toggle('open');
            } else {
                document.getElementById('app-layout')?.classList.toggle('sidebar-collapsed');
            }
        });

        document.getElementById('logo-icon')?.addEventListener('click', () => {
            const layout = document.getElementById('app-layout');
            const isMobile = window.innerWidth <= 1024;
            if (isMobile) {
                document.getElementById('sidebar')?.classList.toggle('open');
            } else if (layout?.classList.contains('sidebar-collapsed')) {
                layout.classList.remove('sidebar-collapsed');
            }
        });

        // Render the account widget in the top bar
        this._renderAccountWidget(user);

        // Hash routing
        window.addEventListener('hashchange', () => this.route());
        lucide.createIcons();
        this.route();

        // Background health + listener + connection verify
        this._healthCheck();
        this._backgroundVerify();

        // 🚀 Trigger First-Time Tour
        if (typeof Onboarding !== 'undefined') {
            Onboarding.startTour();
        }
    },

    /**
     * Simple hash-based router.
     */
    route() {
        const hash = window.location.hash.slice(1) || '/dashboard';
        const parts = hash.split('/').filter(Boolean);
        const page = parts[0] || 'dashboard';
        const param = parts[1] || null;

        document.querySelectorAll('.nav-item').forEach(item => {
            item.classList.toggle('active', item.dataset.page === page);
        });

        document.getElementById('sidebar')?.classList.remove('open');

        const titles = {
            'dashboard': 'Dashboard',
            'batches': param ? 'Batch Details' : 'Batches',
            'evidence': 'Evidence Vault',
            'activity': 'Activity Log',
            'configuration': 'Configuration',
            'settings': 'Settings',
        };

        document.getElementById('page-title').textContent = titles[page] || 'Dashboard';
        document.title = `${titles[page] || 'Dashboard'} — Confirmexa`;

        const subtitle = document.getElementById('page-subtitle');
        const actions = document.getElementById('top-bar-actions');
        if (subtitle) subtitle.textContent = '';
        if (actions) actions.innerHTML = '';

        this.currentPage = page;

        switch (page) {
            case 'dashboard': DashboardPage.render(); break;
            case 'batches':
                if (param) BatchesPage.renderDetail(param);
                else BatchesPage.render();
                break;

            case 'evidence': 
                const evidencePath = parts.slice(1).map(decodeURIComponent).join('/');
                EvidencePage.render(evidencePath); 
                break;
            case 'activity': ActivityPage.render(); break;
            case 'configuration': ConfigurationPage.render(); break;
            case 'settings': SettingsPage.render(); break;
            default: DashboardPage.render();
        }
    },

    navigate(path) {
        window.location.hash = path;
    },

    // ── Account Widget ──────────────────────────────────────

    _renderAccountWidget(user) {
        const targetContainer = document.getElementById('sidebar-account-slot');
        if (!targetContainer) return;

        // Remove existing widget
        document.getElementById('account-widget')?.remove();

        const widget = document.createElement('div');
        widget.className = 'account-widget sidebar-account';
        widget.id = 'account-widget';
        widget.innerHTML = `
            <button class="account-btn" id="account-btn" title="${user.email}">
                <div class="account-avatar">${(user.email || '?')[0].toUpperCase()}</div>
                <span class="account-email">${user.email.split('@')[0]}</span>
                <span class="conn-dot conn-dot--checking" id="conn-dot" title="Checking connection…"></span>
                <i data-lucide="chevron-up"></i>
            </button>
        `;
        targetContainer.appendChild(widget);
        lucide.createIcons({ nodes: [widget] });

        // Dropdown
        document.getElementById('account-btn')?.addEventListener('click', (e) => {
            e.stopPropagation();
            this._toggleAccountMenu();
        });
        document.addEventListener('click', () => this._closeAccountMenu());
    },

    _toggleAccountMenu() {
        let menu = document.getElementById('account-dropdown');
        if (menu) { menu.remove(); return; }

        const user = this.currentUser || {};
        menu = document.createElement('div');
        menu.id = 'account-dropdown';
        menu.className = 'account-dropdown';
        menu.innerHTML = `
            <div class="account-dropdown-header">
                <div class="account-dropdown-email">${user.email || ''}</div>
                <div class="account-dropdown-role text-xs text-muted">Connected Account</div>
            </div>
            <div class="account-dropdown-divider"></div>
            <button class="account-dropdown-item" id="dd-verify">
                <i data-lucide="wifi"></i> Test Connection
            </button>
            <button class="account-dropdown-item" id="dd-switch">
                <i data-lucide="repeat-2"></i> Switch Account
            </button>
            <div class="account-dropdown-divider"></div>
            <button class="account-dropdown-item account-dropdown-item--danger" id="dd-logout">
                <i data-lucide="log-out"></i> Sign Out
            </button>
        `;

        const widget = document.getElementById('account-widget');
        widget?.appendChild(menu);
        lucide.createIcons({ nodes: [menu] });

        document.getElementById('dd-verify')?.addEventListener('click', () => {
            this._closeAccountMenu();
            this._backgroundVerify(true);
        });

        document.getElementById('dd-switch')?.addEventListener('click', () => {
            this._closeAccountMenu();
            this._signOut(/* switchMode */ true);
        });

        document.getElementById('dd-logout')?.addEventListener('click', () => {
            this._closeAccountMenu();
            this._signOut();
        });
    },

    _closeAccountMenu() {
        document.getElementById('account-dropdown')?.remove();
    },

    async _signOut(switchMode = false) {
        try { await API.logout(); } catch { /* ignore */ }
        this.currentUser = null;

        // Remove account widget
        document.getElementById('account-widget')?.remove();

        // Show login screen (possibly with hint to switch)
        Auth.showLoginScreen(switchMode ? '' : (this.currentUser?.email || ''));
    },

    // ── Connection Verification ─────────────────────────────

    async _backgroundVerify(manual = false) {
        const dot = document.getElementById('conn-dot');
        if (dot) { dot.className = 'conn-dot conn-dot--checking'; dot.title = 'Checking connection…'; }

        try {
            const result = await API.verifyConnection();
            const ok = result?.ok;
            if (dot) {
                dot.className = ok ? 'conn-dot conn-dot--ok' : 'conn-dot conn-dot--error';
                dot.title = ok ? 'Connected ✓' : 'Connection issue — click account menu';
            }
            if (manual) {
                Toast[ok ? 'success' : 'warning'](
                    ok ? 'Connection OK' : 'Connection Issue',
                    ok ? 'SMTP and IMAP are working correctly.' : 'Check your credentials in the account menu.'
                );
            }
            if (!ok && !manual) {
                // Passive warning banner
                this._showConnectionBanner();
            } else {
                document.getElementById('conn-warning-banner')?.remove();
            }
        } catch {
            if (dot) { dot.className = 'conn-dot conn-dot--error'; dot.title = 'Offline'; }
        }
    },

    _showConnectionBanner() {
        if (document.getElementById('conn-warning-banner')) return;
        const banner = document.createElement('div');
        banner.id = 'conn-warning-banner';
        banner.className = 'conn-warning-banner';
        banner.innerHTML = `
            <i data-lucide="alert-triangle"></i>
            <span>Email connection issue detected. Sending may fail.</span>
            <button onclick="App._backgroundVerify(true)" class="btn-link">Retry</button>
            <button onclick="this.parentElement.remove()" class="conn-banner-close">
                <i data-lucide="x"></i>
            </button>
        `;
        document.getElementById('main-content')?.prepend(banner);
        lucide.createIcons({ nodes: [banner] });
    },

    // ── Health + Listener ───────────────────────────────────

    async _healthCheck() {
        try {
            await API.health();
        } catch {
            Toast.error('Backend Offline', 'Cannot reach the server. Start with: python run.py');
        }

        this._pollListener();
        setInterval(() => this._pollListener(), 30000);

        this._checkConfigStatus();
        setInterval(() => this._checkConfigStatus(), 60000);
    },

    async _pollListener() {
        try {
            const data = await API.listenerStatus();
            const dot = document.querySelector('#listener-status .listener-dot');
            const label = document.querySelector('#listener-status .listener-label');
            const sidebar = document.getElementById('sidebar');

            // Auto-start listener if not active
            if (!data.active) {
                try {
                    await API.startListener();
                    if (dot) dot.classList.replace('offline', 'online');
                    if (label) label.textContent = 'Listener Active';
                    sidebar?.classList.add('listener-active');
                } catch { /* silent — will retry next poll */ }
                return;
            }

            if (data.active) {
                dot?.classList.replace('offline', 'online');
                if (label) label.textContent = 'Listener Active';
                sidebar?.classList.add('listener-active');
            }
        } catch { /* silent */ }
    },

    async _checkConfigStatus() {
        try {
            const pending = await this.getConfigPendingStatus(true);
            const navItem = document.querySelector('.nav-item[data-page="configuration"]');
            if (!navItem) return;
            navItem.querySelector('.nav-badge')?.remove();
            if (pending.total > 0) {
                const badge = document.createElement('span');
                badge.className = 'nav-badge';
                badge.textContent = pending.total;
                badge.title = pending.items.join(', ');
                navItem.appendChild(badge);
            }
        } catch { /* silent */ }
    },

    _countPendingConfig(s) {
        const pending = { total: 0, items: [], tabs: { firm: 0, pdf: 0, evidence: 0 } };
        const miss = (tab, label) => { pending.total++; pending.tabs[tab]++; pending.items.push(label); };

        if (!s.organization_name?.trim()) miss('firm', 'Organization / Firm name');
        if (!s.contact_person?.trim()) miss('firm', 'Contact person');
        if (!s.evidence_root_path?.trim()) miss('evidence', 'Evidence storage path');

        return pending;
    },

    async getConfigPendingStatus(forceRefresh = false) {
        if (!forceRefresh && this._configPending) {
            return this._configPending;
        }

        try {
            const settings = (forceRefresh || !this.cachedSettings)
                ? await API.getSettings()
                : this.cachedSettings;

            if (settings) {
                this.cachedSettings = settings;
                this._configPending = this._countPendingConfig(settings);
                return this._configPending;
            }
        } catch (err) {
            console.warn('Could not compute configuration status:', err);
        }

        if (!this._configPending) {
            this._configPending = { total: 0, items: [], tabs: { firm: 0, pdf: 0, evidence: 0 } };
        }
        return this._configPending;
    },
};

// ── Bootstrap ─────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => App.init());

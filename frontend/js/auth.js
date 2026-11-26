/**
 * Auth — Login screen and session management.
 * The Gmail email + app-password IS the login identity.
 * Shown before anything else if no valid session exists.
 */

const Auth = {

    /**
     * Show the full-screen login overlay.
     * @param {string} prefillEmail - Pre-fill from localStorage
     */
    showLoginScreen(prefillEmail = '') {
        // Remove existing overlay if any
        document.getElementById('auth-overlay')?.remove();

        const savedEmail = prefillEmail || localStorage.getItem('bc_last_email') || '';

        const overlay = document.createElement('div');
        overlay.id = 'auth-overlay';
        overlay.className = 'auth-overlay';
        overlay.innerHTML = `
            <div class="auth-card animate-fadeInUp">
                <!-- Branding column -->
                <section class="auth-panel auth-panel--brand">
                    <div class="auth-brand">
                        <div class="auth-logo">
                            <img src="assets/logo.png" alt="Confirmexa Logo" class="auth-logo-img">
                        </div>
                        <h1 class="auth-title">Confirmexa</h1>
                        <p class="auth-subtitle">
                            <a href="https://www.dhruvpatels.in/" target="_blank" rel="noreferrer">DP's Automation</a>
                        </p>
                    </div>
                    <div class="auth-makers">
                        <div class="auth-makers-header">
                            <i data-lucide="sparkles" class="auth-makers-icon"></i>
                            <span class="auth-makers-label">Creators Behind Confirmexa</span>
                        </div>
                        <div class="auth-makers-list">
                            <a class="auth-maker-pill" href="https://www.linkedin.com/in/patel-dhruv01" target="_blank" rel="noreferrer">
                                <div class="auth-maker-avatar">
                                    <i data-lucide="brain"></i>
                                </div>
                                <div class="auth-maker-info">
                                    <span class="auth-maker-role">Auditor Mind</span>
                                    <span class="auth-maker-name">Dhruv Patel</span>
                                </div>
                                <div class="auth-maker-action">
                                    <i data-lucide="external-link"></i>
                                </div>
                            </a>
                            <a class="auth-maker-pill" href="https://www.linkedin.com/in/jaykumar-dekavadiya-05b9a3314?utm_source=share_via&utm_content=profile&utm_medium=member_android" target="_blank" rel="noreferrer">
                                <div class="auth-maker-avatar auth-maker-avatar--secondary">
                                    <i data-lucide="terminal"></i>
                                </div>
                                <div class="auth-maker-info">
                                    <span class="auth-maker-role">Coding</span>
                                    <span class="auth-maker-name">Jay Patel</span>
                                </div>
                                <div class="auth-maker-status">
                                    <span class="status-pulse"></span>
                                    <span>Dev</span>
                                </div>
                                <div class="auth-maker-action">
                                    <i data-lucide="external-link"></i>
                                </div>
                            </a>
                        </div>
                    </div>
                </section>

                <!-- Form column -->
                <section class="auth-panel auth-panel--form">
                    <div class="auth-form">
                        <div class="auth-section-label">Connect Your Gmail Account</div>

                        <div class="auth-gmail-badge">
                            <svg viewBox="0 0 24 24" width="18" height="18"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/><path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/><path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/></svg>
                            <span>Gmail Only</span>
                        </div>

                        <div class="form-group">
                            <label class="form-label">Gmail Address <span class="required">*</span></label>
                            <input type="email" class="form-input" id="auth-email"
                                   value="${savedEmail}" placeholder="you@gmail.com" autocomplete="email">
                        </div>

                        <div class="form-group">
                            <label class="form-label">App Password <span class="required">*</span></label>
                            <div class="auth-password-wrap">
                                <input type="password" class="form-input" id="auth-password"
                                       placeholder="16-character app password" autocomplete="current-password">
                                <button type="button" class="auth-toggle-pw" id="auth-toggle-pw" title="Show/hide password">
                                    <i data-lucide="eye"></i>
                                </button>
                            </div>
                            <span class="form-hint" id="auth-provider-hint">
                                Generate an <a href="https://myaccount.google.com/apppasswords" target="_blank">App Password</a> from your Google Account → Security → 2-Step Verification → App Passwords.
                            </span>
                        </div>

                        <!-- Status bar (hidden by default) -->
                        <div class="auth-status" id="auth-status" style="display:none"></div>

                        <!-- Connect button -->
                        <button class="btn btn-primary auth-submit" id="auth-submit">
                            <i data-lucide="plug-zap"></i>
                            Connect Gmail
                        </button>
                    </div>

                    <!-- Previous accounts -->
                    <div id="auth-prev-accounts"></div>
                </section>
            </div>
        `;

        document.body.appendChild(overlay);
        lucide.createIcons();

        this._bindLoginEvents();
        this._loadPreviousAccounts();

        // Auto-focus
        const emailEl = document.getElementById('auth-email');
        if (emailEl) {
            savedEmail ? document.getElementById('auth-password')?.focus()
                : emailEl.focus();
        }
    },

    _bindLoginEvents() {
        // Show/hide password
        document.getElementById('auth-toggle-pw')?.addEventListener('click', () => {
            const pw = document.getElementById('auth-password');
            const icon = document.querySelector('#auth-toggle-pw i');
            if (!pw) return;
            if (pw.type === 'password') {
                pw.type = 'text';
                icon?.setAttribute('data-lucide', 'eye-off');
            } else {
                pw.type = 'password';
                icon?.setAttribute('data-lucide', 'eye');
            }
            lucide.createIcons({ nodes: [document.getElementById('auth-toggle-pw')] });
        });

        // Enter key submits
        document.getElementById('auth-password')?.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') this._submitLogin();
        });

        // Submit button
        document.getElementById('auth-submit')?.addEventListener('click', () => this._submitLogin());
    },

    async _submitLogin() {
        const email = document.getElementById('auth-email')?.value?.trim().toLowerCase();
        const password = document.getElementById('auth-password')?.value;

        if (!email || !password) {
            this._setStatus('error', 'Gmail address and App Password are required.');
            return;
        }

        // Gmail-only: hardcoded server settings
        const smtp_host = 'smtp.gmail.com';
        const smtp_port = 587;
        const imap_host = 'imap.gmail.com';
        const imap_port = 993;

        const btn = document.getElementById('auth-submit');
        btn.disabled = true;
        btn.innerHTML = '<i data-lucide="loader" class="spin"></i> Connecting to Gmail…';
        lucide.createIcons({ nodes: [btn] });
        this._setStatus('info', 'Testing Gmail SMTP connection…');

        try {
            const user = await API.login({
                email, app_password: password,
                smtp_host, smtp_port,
                imap_host, imap_port,
                email_provider: 'gmail',
            });

            this._setStatus('success', '✓ Connected! Loading your workspace…');
            btn.innerHTML = '<i data-lucide="check"></i> Connected!';
            lucide.createIcons({ nodes: [btn] });

            // Save email for next time
            localStorage.setItem('bc_last_email', email);

            // Short delay then boot the app
            setTimeout(() => {
                document.getElementById('auth-overlay')?.remove();
                App.bootAfterLogin(user);
            }, 600);

        } catch (err) {
            btn.disabled = false;
            btn.innerHTML = '<i data-lucide="plug-zap"></i> Connect Gmail';
            lucide.createIcons({ nodes: [btn] });
            this._setStatus('error', err.message || 'Connection failed. Check your Gmail credentials.');
        }
    },

    _setStatus(type, msg) {
        const el = document.getElementById('auth-status');
        if (!el) return;
        el.style.display = 'flex';
        el.className = `auth-status auth-status--${type}`;
        const icons = { error: 'alert-circle', success: 'check-circle', info: 'loader' };
        el.innerHTML = `<i data-lucide="${icons[type] || 'info'}"></i><span>${msg}</span>`;
        lucide.createIcons({ nodes: [el] });
    },

    async _loadPreviousAccounts() {
        const container = document.getElementById('auth-prev-accounts');
        if (!container) return;
        try {
            // Fetch from public API to get saved accounts
            const accounts = await API.getSavedAccounts();
            if (!accounts || accounts.length === 0) return;

            container.innerHTML = `
                <div class="auth-prev-header">Click to securely log in</div>
                <div class="auth-prev-list">
                    ${accounts.map(acc => `
                        <button class="auth-prev-item" onclick="Auth._quickLogin('${acc.email}')" title="Log in as ${acc.email}">
                            <div class="auth-prev-avatar">${acc.email[0].toUpperCase()}</div>
                            <span>${acc.email}</span>
                            <i data-lucide="key"></i>
                        </button>
                    `).join('')}
                </div>
            `;
            lucide.createIcons({ nodes: [container] });
        } catch (e) {
            console.error("Failed to load saved accounts:", e);
        }
    },

    async _quickLogin(email) {
        if (!email) return;

        // Hide list, show status
        const container = document.getElementById('auth-prev-accounts');
        if (container) container.style.opacity = '0.5';

        const btn = document.getElementById('auth-submit');
        if (btn) btn.disabled = true;

        this._setStatus('info', `Authenticating as ${email}…`);

        try {
            const user = await API.quickLogin({ email });
            this._setStatus('success', '✓ Connected! Loading your workspace…');

            // Short delay then boot the app
            setTimeout(() => {
                document.getElementById('auth-overlay')?.remove();
                App.bootAfterLogin(user);
            }, 600);

        } catch (err) {
            if (btn) btn.disabled = false;
            if (container) container.style.opacity = '1';

            this._setStatus('error', err.error || err.message || 'Saved login expired. Please enter your App Password above.');

            // Pre-fill the email in the form so they can type password
            const emailEl = document.getElementById('auth-email');
            const pwEl = document.getElementById('auth-password');
            if (emailEl) emailEl.value = email;
            if (pwEl) { pwEl.value = ''; pwEl.focus(); }
        }
    },

    /**
     * Save the current email to the local "known accounts" list.
     * (We don't need this local storage fallback as much anymore, but keep for robustness)
     */
    recordKnownAccount(email) {
        try {
            const accounts = JSON.parse(localStorage.getItem('bc_known_accounts') || '[]');
            if (!accounts.includes(email)) {
                accounts.unshift(email);
                localStorage.setItem('bc_known_accounts', JSON.stringify(accounts.slice(0, 5)));
            }
        } catch { /* ignore */ }
    },
};

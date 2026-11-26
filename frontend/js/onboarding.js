/**
 * Confirmexa — First-Time User Product Tour
 *
 * DESIGN: Multi-page tour. Key steps physically navigate to the relevant page.
 * - Steps 0-6:  Dashboard
 * - Step 7:     Batches page  (auto-navigated from step 6)
 * - Step 8:     Configuration page (auto-navigated from step 7)
 * - Steps 9-10: Back to Dashboard (auto-navigated from step 8)
 *
 * Per-step onNextClick/onPrevClick handlers manage page transitions
 * and wait for the DOM to render before calling moveNext/movePrevious/moveTo.
 */

const Onboarding = {

    _driver: null,

    startTour(force = false) {
        if (!force && localStorage.getItem('confirmexa_tour_completed')) return;

        const driverFn = window.driver?.js?.driver;
        if (!driverFn) { console.warn('[Onboarding] Driver.js not loaded.'); return; }

        // Destroy any stale driver instance from a previous run
        if (this._driver) {
            try { this._driver.destroy(); } catch(e) { /* already destroyed */ }
            this._driver = null;
        }

        // Navigate to dashboard AND call route() directly — do not rely on hashchange event
        window.location.hash = '/dashboard';
        if (window.App) App.route();

        // Wait for dashboard to fully render before starting the tour
        setTimeout(() => this._boot(driverFn), 1000);
    },

    _boot(driverFn) {
        const self = this;

        this._driver = driverFn({
            showProgress:   true,
            allowClose:     true,
            showButtons:    ['next', 'previous', 'close'],
            overlayColor:   '#0f172a',
            overlayOpacity: 0.55,
            doneBtnText:    'Finish Tour',

            // Inject: progress bar at top + Skip link in footer
            onPopoverRender(popover, { state, config }) {
                const idx   = state.activeIndex ?? 0;
                const total = (config.steps ?? []).length;
                const pct   = Math.round(((idx + 1) / total) * 100);

                popover.wrapper.querySelector('.cx-progress-bar-track')?.remove();
                const track = document.createElement('div');
                track.className = 'cx-progress-bar-track';
                track.innerHTML = `<div class="cx-progress-bar-fill" style="width:${pct}%"></div>`;
                popover.wrapper.insertBefore(track, popover.wrapper.firstChild);

                popover.footer.querySelector('.cx-skip-link')?.remove();
                const skip = document.createElement('button');
                skip.className   = 'cx-skip-link';
                skip.textContent = 'Skip tour';
                skip.addEventListener('click', () => {
                    if (confirm('Exit the tour? You can replay it any time from Settings.')) {
                        self._complete();
                    }
                });
                popover.footer.insertBefore(skip, popover.footer.firstChild);
            },

            onDestroyStarted() {
                if (!self._driver.hasNextStep()) { self._complete(); return; }
                if (confirm('Exit the tour? You can replay it any time from Settings.')) {
                    self._complete();
                }
            },

            steps: this._steps(),
        });

        this._driver.drive();
    },

    // ── Navigate to a page, wait for a unique element, then advance the tour ──
    // Bypasses hashchange event (unreliable during overlay) by calling App.route() directly.
    _goTo(path, stepIndex, waitForSelector = null) {
        // Set the hash AND force-call route() directly — do not rely on hashchange event
        window.location.hash = path;
        if (window.App) App.route();

        // Poll every 200ms (up to 4s) for the target element, then advance
        let attempts = 0;
        const maxAttempts = 20;

        const poll = () => {
            attempts++;
            const ready = waitForSelector
                ? !!document.querySelector(waitForSelector)
                : true;

            if (ready || attempts >= maxAttempts) {
                this._driver.moveTo(stepIndex);
            } else {
                setTimeout(poll, 200);
            }
        };

        // Give the page a short head-start (render cycle) before polling
        setTimeout(poll, 400);
    },

    _complete() {
        localStorage.setItem('confirmexa_tour_completed', 'true');
        this._driver.destroy();
        if (window.App) App.navigate('/dashboard');
        if (window.Toast) Toast.success(
            'Tour Complete',
            'Start with Configuration — fill in your firm details before creating your first batch.'
        );
    },

    // ── HTML helpers ─────────────────────────────────────────────────────────
    _info: html => `<div class="cx-info-box">${html}</div>`,
    _warn: html => `<div class="cx-warn-box">${html}</div>`,
    _eg:   html => `<div class="cx-example"><strong>Example:</strong> ${html}</div>`,
    _list: items => `<div class="cx-checklist">${
        items.map(t =>
            `<div class="cx-checklist-item"><span class="cx-check">✓</span><span>${t}</span></div>`
        ).join('')
    }</div>`,

    // ── All Steps ─────────────────────────────────────────────────────────────
    _steps() {
        const self = this;
        const { _info: I, _warn: W, _eg: E, _list: L } = this;

        // Shorthand navigation actions for cleaner step definitions
        const goNext  = (path, idx, sel = null) => () => self._goTo(path, idx, sel);
        const goPrev  = (path, idx, sel = null) => () => self._goTo(path, idx, sel);

        return [

            /* ── INDEX 0 — Welcome ──────────────────────────────────────── */
            {
                popover: {
                    title: '👋 Welcome to Confirmexa!',
                    description:
                        'Balance confirmations are time-consuming — hundreds of letters, emails to send, ' +
                        'replies to track, and files to maintain for each party.<br><br>' +
                        '<strong>Confirmexa handles all of that automatically.</strong> ' +
                        'You provide the party list. Confirmexa generates PDFs, sends emails, ' +
                        'reads replies, and organizes the evidence — all without manual work.' +

                        I('This tour walks you through every part of the app in about 2 minutes. ' +
                          'Use <strong>Next / Previous</strong> to navigate, or click <em>Skip tour</em> below to exit.'),
                    align: 'center',
                }
            },

            /* ── INDEX 1 — Sidebar overview ─────────────────────────────── */
            {
                element: '#sidebar-nav',
                popover: {
                    title: '🧭 Navigation — Everything in One Place',
                    description:
                        'All major sections are one click away from this sidebar:' +

                        L([
                            '<strong>Dashboard</strong> — Live overview of all your active client engagements',
                            '<strong>Batches</strong> — One batch = one client\'s confirmation job (e.g., all debtors of ABC Pvt Ltd, FY 2024-25)',
                            '<strong>Evidence Vault</strong> — Auto-organized folder of every signed reply PDF',
                            '<strong>Configuration</strong> — Your firm details, letter templates and email copy',
                            '<strong>Activity Log</strong> — Permanent timestamped record of every action the app took',
                        ]),
                    side: 'right',
                    align: 'start',
                }
            },

            /* ── INDEX 2 — Dashboard live overview ──────────────────────── */
            {
                element: '.dashboard-welcome',
                popover: {
                    title: '📊 Your Live Overview',
                    description:
                        'This is the first screen you see after logging in. ' +
                        'Once your batches are active, it shows your current response position:<br><br>' +
                        '&bull; How many parties have <strong>confirmed</strong> the balance you sent<br>' +
                        '&bull; How many have <strong>disputed</strong> and need follow-up<br>' +
                        '&bull; How many are still <strong>awaiting a reply</br><br>' +
                        'The action buttons at the top let you start a new batch or immediately check for replies.' +

                        E('You sent confirmations to 150 parties for Mehta Traders. ' +
                          '110 confirmed, 8 disputed, 32 still awaiting reply.'),
                    side: 'bottom',
                    align: 'start',
                }
            },

            /* ── INDEX 3 — New Batch button ─────────────────────────────── */
            {
                element: '.db-header-btn--primary',
                popover: {
                    title: '🚀 Creating a New Batch',
                    description:
                        'A <strong>Batch</strong> is a complete set of confirmation requests for one client.' +

                        E('Batch: <strong>"Gupta &amp; Co — Debtors — FY 2024-25"</strong>. ' +
                          'Upload an Excel with 400 debtor rows. ' +
                          'Confirmexa generates 400 individual PDFs and dispatches 400 emails — in one click.') +

                        '<br>The <strong>3-step wizard</strong> asks for:' +
                        L([
                            '<strong>Step 1:</strong> Client name, financial year, confirmation date, type (Debtors / Creditors / Banks)',
                            '<strong>Step 2:</strong> PDF letter template, reminder email template, and an optional authorization letter attachment',
                            '<strong>Step 3:</strong> Dispute workflow — forward to client\'s management, or handle reconciliation yourself',
                        ]),
                    side: 'bottom',
                    align: 'start',
                }
            },

            /* ── INDEX 4 — Poll button ──────────────────────────────────── */
            {
                element: '#db-poll-btn',
                popover: {
                    title: '🔄 Check for New Replies Now',
                    description:
                        'Confirmexa scans your Gmail inbox automatically every few minutes. ' +
                        'Use this button to <strong>trigger an immediate check</strong> — without waiting.<br><br>' +
                        'Every reply is matched to the correct party and batch automatically.' +

                        I('When a reply arrives, Confirmexa reads it, determines if it\'s a confirmation or dispute, ' +
                          'and files the attached PDF — all without you doing anything.'),
                    side: 'bottom',
                    align: 'start',
                }
            },

            /* ── INDEX 5 — Response ring ────────────────────────────────── */
            {
                element: '.info-card',
                popover: {
                    title: '📈 Response Rate — The Big Picture',
                    description:
                        'This ring chart shows the combined reply position across all your active batches:' +

                        L([
                            '<span style="color:#10b981;font-weight:600">● Green — Confirmed:</span> Party agreed with the balance. Evidence is already filed.',
                            '<span style="color:#f43f5e;font-weight:600">● Red — Disputed:</span> Party reported a different figure. Needs your attention.',
                            '<span style="color:#94a3b8;font-weight:600">● Grey — No Reply:</span> Email sent, no response yet. A reminder can be triggered.',
                        ]) +

                        E('Total: 600 parties emailed. 480 confirmed (₹42 Cr), 35 disputed (₹6 Cr), 85 awaiting reply. Response rate: <strong>86%</strong>.'),
                    side: 'left',
                    align: 'center',
                }
            },

            /* ── INDEX 6 — Health chart ─────────────────────────────────── */
            {
                element: '.db-health-card',
                popover: {
                    title: '🏥 Per-Batch Status Breakdown',
                    description:
                        'Each row is one of your active batches. The coloured bar shows the status split inside that batch:' +

                        L([
                            '<span style="color:#10b981;font-weight:600">■ Green</span> — Confirmed; signed PDF filed',
                            '<span style="color:#f43f5e;font-weight:600">■ Red</span> — Disputed; follow-up needed',
                            '<span style="color:#f59e0b;font-weight:600">■ Amber</span> — Reminder sent, still no reply',
                            '<span style="color:#7dd3fc;font-weight:600">■ Blue</span> — First email sent, awaiting reply',
                            '<span style="color:#cbd5e1;font-weight:600">■ Grey</span> — Party added but not emailed yet',
                        ]) +
                        '<br><strong>Click any row</strong> to open that batch and see the full party list.',
                    side: 'right',
                    align: 'start',

                    // ── Transition: next → Batches page ──────────────────
                    onNextClick: goNext('/batches', 7, '#batches-list'),
                }
            },

            /* ── INDEX 7 — Batches page ────────────────────────────────── */
            {
                element: '#batch-search',        // The search bar — small, unique, always visible
                popover: {
                    title: '📦 Batches — Where All the Work Happens',
                    description:
                        'You are now on the <strong>Batches page</strong>. ' +
                        'Each row in the list is one client confirmation job. Click any row to open it.<br><br>' +
                        '&bull; <strong>Search bar (highlighted)</strong> — find a batch instantly by client name or financial year<br>' +
                        '&bull; <strong>+ New Batch button</strong> (top right) — start a brand-new confirmation job<br>' +
                        '&bull; Each batch card shows the client name, FY, type, party count, and current status<br><br>' +
                        'Inside any batch you can upload your Excel party list, send emails in one click, ' +
                        'trigger reminders, and download a final package of all confirmed letters.' +

                        E('You create a batch called <strong>"Gupta &amp; Co — Debtors — FY 2024-25"</strong>. ' +
                          'Upload 400 Excel rows. Confirmexa generates 400 PDFs and sends 400 emails from your Gmail — all in under a minute.'),
                    side: 'bottom',
                    align: 'start',

                    onPrevClick: goPrev('/dashboard', 6),
                    onNextClick(el, step) {
                        self._goTo('/configuration', 8, '#config-tabs');
                    },
                }
            },

            /* ── INDEX 8 — Configuration page ───────────────────────────── */
            {
                element: '#config-tabs',         // The Profile/Template/Evidence Vault tab bar
                popover: {
                    title: '⚙️ Configuration — Complete This Before Your First Batch',
                    description:
                        'You are now on the <strong>Configuration page</strong>. ' +
                        'This is a one-time setup that personalises every PDF and email Confirmexa sends.<br><br>' +
                        'You can see <strong>three tabs</strong> highlighted above. You need to fill each one:' +

                        L([
                            '<strong>Profile Tab</strong> — Your firm name, signing partner, address, and the folder path on your computer where reply PDFs should be saved (e.g., <em>D:\\Audit\\Evidence</em>)',
                            '<strong>Template Tab</strong> — The layout of the confirmation letter PDF: logo, opening paragraph, balance column labels, signatory block and footer',
                            '<strong>Evidence Vault Tab</strong> — Settings for how and where Confirmexa organizes and files incoming reply documents',
                        ]) +

                        W('<strong>Mandatory fields are marked with an orange dot on the tab.</strong> Confirmexa will block batch creation until they are filled in.'),
                    side: 'bottom',
                    align: 'center',

                    onPrevClick(el, step) {
                        self._goTo('/batches', 7, '#batch-search');
                    },
                    onNextClick: goNext('/dashboard', 9, '#sidebar-account-slot'),
                }
            },

            /* ── INDEX 9 — Account & connection (back on Dashboard) ─────── */
            {
                element: '#sidebar-account-slot',
                popover: {
                    title: '🔌 Gmail Connection Status',
                    description:
                        'The small dot next to your account name shows whether your Gmail is connected:' +

                        L([
                            '<span style="color:#10b981;font-weight:600">● Green</span> — All good. Emails send and replies are read automatically.',
                            '<span style="color:#f43f5e;font-weight:600">● Red</span> — Connection issue. Check your Gmail App Password in Settings before sending.',
                            '<span style="color:#94a3b8;font-weight:600">● Grey</span> — Checking right now.',
                        ]) +

                        '<br>Click this area to manually re-test, switch Gmail accounts, or log out.' +

                        I('Confirmexa uses a <strong>Gmail App Password</strong> — not your main account password — for a secure connection.'),
                    side: 'top',
                    align: 'start',

                    onPrevClick(el, step) {
                        self._goTo('/configuration', 8, '.page-content');
                    },
                }
            },

            /* ── INDEX 10 — Finish ───────────────────────────────────────── */
            {
                popover: {
                    title: '✅ You\'re Ready — Here\'s What to Do Next',
                    description:
                        'You now know exactly how Confirmexa works. Here is your step-by-step checklist to go live:' +

                        L([
                            '⚙️ <strong>Configuration → Firm Tab</strong> — Enter firm name, contact person &amp; evidence folder path',
                            '📄 <strong>Configuration → PDF Tab</strong> — Review and personalise your confirmation letter',
                            '📧 <strong>Configuration → Email Templates</strong> — Write your initial email and reminder copy',
                            '📦 <strong>Batches → New Batch</strong> — Enter client name, financial year, date and type',
                            '📊 <strong>Upload Excel</strong> inside the batch — party names, email addresses and balances',
                            '📤 Click <strong>Send Emails</strong> — Confirmexa generates all PDFs and sends every email instantly',
                            '📈 Watch the <strong>Dashboard</strong> as confirmed replies stream in automatically',
                        ]) +

                        I('Replay this tour any time: <strong>Settings → Platform Utilities → First-Time Tour</strong>.'),
                    align: 'center',
                }
            },

        ];
    }
};

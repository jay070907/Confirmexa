/**
 * Modal dialog system.
 */

const Modal = {
    overlay: null,
    modal: null,
    titleEl: null,
    bodyEl: null,
    footerEl: null,

    init() {
        this.overlay = document.getElementById('modal-overlay');
        this.modal = document.getElementById('modal');
        this.titleEl = document.getElementById('modal-title');
        this.bodyEl = document.getElementById('modal-body');
        this.footerEl = document.getElementById('modal-footer');
        this.headerActionsEl = document.getElementById('modal-header-actions');

        // Close on overlay click
        this.overlay.addEventListener('click', (e) => {
            if (e.target === this.overlay) this.close();
        });

        // Close on X button
        document.getElementById('modal-close').addEventListener('click', () => this.close());

        // Close on Escape
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && this.isOpen()) this.close();
        });
    },

    open({ title, body, footer, headerActions, size, onClose }) {
        if (!this.overlay) this.init();

        this.titleEl.textContent = title || 'Dialog';
        this.bodyEl.innerHTML = typeof body === 'string' ? body : '';
        this.footerEl.innerHTML = typeof footer === 'string' ? footer : '';
        this.headerActionsEl.innerHTML = typeof headerActions === 'string' ? headerActions : '';

        if (typeof body !== 'string' && body instanceof HTMLElement) {
            this.bodyEl.innerHTML = '';
            this.bodyEl.appendChild(body);
        }

        // Size
        this.modal.classList.remove('modal-lg', 'modal-xl');
        if (size === 'lg') this.modal.classList.add('modal-lg');
        if (size === 'xl') this.modal.classList.add('modal-xl');

        this._onClose = onClose || null;
        this.overlay.classList.add('visible');
        document.body.style.overflow = 'hidden';

        // Initialize any Lucide icons in the modal
        lucide.createIcons({ nodes: [this.modal] });
    },

    close() {
        if (!this.overlay) return;
        this.overlay.classList.remove('visible');
        document.body.style.overflow = '';
        if (this._onClose) this._onClose();
    },

    isOpen() {
        return this.overlay && this.overlay.classList.contains('visible');
    },

    confirm({ title, message, icon, iconType, confirmText, confirmClass, onConfirm }) {
        const iconHtml = icon
            ? `<div class="confirm-icon icon-${iconType || 'warning'}"><i data-lucide="${icon}"></i></div>`
            : '';

        this.open({
            title: title || 'Confirm',
            body: `${iconHtml}<p class="confirm-message">${message}</p>`,
            footer: `
                <button class="btn btn-secondary" onclick="Modal.close()">Cancel</button>
                <button class="btn ${confirmClass || 'btn-primary'}" id="modal-confirm-btn">
                    ${confirmText || 'Confirm'}
                </button>
            `,
            size: null,
        });

        // Bind confirm action
        setTimeout(() => {
            const btn = document.getElementById('modal-confirm-btn');
            if (btn) {
                btn.addEventListener('click', () => {
                    this.close();
                    if (onConfirm) onConfirm();
                });
            }
        }, 50);
    },

    /**
     * Specialized confirmation for destructive actions that requires typing a keyword.
     */
    dangerousConfirm({ title, message, keyword, onConfirm }) {
        const confirmWord = (keyword || 'DELETE').toUpperCase();
        
        this.open({
            title: title || 'Destructive Action',
            body: `
                <div class="confirm-icon icon-danger" style="margin-bottom: var(--space-4);">
                    <i data-lucide="alert-triangle"></i>
                </div>
                <div style="text-align: center;">
                    <p class="confirm-message" style="margin-bottom: var(--space-4); color: var(--color-neutral-800); font-weight: 500;">
                        ${message}
                    </p>
                    <p class="text-xs text-muted" style="margin-bottom: var(--space-2);">
                        Please type <strong style="color:var(--color-danger-600)">${confirmWord}</strong> to continue:
                    </p>
                    <input type="text" id="modal-danger-input" class="form-input" 
                           placeholder="Type ${confirmWord} here..." 
                           style="text-align: center; border-color: var(--color-danger-200); font-weight: 600;">
                </div>
            `,
            footer: `
                <button class="btn btn-secondary" onclick="Modal.close()" style="flex:1;">Cancel</button>
                <button class="btn btn-danger" id="modal-danger-confirm-btn" disabled style="flex:1;">
                    Confirm Deletion
                </button>
            `,
            size: 'sm'
        });

        // Animation & Logic
        setTimeout(() => {
            const input = document.getElementById('modal-danger-input');
            const btn = document.getElementById('modal-danger-confirm-btn');
            
            input?.focus();
            
            input?.addEventListener('input', (e) => {
                const isValid = e.target.value.trim().toUpperCase() === confirmWord;
                btn.disabled = !isValid;
                if (isValid) {
                    input.style.borderColor = 'var(--color-success-500)';
                    input.style.boxShadow = '0 0 0 3px var(--color-success-50)';
                } else {
                    input.style.borderColor = 'var(--color-danger-200)';
                    input.style.boxShadow = 'none';
                }
            });

            btn?.addEventListener('click', () => {
                this.close();
                if (onConfirm) onConfirm();
            });
        }, 50);
    }
};

/**
 * Toast notification system.
 */

const Toast = {
    container: null,

    init() {
        this.container = document.getElementById('toast-container');
    },

    show(type, title, message, duration = 4000) {
        if (!this.container) this.init();

        const icons = {
            success: 'check-circle',
            error: 'alert-circle',
            warning: 'alert-triangle',
            info: 'info',
        };

        const toast = document.createElement('div');
        toast.className = `toast toast-${type}`;
        toast.innerHTML = `
            <i data-lucide="${icons[type] || 'info'}" class="toast-icon"></i>
            <div class="toast-content">
                <div class="toast-title">${title}</div>
                ${message ? `<div class="toast-message">${message}</div>` : ''}
            </div>
            <button class="toast-close" onclick="Toast.dismiss(this.parentElement)">
                <i data-lucide="x"></i>
            </button>
        `;

        this.container.appendChild(toast);
        lucide.createIcons({ nodes: [toast] });

        if (duration > 0) {
            setTimeout(() => this.dismiss(toast), duration);
        }
    },

    dismiss(toastEl) {
        if (!toastEl || toastEl.classList.contains('toast-exit')) return;
        toastEl.classList.add('toast-exit');
        setTimeout(() => toastEl.remove(), 300);
    },

    success(title, msg) { this.show('success', title, msg); },
    error(title, msg) { this.show('error', title, msg, 6000); },
    warning(title, msg) { this.show('warning', title, msg, 5000); },
    info(title, msg) { this.show('info', title, msg); },
};

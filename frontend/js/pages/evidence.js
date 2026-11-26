/**
 * Evidence Vault Page — Browse filed audit documents with breadcrumb
 * navigation, folder tree, file download, and "Open in Explorer" support.
 */

const EvidencePage = {
    _currentPath: '',

    async render(initialPath = '') {
        const content = document.getElementById('page-content');
        content.innerHTML = Components.loadingState();

        try {
            const stats = await API.evidenceStats();

            content.innerHTML = `
                <div class="animate-fadeIn">
                    <div class="page-subheader">
                        <p class="page-subheader-desc">Browse and manage filed audit documents</p>
                        ${stats.configured && stats.exists ? `
                        <div class="page-subheader-actions">
                            <button class="btn btn-secondary btn-sm" onclick="EvidencePage.openInExplorer()" title="Open in file explorer">
                                <i data-lucide="folder-open"></i> Open Folder
                            </button>
                        </div>` : ''}
                    </div>

                    <div class="cards-grid" style="grid-template-columns: repeat(3, 1fr);">
                        ${Components.summaryCard('Total Files', stats.total_files || 0, 'file-text', 'total')}
                        ${Components.summaryCard('Storage', stats.total_size_mb ? stats.total_size_mb + ' MB' : '0 MB', 'hard-drive', 'sent')}
                        ${Components.summaryCard('Batches', stats.batch_count || 0, 'layers', 'confirmed')}
                    </div>

                    <div class="info-card" style="margin-top:20px">
                        <div class="info-card-header">
                            <h3 class="info-card-title">
                                <i data-lucide="folder" style="width:18px;height:18px;display:inline;vertical-align:-3px;"></i>
                                File Browser
                            </h3>
                            <button class="btn btn-ghost btn-sm" onclick="EvidencePage._browse('')" title="Go to root">
                                <i data-lucide="home" style="width:14px;height:14px"></i> Root
                            </button>
                        </div>

                        <!-- Breadcrumb -->
                        <div id="evidence-breadcrumb" class="breadcrumb-bar"></div>

                        <!-- File listing -->
                        <div id="file-browser">
                            ${stats.configured
                    ? '<p class="text-muted text-sm">Loading folder contents...</p>'
                    : `<div class="empty-state" style="padding:40px 0">
                                     <i data-lucide="folder-x" class="empty-icon"></i>
                                     <h3 class="empty-title">Not Configured</h3>
                                     <p class="empty-desc">Evidence vault path not set. Go to Settings to configure it.</p>
                                     <button class="btn btn-primary btn-sm" style="margin-top:12px" onclick="App.navigate('/settings')">
                                         <i data-lucide="settings"></i> Open Settings
                                     </button>
                                   </div>`
                }
                        </div>
                    </div>
                </div>
            `;

            lucide.createIcons();

            if (stats.configured && stats.exists) {
                this._browse(initialPath);
            }
        } catch (err) {
            content.innerHTML = Components.emptyState('alert-circle', 'Error', err.message);
            lucide.createIcons();
        }
    },

    _updateBreadcrumb(path) {
        const bar = document.getElementById('evidence-breadcrumb');
        if (!bar) return;

        if (!path) {
            bar.innerHTML = '<span class="breadcrumb-current">Evidence Root</span>';
            return;
        }

        const parts = path.split('/').filter(Boolean);
        let crumbs = `<a class="breadcrumb-link" href="javascript:void(0)" onclick="EvidencePage._browse('')">Root</a>`;

        parts.forEach((part, i) => {
            const subPath = parts.slice(0, i + 1).join('/');
            if (i < parts.length - 1) {
                crumbs += `<span class="breadcrumb-sep">/</span>
                           <a class="breadcrumb-link" href="javascript:void(0)" onclick="EvidencePage._browse('${subPath}')">${part}</a>`;
            } else {
                crumbs += `<span class="breadcrumb-sep">/</span>
                           <span class="breadcrumb-current">${part}</span>`;
            }
        });

        bar.innerHTML = crumbs;
    },

    async _browse(path) {
        this._currentPath = path;
        this._updateBreadcrumb(path);

        const browser = document.getElementById('file-browser');
        if (!browser) return;

        browser.innerHTML = '<div class="loading-state" style="padding:32px 0"><div class="spinner"></div></div>';

        try {
            const data = await API.browseEvidence(path);
            const items = data.items || [];

            if (!items.length) {
                browser.innerHTML = `
                    <div class="empty-state" style="padding:40px 0">
                        <i data-lucide="folder-open" class="empty-icon" style="width:40px;height:40px;color:var(--color-neutral-300)"></i>
                        <p class="text-muted text-sm" style="margin-top:8px">This folder is empty.</p>
                    </div>`;
                lucide.createIcons();
                return;
            }

            // Separate folders and files, sort alphabetically
            const folders = items.filter(i => i.type === 'directory').sort((a, b) => a.name.localeCompare(b.name));
            const files = items.filter(i => i.type !== 'directory').sort((a, b) => a.name.localeCompare(b.name));

            browser.innerHTML = `
                <div class="evidence-file-list">
                    ${folders.map(item => `
                        <div class="file-row file-row-folder" onclick="EvidencePage._browse('${item.path}')">
                            <div class="file-icon folder-icon">
                                <i data-lucide="folder"></i>
                            </div>
                            <div class="file-info">
                                <span class="file-name">${item.name}</span>
                            </div>
                            ${item.children_count != null ? `<span class="file-meta">${item.children_count} items</span>` : ''}
                            <i data-lucide="chevron-right" class="file-arrow"></i>
                        </div>
                    `).join('')}
                    ${files.map(item => `
                        <div class="file-row file-row-file" onclick="window.open('/api/evidence/download?path=${encodeURIComponent(item.path)}', '_blank')">
                            <div class="file-icon">
                                <i data-lucide="${this._fileIcon(item.name)}"></i>
                            </div>
                            <div class="file-info">
                                <span class="file-name">${item.name}</span>
                            </div>
                            <span class="file-meta">${item.size ? this._formatFileSize(item.size) : ''}</span>
                            <i data-lucide="download" class="file-arrow" style="color:var(--color-primary-400)"></i>
                        </div>
                    `).join('')}
                </div>
            `;
            lucide.createIcons();
        } catch (err) {
            browser.innerHTML = `<p class="text-danger text-sm">${err.message}</p>`;
        }
    },

    _fileIcon(name) {
        const ext = (name.split('.').pop() || '').toLowerCase();
        const map = {
            'pdf': 'file-text',
            'xlsx': 'file-spreadsheet',
            'xls': 'file-spreadsheet',
            'csv': 'file-spreadsheet',
            'doc': 'file-text',
            'docx': 'file-text',
            'jpg': 'image',
            'jpeg': 'image',
            'png': 'image',
        };
        return map[ext] || 'file';
    },

    _formatFileSize(bytes) {
        if (bytes < 1024) return bytes + ' B';
        if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
        return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
    },

    async openInExplorer() {
        try {
            await fetch('/api/evidence/open-folder', { method: 'POST' });
            Toast.info('Opening', 'Opening evidence folder in file explorer…');
        } catch {
            Toast.error('Error', 'Could not open folder.');
        }
    },
};

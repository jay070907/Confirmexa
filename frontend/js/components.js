/**
 * Reusable UI component builders.
 */

const Components = {

    /**
     * Create a status tag HTML.
     */
    statusTag(status) {
        const labels = {
            'draft': 'Draft',
            'active': 'Active',
            'finalized': 'Finalized',
            'not_sent': 'Not Sent',
            'sent': 'Sent',
            'confirmed': 'Confirmed',
            'disputed': 'Disputed',
            'pending': 'Pending',
            'reminder_sent': 'Reminder Sent',
            'send_failed': 'Failed',
            'replied': 'Replied',
        };
        const cssClass = (status || 'draft').replace(/_/g, '-');
        return `<span class="status-tag status-${cssClass}">
                    <span class="status-dot"></span>
                    ${labels[status] || status}
                </span>`;
    },

    /**
     * Create a summary card.
     */
    summaryCard(label, value, icon, colorClass, meta = '', subStats = [], attributes = '', extraClasses = '') {
        const subStatsHtml = subStats.length > 0
            ? `<div class="card-subs">
                ${subStats.map(s => `
                    <div class="sub-stat ${s.highlight ? 'highlight' : ''}" 
                         title="${s.title || ''}" 
                         ${s.onclick ? `onclick="event.stopPropagation(); ${s.onclick}" style="cursor:pointer;"` : ''}>
                        <span>${s.pulse ? '<span class="pulse-dot" style="background:var(--color-warning-500);animation:pulse 2s infinite;"></span>' : ''}${s.label}</span>
                        <span class="sub-stat-value">${s.value}</span>
                    </div>
                `).join('')}
               </div>`
            : '';

        return `
            <div class="summary-card card-${colorClass} animate-fadeInUp ${extraClasses}" ${attributes}>
                <div class="card-icon icon-${colorClass}">
                    <i data-lucide="${icon}"></i>
                </div>
                <div class="card-info">
                    <div class="card-label">${label}</div>
                    <div class="card-value">${value}</div>
                    ${meta ? `<div class="card-meta">${meta}</div>` : ''}
                    ${subStatsHtml}
                </div>
            </div>`;
    },

    /**
     * Format number as Indian currency.
     */
    formatCurrency(amount) {
        if (amount == null || isNaN(amount)) return '—';
        return new Intl.NumberFormat('en-IN', {
            style: 'currency',
            currency: 'INR',
            minimumFractionDigits: 0,
            maximumFractionDigits: 0,
        }).format(amount);
    },

    /**
     * Format a date string.
     */
    formatDate(dateStr) {
        if (!dateStr) return '—';
        const d = new Date(dateStr);
        return d.toLocaleDateString('en-IN', {
            day: '2-digit', month: 'short', year: 'numeric'
        });
    },

    /**
     * Format relative time.
     */
    timeAgo(dateStr) {
        if (!dateStr) return '';
        const d = new Date(dateStr);
        const now = new Date();
        const diff = Math.floor((now - d) / 1000);

        if (diff < 60) return 'just now';
        if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
        if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
        if (diff < 604800) return `${Math.floor(diff / 86400)}d ago`;
        return Components.formatDate(dateStr);
    },

    /**
     * Create an empty state.
     */
    emptyState(icon, title, description, actionHtml = '') {
        return `
            <div class="empty-state animate-fadeIn">
                <i data-lucide="${icon}" class="empty-icon"></i>
                <h3 class="empty-title">${title}</h3>
                <p class="empty-desc">${description}</p>
                ${actionHtml ? `<div class="mt-4">${actionHtml}</div>` : ''}
            </div>`;
    },

    /**
     * Enhance native selects into custom dropdowns.
     */
    enhanceSelects(selector) {
        document.querySelectorAll(selector).forEach(selectElement => {
            if (selectElement._isEnhanced) return;
            selectElement._isEnhanced = true;
            selectElement.style.display = 'none';

            const wrapper = document.createElement('div');
            wrapper.className = 'custom-select-wrapper';
            
            const trigger = document.createElement('div');
            trigger.className = 'custom-select-trigger' + (selectElement.disabled ? ' disabled-trigger' : '');
            
            const selectedText = document.createElement('span');
            const getSelectedText = () => {
                const opt = selectElement.options[selectElement.selectedIndex];
                return opt ? opt.text : 'Select an option...';
            };
            selectedText.innerText = getSelectedText();
            
            const chevron = document.createElement('i');
            chevron.setAttribute('data-lucide', selectElement.disabled ? 'lock' : 'chevron-down');
            chevron.style.width = '16px'; chevron.style.height = '16px';
            
            trigger.appendChild(selectedText);
            trigger.appendChild(chevron);
            wrapper.appendChild(trigger);

            if (!selectElement.disabled) {
                const dropdown = document.createElement('div');
                dropdown.className = `custom-select-dropdown wizard-dynamic-dropdown pmc-dropdown`;
                dropdown.style.position = 'absolute';
                dropdown.style.margin = '0';
                dropdown._triggerEl = trigger;

                const updateOptions = () => {
                    dropdown.innerHTML = '';
                    Array.from(selectElement.options).forEach((option, index) => {
                        if (!option.value && !option.text) return;
                        const item = document.createElement('div');
                        item.className = 'custom-select-item' + (option.selected ? ' selected' : '');
                        item.innerText = option.text;
                        
                        item.addEventListener('click', (e) => {
                            e.stopPropagation();
                            selectElement.selectedIndex = index;
                            selectElement.dispatchEvent(new Event('change'));
                            selectedText.innerText = option.text;
                            dropdown.style.display = 'none';
                            trigger.classList.remove('open');
                            updateOptions();
                        });
                        dropdown.appendChild(item);
                    });
                };
                updateOptions();
                document.body.appendChild(dropdown);

                trigger.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const isOpen = dropdown.style.display === 'block';
                    
                    document.querySelectorAll('.custom-select-dropdown').forEach(el => {
                        el.style.display = 'none';
                        if (el._triggerEl) el._triggerEl.classList.remove('open');
                    });

                    if (!isOpen) {
                        const rect = trigger.getBoundingClientRect();
                        dropdown.style.top = `${rect.bottom + window.scrollY + 4}px`;
                        dropdown.style.left = `${rect.left + window.scrollX}px`;
                        dropdown.style.width = `${rect.width}px`;
                        dropdown.style.display = 'block';
                        dropdown.style.zIndex = '100000';
                        trigger.classList.add('open');
                        
                        // Handle scrolling edge cases relative to viewport
                        const dropRect = dropdown.getBoundingClientRect();
                        if (dropRect.bottom > window.innerHeight) {
                            dropdown.style.top = `${rect.top + window.scrollY - dropRect.height - 4}px`;
                        }
                    }
                });
            }

            selectElement.parentNode.insertBefore(wrapper, selectElement);
            wrapper.appendChild(selectElement);
            if (typeof lucide !== 'undefined') lucide.createIcons({ nodes: [wrapper] });
        });
    },

    /**
     * Create loading state.
     */
    loadingState() {
        return `<div class="loading-state"><div class="spinner"></div><p>Loading...</p></div>`;
    },

    /**
     * Create a batch card for the list view.
     */
    batchCard(batch) {
        return `
            <div class="batch-card animate-fadeInUp" data-batch-id="${batch.batch_id}" onclick="App.navigate('/batches/${batch.batch_id}')">
                <div class="batch-card-info">
                    <div class="batch-card-title">
                        <span>${batch.client_name}</span>
                        ${Components.statusTag(batch.status)}
                    </div>
                    <div class="batch-card-meta">
                        <span><i data-lucide="hash" style="width:12px;height:12px;display:inline;vertical-align:-2px;"></i> ${batch.batch_id}</span>
                        <span><i data-lucide="calendar" style="width:12px;height:12px;display:inline;vertical-align:-2px;"></i> FY ${batch.financial_year}</span>
                        <span>${batch.confirmation_type}</span>
                        <span>&bull; ${batch.template_name || batch.template_id || 'Default'}</span>
                    </div>
                    ${batch.notes ? `<div class="batch-card-notes" style="font-size:12px; color:var(--color-neutral-500); margin-top:4px; font-style:italic; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${batch.notes}</div>` : ''}
                </div>
                <div class="batch-card-progress-wrapper">
                    ${(() => {
                        const total = batch.total_parties || 0;
                        const confirmed = batch.confirmed_count || 0;
                        const pending = batch.pending_count || 0;
                        const disputed = batch.disputed_count || 0;
                        const pConf = total > 0 ? (confirmed / total) * 100 : 0;
                        const pDisp = total > 0 ? (disputed / total) * 100 : 0;
                        const pPend = total > 0 ? (pending / total) * 100 : 0;
                        const resolved = confirmed + disputed;
                        const pRes = total > 0 ? Math.round((resolved / total) * 100) : 0;
                        
                        return `
                        <div class="progress-meta">
                            <span class="progress-title">${resolved}/${total} replies received (${pRes}%)</span>
                            <div class="progress-legend">
                                ${confirmed > 0 ? `<span class="legend-item"><span class="dot bg-success"></span>${confirmed} Conf.</span>` : ''}
                                ${disputed > 0 ? `<span class="legend-item"><span class="dot bg-danger"></span>${disputed} Disp.</span>` : ''}
                                ${pending > 0 ? `<span class="legend-item"><span class="dot bg-warning"></span>${pending} Pend.</span>` : ''}
                            </div>
                        </div>
                        <div class="progress-track">
                            <div class="progress-fill fill-success" style="width: ${pConf}%" title="${confirmed} Confirmed"></div>
                            <div class="progress-fill fill-danger" style="width: ${pDisp}%" title="${disputed} Disputed"></div>
                            <div class="progress-fill fill-warning" style="width: ${pPend}%" title="${pending} Pending"></div>
                        </div>
                        `;
                    })()}
                </div>
                <div class="batch-card-actions">
                    <button class="btn-icon" title="More options" onclick="event.stopPropagation(); BatchesPage.toggleDropdown(this, true)">
                        <i data-lucide="more-vertical"></i>
                    </button>
                    <div class="action-dropdown shadow-lg" style="display:none;">
                        <button class="dropdown-item" onclick="event.stopPropagation(); BatchesPage.openBatchSettings('${batch.batch_id}', true)">
                            <i data-lucide="settings"></i> Settings
                        </button>
                        <button class="dropdown-item text-danger" onclick="event.stopPropagation(); BatchesPage.deleteBatch('${batch.batch_id}')">
                            <i data-lucide="trash-2"></i> Delete Batch
                        </button>
                    </div>
                </div>
            </div>`;
    },
};

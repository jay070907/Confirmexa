/**
 * Batches Page — List, create, and view confirmation batches.
 */

const BatchesPage = {
    async render() {
        const content = document.getElementById('page-content');
        content.innerHTML = Components.loadingState();

        try {
            const batches = await API.listBatches();
            this._allBatches = batches; // Store for filtering

            content.innerHTML = `
                <div class="animate-fadeIn">
                    <div class="page-subheader">
                        <p class="page-subheader-desc">Manage your balance confirmation batches</p>
                        <div class="page-subheader-actions">
                            <button class="btn btn-primary btn-sm" onclick="BatchesPage.openNewBatchModal()">
                                <i data-lucide="plus"></i> New Batch
                            </button>
                        </div>
                    </div>

                    <div class="flex items-center justify-between mb-4 bg-white p-3 rounded-xl border border-neutral-200">
                        <div class="table-search">
                            <i data-lucide="search" class="search-icon"></i>
                            <input type="text" placeholder="Search batches by name, year, type..." id="batch-search"
                                   oninput="BatchesPage.filterBatches(this.value)" style="width: 400px;">
                        </div>
                        <div class="text-xs text-neutral-500 font-medium">
                            <span id="batch-count">${batches.length}</span> batches found
                        </div>
                    </div>

                    <div id="batches-list" class="flex flex-col gap-3">
                        ${this._renderBatchesList(batches)}
                    </div>
                </div>
            `;

            lucide.createIcons();
        } catch (err) {
            content.innerHTML = Components.emptyState('alert-circle', 'Error',
                `Failed to load batches: ${err.message}`);
            lucide.createIcons();
        }
    },

    // ── Helpers ────────────────────────────────────────
    /**
     * Build <option> list for the Financial Year selector.
     * @param {string} [selectedFY] - Pre-select this value (e.g. '2024-25'). Falls back to current FY.
     */
    _buildFYOptions(selectedFY) {
        const now = new Date();
        // Indian FY: April–March. If month >= April (3), current FY started this year.
        const startYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
        const years = [startYear - 2, startYear - 1, startYear, startYear + 1, startYear + 2];
        const currentFY = `${startYear}-${String(startYear + 1).slice(2)}`;
        const active = selectedFY || currentFY;
        return years.map(y => {
            const fy = `${y}-${String(y + 1).slice(2)}`;
            return `<option value="${fy}" ${fy === active ? 'selected' : ''}>${fy}</option>`;
        }).join('');
    },

    async openNewBatchModal() {
        const pendingConfig = await App.getConfigPendingStatus(true);
        if (pendingConfig?.total > 0) {
            const missing = pendingConfig.items.join(', ') || 'mandatory fields';
            Toast.error(
                'Complete Configuration',
                `Finish configuration for: ${missing}. Go to Settings → Configuration before creating batches.`
            );
            return;
        }

        // Load settings and templates in parallel
        let initialTemplates = [];
        let reminderTemplates = [];
        let auditorTemplates = [];
        let defaultTemplateId = 'initial_business';
        try {
            const [initialTpl, reminderTpl, auditorTpl, settings] = await Promise.all([
                API.listTemplates('initial'),
                API.listTemplates('reminder'),
                API.listTemplates('auditor_only'),
                API.getSettings(),
            ]);
            initialTemplates = initialTpl || [];
            reminderTemplates = reminderTpl || [];
            auditorTemplates = auditorTpl || [];
            defaultTemplateId = settings?.default_pdf_template || 'initial_business';
        } catch (e) {
            console.warn('Could not load templates for batch modal:', e);
        }

        const templateOptions = '<option value="">Select a template...</option>' + initialTemplates.map(t =>
            `<option value="${t.template_id}">${t.name}${t.is_default ? ' (Default)' : ''}</option>`
        ).join('') + '<option value="__manage__">⚙ Manage Templates...</option>';

        const reminderOptions = '<option value="">Select a template...</option>' + reminderTemplates.map(t =>
            `<option value="${t.template_id}">${t.name}</option>`
        ).join('') + '<option value="__manage__">⚙ Manage Templates...</option>';

        const disputeOptions = '<option value="">Select a template...</option>' + auditorTemplates.map(t =>
            `<option value="${t.template_id}">${t.name}</option>`
        ).join('') + '<option value="__manage__">⚙ Manage Templates...</option>';

        Modal.open({
            title: 'Create New Batch',
            size: 'xl',
            body: `
                <form id="new-batch-form">
                    <div class="wizard-header">
                        <div class="wizard-step active" id="wiz-step-1">
                            <div class="wizard-step-icon">1</div>
                            <span>Primary Info</span>
                        </div>
                        <div class="wizard-connector"></div>
                        <div class="wizard-step" id="wiz-step-2">
                            <div class="wizard-step-icon">2</div>
                            <span>Document Setup</span>
                        </div>
                        <div class="wizard-connector"></div>
                        <div class="wizard-step" id="wiz-step-3">
                            <div class="wizard-step-icon">3</div>
                            <span>Workflows</span>
                        </div>
                    </div>

                    <div class="wizard-pane active" id="wiz-pane-1">
                        <div class="form-row">
                            <div class="form-group">
                                <label class="form-label">Batch Name / Client Name <span class="required">*</span></label>
                                <input type="text" class="form-input" id="batch-client" placeholder="e.g., Sample Pvt Ltd" required>
                            </div>
                            <div class="form-group">
                                <label class="form-label">Financial Year <span class="required">*</span></label>
                                <select class="form-select custom-enhanced" id="batch-fy">
                                    ${this._buildFYOptions()}
                                </select>
                            </div>
                        </div>
                        <div class="form-row">
                            <div class="form-group">
                                <label class="form-label">Confirmation Date <span class="required">*</span></label>
                                <input type="date" class="form-input" id="batch-date" value="${new Date().toISOString().slice(0, 10)}">
                            </div>
                            <div class="form-group">
                                <label class="form-label">Confirmation Type</label>
                                <select class="form-select custom-enhanced" id="batch-type">
                                    <option value="debtors">Debtors</option>
                                    <option value="creditors">Creditors</option>
                                    <option value="banks">Banks</option>
                                </select>
                            </div>
                        </div>
                    </div>

                    <div class="wizard-pane" id="wiz-pane-2" style="display:none;">
                        <div class="form-row">
                            <div class="form-group">
                                <label class="form-label">Confirmation Template</label>
                                <select class="form-select custom-enhanced" id="batch-template">
                                    ${templateOptions || '<option value="">No templates found</option>'}
                                </select>
                                <div id="template-warning" class="form-warning" style="margin-top:8px;padding:12px;background:var(--color-warning-50);border:1px solid var(--color-warning-200);border-radius:var(--radius-md);display:none;gap:8px;align-items:flex-start;">
                                    <i data-lucide="alert-triangle" style="width:16px;height:16px;color:var(--color-warning-600);flex-shrink:0;margin-top:1px;"></i>
                                    <div style="font-size:12px;color:var(--color-warning-700);">
                                        <strong>Important:</strong> The selected template content will be <strong>frozen permanently</strong> for this batch. 
                                        Future changes to this template will not affect emails sent from this batch.
                                    </div>
                                </div>
                            </div>
                            <div class="form-group">
                                <label class="form-label">Reminder Template</label>
                                <select class="form-select custom-enhanced" id="batch-reminder-template">
                                    ${reminderOptions || '<option value="reminder_first">Polite reminder</option>'}
                                </select>
                                <span class="form-hint">Dynamic template - updates when template is modified.</span>
                            </div>
                        </div>
                        <div class="form-group" style="margin-top:12px;">
                            <label class="form-label" style="display:flex;align-items:center;gap:8px;">
                                <span>Authorization Letter <span class="badge" style="font-size:9px; background:var(--color-neutral-100); color:var(--color-neutral-600);">Optional</span></span>
                            </label>
                            <div class="file-upload-dropzone" id="auth-letter-dropzone" onclick="document.getElementById('batch-auth-letter').click()">
                                <i data-lucide="upload-cloud" style="width:24px;height:24px;color:var(--color-primary-500);margin-bottom:8px;"></i>
                                <div style="font-size:13px;font-weight:600;color:var(--color-neutral-800);" id="auth-letter-display-name">Click to browse or drag PDF here</div>
                                <div style="font-size:11px;color:var(--color-neutral-500);margin-top:4px;">Attach client's authorization letter to outgoing emails</div>
                                <input type="file" id="batch-auth-letter" accept=".pdf" style="display:none;">
                            </div>
                        </div>
                    </div>

                    <div class="wizard-pane" id="wiz-pane-3" style="display:none;">
                        <div class="form-group">
                            <label class="form-label" style="display:flex;align-items:center;gap:8px;cursor:pointer;">
                                <input type="checkbox" id="batch-cc-management" style="width:16px;height:16px;accent-color:var(--color-primary-600);cursor:pointer;">
                                <span>Add CC Recipients on All Emails?</span>
                            </label>
                            <span class="form-hint">Every outgoing email from this batch will include these addresses in CC.</span>
                        </div>

                        <div id="mgmt-cc-section" style="display:none; margin-top:8px;">
                            <div class="form-group">
                                <label class="form-label">CC Email Address(es)</label>
                                <input type="text" class="form-input" id="batch-mgmt-cc-emails" placeholder="e.g., manager@company.com, accounts@company.com">
                                <span class="form-hint">Comma-separated email addresses. All will be CC'd on every email sent from this batch.</span>
                            </div>
                        </div>

                        <div class="form-group" style="margin-top:20px;">
                            <label class="form-label">Dispute Handling Mode</label>
                            <div id="reco-mode-selector" style="display:flex; flex-direction:column; gap:8px; margin-top:6px;">
                                <label style="display:flex; align-items:flex-start; gap:10px; padding:12px; border:1px solid var(--color-neutral-200); border-radius:var(--radius-md); cursor:pointer; transition:all 0.15s;" class="reco-mode-option" data-mode="mail_to_management">
                                    <input type="radio" name="reco_mode" value="mail_to_management" style="width:16px; height:16px; accent-color:var(--color-primary-600); margin-top:2px; cursor:pointer;">
                                    <div>
                                        <div style="font-weight:600; font-size:13px; color:var(--color-neutral-800);">Forward to Management <span class="badge badge-info" style="font-size:9px; vertical-align:middle;">Auditor</span></div>
                                        <div style="font-size:12px; color:var(--color-neutral-500); margin-top:2px;">Disputed parties will be emailed to management for reconciliation.</div>
                                    </div>
                                </label>
                                <label style="display:flex; align-items:flex-start; gap:10px; padding:12px; border:1px solid var(--color-neutral-200); border-radius:var(--radius-md); cursor:pointer; transition:all 0.15s;" class="reco-mode-option" data-mode="self_reconcile">
                                    <input type="radio" name="reco_mode" value="self_reconcile" style="width:16px; height:16px; accent-color:var(--color-primary-600); margin-top:2px; cursor:pointer;">
                                    <div>
                                        <div style="font-weight:600; font-size:13px; color:var(--color-neutral-800);">Handle Reconciliation Ourselves <span class="badge" style="font-size:9px; vertical-align:middle; background:var(--color-neutral-100); color:var(--color-neutral-600);">Management</span></div>
                                        <div style="font-size:12px; color:var(--color-neutral-500); margin-top:2px;">You can transfer dispute details to a team member if needed.</div>
                                    </div>
                                </label>
                            </div>
                        </div>

                        <div id="auditor-options" style="display:none; margin-top:12px; padding:16px; background:var(--color-neutral-50); border:1px solid var(--color-neutral-200); border-radius:var(--radius-md);">
                            <div class="form-group" style="margin-bottom:12px;">
                                <label class="form-label">Management Email <span class="badge badge-info" style="font-size:10px;">for forwarding</span></label>
                                <input type="email" class="form-input" id="batch-mgmt-email" placeholder="e.g., accounts.head@client.com">
                                <span class="form-hint">Disputed accounts will be forwarded to this address for reconciliation.</span>
                            </div>
                            <div class="form-group">
                                <label class="form-label">Dispute Template</label>
                                <select class="form-select custom-enhanced" id="batch-dispute-template">
                                    ${disputeOptions || '<option value="">No dispute templates found</option>'}
                                </select>
                                <span class="form-hint">Template used when forwarding disputed parties to management.</span>
                            </div>
                        </div>

                        <div class="form-group" style="margin-top:20px;">
                            <label class="form-label">Notes <span class="badge" style="font-size:9px; background:var(--color-neutral-100); color:var(--color-neutral-600);">Optional</span></label>
                            <textarea class="form-textarea" id="batch-notes" rows="2" placeholder="Internal tracking notes..."></textarea>
                        </div>
                    </div>
                </form>
            `,
            footer: `
                <div id="wizard-footer" style="display:flex; width:100%; align-items:center;">
                    <!-- Footer dynamic layout handled in setTimeout -->
                </div>
            `,
        });

        setTimeout(() => {
            let currentStep = 1;
            const totalSteps = 3;

            const updateWizard = () => {
                // Update panes
                for(let i=1; i<=totalSteps; i++) {
                    document.getElementById(`wiz-pane-${i}`).style.display = (i === currentStep) ? 'block' : 'none';
                    const nav = document.getElementById(`wiz-step-${i}`);
                    if (nav) {
                        nav.className = i === currentStep ? 'wizard-step active' : (i < currentStep ? 'wizard-step completed' : 'wizard-step');
                        const icon = nav.querySelector('.wizard-step-icon');
                        if (i < currentStep) {
                            icon.innerHTML = '<i data-lucide="check" style="width:14px;height:14px;"></i>';
                        } else {
                            icon.innerHTML = i;
                        }
                    }
                }

                // Update footer
                const footer = document.getElementById('wizard-footer');
                footer.innerHTML = `
                    ${currentStep > 1 
                        ? '<button class="btn btn-secondary" id="btn-wiz-back">Back</button>' 
                        : '<button class="btn btn-secondary" onclick="Modal.close()">Cancel</button>'}
                    <div style="flex:1"></div>
                    ${currentStep < totalSteps 
                        ? '<button class="btn btn-primary" id="btn-wiz-next">Next Step <i data-lucide="arrow-right" style="margin-left:6px;"></i></button>' 
                        : '<button class="btn btn-primary" id="btn-create-batch"><i data-lucide="check"></i> Create Batch</button>'}
                `;
                lucide.createIcons();

                // Bind new footer buttons
                document.getElementById('btn-wiz-back')?.addEventListener('click', () => { currentStep--; updateWizard(); });
                document.getElementById('btn-wiz-next')?.addEventListener('click', () => { 
                    if (currentStep === 1) {
                        const client = document.getElementById('batch-client').value.trim();
                        if (!client) { Toast.warning('Required', 'Batch Name / Client Name is required'); return; }
                    }
                    if (currentStep === 2) {
                        const template = document.getElementById('batch-template').value;
                        if (!template) { Toast.warning('Template Required', 'Please select a Confirmation Template before proceeding.'); return; }
                    }
                    currentStep++; updateWizard(); 
                });
                document.getElementById('btn-create-batch')?.addEventListener('click', () => this._createBatch());
            };

            // Initialize display
            updateWizard();
            document.getElementById('batch-client')?.focus();

            // Clean up any old dynamic dropdowns left in body
            document.querySelectorAll('.wizard-dynamic-dropdown').forEach(el => el.remove());

            // Initialize Custom Selects
            document.querySelectorAll('.custom-enhanced').forEach(selectElement => {
                selectElement.style.display = 'none';

                const wrapper = document.createElement('div');
                wrapper.className = 'custom-select-wrapper';
                
                const trigger = document.createElement('div');
                trigger.className = 'custom-select-trigger';
                
                const selectedText = document.createElement('span');
                const getSelectedText = () => {
                    const opt = selectElement.options[selectElement.selectedIndex];
                    return opt ? opt.text : 'Select an option...';
                };
                selectedText.innerText = getSelectedText();
                
                const chevron = document.createElement('i');
                chevron.setAttribute('data-lucide', 'chevron-down');
                chevron.style.width = '16px'; chevron.style.height = '16px';
                
                trigger.appendChild(selectedText);
                trigger.appendChild(chevron);
                wrapper.appendChild(trigger);
                
                const dropdown = document.createElement('div');
                dropdown.className = 'custom-select-dropdown wizard-dynamic-dropdown';
                // Move out of modal flow to prevent clipping/scrollbars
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
                            if (option.value === '__manage__') {
                                dropdown.style.display = 'none';
                                trigger.classList.remove('open');
                                Modal.close();
                                // Instruct the configuration page to open the PDF Templates tab
                                if (typeof ConfigurationPage !== 'undefined') {
                                    ConfigurationPage._activeTab = 'pdf';
                                    if (selectElement.id === 'batch-reminder-template') {
                                        ConfigurationPage._activeCategory = 'reminder';
                                    } else if (selectElement.id === 'batch-dispute-template') {
                                        ConfigurationPage._activeCategory = 'auditor_only';
                                    } else {
                                        ConfigurationPage._activeCategory = 'initial';
                                    }
                                }
                                App.navigate('/configuration');
                                return;
                            }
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
                
                selectElement.parentNode.insertBefore(wrapper, selectElement.nextSibling);
                
                trigger.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const isOpen = dropdown.style.display === 'block';
                    document.querySelectorAll('.custom-select-dropdown').forEach(el => {
                        el.style.display = 'none';
                        if(el._triggerEl) el._triggerEl.classList.remove('open');
                    });
                    if (!isOpen) {
                        const rect = trigger.getBoundingClientRect();
                        dropdown.style.top = `${rect.bottom + window.scrollY + 4}px`;
                        dropdown.style.left = `${rect.left + window.scrollX}px`;
                        dropdown.style.width = `${rect.width}px`;
                        
                        dropdown.style.display = 'block';
                        trigger.classList.add('open');
                        updateOptions();
                    }
                });
                
                selectElement.addEventListener('change', () => {
                    selectedText.innerText = getSelectedText();
                    updateOptions();
                });
            });
            
            document.addEventListener('click', () => {
                document.querySelectorAll('.custom-select-dropdown').forEach(el => {
                    el.style.display = 'none';
                    if(el._triggerEl) el._triggerEl.classList.remove('open');
                });
            });
            
            const modalContainer = document.querySelector('.modal-content') || document.querySelector('.modal-body');
            if (modalContainer) {
                modalContainer.addEventListener('scroll', () => {
                    document.querySelectorAll('.custom-select-dropdown').forEach(el => {
                        el.style.display = 'none';
                        if(el._triggerEl) el._triggerEl.classList.remove('open');
                    });
                }, { passive: true });
            }

            // Initialize Dropzone
            const authLetterInput = document.getElementById('batch-auth-letter');
            const authLetterDisplay = document.getElementById('auth-letter-display-name');
            const dropzone = document.getElementById('auth-letter-dropzone');
            
            authLetterInput?.addEventListener('change', (e) => {
                const file = e.target.files[0];
                if (file) {
                    authLetterDisplay.innerText = file.name;
                    authLetterDisplay.style.color = "var(--color-primary-600)";
                    dropzone.style.borderColor = "var(--color-primary-400)";
                    dropzone.style.background = "var(--color-primary-50)";
                } else {
                    authLetterDisplay.innerText = "Click to browse or drag PDF here";
                    authLetterDisplay.style.color = "var(--color-neutral-800)";
                    dropzone.style.borderColor = "var(--color-neutral-300)";
                    dropzone.style.background = "var(--color-neutral-50)";
                }
            });

            lucide.createIcons();

            // Template selection warning toggle
            const templateSelect = document.getElementById('batch-template');
            const templateWarning = document.getElementById('template-warning');
            templateSelect?.addEventListener('change', () => {
                if (templateSelect.value) {
                    templateWarning.style.display = 'flex';
                } else {
                    templateWarning.style.display = 'none';
                }
            });

            // CC checkbox toggle (general — independent of mode)
            const ccMgmtCb = document.getElementById('batch-cc-management');
            const ccSection = document.getElementById('mgmt-cc-section');
            ccMgmtCb?.addEventListener('change', () => {
                ccSection.style.display = ccMgmtCb.checked ? 'block' : 'none';
            });

            // Reconciliation mode radio toggle
            const recoRadios = document.querySelectorAll('input[name="reco_mode"]');
            const auditorOpts = document.getElementById('auditor-options');
            recoRadios.forEach(radio => {
                radio.addEventListener('change', () => {
                    const isAuditorMode = radio.value === 'mail_to_management';
                    auditorOpts.style.display = isAuditorMode ? 'block' : 'none';
                    // Style the selected option
                    document.querySelectorAll('.reco-mode-option').forEach(opt => {
                        const isSelected = opt.dataset.mode === radio.value;
                        opt.style.borderColor = isSelected ? 'var(--color-primary-400)' : 'var(--color-neutral-200)';
                        opt.style.background = isSelected ? 'var(--color-primary-50)' : 'transparent';
                    });
                });
            });

            lucide.createIcons();
        }, 100);
    },

    async _createBatch() {
        const client = document.getElementById('batch-client')?.value?.trim();
        const fy = document.getElementById('batch-fy')?.value;
        const date = document.getElementById('batch-date')?.value;
        const type = document.getElementById('batch-type')?.value;
        const templateId = document.getElementById('batch-template')?.value || '';
        const reminderTemplateId = document.getElementById('batch-reminder-template')?.value || '';
        const notes = document.getElementById('batch-notes')?.value?.trim();

        // Reconciliation mode & auditor fields
        const reconciliationMode = document.querySelector('input[name="reco_mode"]:checked')?.value || 'mail_to_management';
        const isAuditor = reconciliationMode === 'mail_to_management' ? 1 : 0;
        const ccManagement = document.getElementById('batch-cc-management')?.checked ? 1 : 0;
        const managementCcEmails = document.getElementById('batch-mgmt-cc-emails')?.value?.trim() || '';
        const disputeTemplateId = document.getElementById('batch-dispute-template')?.value || '';

        if (!client) {
            Toast.warning('Missing Field', 'Client name is required.');
            return;
        }
        if (!date) {
            Toast.warning('Missing Field', 'Confirmation date is required.');
            return;
        }

        // Validate CC emails if CC is enabled
        if (ccManagement && !managementCcEmails) {
            Toast.warning('Missing Field', 'Please enter at least one CC email address.');
            return;
        }

        const pendingConfig = await App.getConfigPendingStatus(true);
        if (pendingConfig?.total > 0) {
            const missing = pendingConfig.items.join(', ') || 'mandatory fields';
            Toast.error(
                'Complete Configuration',
                `Finish configuration for: ${missing}. Go to Settings → Configuration before creating batches.`
            );
            return;
        }

        // Show confirmation dialog about template freezing
        const templateSelect = document.getElementById('batch-template');
        const selectedTemplateName = templateSelect?.options[templateSelect.selectedIndex]?.text || 'Default Template';

        const confirmed = await new Promise(resolve => {
            Modal.open({
                title: 'Confirm Batch Creation',
                body: `
                    <div style="text-align:center;padding:20px 0;">
                        <div style="width:48px;height:48px;background:var(--color-warning-100);border-radius:50%;display:flex;align-items:center;justify-content:center;margin:0 auto 16px;">
                            <i data-lucide="alert-triangle" style="width:24px;height:24px;color:var(--color-warning-600);"></i>
                        </div>
                        <h3 style="margin:0 0 12px;color:var(--color-neutral-800);">Template Will Be Frozen</h3>
                        <p style="margin:0 0 16px;color:var(--color-neutral-600);line-height:1.5;">
                            The template "<strong>${selectedTemplateName}</strong>" will be permanently frozen for this batch.<br>
                            Future changes to this template will <strong>not affect</strong> emails sent from this batch.
                        </p>
                        <div style="padding:12px;background:var(--color-neutral-50);border:1px solid var(--color-neutral-200);border-radius:8px;font-size:13px;color:var(--color-neutral-700);">
                            <strong>Client:</strong> ${client}<br>
                            <strong>Template:</strong> ${selectedTemplateName}
                        </div>
                    </div>
                `,
                footer: `
                    <button class="btn btn-secondary" onclick="Modal.close(); window._batchCreateResolver(false);">
                        <i data-lucide="x"></i> Cancel
                    </button>
                    <button class="btn btn-primary" onclick="Modal.close(); window._batchCreateResolver(true);">
                        <i data-lucide="check"></i> Create Batch
                    </button>
                `,
            });

            window._batchCreateResolver = resolve;
            setTimeout(() => lucide.createIcons(), 100);
        });

        if (!confirmed) {
            return;
        }

        try {
            const batch = await API.createBatch({
                client_name: client,
                financial_year: fy,
                confirmation_date: date,
                confirmation_type: type,
                template_id: templateId,
                reminder_template_id: reminderTemplateId,
                management_email: document.getElementById('batch-mgmt-email')?.value?.trim(),
                notes: notes,
                is_auditor: isAuditor,
                cc_management: ccManagement,
                management_cc_emails: managementCcEmails,
                dispute_template_id: disputeTemplateId,
                reconciliation_mode: reconciliationMode,
            });

            const authFile = document.getElementById('batch-auth-letter')?.files[0];
            if (authFile) {
                const formData = new FormData();
                formData.append('file', authFile);
                await API.uploadAuthLetter(batch.batch_id, formData);
            }

            Modal.close();
            Toast.success('Batch Created', `Batch ${batch.batch_id} created successfully.`);
            App.navigate(`/batches/${batch.batch_id}`);
        } catch (err) {
            Toast.error('Error', err.message);
        }
    },

    _renderBatchesList(batches) {
        if (batches.length === 0) {
            const isSearching = document.getElementById('batch-search')?.value?.trim();
            if (isSearching) {
                return Components.emptyState('search', 'No Matches Found',
                    'Try a different search term or clear the filter.');
            }
            return Components.emptyState('layers', 'No Batches Yet',
                'Upload an Excel trial balance to create your first batch.');
        }
        return batches.map(b => Components.batchCard(b)).join('');
    },

    filterBatches(query) {
        const q = query.toLowerCase().trim();
        const filtered = this._allBatches.filter(b => {
            return !q ||
                (b.client_name || '').toLowerCase().includes(q) ||
                (b.batch_id || '').toLowerCase().includes(q) ||
                (b.financial_year || '').toLowerCase().includes(q) ||
                (b.confirmation_type || '').toLowerCase().includes(q) ||
                (b.notes || '').toLowerCase().includes(q);
        });

        const list = document.getElementById('batches-list');
        if (list) {
            list.innerHTML = this._renderBatchesList(filtered);
            lucide.createIcons();
        }

        const countLabel = document.getElementById('batch-count');
        if (countLabel) {
            countLabel.textContent = filtered.length;
        }
    },

    /** Render a single batch detail page */
    async renderDetail(batchId) {
        const content = document.getElementById('page-content');
        content.innerHTML = Components.loadingState();

        try {
            const batch = await API.getBatch(batchId);
            const parties = batch.parties || [];
            const hasParties = parties.length > 0;

            // ── Set _currentBatch IMMEDIATELY so _renderActionButtons reads the correct mode ──
            this._currentBatch = batch;
            this._currentBatchId = batchId;

            // Resolve template display name for the sub-header
            const _tplLabel = batch.template_name || batch.template_id || 'Default Template';
            const _remTplLabel = batch.reminder_template_name || batch.reminder_template_id || 'Reminder Template';

            const isFinalized = batch.status === 'finalized';
            const canSend = !isFinalized;
            const canEdit = !isFinalized;

            // Completion score
            const total = parties.length;
            const confirmed = parties.filter(p => p.status === 'confirmed').length;
            const disputed = parties.filter(p => p.status === 'disputed').length;
            const replied = parties.filter(p => p.status === 'replied').length;
            const resolved = confirmed + disputed;
            const pct = total > 0 ? Math.round((resolved / total) * 100) : 0;

            // Calculate detailed metrics
            const sentCount = parties.filter(p => !['not_sent', 'send_failed'].includes(p.status)).length;
            const replyPendingCount = parties.filter(p => ['sent', 'reminder_sent'].includes(p.status)).length;
            const totalRepliesReceived = parties.filter(p => p.reply_date).length;
            const notSentCount = parties.filter(p => ['not_sent', 'send_failed'].includes(p.status)).length;
            const sentOnlyCount = parties.filter(p => ['sent', 'reminder_sent'].includes(p.status)).length;

            // Balance-based metrics (in ₹)
            const _fmtINR = (v) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(v || 0);
            const totalBalance       = parties.reduce((s, p) => s + (p.balance_amount || 0), 0);
            const sentBalance        = parties.filter(p => !['not_sent', 'send_failed'].includes(p.status)).reduce((s, p) => s + (p.balance_amount || 0), 0);
            const replyPendingBalance = parties.filter(p => ['sent', 'reminder_sent'].includes(p.status)).reduce((s, p) => s + (p.balance_amount || 0), 0);
            const confirmedBalance   = parties.filter(p => p.status === 'confirmed').reduce((s, p) => s + (p.balance_amount || 0), 0);
            const disputedBalance    = parties.filter(p => p.status === 'disputed').reduce((s, p) => s + (p.balance_amount || 0), 0);
            const confirmedAmtPct   = totalBalance > 0 ? Math.round((confirmedBalance / totalBalance) * 100) : 0;
            const disputedAmtPct    = totalBalance > 0 ? Math.round((disputedBalance  / totalBalance) * 100) : 0;

            // Reconciliation sub-stats — historical totals, not filtered by current status
            const subStatsNotConfirmed = [];
            const recoMode = batch.reconciliation_mode || 'mail_to_management';
            if (recoMode === 'mail_to_management') {
                // In-flight: still disputed & pending
                const requested = parties.filter(p => p.status === 'disputed' && p.reconciliation_status === 'pending' && !p.reconciliation_response_at).length;
                const received  = parties.filter(p => p.status === 'disputed' && p.reconciliation_status === 'pending' && p.reconciliation_response_at).length;
                // Historical totals: include parties already moved to confirmed via reco
                const approved  = parties.filter(p => p.reconciliation_status === 'resolved' && p.reconciliation_approved === 1).length;
                const rejected  = parties.filter(p => p.reconciliation_status === 'resolved' && p.reconciliation_approved === 0).length;

                subStatsNotConfirmed.push({ label: 'Requested', value: requested, onclick: "BatchesPage.applyFilter('disputed_requested', this)" });
                subStatsNotConfirmed.push({ label: 'Received',  value: received,  highlight: received > 0, onclick: "BatchesPage.applyFilter('disputed_received', this)" });
                subStatsNotConfirmed.push({ label: 'Approved',  value: approved,  onclick: "BatchesPage.applyFilter('disputed_approved', this)" });
                subStatsNotConfirmed.push({ label: 'Rejected',  value: rejected,  onclick: "BatchesPage.applyFilter('disputed_rejected', this)" });
            } else {
                // self_reconcile — Not Resolved = still disputed & not resolved; Resolved = historical total
                const notResolved = parties.filter(p => p.status === 'disputed' && p.reconciliation_status !== 'resolved').length;
                const resolved    = parties.filter(p => p.reconciliation_status === 'resolved').length;

                subStatsNotConfirmed.push({ label: 'Not Resolved', value: notResolved, onclick: "BatchesPage.applyFilter('disputed', this)" });
                subStatsNotConfirmed.push({ label: 'Resolved',     value: resolved,    onclick: "BatchesPage.applyFilter('disputed_reco_approved', this)" });
            }

            content.innerHTML = `
                <div class="animate-fadeIn">

                    <!-- Client name + actions sub-header -->
                    <div class="page-subheader">
                        <div class="page-subheader-left">
                            <div class="page-subheader-title">
                                <button class="btn-icon" onclick="App.navigate('/batches')" title="Back to batches">
                                    <i data-lucide="arrow-left"></i>
                                </button>
                                ${batch.client_name}
                                ${Components.statusTag(batch.status)}
                                ${total > 0 ? `<span style="margin-left:8px;font-size:12px;font-weight:500;color:var(--color-neutral-500);">${resolved}/${total} resolved (${pct}%)</span>` : ''}
                            </div>

                            <!-- Premium Pill Metadata Row -->
                            <div class="batch-meta-pills">
                                <span class="meta-pill">
                                    <i data-lucide="hash"></i>
                                    ${batch.batch_id}
                                </span>
                                <span class="meta-pill">
                                    <i data-lucide="calendar"></i>
                                    FY ${batch.financial_year}
                                </span>
                                <span class="meta-pill">
                                    <i data-lucide="tag"></i>
                                    ${batch.confirmation_type.charAt(0).toUpperCase() + batch.confirmation_type.slice(1)}
                                </span>
                                <span class="meta-pill meta-pill--template" title="Initial confirmation template">
                                    <i data-lucide="layout-template"></i>
                                    ${_tplLabel}
                                </span>
                                <span class="meta-pill" title="Reminder template">
                                    <i data-lucide="bell"></i>
                                    ${_remTplLabel}
                                </span>
                                ${batch.is_auditor ? `
                                <span class="meta-pill meta-pill--info">
                                    <i data-lucide="shield-check"></i>
                                    Auditor Mode
                                </span>` : ''}
                                ${batch.auth_letter_path ? `
                                <span class="meta-pill meta-pill--success">
                                    <i data-lucide="paperclip"></i>
                                    Auth Letter
                                </span>` : ''}
                                ${batch.notes ? `
                                <span class="meta-pill meta-pill--note" title="${batch.notes}">
                                    <i data-lucide="sticky-note"></i>
                                    ${batch.notes.length > 40 ? batch.notes.slice(0, 40) + '…' : batch.notes}
                                </span>` : ''}
                            </div>
                        </div>
                        <div class="page-subheader-actions">
                        </div>
                    </div>


                    ${isFinalized ? `
                        <div style="padding:12px 16px;background:linear-gradient(135deg,#EFF6FF,#F0FDF4);border:1px solid #BFDBFE;border-radius:var(--radius-md);margin-bottom:16px;display:flex;align-items:center;gap:12px;">
                            <div style="width:36px;height:36px;background:#DBEAFE;border-radius:50%;display:flex;align-items:center;justify-content:center;flex-shrink:0;">
                                <i data-lucide="shield-check" style="width:18px;height:18px;color:#1D4ED8;"></i>
                            </div>
                            <div style="flex:1;font-size:13px;color:#1E293B;">
                                <strong style="color:#1D4ED8;">Batch Finalized — Audit Package Generated</strong>
                                <span style="margin-left:6px;font-size:11px;color:#64748B;">${batch.finalized_by ? `by ${batch.finalized_by}` : ''} ${batch.finalized_at ? '· ' + new Date(batch.finalized_at).toLocaleDateString() : ''}</span><br>
                                <span style="color:#64748B;font-size:12px;">Edits and email sending are locked. Re-open to resume activity.</span>
                            </div>
                            <button class="btn btn-success" style="flex-shrink:0;font-size:12px;padding:7px 14px;" onclick="API.downloadPackage('${batchId}')">
                                <i data-lucide="download"></i> Download Package
                            </button>
                        </div>
                    ` : ''}

                    <!-- Dashboard Command Center -->
                    <div class="batch-dashboard">
                        <!-- Outreach Control -->
                        <div class="dashboard-pillar">
                            <div class="pillar-header"><i data-lucide="send"></i> COMMUNICATION</div>

                            <div class="stat-tile">
                                <div class="stat-tile-icon stat-icon-total"><i data-lucide="users"></i></div>
                                <div class="stat-tile-body">
                                    <div class="stat-tile-label">Total Parties</div>
                                    <div class="stat-tile-value">${total}</div>
                                    ${totalBalance > 0 ? `<div class="stat-tile-meta">${_fmtINR(totalBalance)}</div>` : ''}
                                </div>
                            </div>

                             <div class="pillar-divider"></div>

                            <div class="stat-tile">
                                <div class="stat-tile-icon stat-icon-sent"><i data-lucide="mail"></i></div>
                                <div class="stat-tile-body">
                                    <div class="stat-tile-label">Mail Sent</div>
                                    <div class="stat-tile-value">${sentCount}</div>
                                    ${sentBalance > 0 ? `<div class="stat-tile-meta">${_fmtINR(sentBalance)}</div>` : ''}
                                </div>
                            </div>

                            <div class="pillar-divider"></div>

                            <div class="stat-tile">
                                <div class="stat-tile-icon stat-icon-pending"><i data-lucide="clock"></i></div>
                                <div class="stat-tile-body">
                                    <div class="stat-tile-label">Reply Pending</div>
                                    <div class="stat-tile-value">${replyPendingCount}</div>
                                    ${replyPendingBalance > 0 ? `<div class="stat-tile-meta">${_fmtINR(replyPendingBalance)}</div>` : ''}
                                </div>
                            </div>
                        </div>

                        <!-- Verification Desk Pillar -->
                        <div class="dashboard-pillar verification-pillar">
                            <div class="pillar-header"><i data-lucide="shield-check"></i> Verification Desk</div>
                            <div class="verification-layout">
                                <div class="verification-stats">
                                    <div class="stat-tile">
                                        <div class="stat-tile-icon stat-icon-replied"><i data-lucide="mail-check"></i></div>
                                        <div class="stat-tile-body">
                                            <div class="stat-tile-label">Replies Received</div>
                                            <div class="stat-tile-value">
                                                ${totalRepliesReceived}
                                                ${replied > 0 ? `<span class="stat-tile-badge">${replied} pending</span>` : ''}
                                            </div>
                                        </div>
                                    </div>

                                    <div class="pillar-divider"></div>

                                    <div class="stat-tile">
                                        <div class="stat-tile-icon stat-icon-confirmed"><i data-lucide="check-circle"></i></div>
                                        <div class="stat-tile-body">
                                            <div class="stat-tile-label">Confirmed</div>
                                            <div class="stat-tile-value">${confirmed}</div>
                                            ${confirmedBalance > 0 ? `<div class="stat-tile-meta">${_fmtINR(confirmedBalance)} <span class="stat-tile-pct stat-tile-pct--success">${confirmedAmtPct}%</span></div>` : ''}
                                        </div>
                                    </div>

                                    <div class="pillar-divider"></div>

                                    <div class="stat-tile">
                                        <div class="stat-tile-icon stat-icon-disputed"><i data-lucide="x-circle"></i></div>
                                        <div class="stat-tile-body">
                                            <div class="stat-tile-label">Not Confirmed</div>
                                            <div class="stat-tile-value" style="color:var(--color-danger-600)">${disputed}</div>
                                            ${disputedBalance > 0 ? `<div class="stat-tile-meta">${_fmtINR(disputedBalance)} <span class="stat-tile-pct stat-tile-pct--danger">${disputedAmtPct}%</span></div>` : ''}
                                        </div>
                                    </div>
                                </div>
                                <div class="verification-reco">
                                    <div class="reco-panel">
                                        <div class="reco-panel-header">Reconciliation Status</div>
                                        <div class="reco-grid-2x2">
                                            ${recoMode === 'mail_to_management' ? `
                                                <div class="reco-cell">
                                                    <div class="reco-cell-val">${parties.filter(p => p.status === 'disputed' && p.reconciliation_status === 'pending' && !p.reconciliation_response_at).length}</div>
                                                    <div class="reco-cell-lbl">Requested</div>
                                                </div>
                                                <div class="reco-cell ${parties.filter(p => p.status === 'disputed' && p.reconciliation_status === 'pending' && p.reconciliation_response_at).length > 0 ? 'urgent' : ''}">
                                                    <div class="reco-cell-val">${parties.filter(p => p.status === 'disputed' && p.reconciliation_status === 'pending' && p.reconciliation_response_at).length}</div>
                                                    <div class="reco-cell-lbl">Received</div>
                                                </div>
                                                <div class="reco-cell success">
                                                    <div class="reco-cell-val">${parties.filter(p => p.reconciliation_status === 'resolved' && p.reconciliation_approved === 1).length}</div>
                                                    <div class="reco-cell-lbl">Approved</div>
                                                </div>
                                                <div class="reco-cell danger">
                                                    <div class="reco-cell-val">${parties.filter(p => p.reconciliation_status === 'resolved' && p.reconciliation_approved === 0).length}</div>
                                                    <div class="reco-cell-lbl">Rejected</div>
                                                </div>
                                            ` : `
                                                <div class="reco-cell danger">
                                                    <div class="reco-cell-val">${parties.filter(p => p.status === 'disputed' && p.reconciliation_status !== 'resolved').length}</div>
                                                    <div class="reco-cell-lbl">Not Resolved</div>
                                                </div>
                                                <div class="reco-cell success" onclick="event.stopPropagation(); BatchesPage.applyFilter('disputed_reco_approved', this)">
                                                    <div class="reco-cell-val">${parties.filter(p => p.reconciliation_status === 'resolved').length}</div>
                                                    <div class="reco-cell-lbl">Resolved</div>
                                                </div>
                                            `}
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <!-- Action Pillar -->
                        <div class="dashboard-pillar action-pillar">
                            <div class="pillar-header"><i data-lucide="zap"></i> Quick Actions</div>
                            <div class="action-grid-complex">
                                ${canEdit && canSend && hasParties ? `
                                <button class="action-card action-send" onclick="BatchesPage.sendAllEmails('${batchId}')">
                                    <div class="action-icon-ring"><i data-lucide="send"></i></div>
                                    <div class="action-info">
                                        <strong>Dispatch Mails</strong>
                                        <span>Send to pending parties</span>
                                    </div>
                                </button>
                                ` : ''}

                                <div class="action-row">
                                    ${canEdit ? `
                                    <button class="action-card action-half action-add" onclick="BatchesPage.openAddPartyModal('${batchId}')">
                                        <i data-lucide="user-plus"></i>
                                        <span>Add Party</span>
                                    </button>
                                    ` : ''}
                                    ${canEdit && canSend && hasParties ? `
                                    <button class="action-card action-half action-reminder" onclick="BatchesPage.openReminderPanel('${batchId}')" title="Send Follow-ups">
                                        <i data-lucide="bell"></i>
                                        <span>Reminders</span>
                                    </button>
                                    ` : ''}
                                    ${isFinalized && hasParties ? `
                                    <button class="action-card action-half action-add" onclick="API.downloadPackage('${batchId}')" title="Download Audit Package">
                                        <i data-lucide="package"></i>
                                        <span>Download Package</span>
                                    </button>
                                    ` : ''}
                                </div>

                                <div class="action-row">
                                    ${isFinalized ? `
                                    <button class="action-card action-half action-settings" onclick="BatchesPage.reOpenBatch('${batchId}')" title="Re-open Batch">
                                        <i data-lucide="lock-open"></i>
                                        <span>Re-open</span>
                                    </button>
                                    ` : ''}
                                    ${canEdit && hasParties ? `
                                    <button class="action-card action-half action-finalize" onclick="BatchesPage.finalizeBatch('${batchId}')">
                                        <i data-lucide="lock"></i>
                                        <span>Finalize</span>
                                    </button>
                                    ` : ''}
                                    ${!isFinalized ? `
                                    <button class="action-card action-half action-settings" onclick="BatchesPage.openBatchSettings('${batchId}', false)">
                                        <i data-lucide="settings"></i>
                                        <span>Settings</span>
                                    </button>
                                    ` : ''}
                                </div>
                            </div>
                        </div>
                    </div>

                    <!-- Parties Table -->
                    <div class="table-container">
                        <div class="table-toolbar">
                            <div class="table-toolbar-left">
                                <div class="table-search">
                                    <i data-lucide="search" class="search-icon"></i>
                                    <input type="text" placeholder="Search parties..." id="party-search"
                                           oninput="BatchesPage.filterParties(this.value)">
                                </div>
                                <div class="table-filter" id="status-filters">
                                    <button class="filter-chip active" data-filter="all" onclick="BatchesPage.applyFilter('all', this)">All</button>
                                    ${notSentCount > 0 ? `<button class="filter-chip" data-filter="not_sent" onclick="BatchesPage.applyFilter('not_sent', this)">Not Sent <span class="chip-badge badge-default">${notSentCount}</span></button>` : ''}
                                    ${sentOnlyCount > 0 ? `<button class="filter-chip" data-filter="sent" onclick="BatchesPage.applyFilter('sent', this)">Sent <span class="chip-badge badge-info">${sentOnlyCount}</span></button>` : ''}
                                    ${replied > 0 ? `<button class="filter-chip" data-filter="replied" onclick="BatchesPage.applyFilter('replied', this)">Replied <span class="chip-badge badge-warning">${replied}</span></button>` : ''}
                                    ${confirmed > 0 ? `<button class="filter-chip" data-filter="confirmed" onclick="BatchesPage.applyFilter('confirmed', this)">Confirmed <span class="chip-badge badge-success">${confirmed}</span></button>` : ''}
                                    ${disputed > 0 ? `<button class="filter-chip" data-filter="disputed" onclick="BatchesPage.applyFilter('disputed', this)">Disputed <span class="chip-badge badge-danger">${disputed}</span></button>` : ''}
                                    ${(batch.reconciliation_pending_count || 0) > 0 ? `<button class="filter-chip" data-filter="reconciliation_pending" onclick="BatchesPage.applyFilter('reconciliation_pending', this)">Reco Pending <span class="chip-badge badge-info">${batch.reconciliation_pending_count}</span></button>` : ''}
                                </div>
                            </div>
                            ${canEdit ? `
                            <div id="bulk-actions" style="display:none;">
                                <button class="btn btn-sm btn-secondary" onclick="BatchesPage.bulkMarkStatus('confirmed')" style="font-size:12px;">
                                    <i data-lucide="check-circle" style="width:12px;height:12px"></i> Mark Confirmed
                                </button>
                                <button class="btn btn-sm btn-secondary" onclick="BatchesPage.bulkMarkStatus('disputed')" style="font-size:12px;">
                                    <i data-lucide="x-circle" style="width:12px;height:12px"></i> Mark Disputed
                                </button>
                            </div>` : ''}
                        </div>
                        <div class="data-table-wrapper">
                            <table class="data-table" id="parties-table">
                                <thead>
                                    <tr>
                                        <th class="cell-checkbox"><input type="checkbox" id="select-all"></th>
                                        <th>Party Name</th>
                                        <th>Email</th>
                                        <th class="cell-amount">Balance</th>
                                        <th>Status</th>
                                        <th>Sent</th>
                                        <th>Reminder</th>
                                        <th>Reply</th>
                                        <th>Actions</th>
                                    </tr>
                                </thead>
                                <tbody id="parties-tbody">
                                    ${this._renderPartiesRows(parties, isFinalized)}
                                </tbody>
                            </table>
                        </div>
                        <div class="table-pagination">
                            <span class="table-pagination-info">${parties.length} parties</span>
                        </div>
                    </div>
                </div>
            `;

            // Store parties for filtering
            this._currentParties = parties;
            this._currentBatchId = batchId;
            this._currentBatch = batch;
            this._isFinalized = isFinalized;

            // Select-all checkbox + bulk actions visibility
            const _updateBulkBar = () => {
                const checked = document.querySelectorAll('#parties-tbody input[type=checkbox]:checked').length;
                const bar = document.getElementById('bulk-actions');
                if (bar) bar.style.display = checked > 0 ? 'flex' : 'none';
            };

            document.getElementById('select-all')?.addEventListener('change', (e) => {
                document.querySelectorAll('#parties-tbody input[type=checkbox]')
                    .forEach(cb => cb.checked = e.target.checked);
                _updateBulkBar();
            });

            // Delegate checkbox changes for individual rows
            document.getElementById('parties-tbody')?.addEventListener('change', (e) => {
                if (e.target.type === 'checkbox') _updateBulkBar();
            });

            lucide.createIcons();
        } catch (err) {
            content.innerHTML = Components.emptyState('alert-circle', 'Error',
                `Failed to load batch: ${err.message}`);
            lucide.createIcons();
        }
    },

    _allBatches: [],
    _currentParties: [],
    _currentBatchId: null,
    _currentBatch: null,
    _currentFilter: 'all',
    _isFinalized: false,

    _renderPartiesRows(parties, isFinalized = false) {
        if (!parties.length) {
            return `<tr><td colspan="9" class="text-center text-muted" style="padding:32px">
                No parties found. Add parties or upload an Excel file.
            </td></tr>`;
        }

        return parties.map(p => {
            // CC badge shown alongside email address when a CC is configured
            const ccBadge = p.email_cc
                ? `<span class="badge badge-default" style="font-size:10px;margin-left:4px;vertical-align:middle;" title="CC: ${p.email_cc}">CC</span>`
                : '';
            const emailCell = p.email
                ? `${p.email}${ccBadge}`
                : `<span class="text-muted">No email</span>`;

            // Reminder timing badge
            let reminderCell = '<span class="text-muted" style="font-size:11px;">—</span>';
            if (['sent', 'reminder_sent'].includes(p.status)) {
                const refDate = p.last_reminder_date || p.sent_date;
                if (refDate) {
                    const days = Math.floor((Date.now() - new Date(refDate).getTime()) / 86400000);
                    const count = p.reminder_count || 0;
                    if (count > 0) {
                        reminderCell = `<span class="reminder-timing-badge reminder-timing-badge--reminded" title="${count} reminder(s) sent">
                            <i data-lucide="bell" style="width:10px;height:10px;"></i> ${count}× · ${days}d ago
                        </span>`;
                    } else {
                        reminderCell = `<span class="reminder-timing-badge" title="No reminder sent yet">
                            <i data-lucide="clock" style="width:10px;height:10px;"></i> ${days}d ago
                        </span>`;
                    }
                }
            }

            return `
            <tr data-party-id="${p.party_id}" data-status="${p.status}" onclick="BatchesPage.openPartyMasterCard('${p.party_id}')" style="cursor:pointer;" title="Click to view party details">
                <td class="cell-checkbox" onclick="event.stopPropagation()"><input type="checkbox" data-id="${p.party_id}" value="${p.party_id}"></td>
                <td class="cell-name">${p.party_name}</td>
                <td class="text-sm">${emailCell}</td>
                <td class="cell-amount">${Components.formatCurrency(p.balance_amount)}</td>
                <td>${Components.statusTag(p.status)}</td>
                <td class="text-xs text-muted">${Components.formatDate(p.sent_date)}</td>
                <td onclick="event.stopPropagation()">${reminderCell}</td>
                <td>${BatchesPage._renderReplyCell(p)}</td>
                <td class="cell-actions">
                    ${BatchesPage._renderActionButtons(p, isFinalized)}
                </td>
            </tr>`;
        }).join('');
    },

    filterParties(query) {
        const q = query.toLowerCase();
        const filtered = this._currentParties.filter(p => {
            const matchesSearch = !q ||
                p.party_name.toLowerCase().includes(q) ||
                (p.email || '').toLowerCase().includes(q);

            let matchesFilter = false;
            const filter = this._currentFilter;

            if (filter === 'all') {
                matchesFilter = true;
            } else if (filter === 'reconciliation_pending') {
                matchesFilter = p.reconciliation_status === 'pending';
            } else if (filter === 'disputed_reco_approved') {
                matchesFilter = p.status === 'disputed' && p.reconciliation_approved === 1;
            } else if (filter === 'disputed_reco_not_approved') {
                matchesFilter = p.status === 'disputed' && p.reconciliation_status === 'resolved' && p.reconciliation_approved === 0;
            } else if (filter === 'disputed_requested') {
                matchesFilter = p.status === 'disputed' && p.reconciliation_status === 'pending' && !p.reconciliation_response_at;
            } else if (filter === 'disputed_received') {
                matchesFilter = p.status === 'disputed' && p.reconciliation_status === 'pending' && p.reconciliation_response_at;
            } else if (filter === 'disputed_approved') {
                matchesFilter = p.status === 'disputed' && p.reconciliation_status === 'resolved' && p.reconciliation_approved === 1;
            } else if (filter === 'disputed_rejected') {
                matchesFilter = p.status === 'disputed' && p.reconciliation_status === 'resolved' && p.reconciliation_approved === 0;
            } else if (filter === 'disputed_transferred') {
                matchesFilter = p.status === 'disputed' && p.reconciliation_status === 'transferred';
            } else {
                matchesFilter = p.status === filter;
            }

            return matchesSearch && matchesFilter;
        });
        document.getElementById('parties-tbody').innerHTML = this._renderPartiesRows(filtered, this._isFinalized);
        lucide.createIcons();
    },

    applyFilter(filter, btn) {
        this._currentFilter = filter;
        // Remove active state from all chips and cards
        document.querySelectorAll('.filter-chip, .summary-card').forEach(c => c.classList.remove('active'));

        // Add active state to the triggered element
        if (btn) btn.classList.add('active');

        // Also highlight the corresponding chip if it exists
        const chip = document.querySelector(`.filter-chip[data-filter="${filter}"]`);
        if (chip) chip.classList.add('active');

        this.filterParties(document.getElementById('party-search')?.value || '');
    },

    async openAddPartyModal(batchId) {
        let customFields = [];
        try {
            const fields = await API.listMergeFields();
            customFields = fields.custom || [];
        } catch (e) {
            console.warn('Could not load merge fields for party modal:', e);
        }

        // Generate dynamic inputs for custom fields
        const customInputsHtml = customFields.map(f => `
            <div class="form-group">
                <label class="form-label">${f.label}</label>
                <input type="text" class="form-input custom-field-input" 
                       data-field="${f.field}" placeholder="${f.example || ''}">
            </div>
        `).join('');

        Modal.open({
            title: 'Quick Add Party',
            size: 'lg',
            body: `
                <form id="add-party-form">
                    <div class="form-group">
                        <label class="form-label">Legal Party Name</label>
                        <input type="text" class="form-input" id="party-name" placeholder="Full name as per ledger…" style="font-size:16px; height:48px; font-weight:600;">
                    </div>

                    <div style="display:grid; grid-template-columns: 1fr 1fr; gap:20px;">
                        <div class="form-group">
                            <label class="form-label">Primary Email</label>
                            <input type="email" class="form-input" id="party-email" placeholder="contact@example.com">
                        </div>
                        <div class="form-group">
                            <label class="form-label">Secondary / CC Email</label>
                            <input type="email" class="form-input" id="party-email-cc" placeholder="cc@example.com">
                        </div>

                        <div class="form-group">
                            <label class="form-label">Ledger Balance</label>
                            <input type="number" class="form-input" id="party-balance" placeholder="0.00" step="0.01">
                        </div>
                        <div class="form-group">
                            <label class="form-label">Balance Type</label>
                            <select class="form-select pmc-custom-enhanced" id="party-balance-type">
                                <option value="Dr">Debit (Dr)</option>
                                <option value="Cr">Credit (Cr)</option>
                            </select>
                        </div>
                        
                        <div class="form-group" style="grid-column: 1/-1;">
                            <label class="form-label">Business Address</label>
                            <input type="text" class="form-input" id="party-address" placeholder="e.g. Ahmedabad, Gujarat">
                        </div>
                    </div>

                    <div style="margin:24px 0 16px; height:1px; background:var(--color-neutral-100); position:relative;">
                        <span style="position:absolute; top:-10px; left:0; background:#fff; padding-right:12px; font-size:11px; font-weight:700; color:var(--color-neutral-400); text-transform:uppercase; letter-spacing:0.04em;">System Parameters</span>
                    </div>

                    <div style="display:grid; grid-template-columns: 1fr 1fr; gap:20px;">
                        <div class="form-group">
                            <label class="form-label">Confirmation Date Override</label>
                            <input type="date" class="form-input" id="party-date-override">
                            <span class="form-hint">Uses batch default if empty</span>
                        </div>
                    </div>

                    ${customInputsHtml ? `
                        <div style="margin:16px 0; height:1px; background:var(--color-neutral-100); position:relative;">
                            <span style="position:absolute; top:-10px; left:0; background:#fff; padding-right:12px; font-size:11px; font-weight:700; color:var(--color-neutral-400); text-transform:uppercase; letter-spacing:0.04em;">Extended Metadata</span>
                        </div>
                        <div style="display:grid; grid-template-columns: 1fr 1fr; gap:20px;">
                            ${customInputsHtml}
                        </div>
                    ` : ''}
                </form>
            `,
            footer: `
                <button class="pmc-action-btn pmc-btn-secondary" onclick="Modal.close()" style="border:none;">Cancel</button>
                <div style="display:flex; gap:8px;">
                     <button class="pmc-action-btn pmc-btn-info" id="btn-switch-to-upload" title="Import from Excel" style="background:var(--color-info-50); color:var(--color-info-700);">
                        <i data-lucide="upload"></i> Bulk Import
                    </button>
                    <button class="pmc-action-btn pmc-btn-primary" id="btn-add-party" style="padding:10px 32px; border-radius:12px;">
                        <i data-lucide="user-plus" style="width:16px;height:16px;"></i> Create Party
                    </button>
                </div>
            `,
        });

        setTimeout(() => {
            document.getElementById('btn-switch-to-upload')?.addEventListener('click', () => {
                this.openUploadModal(batchId);
            });

            document.getElementById('btn-add-party')?.addEventListener('click', async () => {
                const name = document.getElementById('party-name')?.value?.trim();
                if (!name) { Toast.warning('Required', 'Party name is required.'); return; }

                // Collect custom fields
                const custom_fields = {};
                document.querySelectorAll('.custom-field-input').forEach(input => {
                    const field = input.getAttribute('data-field');
                    if (input.value.trim()) {
                        custom_fields[field] = input.value.trim();
                    }
                });

                // Add built-in overrides to custom_fields
                const dateOverride = document.getElementById('party-date-override')?.value;
                if (dateOverride) {
                    custom_fields['confirmation_date'] = dateOverride;
                }

                try {
                    await API.createParty({
                        batch_id: batchId,
                        party_name: name,
                        email: document.getElementById('party-email')?.value?.trim(),
                        email_cc: document.getElementById('party-email-cc')?.value?.trim(),
                        balance_amount: parseFloat(document.getElementById('party-balance')?.value) || 0,
                        balance_type: document.getElementById('party-balance-type')?.value,
                        address: document.getElementById('party-address')?.value?.trim(),
                        notes: document.getElementById('party-notes')?.value?.trim(),
                        custom_fields: custom_fields
                    });
                    Modal.close();
                    Toast.success('Party Added', `${name} added successfully.`);
                    this.renderDetail(batchId);
                } catch (err) {
                    Toast.error('Error', err.message);
                }
            });
            lucide.createIcons();
            Components.enhanceSelects('.pmc-custom-enhanced');
            document.getElementById('party-name')?.focus();
        }, 100);
    },

    async editParty(partyId) {
        try {
            const party = await API.getParty(partyId);
            let customFields = [];
            try {
                const fields = await API.listMergeFields();
                customFields = fields.custom || [];
            } catch (e) { /* non-critical */ }

            const cf = party.custom_fields || {};
            const customInputsHtml = customFields.map(f => `
                <div class="form-group">
                    <label class="form-label">${f.label}</label>
                    <input type="text" class="form-input custom-field-input"
                           data-field="${f.field}" value="${cf[f.field] || ''}" placeholder="${f.example || ''}">
                </div>
            `).join('');

            const alreadySent = !['not_sent', 'send_failed'].includes(party.status);
            const warningBanner = alreadySent ? `
                <div style="padding:16px;background:var(--color-warning-50);border:1px solid var(--color-warning-100);border-radius:16px;font-size:13px;color:var(--color-warning-700);display:flex;gap:12px;margin-bottom:24px;line-height:1.5;">
                    <i data-lucide="alert-circle" style="width:20px;height:20px;flex-shrink:0;margin-top:2px;"></i>
                    <span>This party has been initiated. Direct edits to <strong>Name</strong> or <strong>Balance</strong> will not be reflected in previously sent PDFs. Please regenerate documents if these are critical.</span>
                </div>` : '';

            Modal.open({
                title: `Full Profile — ${party.party_name}`,
                size: 'lg',
                body: `
                    <form id="edit-party-form">
                        ${warningBanner}
                        
                        <div class="form-group">
                            <label class="form-label">Legal Party Name</label>
                            <input type="text" class="form-input" id="ep-name" value="${party.party_name || ''}" style="font-size:16px; height:48px; font-weight:600;">
                        </div>

                        <div style="display:grid; grid-template-columns: 1fr 1fr; gap:20px;">
                            <div class="form-group">
                                <label class="form-label">Primary Email</label>
                                <input type="email" class="form-input" id="ep-email" value="${party.email || ''}" placeholder="email@example.com">
                            </div>
                            <div class="form-group">
                                <label class="form-label">Secondary / CC Email</label>
                                <input type="email" class="form-input" id="ep-email-cc" value="${party.email_cc || ''}" placeholder="comma separated emails…">
                            </div>

                            <div class="form-group">
                                <label class="form-label">Ledger Balance</label>
                                <input type="number" class="form-input" id="ep-balance" value="${party.balance_amount || 0}" step="0.01">
                            </div>
                            <div class="form-group">
                                <label class="form-label">Balance Type</label>
                                <select class="form-select pmc-custom-enhanced" id="ep-balance-type">
                                    <option value="Dr" ${party.balance_type === 'Dr' ? 'selected' : ''}>Debit (Dr)</option>
                                    <option value="Cr" ${party.balance_type === 'Cr' ? 'selected' : ''}>Credit (Cr)</option>
                                </select>
                            </div>
                        </div>

                        <div class="form-group">
                            <label class="form-label">Business Address</label>
                            <textarea class="form-input" id="ep-address" rows="2" style="height:auto; padding-top:10px;">${party.address || ''}</textarea>
                        </div>



                        ${customInputsHtml ? `
                            <div style="margin:32px 0 16px; height:1px; background:var(--color-neutral-100); position:relative;">
                                <span style="position:absolute; top:-10px; left:0; background:#fff; padding-right:12px; font-size:11px; font-weight:700; color:var(--color-neutral-400); text-transform:uppercase; letter-spacing:0.04em;">Extended Metadata</span>
                            </div>
                            <div style="display:grid; grid-template-columns: 1fr 1fr; gap:20px;">
                                ${customInputsHtml}
                            </div>
                        ` : ''}
                    </form>
                `,
                footer: `
                    <button class="pmc-action-btn pmc-btn-secondary" onclick="Modal.close()" style="border:none;">Discard</button>
                    <button class="pmc-action-btn pmc-btn-primary" id="btn-save-party" style="padding:10px 32px; border-radius:12px;">
                        <i data-lucide="check" style="width:16px;height:16px;"></i> Commit Changes
                    </button>
                `,
            });

            setTimeout(() => {
                document.getElementById('btn-save-party')?.addEventListener('click', async () => {
                    const name = document.getElementById('ep-name')?.value?.trim();
                    if (!name) { Toast.warning('Required', 'Party name is required.'); return; }

                    const custom_fields = {};
                    document.querySelectorAll('.custom-field-input').forEach(input => {
                        const field = input.getAttribute('data-field');
                        if (input.value.trim()) custom_fields[field] = input.value.trim();
                    });

                    const btn = document.getElementById('btn-save-party');
                    btn.disabled = true;
                    btn.innerHTML = '<i data-lucide="loader" class="spin"></i> Saving...';
                    lucide.createIcons({ nodes: [btn] });

                    try {
                        await API.updateParty(partyId, {
                            party_name: name,
                            email: document.getElementById('ep-email')?.value?.trim(),
                            email_cc: document.getElementById('ep-email-cc')?.value?.trim(),
                            balance_amount: parseFloat(document.getElementById('ep-balance')?.value) || 0,
                            balance_type: document.getElementById('ep-balance-type')?.value,
                            address: document.getElementById('ep-address')?.value?.trim(),
                            notes: document.getElementById('ep-notes')?.value?.trim(),
                            custom_fields: custom_fields,
                        });
                        Modal.close();
                        Toast.success('Updated', `${name} updated successfully.`);
                        if (this._currentBatchId) this.renderDetail(this._currentBatchId);
                    } catch (err) {
                        Toast.error('Error', err.message);
                        btn.disabled = false;
                        btn.innerHTML = '<i data-lucide="save"></i> Save Changes';
                        lucide.createIcons({ nodes: [btn] });
                    }
                });
                lucide.createIcons();
                Components.enhanceSelects('.pmc-custom-enhanced');
                document.getElementById('ep-name')?.focus();
            }, 100);
        } catch (err) {
            Toast.error('Error', err.message);
        }
    },

    // ── Delete Batch ──────────────────────────────────
    deleteBatch(batchId) {
        Modal.dangerousConfirm({
            title: 'Delete Entire Batch',
            message: `This will permanently delete the batch and all its parties. This data cannot be recovered.`,
            keyword: 'DELETE',
            onConfirm: async () => {
                try {
                    await API.deleteBatch(batchId);
                    Toast.success('Deleted', 'Batch has been removed.');
                    // If we're on the batch detail page, navigate to list
                    if (window.location.hash.includes(`/batches/${batchId}`)) {
                        App.navigate('/batches');
                    } else {
                        // Otherwise refresh the list view
                        this.render();
                    }
                } catch (err) {
                    Toast.error('Error', err.message);
                }
            },
        });
    },

    // ── Dropdown Toggle ───────────────────────────────
    toggleDropdown(btn, useAbsolute = false) {
        const dropdown = btn.nextElementSibling;
        if (!dropdown) return;

        const isOpen = dropdown.style.display === 'block';

        // Close any and all open dropdowns first to avoid multiple overlays
        document.querySelectorAll('.action-dropdown').forEach(d => {
            d.style.display = 'none';
            const parentCard = d.closest('.batch-card') || d.closest('tr');
            if (parentCard) {
                parentCard.style.zIndex = '';
            }
        });

        if (!isOpen) {
            // Find parent to elevate its zIndex
            const parentContainer = btn.closest('.batch-card') || btn.closest('tr');
            if (parentContainer) {
                if (window.getComputedStyle(parentContainer).position === 'static') {
                    parentContainer.style.position = 'relative';
                }
                parentContainer.style.zIndex = '50';
            }

            // First, briefly show it invisibly to measure its actual width and height
            dropdown.style.display = 'block';
            dropdown.style.visibility = 'hidden';
            dropdown.style.opacity = '0';
            
            if (useAbsolute) {
                dropdown.style.position = 'absolute';
                dropdown.style.right = '0';
                dropdown.style.top = '100%';
                dropdown.style.left = 'auto';
                dropdown.style.bottom = 'auto';
                dropdown.style.zIndex = '1000';
                dropdown.style.visibility = 'visible';
                dropdown.style.opacity = '1';
                dropdown.style.transformOrigin = 'top right';
                lucide.createIcons({ nodes: [dropdown] });
            } else {
                dropdown.style.position = 'fixed';
                dropdown.style.zIndex = '1000';
                dropdown.style.right = 'auto'; // Clear CSS defaults
                dropdown.style.bottom = 'auto';

                const btnRect = btn.getBoundingClientRect();
            const dropWidth = dropdown.offsetWidth;
            const dropHeight = dropdown.offsetHeight;

            dropdown.style.visibility = 'visible';
            dropdown.style.opacity = '1';

            // Calculate base top/left (aligned to right of button with small offset)
            // Offset a bit further from the button (6px)
            let top = btnRect.bottom + 6;
            let left = btnRect.right - dropWidth;

            // Viewport edge detection & protection
            // Horizontal padding (12px from edge)
            const viewportWidth = document.documentElement.clientWidth;
            const viewportHeight = document.documentElement.clientHeight;

            if (left < 12) left = 12;
            if (left + dropWidth > viewportWidth - 12) {
                left = viewportWidth - dropWidth - 12;
            }

            // Vertical Flip logic: Check if enough space below
            if (top + dropHeight > viewportHeight - 12) {
                // Flip up: place it above the button (6px offset)
                top = btnRect.top - dropHeight - 6;
                dropdown.style.transformOrigin = 'bottom right';
            } else {
                dropdown.style.transformOrigin = 'top right';
            }

            dropdown.style.top = top + 'px';
            dropdown.style.left = left + 'px';

            lucide.createIcons({ nodes: [dropdown] });
        } // Close else block

            // Close logic: outside click or scroll
            const close = (e) => {
                if (!dropdown.contains(e.target) && e.target !== btn) {
                    dropdown.style.display = 'none';
                    if (typeof parentContainer !== 'undefined' && parentContainer) {
                        parentContainer.style.zIndex = '';
                    }
                    document.removeEventListener('mousedown', close);
                    window.removeEventListener('scroll', close, true);
                    window.removeEventListener('resize', close);
                }
            };

            // Use mousedown for faster response than click
            setTimeout(() => {
                document.addEventListener('mousedown', close);
                window.addEventListener('scroll', close, true);
                window.addEventListener('resize', close);
            }, 10);
        }
    },

    // ── Confirm Party (New Direct Action) ──────────────
    async confirmParty(partyId, partyName) {
        Modal.open({
            title: 'Confirm Balance',
            body: `
                <div class="confirm-icon icon-success"><i data-lucide="check-circle"></i></div>
                <p class="confirm-message">Confirm balance for <strong>${partyName}</strong>?</p>
                <div class="form-group" style="margin-top:16px;">
                    <label class="form-label">Remarks <span class="text-muted text-xs">(optional)</span></label>
                    <textarea class="form-textarea" id="confirm-remarks" rows="2" placeholder="e.g., Balance confirmed as correct"></textarea>
                </div>
            `,
            footer: `
                <button class="btn btn-secondary" onclick="Modal.close()">Cancel</button>
                <button class="btn btn-success" id="btn-confirm-balance">
                    <i data-lucide="check-circle"></i> Confirm Balance
                </button>
            `,
        });

        setTimeout(() => {
            document.getElementById('btn-confirm-balance')?.addEventListener('click', async () => {
                const remarks = document.getElementById('confirm-remarks')?.value?.trim();
                try {
                    await API.post(`/parties/${partyId}/confirm`, { remarks });
                    Modal.close();
                    Toast.success('Balance Confirmed', `${partyName} balance confirmed.`);
                    if (this._currentBatchId) this.renderDetail(this._currentBatchId);
                } catch (err) {
                    Toast.error('Error', err.message);
                }
            });
            lucide.createIcons();
        }, 100);
    },

    // ── Dispute Party (New Direct Action) ───────────────
    async disputeParty(partyId, partyName) {
        Modal.open({
            title: 'Mark as Not Confirmed',
            body: `
                <div class="confirm-icon icon-danger"><i data-lucide="alert-triangle"></i></div>
                <p class="confirm-message">Mark balance as disputed for <strong>${partyName}</strong>?</p>
                <div class="form-group" style="margin-top:16px;">
                    <label class="form-label">Disputed Balance <span class="text-muted text-xs">(optional)</span></label>
                    <input type="number" class="form-input" id="disputed-balance" placeholder="Enter disputed amount" step="0.01">
                </div>
                <div class="form-group">
                    <label class="form-label">Remarks <span class="text-muted text-xs">(optional)</span></label>
                    <textarea class="form-textarea" id="dispute-remarks" rows="2" placeholder="e.g., Balance differs from our records"></textarea>
                </div>
            `,
            footer: `
                <button class="btn btn-secondary" onclick="Modal.close()">Cancel</button>
                <button class="btn btn-danger" id="btn-dispute-balance">
                    <i data-lucide="alert-triangle"></i> Mark as Disputed
                </button>
            `,
        });

        setTimeout(() => {
            document.getElementById('btn-dispute-balance')?.addEventListener('click', async () => {
                const remarks = document.getElementById('dispute-remarks')?.value?.trim();
                const disputedBalance = document.getElementById('disputed-balance')?.value;
                try {
                    const data = { remarks };
                    if (disputedBalance) data.disputed_balance = parseFloat(disputedBalance);
                    await API.post(`/parties/${partyId}/dispute`, data);
                    Modal.close();
                    Toast.success('Balance Disputed', `${partyName} balance marked as disputed.`);
                    if (this._currentBatchId) this.renderDetail(this._currentBatchId);
                } catch (err) {
                    Toast.error('Error', err.message);
                }
            });
            lucide.createIcons();
        }, 100);
    },

    // ── Mark Party Status (Manual Override) ────────────
    async markPartyStatus(partyId, newStatus, partyName) {
        // Close any open dropdown
        document.querySelectorAll('.action-dropdown').forEach(d => d.style.display = 'none');

        const label = newStatus === 'confirmed' ? 'Confirmed' : 'Disputed';
        const icon = newStatus === 'confirmed' ? 'check-circle' : 'x-circle';
        const iconType = newStatus === 'confirmed' ? 'success' : 'danger';

        Modal.open({
            title: `Mark as ${label}`,
            body: `
                <div class="confirm-icon icon-${iconType}"><i data-lucide="${icon}"></i></div>
                <p class="confirm-message">Mark <strong>${partyName}</strong> as <strong>${label}</strong>?</p>
                <div class="form-group" style="margin-top:16px;">
                    <label class="form-label">Notes <span class="text-muted text-xs">(optional)</span></label>
                    <textarea class="form-textarea" id="status-notes" rows="2" placeholder="e.g., Confirmed via phone call on ${new Date().toLocaleDateString('en-IN')}"></textarea>
                </div>
            `,
            footer: `
                <button class="btn btn-secondary" onclick="Modal.close()">Cancel</button>
                <button class="btn btn-${iconType}" id="btn-confirm-status">
                    <i data-lucide="${icon}"></i> Mark as ${label}
                </button>
            `,
        });

        setTimeout(() => {
            document.getElementById('btn-confirm-status')?.addEventListener('click', async () => {
                const notes = document.getElementById('status-notes')?.value?.trim();
                try {
                    const updateData = { status: newStatus };
                    if (notes) updateData.notes = notes;
                    await API.updateParty(partyId, updateData);
                    Modal.close();
                    Toast.success('Status Updated', `${partyName} marked as ${label}.`);
                    if (this._currentBatchId) this.renderDetail(this._currentBatchId);
                } catch (err) {
                    Toast.error('Error', err.message);
                }
            });
            lucide.createIcons();
        }, 100);
    },

    // ── Resend Email to Single Party ──────────────────
    async resendToParty(partyId, partyName) {
        document.querySelectorAll('.action-dropdown').forEach(d => d.style.display = 'none');
        Modal.confirm({
            title: 'Resend Email',
            message: `Resend the confirmation email to <strong>${partyName}</strong>? This will reset their status to "Sent".`,
            icon: 'refresh-cw',
            iconType: 'warning',
            confirmText: 'Resend',
            confirmClass: 'btn-primary',
            onConfirm: async () => {
                try {
                    // Reset status first so it gets picked up
                    await API.updateParty(partyId, { status: 'not_sent' });
                    await API.sendEmails(this._currentBatchId, { party_ids: [partyId] });
                    Toast.success('Resent', `Email resent to ${partyName}.`);
                    if (this._currentBatchId) this.renderDetail(this._currentBatchId);
                } catch (err) {
                    Toast.error('Error', err.message);
                }
            },
        });
    },

    async deleteParty(partyId) {
        document.querySelectorAll('.action-dropdown').forEach(d => d.style.display = 'none');
        Modal.confirm({
            title: 'Delete Party',
            message: 'Are you sure you want to delete this party? This action cannot be undone.',
            icon: 'trash-2',
            iconType: 'danger',
            confirmText: 'Delete',
            confirmClass: 'btn-danger',
            onConfirm: async () => {
                try {
                    await API.deleteParty(partyId);
                    Toast.success('Deleted', 'Party deleted successfully.');
                    if (this._currentBatchId) this.renderDetail(this._currentBatchId);
                } catch (err) {
                    Toast.error('Error', err.message);
                }
            },
        });
    },

    // ── Batch Settings ─────────────────────────────────
    async openBatchSettings(batchId, isFinalized = false) {
        // Load the current batch data + templates list in parallel
        let batch = {};
        let initialOptions = '';
        let reminderOptions = '';
        let disputeOptions = '';
        try {
            const [b, initialTpl, reminderTpl, auditorTpl, settings] = await Promise.all([
                API.getBatch(batchId),
                API.listTemplates('initial'),
                API.listTemplates('reminder'),
                API.listTemplates('auditor_only'),
                API.getSettings(),
            ]);
            batch = b;
            const primaryId = batch.template_id || settings?.default_pdf_template || 'initial_business';
            initialOptions = (initialTpl || []).map(t =>
                `<option value="${t.template_id}" ${t.template_id === primaryId ? 'selected' : ''}>${t.name}</option>`
            ).join('');

            const currentReminderId = batch.reminder_template_id || 'reminder_first';
            reminderOptions = (reminderTpl || []).map(t =>
                `<option value="${t.template_id}" ${t.template_id === currentReminderId ? 'selected' : ''}>${t.name}</option>`
            ).join('');

            const currentDisputeId = batch.dispute_template_id || '';
            disputeOptions = (auditorTpl || []).map(t =>
                `<option value="${t.template_id}" ${t.template_id === currentDisputeId ? 'selected' : ''}>${t.name}</option>`
            ).join('');

        } catch (e) {
            Toast.error('Error', 'Could not load batch details.');
            return;
        }

        Modal.open({
            title: 'Batch Settings',
            size: 'lg',
            body: `
                <div class="flex flex-col gap-3">
                    <!-- Basic Details section -->
                    <div class="settings-section-label">Basic Details</div>
                    <div class="form-row">
                        <div class="form-group">
                            <label class="form-label">Batch Name / Client Name <span class="required">*</span></label>
                            <input type="text" class="form-input" id="bs-client" value="${batch.client_name || ''}" placeholder="e.g., Acme Corp Pvt Ltd" ${isFinalized ? 'disabled' : ''}>
                        </div>
                        <div class="form-group">
                            <label class="form-label">Financial Year</label>
                            <select class="form-select bs-custom-enhanced" id="bs-fy" ${isFinalized ? 'disabled' : ''}>
                                ${this._buildFYOptions(batch.financial_year)}
                            </select>
                        </div>
                    </div>
                    <div class="form-row">
                        <div class="form-group">
                            <label class="form-label">Confirmation Date</label>
                            <input type="date" class="form-input" id="bs-date" value="${batch.confirmation_date || ''}" ${isFinalized ? 'disabled' : ''}>
                        </div>
                        <div class="form-group">
                            <label class="form-label">Confirmation Type</label>
                            <select class="form-select bs-custom-enhanced" id="bs-type" ${isFinalized ? 'disabled' : ''}>
                                <option value="debtors" ${batch.confirmation_type === 'debtors' ? 'selected' : ''}>Debtors</option>
                                <option value="creditors" ${batch.confirmation_type === 'creditors' ? 'selected' : ''}>Creditors</option>
                                <option value="banks" ${batch.confirmation_type === 'banks' ? 'selected' : ''}>Banks</option>
                            </select>
                        </div>
                    </div>
                    <div class="form-group">
                        <label class="form-label">Notes</label>
                        <textarea class="form-textarea" id="bs-notes" rows="2" ${isFinalized ? 'disabled' : ''}>${batch.notes || ''}</textarea>
                    </div>

                    <!-- Email CC (General) -->
                    <div class="settings-section-label" style="margin-top:4px;">Email CC</div>
                    <div class="form-group">
                        <label class="form-label" style="display:flex;align-items:center;gap:8px;cursor:pointer;">
                            <input type="checkbox" id="bs-cc-management" ${batch.cc_management ? 'checked' : ''} ${isFinalized ? 'disabled' : ''} style="width:16px;height:16px;accent-color:var(--color-primary-600);cursor:pointer;">
                            <span>Add CC Recipients on All Emails?</span>
                            <span class="badge" style="font-size:9px; background:var(--color-neutral-100); color:var(--color-neutral-600);">Optional</span>
                        </label>
                        <span class="form-hint">Every outgoing email from this batch will include these addresses in CC.</span>
                    </div>

                    <div id="bs-mgmt-cc-section" style="display:${batch.cc_management ? 'block' : 'none'}; margin-top:8px;">
                        <div class="form-group">
                            <label class="form-label">CC Email Address(es)</label>
                            <input type="text" class="form-input" id="bs-mgmt-cc-emails" value="${batch.management_cc_emails || ''}" placeholder="e.g., manager@company.com, accounts@company.com" ${isFinalized ? 'disabled' : ''}>
                            <span class="form-hint">Comma-separated email addresses. All will be CC'd on every email sent from this batch.</span>
                        </div>
                    </div>

                    <!-- Dispute Handling Mode -->
                    <div class="settings-section-label" style="margin-top:4px;">Dispute Handling</div>
                    <div class="form-group">
                        <label class="form-label">How should disputed parties be handled?</label>
                        <div id="bs-reco-mode-selector" style="display:flex; flex-direction:column; gap:8px; margin-top:6px;">
                            <label style="display:flex; align-items:flex-start; gap:10px; padding:12px; border:1px solid ${(batch.reconciliation_mode || 'mail_to_management') === 'mail_to_management' ? 'var(--color-primary-400)' : 'var(--color-neutral-200)'}; border-radius:var(--radius-md); cursor:${isFinalized ? 'default' : 'pointer'}; background:${(batch.reconciliation_mode || 'mail_to_management') === 'mail_to_management' ? 'var(--color-primary-50)' : 'transparent'}; transition:all 0.15s;" class="bs-reco-mode-option" data-mode="mail_to_management">
                                <input type="radio" id="reco_opt_mail" name="bs_reco_mode" value="mail_to_management" ${(batch.reconciliation_mode || 'mail_to_management') === 'mail_to_management' ? 'checked' : ''} ${isFinalized ? 'disabled' : ''} style="width:16px; height:16px; accent-color:var(--color-primary-600); margin-top:2px; cursor:pointer;">
                                <div>
                                    <div style="font-weight:600; font-size:13px; color:var(--color-neutral-800);">Forward to Management <span class="badge badge-info" style="font-size:9px; vertical-align:middle;">Auditor</span></div>
                                    <div style="font-size:12px; color:var(--color-neutral-500); margin-top:2px;">Disputed parties will be emailed to management for reconciliation.</div>
                                </div>
                            </label>
                            <label style="display:flex; align-items:flex-start; gap:10px; padding:12px; border:1px solid ${batch.reconciliation_mode === 'self_reconcile' ? 'var(--color-primary-400)' : 'var(--color-neutral-200)'}; border-radius:var(--radius-md); cursor:${isFinalized ? 'default' : 'pointer'}; background:${batch.reconciliation_mode === 'self_reconcile' ? 'var(--color-primary-50)' : 'transparent'}; transition:all 0.15s;" class="bs-reco-mode-option" data-mode="self_reconcile">
                                <input type="radio" id="reco_opt_self" name="bs_reco_mode" value="self_reconcile" ${batch.reconciliation_mode === 'self_reconcile' ? 'checked' : ''} ${isFinalized ? 'disabled' : ''} style="width:16px; height:16px; accent-color:var(--color-primary-600); margin-top:2px; cursor:pointer;">
                                <div>
                                    <div style="font-weight:600; font-size:13px; color:var(--color-neutral-800);">Handle Reconciliation Ourselves <span class="badge" style="font-size:9px; vertical-align:middle; background:var(--color-neutral-100); color:var(--color-neutral-600);">Management</span></div>
                                    <div style="font-size:12px; color:var(--color-neutral-500); margin-top:2px;">You can transfer dispute details to a team member if needed.</div>
                                </div>
                            </label>
                        </div>
                    </div>

                    <div id="bs-auditor-options" style="display:${(batch.reconciliation_mode || 'mail_to_management') === 'mail_to_management' ? 'block' : 'none'}; margin-top:8px; padding:16px; background:var(--color-neutral-50); border:1px solid var(--color-neutral-200); border-radius:var(--radius-md);">
                        <div class="form-group" style="margin-bottom:12px;">
                            <label class="form-label">Management Email <span class="badge badge-info" style="font-size:10px;">for forwarding</span></label>
                            <input type="email" class="form-input" id="bs-mgmt-email" value="${batch.management_email || ''}" placeholder="e.g., accounts.head@client.com" ${isFinalized ? 'disabled' : ''}>
                            <span class="form-hint">Disputed accounts will be forwarded to this address for reconciliation.</span>
                        </div>
                        <div class="form-group">
                            <label class="form-label">Dispute Template</label>
                            <select class="form-select bs-custom-enhanced" id="bs-dispute-template" ${isFinalized ? 'disabled' : ''}>
                                ${disputeOptions || '<option value="">No dispute templates found</option>'}
                            </select>
                            <span class="form-hint">Template used when forwarding disputed parties to management.</span>
                        </div>
                    </div>

                    <!-- Auth Letter -->
                    <div class="settings-section-label" style="margin-top:4px;">Authorization Letter</div>
                    <div class="form-group">
                        <label class="form-label" style="display:flex;align-items:center;gap:8px;">
                            <span>Upload New Letter</span>
                            ${batch.auth_letter_path ? `<span class="badge" style="font-size:9px;background:var(--color-success-100);color:var(--color-success-700);">Currently Attached</span>` : ''}
                        </label>
                        <div class="file-upload-dropzone" id="bs-auth-letter-dropzone" onclick="!this.classList.contains('disabled') && document.getElementById('bs-auth-letter').click()" ${isFinalized ? 'style="opacity:0.6;cursor:not-allowed;"' : ''}>
                            <i data-lucide="upload-cloud" style="width:24px;height:24px;color:var(--color-primary-500);margin-bottom:8px;"></i>
                            <div style="font-size:13px;font-weight:600;color:var(--color-neutral-800);" id="bs-auth-letter-display">${batch.auth_letter_path ? 'Replace existing letter — click to browse' : 'Click to browse or drag PDF here'}</div>
                            <div style="font-size:11px;color:var(--color-neutral-500);margin-top:4px;">Uploading a new PDF will replace the existing one. Leave blank to keep current.</div>
                            <input type="file" id="bs-auth-letter" accept=".pdf" style="display:none;" ${isFinalized ? 'disabled' : ''}>
                        </div>
                        ${batch.auth_letter_path && !isFinalized ? `
                            <label style="display:flex;align-items:center;gap:6px;margin-top:8px;font-size:12px;cursor:pointer;">
                                <input type="checkbox" id="bs-remove-auth-letter" style="width:14px;height:14px;accent-color:var(--color-danger-600);">
                                <span style="color:var(--color-danger-600);">Remove currently attached authorization letter</span>
                            </label>
                        ` : ''}
                    </div>

                    <!-- Template section -->
                    <div class="settings-section-label" style="margin-top:4px;">Templates</div>
                    <div class="form-row">
                        <div class="form-group">
                            <label class="form-label">Initial Template</label>
                            <select class="form-select bs-custom-enhanced" id="bs-template" disabled>
                                ${initialOptions}
                            </select>
                            <div style="margin-top:6px;padding:8px;background:var(--color-neutral-50);border:1px solid var(--color-neutral-200);border-radius:6px;font-size:11px;color:var(--color-neutral-600);display:flex;gap:6px;align-items:center;">
                                <i data-lucide="lock" style="width:12px;height:12px;flex-shrink:0;"></i>
                                <span>Initial template is frozen and cannot be changed after batch creation.</span>
                            </div>
                        </div>
                        <div class="form-group">
                            <label class="form-label">Reminder Template</label>
                            <select class="form-select bs-custom-enhanced" id="bs-reminder-template" ${isFinalized ? 'disabled' : ''}>
                                ${reminderOptions}
                            </select>
                        </div>
                    </div>
                    <span class="form-hint">Template changes take effect on the next email send or PDF generation.</span>

                    <!-- Danger zone -->
                    ${!isFinalized ? `
                    <div class="settings-section-label settings-section-danger" style="margin-top:4px;">Danger Zone</div>
                    <div style="display:flex;align-items:center;justify-content:space-between;padding:10px 12px;border:1px solid var(--color-danger-200);border-radius:var(--radius-md);background:var(--color-danger-50);">
                        <div>
                            <div class="text-sm" style="font-weight:500;color:var(--color-danger-700);">Delete this batch</div>
                            <div class="text-xs text-muted">Permanently removes the batch and all its parties. Cannot be undone.</div>
                        </div>
                        <button class="btn btn-danger btn-sm" id="btn-bs-delete">
                            <i data-lucide="trash-2"></i> Delete Batch
                        </button>
                    </div>
                    ` : ''}
                </div>
            `,
            footer: `
                <button class="btn btn-secondary" onclick="Modal.close()">${isFinalized ? 'Close' : 'Cancel'}</button>
                ${!isFinalized ? `
                <button class="btn btn-primary" id="btn-bs-save">
                    <i data-lucide="save"></i> Save Changes
                </button>
                ` : ''}
            `,
        });

        setTimeout(() => {
            lucide.createIcons();

            // Initialize Custom Selects for settings modal
            document.querySelectorAll('.wizard-dynamic-dropdown.bs-dropdown').forEach(el => el.remove());
            document.querySelectorAll('.bs-custom-enhanced').forEach(selectElement => {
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
                const lockIcon = document.createElement('i');
                lockIcon.setAttribute('data-lucide', selectElement.disabled ? 'lock' : 'chevron-down');
                lockIcon.style.width = '16px'; lockIcon.style.height = '16px';
                trigger.appendChild(selectedText); trigger.appendChild(lockIcon);
                wrapper.appendChild(trigger);

                if (!selectElement.disabled) {
                    const dropdown = document.createElement('div');
                    dropdown.className = 'custom-select-dropdown wizard-dynamic-dropdown bs-dropdown';
                    dropdown.style.position = 'absolute'; dropdown.style.margin = '0';
                    dropdown._triggerEl = trigger;
                    const updateOptions = () => {
                        dropdown.innerHTML = '';
                        Array.from(selectElement.options).forEach((option, index) => {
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
                            trigger.classList.add('open');
                            updateOptions();
                        }
                    });
                    selectElement.addEventListener('change', () => { selectedText.innerText = getSelectedText(); updateOptions(); });
                }

                selectElement.parentNode.insertBefore(wrapper, selectElement.nextSibling);

            });
            lucide.createIcons();

            // Dropzone for settings auth letter
            const bsAuthInput = document.getElementById('bs-auth-letter');
            const bsAuthDisplay = document.getElementById('bs-auth-letter-display');
            const bsDropzone = document.getElementById('bs-auth-letter-dropzone');
            bsAuthInput?.addEventListener('change', (e) => {
                const file = e.target.files[0];
                if (file) {
                    bsAuthDisplay.innerText = file.name;
                    bsAuthDisplay.style.color = 'var(--color-primary-600)';
                    bsDropzone.style.borderColor = 'var(--color-primary-400)';
                    bsDropzone.style.background = 'var(--color-primary-50)';
                }
            });

            // CC checkbox toggle in settings (general — independent of mode)
            const bsCcMgmtCb = document.getElementById('bs-cc-management');
            const bsCcSection = document.getElementById('bs-mgmt-cc-section');
            bsCcMgmtCb?.addEventListener('change', () => {
                bsCcSection.style.display = bsCcMgmtCb.checked ? 'block' : 'none';
            });

            // Reconciliation mode radio toggle in settings
            const bsRecoRadios = document.querySelectorAll('input[name="bs_reco_mode"]');
            const bsAuditorOpts = document.getElementById('bs-auditor-options');
            bsRecoRadios.forEach(radio => {
                radio.addEventListener('change', () => {
                    const isAuditorMode = radio.value === 'mail_to_management';
                    bsAuditorOpts.style.display = isAuditorMode ? 'block' : 'none';
                    document.querySelectorAll('.bs-reco-mode-option').forEach(opt => {
                        const isSelected = opt.dataset.mode === radio.value;
                        opt.style.borderColor = isSelected ? 'var(--color-primary-400)' : 'var(--color-neutral-200)';
                        opt.style.background = isSelected ? 'var(--color-primary-50)' : 'transparent';
                    });
                });
            });

            // Save handler
            document.getElementById('btn-bs-save')?.addEventListener('click', async () => {
                const client = document.getElementById('bs-client')?.value?.trim();
                if (!client) { Toast.warning('Required', 'Client name cannot be empty.'); return; }

                const btn = document.getElementById('btn-bs-save');
                btn.disabled = true;
                btn.innerHTML = '<i data-lucide="loader" class="spin"></i> Saving...';
                lucide.createIcons({ nodes: [btn] });

                try {
                    const updates = {
                        client_name: document.getElementById('bs-client')?.value?.trim(),
                        financial_year: document.getElementById('bs-fy')?.value,
                        confirmation_date: document.getElementById('bs-date')?.value,
                        confirmation_type: document.getElementById('bs-type')?.value,
                        notes: document.getElementById('bs-notes')?.value?.trim(),
                        reminder_template_id: document.getElementById('bs-reminder-template')?.value,
                        management_email: document.getElementById('bs-mgmt-email')?.value?.trim(),
                        reconciliation_mode: document.getElementById('reco_opt_self')?.checked ? 'self_reconcile' : 'mail_to_management',
                        is_auditor: document.getElementById('reco_opt_mail')?.checked ? 1 : 0,
                        cc_management: document.getElementById('bs-cc-management')?.checked ? 1 : 0,
                        management_cc_emails: document.getElementById('bs-mgmt-cc-emails')?.value?.trim(),
                        dispute_template_id: document.getElementById('bs-dispute-template')?.value,
                    };

                    if (document.getElementById('bs-remove-auth-letter')?.checked) {
                        updates.auth_letter_path = '';
                    }

                    await API.updateBatch(batchId, updates);

                    const authFile = document.getElementById('bs-auth-letter')?.files[0];
                    if (authFile) {
                        const formData = new FormData();
                        formData.append('file', authFile);
                        await API.uploadAuthLetter(batchId, formData);
                    }

                    Modal.close();
                    Toast.success('Saved', 'Batch settings updated successfully.');
                    this.renderDetail(batchId);
                } catch (err) {
                    Toast.error('Save Failed', err.message);
                    btn.disabled = false;
                    btn.innerHTML = '<i data-lucide="save"></i> Save Changes';
                    lucide.createIcons({ nodes: [btn] });
                }
            });

            // Delete handler (with dangerous confirmation)
            document.getElementById('btn-bs-delete')?.addEventListener('click', () => {
                Modal.close();
                Modal.dangerousConfirm({
                    title: 'Delete Entire Batch',
                    message: `This will permanently delete the batch and all its parties. This data cannot be recovered.`,
                    keyword: 'DELETE',
                    onConfirm: async () => {
                        try {
                            await API.deleteBatch(batchId);
                            Toast.success('Deleted', 'Batch has been removed.');
                            App.navigate('/batches');
                        } catch (err) {
                            Toast.error('Error', err.message);
                        }
                    },
                });
            });
        }, 100);
    },

    // ── Upload Excel ───────────────────────────────────
    async openUploadModal(batchId) {
        let hasDownloadedTemplate = false;
        let parsedData = null;
        let currentFieldsHash = '';

        try {
            const fields = await API.listMergeFields();
            // Create a simple identity string for custom fields to detect changes
            currentFieldsHash = JSON.stringify((fields.custom || []).map(f => ({ f: f.field, l: f.label })));
        } catch (e) {
            console.warn('Failed to fetch merge fields for skip logic', e);
        }

        const lastHash = localStorage.getItem('tpl_fields_hash');
        const previouslyDownloaded = localStorage.getItem('tpl_downloaded') === 'true';

        // If hash matches and previously downloaded, we can start at step 2 minimized
        const canSkipStep1 = previouslyDownloaded && (currentFieldsHash === lastHash);
        if (canSkipStep1) {
            hasDownloadedTemplate = true;
        }

        Modal.open({
            title: 'Import Parties via Excel',
            body: '<div id="upload-wizard-container"></div>',
            footer: `
                <button class="btn btn-secondary" onclick="Modal.close()">Cancel</button>
                <button class="btn btn-primary" id="btn-upload-confirm" disabled>
                    <i data-lucide="check"></i> Import Parties
                </button>
            `,
            size: 'lg'
        });

        const renderWizard = (forceExpandStep2 = false) => {
            const container = document.getElementById('upload-wizard-container');
            if (!container) return;

            const isStep1Done = hasDownloadedTemplate;
            const shouldCollapseStep1 = isStep1Done || canSkipStep1;

            container.innerHTML = `
                <div class="flex flex-col upload-wizard-container">
                    <!-- Step 1: Download -->
                    <div class="upload-step ${isStep1Done ? 'step-completed' : 'step-active'} ${shouldCollapseStep1 ? 'step-collapsed' : ''}">
                        <div class="step-header" style="cursor:pointer" id="header-step-1">
                            <div class="step-badge">${isStep1Done ? '<i data-lucide="check" style="width:14px;height:14px"></i>' : '1'}</div>
                            <div class="flex-1">
                                <h3 class="text-md font-semibold m-0">Download Template</h3>
                                ${shouldCollapseStep1 ? '<p class="text-xs text-success m-0">Latest template ready for use</p>' : ''}
                            </div>
                            ${shouldCollapseStep1 ? '<i data-lucide="chevron-down" style="width:16px;height:16px;color:var(--color-neutral-400)"></i>' : ''}
                        </div>
                        <div class="step-content">
                            <p class="text-sm text-muted mb-4">
                                You must download the latest Excel template. It contains all your <strong>custom merge fields</strong>.
                                Using an old template may cause validation errors.
                            </p>
                            <button class="btn btn-primary btn-sm" id="btn-download-tpl">
                                <i data-lucide="download"></i> Download Excel Template
                            </button>
                        </div>
                    </div>

                    <!-- Step 2: Upload -->
                    <div class="upload-step ${isStep1Done ? 'step-active' : 'step-disabled'}">
                        <div class="step-header">
                            <div class="step-badge">2</div>
                            <h3 class="text-md font-semibold m-0">Upload Filled Template</h3>
                        </div>
                        <div class="step-content">
                            <p class="text-sm text-muted mb-4">
                                Upload the filled Excel file (.xlsx) here. The system will strictly validate columns.
                            </p>
                            
                            <div id="upload-dropzone" class="dropzone ${!isStep1Done ? 'disabled' : ''}">
                                <i data-lucide="upload-cloud" class="dropzone-icon"></i>
                                <p class="text-sm">Drop your Excel file here or <strong>click to browse</strong></p>
                                <p class="text-xs text-muted mt-1">Supports .xlsx files</p>
                            </div>
                            <input type="file" id="excel-file-input" accept=".xlsx,.xls" style="display:none" ${!isStep1Done ? 'disabled' : ''}>
                            
                            <div id="upload-status" class="mt-4" style="display:none"></div>
                        </div>
                    </div>
                </div>
            `;
            lucide.createIcons({ nodes: [container] });
            setupListeners();
        };

        const setupListeners = () => {
            const downloadBtn = document.getElementById('btn-download-tpl');
            const fileInput = document.getElementById('excel-file-input');
            const dropzone = document.getElementById('upload-dropzone');
            const statusDiv = document.getElementById('upload-status');
            const confirmBtn = document.getElementById('btn-upload-confirm');
            const header1 = document.getElementById('header-step-1');

            header1?.addEventListener('click', () => {
                const step = header1.closest('.upload-step');
                if (step.classList.contains('step-collapsed')) {
                    step.classList.remove('step-collapsed');
                } else if (hasDownloadedTemplate) {
                    step.classList.add('step-collapsed');
                }
            });

            downloadBtn?.addEventListener('click', () => {
                API.downloadTemplate();
                hasDownloadedTemplate = true;
                localStorage.setItem('tpl_downloaded', 'true');
                localStorage.setItem('tpl_fields_hash', currentFieldsHash);

                // Show success briefly then collapse accordion
                downloadBtn.innerHTML = '<i data-lucide="check"></i> Downloaded';
                downloadBtn.className = 'btn btn-success btn-sm';
                lucide.createIcons({ nodes: [downloadBtn] });

                setTimeout(() => {
                    renderWizard(true);
                }, 800);
            });

            if (hasDownloadedTemplate && dropzone) {
                dropzone.addEventListener('click', () => fileInput.click());
                dropzone.addEventListener('dragover', (e) => {
                    e.preventDefault();
                    dropzone.classList.add('drag-active');
                });
                dropzone.addEventListener('dragleave', () => {
                    dropzone.classList.remove('drag-active');
                });
                dropzone.addEventListener('drop', (e) => {
                    e.preventDefault();
                    dropzone.classList.remove('drag-active');
                    if (e.dataTransfer.files.length) {
                        fileInput.files = e.dataTransfer.files;
                        fileInput.dispatchEvent(new Event('change'));
                    }
                });
            }

            fileInput?.addEventListener('change', async () => {
                const file = fileInput.files[0];
                if (!file) return;

                statusDiv.style.display = 'block';
                statusDiv.innerHTML = '<div class="flex items-center gap-2 text-sm"><div class="spinner" style="width:16px;height:16px;border-width:2px"></div> Validating columns...</div>';
                confirmBtn.disabled = true;

                try {
                    const formData = new FormData();
                    formData.append('file', file);
                    parsedData = await API.uploadExcel(formData, batchId);

                    if (parsedData.column_mismatches && parsedData.column_mismatches.length > 0) {
                        statusDiv.innerHTML = `
                            <div class="alert alert-danger text-sm">
                                <div class="flex items-center gap-2 mb-2">
                                    <i data-lucide="alert-circle" style="width:18px;height:18px"></i>
                                    <strong>Validation Failed</strong>
                                </div>
                                <div class="pl-7">
                                    ${parsedData.column_mismatches.map(m => `<div>• ${m}</div>`).join('')}
                                    <div class="mt-2 text-xs">The uploaded file does not match the template structure. Please use the template downloaded in Step 1.</div>
                                </div>
                            </div>
                        `;
                    } else {
                        const dupText = parsedData.duplicate_count > 0
                            ? `<div class="text-warning font-medium">• ${parsedData.duplicate_count} duplicates found (already in batch)</div>`
                            : '';
                        const errText = parsedData.error_count > 0
                            ? `<div class="text-danger font-medium">• ${parsedData.error_count} rows with formatting errors</div>`
                            : '';

                        statusDiv.innerHTML = `
                            <div class="alert alert-success text-sm">
                                <div class="flex items-center gap-2 mb-2">
                                    <i data-lucide="check-circle" style="width:18px;height:18px"></i>
                                    <strong>Validation Successful</strong>
                                </div>
                                <div class="pl-7">
                                    <div class="text-success font-medium">• ${parsedData.valid_count} new parties detected</div>
                                    ${dupText}
                                    ${errText}
                                    <div class="mt-2 text-xs text-muted">Duplicates and rows with errors will be automatically skipped.</div>
                                </div>
                            </div>
                        `;
                        confirmBtn.disabled = parsedData.valid_count === 0;
                    }
                    lucide.createIcons({ nodes: [statusDiv] });
                } catch (err) {
                    statusDiv.innerHTML = `<div class="alert alert-danger text-sm">${err.message}</div>`;
                }
            });

            confirmBtn?.addEventListener('click', async () => {
                if (!parsedData || !parsedData.parties.length) return;
                confirmBtn.disabled = true;
                confirmBtn.innerHTML = '<div class="spinner" style="width:14px;height:14px;border-width:2px"></div> Importing...';

                try {
                    // Bulk add parties
                    const res = await API.bulkCreateParties(batchId, parsedData.parties);
                    Modal.close();
                    Toast.success('Imported', `${res.count || parsedData.parties.length} parties imported successfully.`);
                    this.renderDetail(batchId);
                } catch (err) {
                    Toast.error('Import Error', err.message);
                    confirmBtn.disabled = false;
                    confirmBtn.innerHTML = '<i data-lucide="check"></i> Import Parties';
                    lucide.createIcons();
                }
            });
        };

        // Initial render
        renderWizard();
    },

    // ── Generate PDFs ──────────────────────────────────
    async generatePdfs(batchId) {
        // Resolve the batch's linked template name for the confirmation dialog
        let tplHint = '';
        try {
            const b = await API.getBatch(batchId);
            const tplLabel = b.template_name || b.template_id || 'Default Template';
            tplHint = ` using the <strong>${tplLabel}</strong> template`;
        } catch (_) { /* non-critical */ }

        Modal.confirm({
            title: 'Generate Confirmation PDFs',
            message: `This will generate confirmation letter PDFs for all parties${tplHint}. Existing PDFs will be regenerated.`,
            icon: 'file-text',
            iconType: 'warning',
            confirmText: 'Generate',
            confirmClass: 'btn-primary',
            onConfirm: async () => {
                Toast.info('Generating...', 'Creating PDF files, please wait...');
                try {
                    const result = await API.generatePdfs(batchId);
                    Toast.success('PDFs Generated',
                        `${result.generated_count} PDFs created${result.failed_count ? `, ${result.failed_count} failed` : ''}.`);
                    this.renderDetail(batchId);
                } catch (err) {
                    Toast.error('Error', err.message);
                }
            },
        });
    },

    // ── Change Template ────────────────────────────────
    async changeTemplate(batchId, currentTemplateId) {
        let templateOptions = '';
        try {
            const [templates, settings] = await Promise.all([
                API.listTemplates('initial'),
                API.getSettings(),
            ]);
            const defaultId = currentTemplateId || settings?.default_pdf_template || 'initial_business';
            templateOptions = (templates || []).map(t =>
                `<option value="${t.template_id}" ${t.template_id === defaultId ? 'selected' : ''}>${t.name}${t.is_default ? ' (Default)' : ''}</option>`
            ).join('');
        } catch (e) {
            Toast.error('Error', 'Could not load templates.');
            return;
        }

        Modal.open({
            title: 'Change Template',
            body: `
                <div class="form-group">
                    <label class="form-label">Confirmation Template</label>
                    <select class="form-select pmc-custom-enhanced" id="change-batch-template">
                        ${templateOptions}
                    </select>
                    <span class="form-hint">Changing the template will take effect on the next PDF generation and email send.</span>
                </div>
            `,
            footer: `
                <button class="btn btn-secondary" onclick="Modal.close()">Cancel</button>
                <button class="btn btn-primary" id="btn-confirm-change-tpl">
                    <i data-lucide="save"></i> Save
                </button>
            `,
        });

        setTimeout(() => {
            document.getElementById('btn-confirm-change-tpl')?.addEventListener('click', async () => {
                const newTplId = document.getElementById('change-batch-template')?.value;
                try {
                    await API.updateBatch(batchId, { template_id: newTplId });
                    Modal.close();
                    Toast.success('Template Updated', 'The batch template has been changed.');
                    this.renderDetail(batchId);
                } catch (err) {
                    Toast.error('Error', err.message);
                }
            });
            lucide.createIcons();
            Components.enhanceSelects('.pmc-custom-enhanced');
        }, 100);
    },

    // ── Send All Emails (with progress dialog) ───────────
    async sendAllEmails(batchId) {
        const unsent = (this._currentParties || []).filter(
            p => p.email && !['sent', 'confirmed', 'disputed', 'reminder_sent'].includes(p.status)
        );

        if (!unsent.length) {
            Toast.warning('No Emails to Send', 'All parties have already been emailed or have no email address.');
            return;
        }

        Modal.confirm({
            title: 'Send Confirmation Emails',
            message: `This will send <strong>${unsent.length} email(s)</strong> with PDF attachments to all unsent parties. Make sure your email credentials are configured.`,
            icon: 'send',
            iconType: 'warning',
            confirmText: `Send ${unsent.length} Emails`,
            confirmClass: 'btn-primary',
            onConfirm: async () => {
                try {
                    await API.sendEmails(batchId);
                    this._showSendProgressModal(batchId);
                } catch (err) {
                    Toast.error('Send Error', err.message);
                }
            },
        });
    },

    // ── Send Progress Modal (polling) ─────────────────────
    _showSendProgressModal(batchId) {
        Modal.open({
            title: 'Sending Confirmation Emails',
            body: `
                <div id="send-progress-container" style="min-height:200px;">
                    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;">
                        <span id="sp-count" style="font-size:14px;font-weight:600;">Preparing...</span>
                        <span id="sp-pct" style="font-size:13px;color:var(--color-neutral-500);">0%</span>
                    </div>
                    <div style="width:100%;height:8px;background:var(--color-neutral-100);border-radius:4px;overflow:hidden;margin-bottom:12px;">
                        <div id="sp-bar" style="width:0%;height:100%;background:var(--color-primary-500);transition:width 0.4s;border-radius:4px;"></div>
                    </div>
                    <div id="sp-current" style="font-size:12px;color:var(--color-neutral-500);margin-bottom:12px;"></div>
                    <div style="display:flex;gap:16px;margin-bottom:12px;">
                        <span id="sp-sent" style="font-size:12px;color:var(--color-success-600);">✅ Sent: 0</span>
                        <span id="sp-failed" style="font-size:12px;color:var(--color-danger-600);">❌ Failed: 0</span>
                        <span id="sp-skipped" style="font-size:12px;color:var(--color-neutral-500);">⏭ Skipped: 0</span>
                    </div>
                    <div id="sp-results" style="max-height:200px;overflow-y:auto;border:1px solid var(--color-neutral-100);border-radius:var(--radius-md);font-size:12px;"></div>
                </div>
            `,
            footer: `
                <button class="btn btn-secondary" id="sp-cancel-btn" onclick="BatchesPage._cancelSend('${batchId}')">Cancel Send</button>
            `,
        });

        this._sendPollTimer = setInterval(() => this._pollSendProgress(batchId), 1500);
    },

    async _pollSendProgress(batchId) {
        try {
            const data = await API.sendProgress(batchId);
            if (!data || data.status === 'idle') return;

            const total = data.total || 1;
            const done = (data.sent || 0) + (data.failed || 0) + (data.skipped || 0);
            const pct = Math.round((done / total) * 100);

            const countEl = document.getElementById('sp-count');
            const pctEl = document.getElementById('sp-pct');
            const barEl = document.getElementById('sp-bar');
            const curEl = document.getElementById('sp-current');
            const sentEl = document.getElementById('sp-sent');
            const failedEl = document.getElementById('sp-failed');
            const skippedEl = document.getElementById('sp-skipped');
            const resultsEl = document.getElementById('sp-results');

            if (countEl) countEl.textContent = `${done} / ${total}`;
            if (pctEl) pctEl.textContent = `${pct}%`;
            if (barEl) barEl.style.width = `${pct}%`;
            if (curEl && data.status === 'sending') curEl.textContent = `Sending to: ${data.current_party || '...'}`;
            if (sentEl) sentEl.textContent = `✅ Sent: ${data.sent || 0}`;
            if (failedEl) failedEl.textContent = `❌ Failed: ${data.failed || 0}`;
            if (skippedEl) skippedEl.textContent = `⏭ Skipped: ${data.skipped || 0}`;

            // Render results list
            if (resultsEl && data.results) {
                resultsEl.innerHTML = data.results.map(r => {
                    const icon = r.status === 'sent' ? '✅' : r.status === 'skipped' ? '⏭' : '❌';
                    const color = r.status === 'sent' ? 'var(--color-success-600)' : r.status === 'skipped' ? 'var(--color-neutral-500)' : 'var(--color-danger-600)';
                    return `<div style="padding:6px 10px;border-bottom:1px solid var(--color-neutral-50);display:flex;justify-content:space-between;">
                        <span>${icon} ${r.party_name || 'Unknown'}</span>
                        <span style="color:${color}">${r.error || r.status}</span>
                    </div>`;
                }).join('');
                resultsEl.scrollTop = resultsEl.scrollHeight;
            }

            // Complete / cancelled / error
            if (['complete', 'cancelled', 'error'].includes(data.status)) {
                clearInterval(this._sendPollTimer);

                if (curEl) curEl.innerHTML = data.status === 'complete'
                    ? `<span style="color:var(--color-success-600);font-weight:600;">✅ Sending Complete!</span>`
                    : data.status === 'cancelled'
                        ? `<span style="color:var(--color-warning-600);font-weight:600;">⚠ Sending Cancelled</span>`
                        : `<span style="color:var(--color-danger-600);font-weight:600;">❌ Error: ${data.error || 'Unknown'}</span>`;

                if (barEl) barEl.style.background = data.status === 'complete' ? 'var(--color-success-500)' : 'var(--color-warning-500)';

                const cancelBtn = document.getElementById('sp-cancel-btn');
                if (cancelBtn) {
                    cancelBtn.textContent = 'Close';
                    cancelBtn.onclick = () => {
                        Modal.close();
                        this.renderDetail(batchId);
                    };
                }
            }
        } catch (err) {
            // Polling can fail transiently — ignore
        }
    },

    async _cancelSend(batchId) {
        try {
            await API.cancelSend(batchId);
            Toast.info('Cancellation', 'Cancel request sent. Finishing current email...');
        } catch (err) {
            Toast.error('Error', err.message);
        }
    },

    // ── Finalize Batch ─────────────────────────────────
    async finalizeBatch(batchId) {
        // Gather current batch data for the pre-flight summary
        const batch = this._currentBatch || await API.getBatch(batchId);
        const parties = batch?.parties || [];
        const total     = parties.length;
        const confirmed = parties.filter(p => p.status === 'confirmed').length;
        const disputed  = parties.filter(p => p.status === 'disputed').length;
        const pending   = parties.filter(p => ['sent', 'reminder_sent', 'replied'].includes(p.status)).length;
        const notSent   = parties.filter(p => ['not_sent', 'send_failed'].includes(p.status)).length;
        const unresolved = disputed + pending + notSent;
        const confRate   = total > 0 ? Math.round((confirmed / total) * 100) : 0;

        const warningBlock = unresolved > 0 ? `
            <div style="margin-top:12px;padding:12px 14px;background:var(--color-warning-50);border:1px solid var(--color-warning-200);border-radius:var(--radius-md);font-size:12px;color:var(--color-warning-700);display:flex;gap:8px;align-items:flex-start;">
                <i data-lucide="alert-triangle" style="width:16px;height:16px;flex-shrink:0;margin-top:1px;color:var(--color-warning-500);"></i>
                <div>
                    <strong>${unresolved} parties are unresolved</strong> (${disputed} disputed, ${pending} pending, ${notSent} not sent).
                    These will be included in the audit package as-is. You can still finalize.
                    <label style="display:flex;align-items:center;gap:6px;margin-top:8px;cursor:pointer;font-weight:600;">
                        <input type="checkbox" id="finalize-force" style="width:14px;height:14px;accent-color:var(--color-warning-600);">
                        I acknowledge and want to finalize anyway
                    </label>
                </div>
            </div>` : '';

        Modal.open({
            title: '🔒 Finalize Batch',
            size: 'md',
            body: `
                <div style="text-align:center;margin-bottom:16px;">
                    <div style="width:52px;height:52px;background:var(--color-primary-100);border-radius:50%;display:flex;align-items:center;justify-content:center;margin:0 auto 12px;">
                        <i data-lucide="shield-check" style="width:26px;height:26px;color:var(--color-primary-600);"></i>
                    </div>
                    <h3 style="margin:0 0 6px;color:var(--color-neutral-800);font-size:16px;">Generate Audit Package</h3>
                    <p style="margin:0;font-size:13px;color:var(--color-neutral-500);">This will lock the batch and produce a complete, auditor-ready ZIP archive.</p>
                </div>

                <div style="background:var(--color-neutral-50);border:1px solid var(--color-neutral-200);border-radius:var(--radius-md);padding:14px 16px;font-size:13px;margin-bottom:14px;">
                    <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;text-align:center;margin-bottom:12px;">
                        <div style="padding:8px;background:white;border-radius:8px;border:1px solid var(--color-neutral-200);">
                            <div style="font-size:20px;font-weight:700;color:var(--color-success-600);">${confirmed}</div>
                            <div style="font-size:11px;color:var(--color-neutral-500);">Confirmed</div>
                        </div>
                        <div style="padding:8px;background:white;border-radius:8px;border:1px solid var(--color-neutral-200);">
                            <div style="font-size:20px;font-weight:700;color:var(--color-danger-600);">${disputed}</div>
                            <div style="font-size:11px;color:var(--color-neutral-500);">Disputed</div>
                        </div>
                        <div style="padding:8px;background:white;border-radius:8px;border:1px solid var(--color-neutral-200);">
                            <div style="font-size:20px;font-weight:700;color:var(--color-primary-600);">${confRate}%</div>
                            <div style="font-size:11px;color:var(--color-neutral-500);">Confirmed Rate</div>
                        </div>
                    </div>
                    <div style="display:flex;justify-content:space-between;font-size:12px;padding:4px 0;border-top:1px solid var(--color-neutral-200);margin-top:4px;">
                        <span style="color:var(--color-neutral-500);">Total: <strong>${total}</strong></span>
                        <span style="color:var(--color-warning-600);">Pending: <strong>${pending}</strong></span>
                        <span style="color:var(--color-neutral-500);">Not Sent: <strong>${notSent}</strong></span>
                    </div>
                </div>

                ${warningBlock}

                <div style="margin-top:14px;">
                    <label style="font-size:12px;font-weight:600;color:var(--color-neutral-700);display:block;margin-bottom:6px;">
                        Finalization Notes <span style="font-weight:400;color:var(--color-neutral-400);">(optional)</span>
                    </label>
                    <textarea id="finalize-notes" rows="3" placeholder="e.g. All reconciliations cleared. Batch finalized after FY close." style="width:100%;box-sizing:border-box;padding:10px 12px;font-size:13px;border:1px solid var(--color-neutral-300);border-radius:var(--radius-md);resize:none;font-family:inherit;color:var(--color-neutral-800);outline:none;"></textarea>
                </div>

                <div style="margin-top:12px;padding:10px 14px;background:var(--color-primary-50);border:1px solid var(--color-primary-200);border-radius:var(--radius-md);font-size:12px;color:var(--color-primary-700);">
                    <i data-lucide="package" style="width:13px;height:13px;display:inline;margin-right:4px;"></i>
                    <strong>What gets generated:</strong> Party-wise email trail PDFs &nbsp;·&nbsp; Batch summary report &nbsp;·&nbsp; Finalization certificate &nbsp;·&nbsp; Activity log &nbsp;·&nbsp; All attachment evidence &nbsp;·&nbsp; ZIP archive
                </div>
            `,
            footer: `
                <button class="btn btn-secondary" onclick="Modal.close()">Cancel</button>
                <button class="btn btn-primary" id="btn-finalize-confirm">
                    <i data-lucide="shield-check"></i> Generate Audit Package
                </button>
            `,
        });

        setTimeout(() => {
            lucide.createIcons();
            document.getElementById('btn-finalize-confirm')?.addEventListener('click', async () => {
                const notes    = document.getElementById('finalize-notes')?.value?.trim() || '';
                const forceCb  = document.getElementById('finalize-force');
                const force    = forceCb ? forceCb.checked : true; // if no warning, always ok

                // If unresolved exist but checkbox not ticked — block
                if (unresolved > 0 && forceCb && !forceCb.checked) {
                    Toast.warning('Acknowledgement Required', 'Please tick the acknowledgement checkbox to finalize with unresolved parties.');
                    return;
                }

                const btn = document.getElementById('btn-finalize-confirm');
                btn.disabled = true;
                btn.innerHTML = '<i data-lucide="loader-2" style="animation:spin 1s linear infinite;"></i> Generating package…';
                lucide.createIcons();

                try {
                    const result = await API.finalizeBatch(batchId, { notes, force });
                    Modal.close();

                    // Show post-finalization success panel
                    this._showFinalizationSuccess(batchId, result);
                    this.renderDetail(batchId);  // Re-render the page in background

                } catch (err) {
                    btn.disabled = false;
                    btn.innerHTML = '<i data-lucide="shield-check"></i> Generate Audit Package';
                    lucide.createIcons();
                    Toast.error('Finalization Failed', err.message);
                }
            });
        }, 100);
    },

    /** Show the success panel after finalization completes */
    _showFinalizationSuccess(batchId, result) {
        const already = result.already_finalized || false;
        const summary  = result.summary || {};
        const hasZip   = !!result.download_url;

        Modal.open({
            title: already ? '📦 Batch Already Finalized' : '✅ Batch Finalized Successfully',
            size: 'md',
            body: `
                <div style="text-align:center;margin-bottom:20px;">
                    <div style="width:64px;height:64px;background:var(--color-success-100);border-radius:50%;display:flex;align-items:center;justify-content:center;margin:0 auto 14px;">
                        <i data-lucide="check-circle-2" style="width:32px;height:32px;color:var(--color-success-600);"></i>
                    </div>
                    <h3 style="margin:0 0 6px;color:var(--color-neutral-800);">Audit Package Ready</h3>
                    <p style="margin:0;font-size:13px;color:var(--color-neutral-500);">The complete audit documentation has been generated and is ready to download.</p>
                </div>

                ${summary.total_parties ? `
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:16px;font-size:13px;">
                    <div style="padding:10px 14px;background:var(--color-neutral-50);border:1px solid var(--color-neutral-200);border-radius:var(--radius-md);">
                        <div style="color:var(--color-neutral-500);font-size:11px;margin-bottom:2px;">EMAIL TRAILS</div>
                        <div style="font-size:18px;font-weight:700;color:var(--color-primary-600);">${summary.email_trails_generated || 0}</div>
                        <div style="font-size:11px;color:var(--color-neutral-400);">Party-wise PDFs</div>
                    </div>
                    <div style="padding:10px 14px;background:var(--color-neutral-50);border:1px solid var(--color-neutral-200);border-radius:var(--radius-md);">
                        <div style="color:var(--color-neutral-500);font-size:11px;margin-bottom:2px;">ATTACHMENTS</div>
                        <div style="font-size:18px;font-weight:700;color:var(--color-primary-600);">${summary.attachments_included || 0}</div>
                        <div style="font-size:11px;color:var(--color-neutral-400);">Evidence files</div>
                    </div>
                </div>
                ` : ''}

                <div style="padding:12px 14px;background:var(--color-primary-50);border:1px solid var(--color-primary-200);border-radius:var(--radius-md);font-size:12px;color:var(--color-primary-700);margin-bottom:14px;">
                    <strong>Package contains:</strong><br>
                    <span style="color:var(--color-neutral-600);">
                        ✓ Finalization Certificate PDF &nbsp; ✓ Batch Summary Report PDF<br>
                        ✓ Party-wise Email Trail PDFs &nbsp; ✓ Activity Log (JSON + TXT)<br>
                        ✓ All evidence attachments (Sent / Received / Reconciliation)
                    </span>
                </div>

                ${result.finalized_by ? `
                <div style="font-size:11px;color:var(--color-neutral-400);text-align:center;">
                    Finalized by <strong>${result.finalized_by}</strong> · ${result.finalized_at ? new Date(result.finalized_at).toLocaleString() : ''}
                </div>` : ''}
            `,
            footer: `
                <button class="btn btn-secondary" onclick="Modal.close()">Close</button>
                ${hasZip ? `
                <button class="btn btn-success" id="btn-download-pkg" onclick="API.downloadPackage('${batchId}'); Modal.close();">
                    <i data-lucide="download"></i> Download Audit Package
                </button>` : ''}
            `,
        });
        setTimeout(() => lucide.createIcons(), 100);
    },


    // ── Re-open Batch ──────────────────────────────────
    reOpenBatch(batchId) {
        Modal.confirm({
            title: 'Re-open Batch',
            message: 'Are you sure you want to re-open this batch? This will restore it to an "Active" state. The email listener will resume tracking replies for this batch, and you will be able to send reminders again.',
            icon: 'lock-open',
            iconType: 'warning',
            confirmText: 'Re-open Batch',
            onConfirm: async () => {
                try {
                    await API.updateBatch(batchId, { status: 'active' });
                    Toast.success('Batch Re-opened', 'Batch is now active and tracking replies.');
                    this.renderDetail(batchId);
                } catch (err) {
                    Toast.error('Error', err.message);
                }
            },
        });
    },

    // ── Bulk Mark Status ──────────────────────────────────
    async bulkMarkStatus(newStatus) {
        const checked = Array.from(document.querySelectorAll('#parties-tbody input[type=checkbox]:checked'));
        const partyIds = checked.map(cb => cb.value).filter(Boolean);

        if (!partyIds.length) {
            Toast.warning('No Selection', 'Please select at least one party.');
            return;
        }

        const label = newStatus === 'confirmed' ? 'Confirmed' : 'Disputed';
        Modal.confirm({
            title: `Mark ${partyIds.length} Parties as ${label}`,
            message: `This will mark <strong>${partyIds.length}</strong> selected parties as <strong>${label}</strong>.`,
            icon: newStatus === 'confirmed' ? 'check-circle' : 'x-circle',
            iconType: newStatus === 'confirmed' ? 'success' : 'danger',
            confirmText: `Mark as ${label}`,
            confirmClass: newStatus === 'confirmed' ? 'btn-success' : 'btn-danger',
            onConfirm: async () => {
                try {
                    await API.bulkUpdateParties({ party_ids: partyIds, updates: { status: newStatus } });
                    Toast.success('Updated', `${partyIds.length} parties marked as ${label}.`);
                    if (this._currentBatchId) this.renderDetail(this._currentBatchId);
                } catch (err) {
                    Toast.error('Error', err.message);
                }
            },
        });
    },


    // ── Preview Email ──────────────────────────────────
    async previewEmail(partyId, btn) {
        if (!this._currentBatchId) return;

        let originalIcon = '';
        if (btn) {
            originalIcon = btn.innerHTML;
            btn.innerHTML = '<i data-lucide="loader-2" class="spin"></i>';
            btn.disabled = true;
            lucide.createIcons({ nodes: [btn] });
        }

        try {
            // Use cached settings if available to reduce latency
            let settings = App.cachedSettings;
            let data;

            if (settings) {
                data = await API.previewEmail(this._currentBatchId, partyId);
            } else {
                const results = await Promise.all([
                    API.previewEmail(this._currentBatchId, partyId),
                    API.getSettings()
                ]);
                data = results[0];
                settings = results[1];
                App.cachedSettings = settings;
            }

            const orgName = settings.organization_name || 'Your Firm';
            const fromEmail = settings.email_address || (App.currentUser ? App.currentUser.email : 'you@firm.com');

            Modal.open({
                title: 'Email Preview',
                size: 'xl',
                body: `
                    <div class="email-preview-shell">
                        <div class="email-preview-chrome">
                            <span class="email-preview-dot" style="background:#ff5f57"></span>
                            <span class="email-preview-dot" style="background:#ffbd2e"></span>
                            <span class="email-preview-dot" style="background:#28c840"></span>
                            <span class="email-preview-url">New Message — ${orgName}</span>
                        </div>
                        <div class="email-preview-fields">
                            <div class="email-preview-field">
                                <span class="email-preview-field-label">From</span>
                                <span class="email-preview-field-value">${orgName} &lt;${fromEmail}&gt;</span>
                            </div>
                            <div class="email-preview-field">
                                <span class="email-preview-field-label">To</span>
                                <span class="email-preview-field-value">
                                    <span class="email-preview-chip">${data.to}</span>
                                </span>
                            </div>
                            <div class="email-preview-field">
                                <span class="email-preview-field-label">Subject</span>
                                <span class="email-preview-field-value email-preview-subject">${data.subject}</span>
                            </div>
                        </div>
                        <div class="email-preview-body-area">
                            <div class="email-preview-body-text" style="background:none; padding:0; border-radius:0">${data.body}</div>
                            
                            ${(data.has_pdf || data.has_auth_letter) ? `
                                <div class="email-preview-attachments">
                                    ${data.has_pdf ? `
                                    <div class="email-preview-attachment-chip" 
                                         style="cursor:pointer; transition:all 0.2s ease;"
                                         onclick="BatchesPage.previewAttachment('${partyId}', '${data.pdf_filename}')" 
                                         onmouseover="this.style.borderColor='var(--color-primary-400)'; this.style.boxShadow='0 4px 12px rgba(0,0,0,0.05)'"
                                         onmouseout="this.style.borderColor='var(--color-neutral-200)'; this.style.boxShadow='none'">
                                        <div class="email-preview-attachment-icon"><i data-lucide="file-text"></i></div>
                                        <div class="email-preview-attachment-info">
                                            <span class="email-preview-attachment-name">${data.pdf_filename}</span>
                                            <span class="email-preview-attachment-meta">PDF Confirmation · ~120 KB</span>
                                        </div>
                                        <div style="margin-left:auto; display:flex; align-items:center; gap:8px;">
                                            <span style="font-size:10px; font-weight:700; color:var(--color-primary-600); text-transform:uppercase; letter-spacing:0.5px;">Click to preview</span>
                                            <i data-lucide="eye" class="email-preview-attachment-paperclip" style="color:var(--color-primary-500); width:16px; height:16px;"></i>
                                        </div>
                                    </div>
                                    ` : ''}
                                    ${data.has_auth_letter ? `
                                    <div class="email-preview-attachment-chip">
                                        <div class="email-preview-attachment-icon"><i data-lucide="file-text"></i></div>
                                        <div class="email-preview-attachment-info">
                                            <span class="email-preview-attachment-name">${data.auth_letter_filename}</span>
                                            <span class="email-preview-attachment-meta">Authorization Letter</span>
                                        </div>
                                        <div style="margin-left:auto;">
                                            <i data-lucide="paperclip" class="email-preview-attachment-paperclip"></i>
                                        </div>
                                    </div>
                                    ` : ''}
                                </div>
                            ` : (data.template_include_pdf === false || data.template_include_pdf === 0 ? `
                                <div class="email-preview-no-attachment">
                                    <i data-lucide="info" style="width:14px; height:14px"></i>
                                    <span>There is no attachment to this mail.</span>
                                </div>
                            ` : `
                                <div style="margin-top:20px; padding:12px; background:var(--color-warning-50); border:1px solid var(--color-warning-200); border-radius:var(--radius-md); font-size:12px; color:var(--color-warning-700); display:flex; align-items:center; gap:8px;">
                                    <i data-lucide="alert-triangle" style="width:14px; height:14px"></i>
                                    <span>No PDF attached. PDFs are auto-generated when template has PDF attachment enabled.</span>
                                </div>
                            `)}
                        </div>
                        <div class="email-preview-note">
                            <i data-lucide="info"></i>
                            <span>Real-time preview populated with the actual party and batch details.</span>
                        </div>
                    </div>
                `,
                footer: '<button class="btn btn-secondary" onclick="Modal.close()">Close</button>',
            });
            lucide.createIcons();
        } catch (err) {
            Toast.error('Preview Error', err.message);
        } finally {
            if (btn) {
                btn.innerHTML = originalIcon;
                btn.disabled = false;
                lucide.createIcons({ nodes: [btn] });
            }
        }
    },

    // ── Send Reminder to Single Party ──────────────────
    async sendReminderToParty(partyId, partyName) {
        document.querySelectorAll('.action-dropdown').forEach(d => d.style.display = 'none');
        Modal.confirm({
            title: 'Send Reminder',
            message: `Send a follow-up reminder email to <strong>${partyName}</strong>?`,
            icon: 'bell',
            iconType: 'warning',
            confirmText: 'Send Reminder',
            confirmClass: 'btn-primary',
            onConfirm: async () => {
                try {
                    const result = await API.sendReminder(partyId);
                    Toast.success('Reminder Sent', `Level ${result.level || '?'} reminder sent to ${partyName}.`);
                    if (this._currentBatchId) this.renderDetail(this._currentBatchId);
                } catch (err) {
                    Toast.error('Error', err.message);
                }
            },
        });
    },

    // ── Preview Attachment ──────────────────────────────
    async previewAttachment(partyId, pdfFilename) {
        const url = API.getPartyPdfUrl(partyId);
        Modal.open({
            title: pdfFilename,
            size: 'xl',
            body: `
                <div class="pdf-preview-shell" style="background:var(--color-neutral-100); border-radius:var(--radius-lg); overflow:hidden; border:1px solid var(--color-neutral-200);">
                    <div style="padding:20px; display:flex; justify-content:center; background:var(--color-neutral-100);">
                        <iframe src="${url}#toolbar=1&navpanes=0" class="pdf-preview-iframe" style="width:100%; height:750px; border:none; border-radius:var(--radius-md); background:#fff; box-shadow: 0 4px 20px rgba(0,0,0,0.1);"></iframe>
                    </div>
                </div>
            `,
            footer: `
                <div style="display:flex; justify-content:space-between; width:100%; align-items:center;">
                    <button class="btn btn-ghost btn-sm" onclick="BatchesPage.previewEmail('${partyId}')">
                        <i data-lucide="arrow-left"></i> Back to Email Preview
                    </button>
                    <div style="display:flex; gap:8px;">
                        <a href="${url}" download="${pdfFilename}" class="btn btn-secondary">
                            <i data-lucide="download"></i> Download
                        </a>
                        <button class="btn btn-primary" onclick="Modal.close()">Close</button>
                    </div>
                </div>
            `,
            onOpen: () => lucide.createIcons(),
        });
    },
    // ── Forward to Management ────────────────────────
    async forwardToManagement(partyId, partyName) {
        document.querySelectorAll('.action-dropdown').forEach(d => d.style.display = 'none');

        try {
            const [batch, templates] = await Promise.all([
                API.getBatch(this._currentBatchId),
                API.listTemplates('auditor_only')
            ]);

            const mgmtEmail = batch.management_email;
            // Prefer the batch's configured dispute template, then fall back
            const forwardTpl = (batch.dispute_template_id && templates.find(t => t.template_id === batch.dispute_template_id))
                || templates.find(t => t.template_id === 'auditor_forward_management')
                || templates[0];

            if (!mgmtEmail) {
                Toast.warning('Configuration Missing', 'Please set the Management Email in Batch Settings first.');
                this.openBatchSettings(this._currentBatchId, this._isFinalized);
                return;
            }

            if (!forwardTpl) {
                Toast.error('Template Missing', 'No "Auditor Only" templates found. Check configuration.');
                return;
            }

            Modal.confirm({
                title: 'Forward to Management',
                message: `Forward disputed details for <strong>${partyName}</strong> to <strong>${mgmtEmail}</strong> using the template "<em>${forwardTpl.name}</em>"?`,
                icon: 'forward',
                iconType: 'primary',
                confirmText: 'Forward Now',
                confirmClass: 'btn-primary',
                onConfirm: async () => {
                    try {
                        // We use a specialized endpoint
                        await API.post(`/batches/${this._currentBatchId}/forward-dispute`, {
                            party_id: partyId,
                            template_id: forwardTpl.template_id,
                            to_email: mgmtEmail
                        });
                        Toast.success('Forwarded', `Details for ${partyName} forwarded to management.`);

                        // ── Optimistic UI update — no refresh needed ──
                        // Patch in-memory party so action cell re-renders correctly
                        const partyObj = this._currentParties.find(p => p.party_id === partyId);
                        if (partyObj) {
                            partyObj.reconciliation_status = 'pending';
                            partyObj.reconciliation_response_at = null;
                            // Re-render just the action cell of this row
                            const row = document.querySelector(`tr[data-party-id="${partyId}"]`);
                            if (row) {
                                const actionCell = row.querySelector('.cell-actions');
                                if (actionCell) {
                                    actionCell.innerHTML = this._renderActionButtons(partyObj, this._isFinalized);
                                    lucide.createIcons({ nodes: [actionCell] });
                                }
                            }
                        }
                    } catch (err) {
                        Toast.error('Forward Error', err.message);
                    }
                },
            });
        } catch (err) {
            Toast.error('Error', err.message);
        }
    },

    // ── Transfer for Reco (Management Mode) ──────────────
    async transferForReco(partyId, partyName) {
        document.querySelectorAll('.action-dropdown').forEach(d => d.style.display = 'none');

        try {
            const templates = await API.listTemplates('auditor_only');
            const batch = this._currentBatch || {};

            // Use dispute template if configured, fallback to default
            const forwardTpl = (batch.dispute_template_id && templates.find(t => t.template_id === batch.dispute_template_id))
                || templates.find(t => t.template_id === 'auditor_forward_management')
                || templates[0];

            Modal.open({
                title: 'Transfer for Reconciliation',
                body: `
                    <div style="padding:8px 0;">
                        <div style="display:flex; align-items:center; gap:10px; margin-bottom:16px; padding:12px; background:var(--color-neutral-50); border-radius:var(--radius-md); border:1px solid var(--color-neutral-200);">
                            <div style="width:36px; height:36px; background:var(--color-info-100); border-radius:50%; display:flex; align-items:center; justify-content:center; flex-shrink:0;">
                                <i data-lucide="user" style="width:18px; height:18px; color:var(--color-info-600);"></i>
                            </div>
                            <div>
                                <div style="font-weight:600; font-size:13px; color:var(--color-neutral-800);">${partyName}</div>
                                <div style="font-size:11px; color:var(--color-neutral-500);">Disputed — needs reconciliation</div>
                            </div>
                        </div>

                        <div class="form-group" style="margin-bottom:12px;">
                            <label class="form-label">Recipient Email</label>
                            <input type="email" class="form-input" id="transfer-reco-email" placeholder="e.g., accounts@company.com" style="font-size:14px;">
                            <span class="form-hint">Enter the email of the person who will handle the reconciliation.</span>
                        </div>

                        ${forwardTpl ? `
                        <div style="font-size:11px; color:var(--color-neutral-400); display:flex; align-items:center; gap:4px;">
                            <i data-lucide="file-text" style="width:12px; height:12px;"></i>
                            Template: ${forwardTpl.name}
                        </div>` : ''}

                        <div style="margin-top:12px; padding:10px; background:var(--color-info-50); border:1px solid var(--color-info-200); border-radius:var(--radius-md); font-size:12px; color:var(--color-info-700); display:flex; align-items:flex-start; gap:8px;">
                            <i data-lucide="info" style="width:14px; height:14px; flex-shrink:0; margin-top:1px;"></i>
                            <span>The complete email trail and party details will be forwarded to the recipient.</span>
                        </div>
                    </div>
                `,
                footer: `
                    <button class="btn btn-secondary" onclick="Modal.close()">Cancel</button>
                    <button class="btn btn-primary" id="btn-transfer-reco">
                        <i data-lucide="send"></i> Transfer Now
                    </button>
                `,
                onOpen: () => {
                    lucide.createIcons();
                    document.getElementById('transfer-reco-email')?.focus();

                    document.getElementById('btn-transfer-reco')?.addEventListener('click', async () => {
                        const email = document.getElementById('transfer-reco-email')?.value?.trim();
                        if (!email) {
                            Toast.warning('Missing Field', 'Please enter a recipient email address.');
                            return;
                        }
                        // Basic email validation
                        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
                            Toast.warning('Invalid Email', 'Please enter a valid email address.');
                            return;
                        }

                        const btn = document.getElementById('btn-transfer-reco');
                        btn.disabled = true;
                        btn.innerHTML = '<i data-lucide="loader" class="spin"></i> Transferring...';
                        lucide.createIcons({ nodes: [btn] });

                        try {
                            await API.post(`/batches/${this._currentBatchId}/forward-dispute`, {
                                party_id: partyId,
                                template_id: forwardTpl?.template_id || '',
                                to_email: email
                            });
                            Modal.close();
                            Toast.success('Transferred', `Dispute details for ${partyName} transferred to ${email}.`);
                            this.renderDetail(this._currentBatchId);
                        } catch (err) {
                            Toast.error('Transfer Failed', err.message);
                            btn.disabled = false;
                            btn.innerHTML = '<i data-lucide="send"></i> Transfer Now';
                            lucide.createIcons({ nodes: [btn] });
                        }
                    });
                },
            });
        } catch (err) {
            Toast.error('Error', err.message);
        }
    },

    // ── Upload Reco Docs (Self Reconcile) ──────────────
    uploadRecoDocs(partyId, partyName, onSuccess = null) {
        document.querySelectorAll('.action-dropdown').forEach(d => d.style.display = 'none');
        
        const input = document.createElement('input');
        input.type = 'file';
        input.multiple = true;
        
        input.onchange = async (e) => {
            const files = e.target.files;
            if (!files.length) return;
            
            try {
                Toast.info('Uploading...', `Uploading ${files.length} reconciliation document(s)...`);
                
                for (let i = 0; i < files.length; i++) {
                    const formData = new FormData();
                    formData.append('file', files[i]);
                    await API.uploadRecoDocs(partyId, formData);
                }
                
                Toast.success('Uploaded', `${files.length} document(s) uploaded successfully.`);

                if (onSuccess) {
                    onSuccess();
                } else {
                    this.renderDetail(this._currentBatchId);
                }
            } catch (err) {
                Toast.error('Upload Error', err.message);
            }
        };
        
        input.click();
    },

    // ── Render Reply Cell ───────────────────────────────
    _renderReplyCell(party) {
        if (!party.reply_date) {
            return `<span style="color:var(--color-neutral-300);font-size:12px;">—</span>`;
        }

        // Pick icon + colour based on detected status
        const statusMeta = {
            confirmed: { icon: 'check-circle', color: 'var(--color-success-600)', bg: 'var(--color-success-50)', border: 'var(--color-success-200)', label: 'Confirmed' },
            disputed: { icon: 'alert-circle', color: 'var(--color-danger-600)', bg: 'var(--color-danger-50)', border: 'var(--color-danger-200)', label: 'Diff Noted' },
            replied: { icon: 'mail', color: 'var(--color-warning-600)', bg: 'var(--color-warning-50)', border: 'var(--color-warning-200)', label: 'Replied' },
            reminder_sent: { icon: 'mail', color: 'var(--color-neutral-500)', bg: 'var(--color-neutral-50)', border: 'var(--color-neutral-200)', label: 'Reply' },
        };
        const meta = statusMeta[party.status] || statusMeta['replied'];
        const dateStr = Components.formatDate(party.reply_date);

        return `
            <button
                onclick="event.stopPropagation(); BatchesPage.openPartyMasterCard('${party.party_id}', 'trail')"
                title="View email trail for ${(party.party_name || '').replace(/"/g, '&quot;')}"
                style="
                    display:inline-flex; align-items:center; gap:5px;
                    padding:3px 9px 3px 7px;
                    background:${meta.bg}; border:1px solid ${meta.border};
                    border-radius:var(--radius-full); cursor:pointer;
                    font-size:11px; font-weight:600; color:${meta.color};
                    font-family:var(--font-family);
                    transition:all 0.15s; white-space:nowrap;
                "
                onmouseover="this.style.opacity='0.8'"
                onmouseout="this.style.opacity='1'"
            >
                <i data-lucide="${meta.icon}" style="width:11px;height:11px;flex-shrink:0;"></i>
                ${dateStr}
            </button>`;
    },

    // ── Render Action Buttons ───────────────────────────
    _renderActionButtons(party, isFinalized) {
        const batch = this._currentBatch || {};
        const recoMode = batch.reconciliation_mode || 'mail_to_management';

        // Show action for disputed parties (not yet in reconciliation)
        if (!isFinalized && party.status === 'disputed' && (!party.reconciliation_status || party.reconciliation_status === '')) {
            // STRICT MAPPING: 'self_reconcile' must show Upload reco docs.
            if (recoMode === 'self_reconcile') {
                return `
                    <button 
                        class="btn-action btn-info" 
                        onclick="event.stopPropagation(); BatchesPage.uploadRecoDocs('${party.party_id}', '${(party.party_name || '').replace(/'/g, "\\\\'")}')"
                        title="Upload Reconciliation Documents"
                        style="
                            padding:4px 12px;
                            background:var(--color-info-50);
                            border:1px solid var(--color-info-200);
                            border-radius:var(--radius-md);
                            color:var(--color-info-700);
                            font-size:11px;
                            font-weight:600;
                            cursor:pointer;
                            transition:all 0.15s;
                            display:flex;
                            align-items:center;
                            gap:4px;
                        "
                        onmouseover="this.style.background='var(--color-info-100)'"
                        onmouseout="this.style.background='var(--color-info-50)'"
                    >
                        <i data-lucide="upload" style="width:12px;height:12px;"></i>
                        Upload reco docs
                    </button>`;
            }
            // Auditor mode → "Ask for Reconciliation" (existing flow)
            return `
                <button 
                    class="btn-action btn-warning" 
                    onclick="event.stopPropagation(); BatchesPage.forwardToManagement('${party.party_id}', '${(party.party_name || '').replace(/'/g, "\\\\'")}')"
                    title="Forward to Management for Reconciliation"
                    style="
                        padding:4px 12px;
                        background:var(--color-warning-50);
                        border:1px solid var(--color-warning-200);
                        border-radius:var(--radius-md);
                        color:var(--color-warning-700);
                        font-size:11px;
                        font-weight:600;
                        cursor:pointer;
                        transition:all 0.15s;
                        display:flex;
                        align-items:center;
                        gap:4px;
                    "
                    onmouseover="this.style.background='var(--color-warning-100)'"
                    onmouseout="this.style.background='var(--color-warning-50)'"
                >
                    <i data-lucide="mail-forward" style="width:12px;height:12px;"></i>
                    Ask for Reconciliation
                </button>`;
        }

        // ── Reconciliation In-Progress States ────────────────────
        if (!isFinalized && party.status === 'disputed' && party.reconciliation_status) {

            // Auditor mode: Reco Requested (waiting for management reply)
            if (party.reconciliation_status === 'pending' && !party.reconciliation_response_at) {
                return `
                    <span style="
                        padding:4px 10px;
                        background:var(--color-info-50);
                        border:1px solid var(--color-info-200);
                        border-radius:var(--radius-md);
                        color:var(--color-info-700);
                        font-size:11px;
                        font-weight:600;
                        display:inline-flex;
                        align-items:center;
                        gap:4px;
                    ">
                        <i data-lucide="clock" style="width:11px;height:11px;"></i>
                        Reco Requested
                    </span>`;
            }

            // Auditor mode: Reco Received — needs Approve/Reject
            if (party.reconciliation_status === 'pending' && party.reconciliation_response_at) {
                return `
                    <div style="display:flex;gap:4px;align-items:center;">
                        <button 
                            onclick="event.stopPropagation(); BatchesPage._pmcReconciliationAction('${party.party_id}', 'approve')"
                            title="Approve Reconciliation"
                            style="
                                padding:4px 10px;
                                background:var(--color-success-50);
                                border:1px solid var(--color-success-300);
                                border-radius:var(--radius-md);
                                color:var(--color-success-700);
                                font-size:11px;
                                font-weight:600;
                                cursor:pointer;
                                transition:all 0.15s;
                                display:flex;
                                align-items:center;
                                gap:3px;
                                animation: pulse-soft 2s infinite;
                            "
                        >
                            <i data-lucide="check" style="width:11px;height:11px;"></i>
                            Approve
                        </button>
                        <button 
                            onclick="event.stopPropagation(); BatchesPage._pmcReconciliationAction('${party.party_id}', 'reject')"
                            title="Reject Reconciliation"
                            style="
                                padding:4px 10px;
                                background:var(--color-danger-50);
                                border:1px solid var(--color-danger-300);
                                border-radius:var(--radius-md);
                                color:var(--color-danger-700);
                                font-size:11px;
                                font-weight:600;
                                cursor:pointer;
                                transition:all 0.15s;
                                display:flex;
                                align-items:center;
                                gap:3px;
                            "
                        >
                            <i data-lucide="x" style="width:11px;height:11px;"></i>
                            Reject
                        </button>
                    </div>`;
            }

            // Management mode: Transferred
            if (party.reconciliation_status === 'transferred') {
                return `
                    <span style="
                        padding:4px 10px;
                        background:var(--color-info-50);
                        border:1px solid var(--color-info-200);
                        border-radius:var(--radius-md);
                        color:var(--color-info-700);
                        font-size:11px;
                        font-weight:600;
                        display:inline-flex;
                        align-items:center;
                        gap:4px;
                    ">
                        <i data-lucide="send" style="width:11px;height:11px;"></i>
                        Transferred
                    </span>`;
            }

            // Resolved: Approved
            if (party.reconciliation_status === 'resolved' && party.reconciliation_approved === 1) {
                return `
                    <span style="
                        padding:4px 10px;
                        background:var(--color-success-50);
                        border:1px solid var(--color-success-200);
                        border-radius:var(--radius-md);
                        color:var(--color-success-700);
                        font-size:11px;
                        font-weight:600;
                        display:inline-flex;
                        align-items:center;
                        gap:4px;
                    ">
                        <i data-lucide="check-circle" style="width:11px;height:11px;"></i>
                        ${recoMode === 'self_reconcile' ? 'Resolved' : 'Reco Approved'}
                    </span>`;
            }

            // Resolved: Rejected
            if (party.reconciliation_status === 'resolved' && party.reconciliation_approved === 0) {
                return `
                    <div style="display:flex;gap:4px;align-items:center;">
                        <span style="
                            padding:4px 10px;
                            background:var(--color-danger-50);
                            border:1px solid var(--color-danger-200);
                            border-radius:var(--radius-md);
                            color:var(--color-danger-700);
                            font-size:11px;
                            font-weight:600;
                            display:inline-flex;
                            align-items:center;
                            gap:4px;
                        ">
                            <i data-lucide="x-circle" style="width:11px;height:11px;"></i>
                            Reco Rejected
                        </span>
                        <button 
                            onclick="event.stopPropagation(); BatchesPage._pmcReconciliationAction('${party.party_id}', 're_escalate')"
                            title="Re-escalate to Management"
                            style="
                                padding:4px 8px;
                                background:var(--color-warning-50);
                                border:1px solid var(--color-warning-300);
                                border-radius:var(--radius-md);
                                color:var(--color-warning-700);
                                font-size:11px;
                                font-weight:600;
                                cursor:pointer;
                                transition:all 0.15s;
                                display:flex;
                                align-items:center;
                                justify-content:center;
                            "
                        >
                            <i data-lucide="mail" style="width:13px;height:13px;"></i>
                        </button>
                    </div>`;
            }
        }

        // Only show action buttons if party has received replies and is not finalized
        if (isFinalized || !party.has_replies || party.status === 'confirmed' || party.status === 'disputed') {
            return `<span style="color:var(--color-neutral-300);font-size:12px;">—</span>`;
        }

        // Show direct action buttons for parties with replies that need manual review
        if (party.status === 'replied') {
            return `
                <div style="display:flex;gap:6px;align-items:center;">
                    <button 
                        class="btn-action btn-confirm" 
                        onclick="event.stopPropagation(); BatchesPage.confirmParty('${party.party_id}', '${(party.party_name || '').replace(/'/g, "\\\\'")}')"
                        title="Mark as Confirmed"
                        style="
                            padding:4px 12px;
                            background:var(--color-success-50);
                            border:1px solid var(--color-success-200);
                            border-radius:var(--radius-md);
                            color:var(--color-success-700);
                            font-size:11px;
                            font-weight:600;
                            cursor:pointer;
                            transition:all 0.15s;
                            display:flex;
                            align-items:center;
                            gap:4px;
                        "
                        onmouseover="this.style.background='var(--color-success-100)'"
                        onmouseout="this.style.background='var(--color-success-50)'"
                    >
                        <i data-lucide="check" style="width:12px;height:12px;"></i>
                        Confirmed
                    </button>
                    <button 
                        class="btn-action btn-dispute" 
                        onclick="event.stopPropagation(); BatchesPage.disputeParty('${party.party_id}', '${(party.party_name || '').replace(/'/g, "\\\\'")}')"
                        title="Mark as Not Confirmed"
                        style="
                            padding:4px 12px;
                            background:var(--color-danger-50);
                            border:1px solid var(--color-danger-200);
                            border-radius:var(--radius-md);
                            color:var(--color-danger-700);
                            font-size:11px;
                            font-weight:600;
                            cursor:pointer;
                            transition:all 0.15s;
                            display:flex;
                            align-items:center;
                            gap:4px;
                        "
                        onmouseover="this.style.background='var(--color-danger-100)'"
                        onmouseout="this.style.background='var(--color-danger-50)'"
                    >
                        <i data-lucide="x" style="width:12px;height:12px;"></i>
                        Not Confirmed
                    </button>
                </div>`;
        }

        // No action buttons for other statuses
        return `<span style="color:var(--color-neutral-300);font-size:12px;">—</span>`;
    },

    // ══════════════════════════════════════════════════
    // ── PARTY MASTER CARD — Slide-over panel ──────────
    // ══════════════════════════════════════════════════

    /** Open the Party Master Card panel for a given party.
     *  @param {string} partyId
     *  @param {string} [initialTab='overview'] - Tab to activate on open ('overview'|'trail'|'actions')
     */
    async openPartyMasterCard(partyId, initialTab = 'overview') {
        // Don't double-open if already open for same party
        if (document.getElementById('pmc-overlay')) {
            // If same party clicked, do nothing; if different, close & reopen
            const current = document.getElementById('pmc-overlay').dataset.partyId;
            if (current === partyId) return;
            this._closePMC();
            await new Promise(r => setTimeout(r, 200));
        }

        // Inject overlay + panel into DOM
        const overlay = document.createElement('div');
        overlay.id = 'pmc-overlay';
        overlay.className = 'pmc-overlay';
        overlay.dataset.partyId = partyId;
        overlay.innerHTML = `
            <div class="pmc-panel" id="pmc-panel">
                <!-- Header slot with skeleton -->
                <div id="pmc-header-slot">
                    <div class="pmc-header" style="height:140px;">
                        <div class="pmc-skeleton" style="height:24px;width:60%;margin-bottom:12px;"></div>
                        <div class="pmc-skeleton" style="height:16px;width:40%;opacity:0.6;"></div>
                        <div class="pmc-metrics-row" style="margin-top:20px;">
                            <div class="pmc-skeleton" style="height:50px;"></div>
                            <div class="pmc-skeleton" style="height:50px;"></div>
                            <div class="pmc-skeleton" style="height:50px;"></div>
                        </div>
                    </div>
                </div>

                <!-- Tabs (Floating Island Design) -->
                <div class="pmc-tabs-container">
                    <div class="pmc-tabs" id="pmc-tabs">
                        <button class="pmc-tab pmc-tab-active" data-tab="overview" onclick="BatchesPage._pmcSwitchTab('overview')">
                            <i data-lucide="layout" style="width:14px;height:14px;"></i> Overview
                        </button>
                        <button class="pmc-tab" data-tab="trail" onclick="BatchesPage._pmcSwitchTab('trail')">
                            <i data-lucide="history" style="width:14px;height:14px;"></i> Email Trail
                        </button>
                        <button class="pmc-tab" data-tab="actions" onclick="BatchesPage._pmcSwitchTab('actions')">
                            <i data-lucide="zap" style="width:14px;height:14px;"></i> Actions
                        </button>
                    </div>
                </div>

                <!-- content panes -->
                <div class="pmc-content" id="pmc-content">
                    <div id="pmc-loading" class="pmc-loading">
                        <div class="spinner" style="width:24px;height:24px;border-width:3px;border-color:var(--color-primary-500) transparent transparent transparent;"></div>
                        <span style="font-weight:600;color:var(--color-neutral-600);">Preparing dashboard…</span>
                    </div>
                    <div id="pmc-pane-overview" class="pmc-pane" style="display:none"></div>
                    <div id="pmc-pane-trail"    class="pmc-pane" style="display:none"></div>
                    <div id="pmc-pane-actions"  class="pmc-pane" style="display:none"></div>
                </div>
                <div class="pmc-footer" id="pmc-footer"></div>
            </div>
        `;
        document.body.appendChild(overlay);

        // Close on backdrop click
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) this._closePMC();
        });

        // Close on Escape
        this._pmcEscHandler = (e) => { if (e.key === 'Escape') this._closePMC(); };
        document.addEventListener('keydown', this._pmcEscHandler);

        // Animate in
        requestAnimationFrame(() => {
            overlay.classList.add('pmc-visible');
            lucide.createIcons({ nodes: [overlay] });
        });

        // Fetch data in parallel
        try {
            const [party, emailTrail] = await Promise.all([
                API.getParty(partyId),
                API.getPartyEmailTrail(partyId).catch(() => []),
            ]);

            // Hide loading
            const loadingEl = document.getElementById('pmc-loading');
            if (loadingEl) loadingEl.style.display = 'none';

            // Render header
            this._renderPMCHeader(party);

            // Render panes
            this._renderPMCOverview(party, emailTrail);
            this._renderPMCTrail(emailTrail, party);
            this._renderPMCActions(party);

            // Render footer
            this._renderPMCFooter(party);

            // Show the requested pane (default: overview, or 'trail' when opened from reply date)
            this._pmcSwitchTab(initialTab);

            lucide.createIcons({ nodes: [document.getElementById('pmc-panel')] });

        } catch (err) {
            const loading = document.getElementById('pmc-loading');
            if (loading) loading.innerHTML = `
                <div style="text-align:center;color:var(--color-danger-500);">
                    <i data-lucide="alert-circle" style="width:32px;height:32px;display:block;margin:0 auto 10px;"></i>
                    <p style="font-size:13px;">Failed to load party: ${err.message}</p>
                </div>`;
            lucide.createIcons({ nodes: [document.getElementById('pmc-panel')] });
        }
    },

    _closePMC() {
        const overlay = document.getElementById('pmc-overlay');
        if (!overlay) return;
        overlay.classList.remove('pmc-visible');
        if (this._pmcEscHandler) document.removeEventListener('keydown', this._pmcEscHandler);
        setTimeout(() => overlay.remove(), 320);
    },

    _pmcSwitchTab(tab) {
        document.querySelectorAll('.pmc-tab').forEach(t => t.classList.toggle('pmc-tab-active', t.dataset.tab === tab));
        document.querySelectorAll('.pmc-pane').forEach(p => p.style.display = 'none');
        const pane = document.getElementById(`pmc-pane-${tab}`);
        if (pane) pane.style.display = 'block';
    },

    _renderPMCHeader(party) {
        const slot = document.getElementById('pmc-header-slot');
        if (!slot) return;
        const balance = Components.formatCurrency(party.balance_amount);
        const btype = party.balance_type || 'Dr';

        // Calculate percentages or activity indicators if desired
        slot.innerHTML = `
            <div class="pmc-header">
                <div class="pmc-header-top">
                    <div style="min-width:0;">
                        <p class="pmc-party-name">${party.party_name || 'Unknown Party'}</p>
                        <div class="pmc-party-email">
                            <i data-lucide="at-sign" style="width:12px;height:12px;opacity:0.8;"></i>
                            ${party.email || '<em>No email address configured</em>'}
                        </div>
                    </div>
                    <button class="pmc-close-btn" onclick="BatchesPage._closePMC()" title="Close (Esc)">
                        <i data-lucide="x" style="width:18px;height:18px;"></i>
                    </button>
                </div>
                
                <div class="pmc-metrics-row">
                    <div class="pmc-metric-card">
                        <div class="pmc-metric-label">Total Balance</div>
                        <div class="pmc-metric-value">${balance} <span style="font-size:12px;opacity:0.8;">${btype}</span></div>
                    </div>
                    <div class="pmc-metric-card">
                        <div class="pmc-metric-label">Conf. Status</div>
                        <div class="pmc-metric-value" style="font-size:14px;display:flex;align-items:center;gap:5px;">
                            <span style="width:8px;height:8px;border-radius:50%;background:${party.status === 'confirmed' ? '#4ADE80' : party.status === 'disputed' ? '#F87171' : '#FBBF24'}"></span>
                            ${party.status === 'replied' ? 'REPLY RECEIVED' : party.status.replace(/_/g, ' ').toUpperCase()}
                        </div>
                    </div>
                    <div class="pmc-metric-card">
                        <div class="pmc-metric-label">Reminders</div>
                        <div class="pmc-metric-value">${party.reminder_count || 0} <span style="font-size:11px;opacity:0.8;font-weight:400;">SENT</span></div>
                    </div>
                </div>
            </div>
        `;
        lucide.createIcons({ nodes: [slot] });
    },

    _renderPMCOverview(party, emailTrail) {
        const pane = document.getElementById('pmc-pane-overview');
        if (!pane) return;

        const cf = typeof party.custom_fields === 'string'
            ? (() => { try { return JSON.parse(party.custom_fields); } catch { return {}; } })()
            : (party.custom_fields || {});

        const customRows = Object.entries(cf)
            .filter(([k]) => k !== 'confirmation_date')
            .map(([k, v]) => `
                <div class="pmc-info-item">
                    <div class="pmc-info-item-label">${k.replace(/_/g, ' ')}</div>
                    <div class="pmc-info-item-value">${v || '—'}</div>
                </div>`);

        pane.innerHTML = `
            <div class="pmc-section-label">General Information</div>
            <div class="pmc-info-grid">
                <div class="pmc-info-item">
                    <div class="pmc-info-item-label">Status</div>
                    <div class="pmc-info-item-value">${Components.statusTag(party.status)}</div>
                </div>
                <div class="pmc-info-item">
                    <div class="pmc-info-item-label">Ledger Balance</div>
                    <div class="pmc-info-item-value">${Components.formatCurrency(party.balance_amount)} ${party.balance_type || 'Dr'}</div>
                </div>
                <div class="pmc-info-item">
                    <div class="pmc-info-item-label">Party Address</div>
                    <div class="pmc-info-item-value">${party.address || 'Not Provided'}</div>
                </div>
                ${party.gstin ? `<div class="pmc-info-item"><div class="pmc-info-item-label">GSTIN</div><div class="pmc-info-item-value">${party.gstin}</div></div>` : ''}
                ${party.pan ? `<div class="pmc-info-item"><div class="pmc-info-item-label">PAN</div><div class="pmc-info-item-value">${party.pan}</div></div>` : ''}
                <div class="pmc-info-item">
                    <div class="pmc-info-item-label">Dates (Sent / Reply)</div>
                    <div class="pmc-info-item-value">
                        ${Components.formatDate(party.sent_date) || '—'} 
                        <span style="opacity:0.3;margin:0 4px;">/</span> 
                        ${Components.formatDate(party.reply_date) || '—'}
                    </div>
                </div>
                ${customRows.join('')}
            </div>

            ${party.reply_balance || party.reply_remarks ? `
            <div class="pmc-section-label">Reconciliation Data</div>
            <div class="pmc-info-grid">
                <div class="pmc-info-item">
                    <div class="pmc-info-item-label">Confirm Balance</div>
                    <div class="pmc-info-item-value" style="color:var(--color-primary-600);">${party.reply_balance || '—'}</div>
                </div>
                <div class="pmc-info-item">
                    <div class="pmc-info-item-label">Confirm Status</div>
                    <div class="pmc-info-item-value">${party.reply_status || '—'}</div>
                </div>
                <div class="pmc-info-item" style="grid-column:1/-1;">
                    <div class="pmc-info-item-label">Remarks from Party</div>
                    <div class="pmc-info-item-value" style="font-weight:400; font-style:italic;">"${party.reply_remarks || 'No remarks provided'}"</div>
                </div>
            </div>` : ''}

            <div class="pmc-section-label">Evidence & Assets</div>
            <div class="pmc-vault-banner">
                <div class="pmc-vault-icon">
                    <i data-lucide="shield-check" style="width:24px;height:24px;"></i>
                </div>
                <div style="flex:1;">
                    <p style="font-size:14px;font-weight:700;margin:0 0 2px;">Evidence Vault Access</p>
                    <p style="font-size:12px;color:var(--color-neutral-500);margin:0;">Manage attachments and legal evidence for this party.</p>
                </div>
                <button class="pmc-action-btn pmc-btn-secondary" onclick="const safeParty = ('${party.party_name}'.replace(/[^a-zA-Z0-9 _\\-\\.\\(\\)]/g, '')).trim() || 'Unknown'; App.navigate('/evidence/' + encodeURIComponent('${party.batch_id}') + '/' + encodeURIComponent(safeParty)); BatchesPage._closePMC();" style="border:none;background:#fff;box-shadow:var(--shadow-sm);">
                    <i data-lucide="external-link" style="width:14px;height:14px;"></i> Open
                </button>
            </div>
        `;
        lucide.createIcons({ nodes: [pane] });
    },

    _renderPMCTrail(emailTrail, party) {
        const pane = document.getElementById('pmc-pane-trail');
        if (!pane) return;

        if (!emailTrail || emailTrail.length === 0) {
            pane.innerHTML = `
                <div class="pmc-trail-empty">
                    <i data-lucide="inbox" style="width:48px;height:48px;margin:0 auto 16px;display:block;color:var(--color-neutral-200);"></i>
                    <p style="font-size:15px;font-weight:700;color:var(--color-neutral-700);margin:0;">No conversation history</p>
                    <p style="font-size:13px;margin:8px 0 0;color:var(--color-neutral-400);">Outgoing and incoming emails will appear here chronologically.</p>
                </div>`;
            lucide.createIcons({ nodes: [pane] });
            return;
        }

        const sortedTrail = [...emailTrail].sort((a, b) => (b.created_at || "").localeCompare(a.created_at || ""));

        pane.innerHTML = `
            <div style="position:relative;">
                ${sortedTrail.map(email => {
            const isOut = email.direction === 'outbound';
            const dateStr = Components.formatDate(email.created_at);
            const attachmentsHtml = (email.attachments && email.attachments.length > 0)
                ? `
                        <div class="pmc-trail-attachments">
                            ${email.attachments.map(att => `
                                <a href="/api/evidence/download/${att.attachment_id}" class="pmc-trail-attachment-link" target="_blank" title="${att.original_filename}">
                                    <i data-lucide="file-text" style="width:12px;height:12px;"></i>
                                    <span>${att.original_filename}</span>
                                </a>
                            `).join('')}
                        </div>`
                : '';

            const typeLabel = email.email_type === 'reminder' ? 'Reminder'
                : email.email_type === 'initial' ? 'Initial'
                    : email.email_type === 'reconciliation' ? 'Reconciliation'
                        : email.email_type === 'custom' ? 'Custom Mail'
                            : isOut ? 'Sent' : 'Received';

            return `
                    <div class="pmc-trail-item">
                        <div class="pmc-trail-avatar ${isOut ? 'avatar-out' : 'avatar-in'}">
                            <i data-lucide="${isOut ? 'send' : 'mail-check'}" style="width:16px;height:16px;"></i>
                        </div>
                        <div class="pmc-trail-body">
                            <div class="pmc-trail-card">
                                <div class="pmc-trail-card-header">
                                    <span class="pmc-trail-direction-badge ${isOut ? 'badge-sent' : 'badge-received'}">
                                         ${typeLabel}
                                    </span>
                                    <span class="pmc-trail-date">${dateStr}</span>
                                </div>
                                <div class="pmc-trail-card-body">
                                    <div class="pmc-trail-subject">${email.subject || '(No Subject)'}</div>
                                    <div class="pmc-trail-from">${isOut ? 'To: ' + (email.to_email || '—') : 'From: ' + (email.from_email || '—')}</div>
                                    ${(email.body || email.body_preview)
                    ? `<div class="pmc-trail-preview">${(email.body || email.body_preview).replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>')}</div>`
                    : '<p style="font-size:12px;color:var(--color-neutral-400);font-style:italic;margin:0;">No content available</p>'}
                                    
                                    ${attachmentsHtml}
                                </div>
                            </div>
                        </div>
                    </div>`;
        }).join('')}
            </div>
        `;

        lucide.createIcons({ nodes: [pane] });
    },

    _renderPMCActions(party) {
        const pane = document.getElementById('pmc-pane-actions');
        if (!pane) return;
        const isFinalized = this._isFinalized;
        const hasPdf = !!party.sent_pdf_path;

        pane.innerHTML = `
            <div class="pmc-section-label">Quick Management</div>
            <div class="pmc-actions" style="grid-template-columns: repeat(2, 1fr); display: grid;">
                ${!isFinalized && party.status !== 'confirmed' ? `
                <button class="pmc-action-btn pmc-btn-success" onclick="BatchesPage._pmcMarkStatus('${party.party_id}', 'confirmed', '${(party.party_name || '').replace(/'/g, "\\\\'")}')">
                    <i data-lucide="check-circle" style="width:18px;height:18px;"></i>
                    Mark Confirmed
                </button>` : ''}
                ${!isFinalized && party.status !== 'disputed' ? `
                <button class="pmc-action-btn pmc-btn-danger" onclick="BatchesPage._pmcMarkStatus('${party.party_id}', 'disputed', '${(party.party_name || '').replace(/'/g, "\\\\'")}')">
                    <i data-lucide="alert-triangle" style="width:18px;height:18px;"></i>
                    Mark Disputed
                </button>` : ''}
            </div>

            ${party.reconciliation_status === 'pending' ? `
            <div class="pmc-section-label">Reconciliation Response</div>
            <div style="padding:12px;background:var(--color-info-50);border:1px solid var(--color-info-200);border-radius:8px;margin-bottom:12px;">
                <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px;">
                    <i data-lucide="clock-4" style="width:16px;height:16px;color:var(--color-info-600);"></i>
                    <span style="font-size:12px;font-weight:600;color:var(--color-info-700);">Reconciliation Pending</span>
                </div>
                <div style="font-size:11px;color:var(--color-info-600);margin-bottom:12px;">
                    Forwarded to management on ${party.reconciliation_forwarded_at ? new Date(party.reconciliation_forwarded_at).toLocaleDateString() : 'Unknown'}. 
                    Take action when you receive a response.
                </div>
                <div class="pmc-actions" style="grid-template-columns: repeat(2, 1fr); display: grid; gap:8px;">
                    <button class="pmc-action-btn pmc-btn-success" onclick="BatchesPage._pmcReconciliationAction('${party.party_id}', 'approve')" style="font-size:11px;padding:8px;">
                        <i data-lucide="check" style="width:14px;height:14px;"></i>
                        Approve
                    </button>
                    <button class="pmc-action-btn pmc-btn-danger" onclick="BatchesPage._pmcReconciliationAction('${party.party_id}', 'reject')" style="font-size:11px;padding:8px;">
                        <i data-lucide="x" style="width:14px;height:14px;"></i>
                        Reject
                    </button>
                </div>
            </div>
            ` : ''}

            ${party.reconciliation_status === 'resolved' ? `
            <div class="pmc-section-label">Reconciliation Action</div>
            <div style="padding:12px;background:${party.reconciliation_approved === 1 ? 'var(--color-success-50)' : 'var(--color-danger-50)'};border:1px solid ${party.reconciliation_approved === 1 ? 'var(--color-success-200)' : 'var(--color-danger-200)'};border-radius:8px;margin-bottom:12px;">
                <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px;">
                    <i data-lucide="${party.reconciliation_approved === 1 ? 'check-circle' : 'x-circle'}" style="width:16px;height:16px;color:${party.reconciliation_approved === 1 ? 'var(--color-success-600)' : 'var(--color-danger-600)'};"></i>
                    <span style="font-size:12px;font-weight:600;color:${party.reconciliation_approved === 1 ? 'var(--color-success-700)' : 'var(--color-danger-700)'};">Reconciliation ${party.reconciliation_approved === 1 ? 'Approved' : 'Rejected'}</span>
                </div>
                <div style="font-size:11px;color:${party.reconciliation_approved === 1 ? 'var(--color-success-600)' : 'var(--color-danger-600)'};margin-bottom:12px;">
                    ${party.reconciliation_approved === 1 ? 'You have approved this reconciliation and the party is confirmed. You can still reject it if needed.' : 'You have rejected this reconciliation. You can re-escalate to management.'}
                </div>
                <div class="pmc-actions" style="grid-template-columns: ${party.reconciliation_approved === 1 ? '1fr' : 'repeat(2, 1fr)'}; display: grid; gap:8px;">
                    ${party.reconciliation_approved === 1 ? `
                    <button class="pmc-action-btn pmc-btn-danger" onclick="BatchesPage._pmcReconciliationAction('${party.party_id}', 'reject')" style="font-size:11px;padding:8px;">
                        <i data-lucide="x" style="width:14px;height:14px;"></i>
                        Reject Reconciliation
                    </button>` : `
                    <button class="pmc-action-btn pmc-btn-success" onclick="BatchesPage._pmcReconciliationAction('${party.party_id}', 'approve')" style="font-size:11px;padding:8px;">
                        <i data-lucide="check" style="width:14px;height:14px;"></i>
                        Approve
                    </button>
                    <button class="pmc-action-btn pmc-btn-warning" onclick="BatchesPage._pmcReconciliationAction('${party.party_id}', 're_escalate')" style="font-size:11px;padding:8px;">
                        <i data-lucide="mail" style="width:14px;height:14px;"></i>
                        Re-escalate
                    </button>
                    `}
                </div>
            </div>
            ` : ''}

            ${party.reconciliation_status === 'transferred' ? `
            <div class="pmc-section-label">Reconciliation Transfer</div>
            <div style="padding:12px;background:var(--color-info-50);border:1px solid var(--color-info-200);border-radius:8px;margin-bottom:12px;">
                <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px;">
                    <i data-lucide="send" style="width:16px;height:16px;color:var(--color-info-600);"></i>
                    <span style="font-size:12px;font-weight:600;color:var(--color-info-700);">Transferred for Reconciliation</span>
                </div>
                <div style="font-size:11px;color:var(--color-info-600);margin-bottom:12px;">
                    Dispute details transferred on ${party.reconciliation_forwarded_at ? new Date(party.reconciliation_forwarded_at).toLocaleDateString() : 'Unknown'}. 
                    Mark as reconciled when the reconciliation is complete.
                </div>
                <div class="pmc-actions" style="grid-template-columns: repeat(2, 1fr); display: grid; gap:8px;">
                    <button class="pmc-action-btn pmc-btn-success" onclick="BatchesPage._pmcReconciliationAction('${party.party_id}', 'approve')" style="font-size:11px;padding:8px;">
                        <i data-lucide="check-circle" style="width:14px;height:14px;"></i>
                        Mark Reconciled
                    </button>
                    <button class="pmc-action-btn pmc-btn-danger" onclick="BatchesPage._pmcReconciliationAction('${party.party_id}', 'reject')" style="font-size:11px;padding:8px;">
                        <i data-lucide="x" style="width:14px;height:14px;"></i>
                        Keep Disputed
                    </button>
                </div>
            </div>
            ` : ''}

            ${(this._currentBatch?.reconciliation_mode === 'self_reconcile' && party.status === 'disputed') ? `
            <div class="pmc-section-label">Reconciliation Documents</div>
            <div style="padding:14px;background:var(--color-neutral-50);border:1px solid var(--color-neutral-200);border-radius:10px;margin-bottom:12px;">
                <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px;">
                    <i data-lucide="folder-open" style="width:16px;height:16px;color:var(--color-primary-600);"></i>
                    <span style="font-size:12px;font-weight:600;color:var(--color-neutral-700);">Upload Reco Documents</span>
                    ${party.reconciliation_status === 'resolved' ? `<span style="font-size:10px;padding:2px 8px;background:var(--color-success-100);color:var(--color-success-700);border-radius:999px;font-weight:600;">Resolved — adding more</span>` : ''}
                </div>
                <div style="font-size:11px;color:var(--color-neutral-500);margin-bottom:12px;">
                    ${party.reconciliation_status === 'resolved' 
                        ? 'Reco already marked resolved. You can still attach additional supporting documents.' 
                        : 'Upload reconciliation documents. First upload will mark this party as resolved.'}
                </div>
                <button
                    class="pmc-action-btn pmc-btn-primary"
                    onclick="BatchesPage._pmcUploadRecoDocs('${party.party_id}', '${(party.party_name || '').replace(/'/g, "\\\\'")}')" 
                    style="width:100%;border-radius:10px;font-size:12px;">
                    <i data-lucide="upload" style="width:14px;height:14px;"></i>
                    Choose Files &amp; Upload
                </button>
            </div>
            ` : ''}

            <div class="pmc-section-label">Communication Tools</div>
            <div class="pmc-actions" style="grid-template-columns: repeat(2, 1fr); display: grid;">
                ${!isFinalized && party.email && ['sent', 'reminder_sent'].includes(party.status) ? `
                <button class="pmc-action-btn pmc-btn-warning" onclick="BatchesPage._pmcSendReminder('${party.party_id}', '${(party.party_name || '').replace(/'/g, "\\\\'")}')" style="background:#FFF7ED; border-color:#FFEDD5;">
                    <i data-lucide="bell" style="width:18px;height:18px;"></i>
                    Send Reminder
                </button>` : ''}
                ${!isFinalized && party.email && ['sent', 'send_failed', 'reminder_sent'].includes(party.status) ? `
                <button class="pmc-action-btn pmc-btn-secondary" onclick="BatchesPage._pmcResend('${party.party_id}', '${(party.party_name || '').replace(/'/g, "\\\\'")}')">
                    <i data-lucide="refresh-cw" style="width:18px;height:18px;"></i>
                    Resend Initial
                </button>` : ''}
                <button class="pmc-action-btn pmc-btn-secondary" onclick="BatchesPage.previewEmail('${party.party_id}')">
                    <i data-lucide="search" style="width:18px;height:18px;"></i>
                    Preview Mail
                </button>
                ${hasPdf ? `
                <button class="pmc-action-btn pmc-btn-secondary" onclick="BatchesPage.previewAttachment('${party.party_id}', '${(party.sent_pdf_path || '').split(/[\\/]/).pop()}')">
                    <i data-lucide="file-text" style="width:18px;height:18px;"></i>
                    View PDF
                </button>` : ''}
            </div>
        `;
        lucide.createIcons({ nodes: [pane] });
    },

    _renderPMCFooter(party) {
        const footer = document.getElementById('pmc-footer');
        if (!footer) return;
        footer.innerHTML = `
            <div style="display:flex;gap:10px;margin-left:auto;">
                <button class="pmc-action-btn pmc-btn-secondary" onclick="BatchesPage._closePMC(); BatchesPage.editParty('${party.party_id}')" ${this._isFinalized ? 'disabled style="opacity:0.5;"' : ''}>
                    <i data-lucide="external-link" style="width:14px;height:14px;"></i> View Full Profile
                </button>
                <button class="pmc-action-btn pmc-btn-primary" onclick="BatchesPage._closePMC()" style="padding:10px 24px; border-radius:12px;">
                    Done
                </button>
            </div>
        `;
        lucide.createIcons({ nodes: [footer] });
    },

    // ── PMC Action Helpers ─────────────────────────────
    _pmcMarkStatus(partyId, status, partyName) {
        this._closePMC();
        setTimeout(() => this.markPartyStatus(partyId, status, partyName), 200);
    },

    _pmcSendReminder(partyId, partyName) {
        this._closePMC();
        setTimeout(() => this.sendReminderToParty(partyId, partyName), 200);
    },

    _pmcResend(partyId, partyName) {
        this._closePMC();
        setTimeout(() => this.resendToParty(partyId, partyName), 200);
    },

    _pmcReconciliationAction(partyId, action) {
        this._closePMC();
        setTimeout(() => this.handleReconciliationAction(partyId, action), 200);
    },

    _pmcUploadRecoDocs(partyId, partyName) {
        // Upload from inside the master card — refresh PMC in-place instead of full page reload
        this.uploadRecoDocs(partyId, partyName, async () => {
            this._closePMC();
            await new Promise(r => setTimeout(r, 320));
            // Refresh the full detail so counts update, then re-open master card
            await this.renderDetail(this._currentBatchId);
            this.openPartyMasterCard(partyId, 'actions');
        });
    },

    async handleReconciliationAction(partyId, action) {
        const party = this._currentParties.find(p => p.party_id === partyId);
        if (!party) {
            Toast.error('Error', 'Party not found');
            return;
        }

        const actionLabels = {
            'approve': 'Approve Reconciliation',
            'reject': 'Reject Reconciliation',
            're_escalate': 'Re-escalate to Management'
        };

        const actionMessages = {
            'approve': 'Are you sure you want to approve this reconciliation? The party will be marked as confirmed.',
            'reject': 'Are you sure you want to reject this reconciliation? The party will remain disputed.',
            're_escalate': 'Re-escalate this dispute to management with a new message?'
        };

        if (action === 're_escalate') {
            // Show re-escalation modal with message composition
            Modal.open({
                title: 'Re-escalate to Management',
                size: 'lg',
                body: `
                    <div style="margin-bottom:16px;">
                        <p style="color:var(--color-neutral-600);margin-bottom:12px;">
                            Compose a new message to management regarding <strong>${party.party_name}</strong>:
                        </p>
                    </div>
                    <div class="form-group">
                        <label class="form-label">Escalation Message</label>
                        <textarea class="form-textarea" id="escalation-message" rows="4" 
                                  placeholder="Describe the issue or provide additional context for management..."></textarea>
                    </div>
                    <div class="form-group">
                        <label class="form-label">Internal Notes (Optional)</label>
                        <textarea class="form-textarea" id="escalation-notes" rows="2" 
                                  placeholder="Internal notes for your reference..."></textarea>
                    </div>
                `,
                footer: `
                    <button class="btn btn-secondary" onclick="Modal.close()">Cancel</button>
                    <button class="btn btn-warning" id="btn-escalate">
                        <i data-lucide="mail"></i> Re-escalate
                    </button>
                `
            });

            setTimeout(() => {
                document.getElementById('btn-escalate')?.addEventListener('click', async () => {
                    const btn = document.getElementById('btn-escalate');
                    const escalationMessage = document.getElementById('escalation-message')?.value?.trim();
                    const notes = document.getElementById('escalation-notes')?.value?.trim();

                    if (!escalationMessage) {
                        Toast.warning('Required', 'Please enter an escalation message.');
                        return;
                    }

                    if (btn) {
                        btn.disabled = true;
                        btn.innerHTML = `<div class="spinner" style="width:14px;height:14px;border-width:2px;display:inline-block;vertical-align:middle;margin-right:6px;"></div> Sending...`;
                    }

                    try {
                        await API.reconciliationAction(this._currentBatchId, partyId, {
                            action: 're_escalate',
                            notes: notes,
                            escalation_message: escalationMessage
                        });

                        Modal.close();
                        Toast.success('Re-escalated', 'Party prepared for re-escalation to management.');
                        this.renderDetail(this._currentBatchId);
                    } catch (err) {
                        Toast.error('Error', err.message);
                        if (btn) {
                            btn.disabled = false;
                            btn.innerHTML = `<i data-lucide="mail"></i> Re-escalate`;
                            lucide.createIcons({nodes: [btn]});
                        }
                    }
                });
                lucide.createIcons();
            }, 100);
        } else {
            // Show confirmation modal for approve/reject
            Modal.confirm({
                title: actionLabels[action],
                message: actionMessages[action],
                icon: action === 'approve' ? 'check' : 'x',
                iconType: action === 'approve' ? 'success' : 'danger',
                confirmText: actionLabels[action],
                confirmClass: action === 'approve' ? 'btn-success' : 'btn-danger',
                onConfirm: async () => {
                    try {
                        await API.reconciliationAction(this._currentBatchId, partyId, {
                            action: action,
                            notes: `${actionLabels[action]} by user`
                        });

                        Toast.success('Updated', `Reconciliation ${action}d successfully.`);
                        this.renderDetail(this._currentBatchId);
                    } catch (err) {
                        Toast.error('Error', err.message);
                    }
                }
            });
        }
    },

    async _pmcSendMail(partyId) {
        const subject = document.getElementById('pmc-mail-subject')?.value?.trim();
        const body = document.getElementById('pmc-mail-body')?.value?.trim();
        const mail_type = document.getElementById('pmc-mail-type')?.value || 'custom';
        const attach_pdf = false;

        if (!subject) { Toast.warning('Required', 'Please enter a subject.'); return; }
        if (!body) { Toast.warning('Required', 'Please enter a message body.'); return; }

        const btn = document.getElementById('pmc-send-btn');
        if (btn) { btn.disabled = true; btn.innerHTML = '<i data-lucide="loader" class="spin" style="width:13px;height:13px;"></i> Sending…'; lucide.createIcons({ nodes: [btn] }); }

        try {
            await API.sendPartyMail(partyId, { subject, body, mail_type, attach_pdf });
            Toast.success('Email Sent', 'Your message has been sent to the party.');
            // Re-open the card refreshed so trail updates
            this._closePMC();
            setTimeout(() => this.openPartyMasterCard(partyId), 320);
        } catch (err) {
            Toast.error('Send Failed', err.message);
            if (btn) { btn.disabled = false; btn.innerHTML = '<i data-lucide="send" style="width:13px;height:13px;"></i> Send Email'; lucide.createIcons({ nodes: [btn] }); }
        }
    },

    // ── Reminder Panel ────────────────────────────────────────────────────────

    /** Send a reminder to a single party directly (used from PMC send helper) */
    async sendReminderToParty(partyId, partyName) {
        document.querySelectorAll('.action-dropdown').forEach(d => d.style.display = 'none');
        Modal.confirm({
            title: `Send Reminder`,
            message: `Send a follow-up reminder email to <strong>${partyName}</strong>?`,
            icon: 'bell',
            iconType: 'warning',
            confirmText: 'Send Reminder',
            confirmClass: 'btn-primary',
            onConfirm: async () => {
                try {
                    await API.sendReminders(this._currentBatchId, [partyId]);
                    this._showReminderProgressModal(this._currentBatchId, `Sending reminder to ${partyName}…`);
                } catch (err) {
                    Toast.error('Error', err.message);
                }
            },
        });
    },

    /** Open the big Reminder Panel / Modal */
    async openReminderPanel(batchId) {
        // Show loading skeleton while fetching
        Modal.open({
            title: 'Send Reminders',
            size: 'xl',
            body: `<div style="display:flex;align-items:center;justify-content:center;min-height:300px;">
                <div style="text-align:center;">
                    <div class="spinner" style="width:32px;height:32px;margin:0 auto 12px;"></div>
                    <div class="text-sm text-muted">Loading reminder candidates…</div>
                </div>
            </div>`,
            footer: `<button class="btn btn-secondary" onclick="Modal.close()">Cancel</button>`,
        });

        try {
            const resp = await API.getReminderCandidates(batchId);
            const { parties, settings: remSettings, batch: batchInfo } = resp;

            if (!parties || parties.length === 0) {
                const modalBody = document.querySelector('.modal-body');
                if (modalBody) modalBody.innerHTML = `
                    <div style="text-align:center;padding:48px 0;">
                        <div style="width:56px;height:56px;background:var(--color-success-50);border-radius:50%;display:flex;align-items:center;justify-content:center;margin:0 auto 16px;">
                            <i data-lucide="check-circle" style="width:28px;height:28px;color:var(--color-success-500);"></i>
                        </div>
                        <h3 style="margin:0 0 8px;color:var(--color-neutral-800);">All Caught Up!</h3>
                        <p style="color:var(--color-neutral-500);margin:0;">No parties are eligible for a reminder right now.</p>
                        <p style="color:var(--color-neutral-400);font-size:12px;margin-top:8px;">Parties that have already replied, been confirmed, or reached the max reminder limit will not appear here.</p>
                    </div>`;
                lucide.createIcons();
                return;
            }

            // Build the modal content
            const overdueCount = parties.filter(p => p.is_due).length;
            const templateName = batchInfo?.reminder_template_name || 'Default Reminder';

            const panelHtml = `
                <div class="reminder-panel">
                    <!-- Header info bar -->
                    <div class="reminder-panel-info-bar">
                        <div class="reminder-panel-stat">
                            <span class="reminder-panel-stat-val">${parties.length}</span>
                            <span class="reminder-panel-stat-lbl">Eligible</span>
                        </div>
                        <div class="reminder-panel-stat reminder-panel-stat--overdue">
                            <span class="reminder-panel-stat-val">${overdueCount}</span>
                            <span class="reminder-panel-stat-lbl">Overdue</span>
                        </div>
                        <div class="reminder-panel-stat">
                            <span class="reminder-panel-stat-val">${parties.length - overdueCount}</span>
                            <span class="reminder-panel-stat-lbl">Approaching</span>
                        </div>
                        <div class="reminder-panel-template-badge">
                            <i data-lucide="file-text" style="width:12px;height:12px;"></i>
                            Using: <strong>${templateName}</strong>
                        </div>
                    </div>

                    <!-- Controls -->
                    <div class="reminder-panel-controls">
                        <div style="display:flex;gap:8px;align-items:center;">
                            <button class="btn btn-sm btn-secondary" onclick="BatchesPage._reminderSelectAll(true)" style="font-size:11px;padding:4px 10px;">
                                <i data-lucide="check-square" style="width:12px;height:12px;"></i> Select All
                            </button>
                            <button class="btn btn-sm btn-secondary" onclick="BatchesPage._reminderSelectAll(false)" style="font-size:11px;padding:4px 10px;">
                                <i data-lucide="square" style="width:12px;height:12px;"></i> Deselect All
                            </button>
                        </div>
                        <label class="reminder-overdue-toggle">
                            <input type="checkbox" id="rem-overdue-only" onchange="BatchesPage._toggleReminderOverdueOnly(this.checked)">
                            <span>Show only overdue</span>
                        </label>
                    </div>

                    <!-- Table -->
                    <div class="reminder-panel-table-wrap">
                        <table class="reminder-table" id="reminder-candidates-table">
                            <thead>
                                <tr>
                                    <th class="cell-checkbox"><input type="checkbox" id="rem-select-all" onchange="BatchesPage._reminderSelectAll(this.checked)"></th>
                                    <th>Party Name</th>
                                    <th>Email</th>
                                    <th style="text-align:center;">Status</th>
                                    <th style="text-align:center;">Days Since Email</th>
                                    <th style="text-align:center;">Since Last Contact</th>
                                    <th style="text-align:center;">Next Reminder</th>
                                    <th style="text-align:center;">Preview</th>
                                </tr>
                            </thead>
                            <tbody id="reminder-candidates-tbody">
                                ${parties.map(p => this._buildReminderRow(p, remSettings)).join('')}
                            </tbody>
                        </table>
                    </div>

                    <!-- Selection counter -->
                    <div class="reminder-panel-footer-info">
                        <span id="rem-selected-count">All ${parties.length} selected</span>
                    </div>
                </div>
            `;

            // Store candidates for use in sub-functions
            this._reminderCandidates = parties;
            this._reminderBatchId = batchId;
            this._reminderSettings = remSettings;

            const modalBody = document.querySelector('.modal-body');
            const modalFooter = document.querySelector('.modal-footer');
            if (modalBody) modalBody.innerHTML = panelHtml;
            if (modalFooter) modalFooter.innerHTML = `
                <button class="btn btn-secondary" onclick="Modal.close()">Cancel</button>
                <button class="btn btn-reminder" id="btn-do-send-reminders" onclick="BatchesPage._sendSelectedReminders()">
                    <i data-lucide="bell"></i>
                    <span id="rem-send-btn-text">Send Reminders to All ${parties.length}</span>
                </button>
            `;
            lucide.createIcons();

            // Wire up select-all header checkbox
            setTimeout(() => {
                this._updateReminderSelectionCount();
                // Individual checkbox change → update counter
                document.getElementById('reminder-candidates-tbody')?.addEventListener('change', () => {
                    this._updateReminderSelectionCount();
                });
            }, 100);

        } catch (err) {
            const modalBody = document.querySelector('.modal-body');
            if (modalBody) modalBody.innerHTML = `<div class="alert alert-danger">${err.message}</div>`;
        }
    },

    _buildReminderRow(p, remSettings) {
        const overdueDay = remSettings?.['reminder_days_l' + p.next_reminder_level] || p.threshold_days || 7;
        const dueClass = p.is_due ? 'reminder-row--overdue' : (p.days_since_last_contact >= (overdueDay * 0.75) ? 'reminder-row--approaching' : '');

        const daysSinceSent = p.days_since_sent != null ? `${p.days_since_sent}d` : '—';
        const daysSinceLast = p.days_since_last_contact != null ? `${p.days_since_last_contact}d` : '—';

        const duePill = p.is_due
            ? `<span class="reminder-due-pill reminder-due-pill--overdue">Overdue</span>`
            : `<span class="reminder-due-pill">${daysSinceLast} / ${overdueDay}d</span>`;

        return `
        <tr class="reminder-row ${dueClass}" data-party-id="${p.party_id}" data-is-due="${p.is_due}">
            <td class="cell-checkbox"><input type="checkbox" class="rem-cb" value="${p.party_id}" checked></td>
            <td style="font-weight:500;">${p.party_name}${p.is_due ? '<span style="display:inline-block;width:6px;height:6px;border-radius:50%;background:var(--color-danger-500);margin-left:6px;vertical-align:middle;" title="Overdue"></span>' : ''}</td>
            <td style="font-size:12px;color:var(--color-neutral-600);">${p.email}</td>
            <td style="text-align:center;">${Components.statusTag(p.status)}</td>
            <td style="text-align:center;font-size:12px;">${daysSinceSent}</td>
            <td style="text-align:center;">${duePill}</td>
            <td style="text-align:center; vertical-align:middle;">
                <span style="display:inline-flex;align-items:center;justify-content:center;padding:4px 12px;border-radius:9999px;font-size:11px;font-weight:600;white-space:nowrap;${p.next_reminder_level === 1 ? 'background:var(--color-info-50);color:var(--color-info-700);border:1px solid var(--color-info-200);' : p.next_reminder_level === 2 ? 'background:var(--color-warning-50);color:var(--color-warning-700);border:1px solid var(--color-warning-200);' : 'background:var(--color-danger-50);color:var(--color-danger-700);border:1px solid var(--color-danger-200);'}">
                    ${p.reminder_label}
                </span>
            </td>
            <td style="text-align:center;">
                <button class="btn-icon" onclick="event.stopPropagation(); BatchesPage._previewReminderEmail('${p.party_id}', '${p.party_name.replace(/'/g, "&#39;")}')" title="Preview reminder email">
                    <i data-lucide="eye" style="width:14px;height:14px;"></i>
                </button>
            </td>
        </tr>`;
    },

    _reminderSelectAll(checked) {
        document.querySelectorAll('.rem-cb').forEach(cb => cb.checked = checked);
        const headerCb = document.getElementById('rem-select-all');
        if (headerCb) headerCb.checked = checked;
        this._updateReminderSelectionCount();
    },

    _toggleReminderOverdueOnly(overdueOnly) {
        document.querySelectorAll('#reminder-candidates-tbody .reminder-row').forEach(row => {
            const isDue = row.dataset.isDue === 'true';
            row.style.display = overdueOnly && !isDue ? 'none' : '';
        });
        this._updateReminderSelectionCount();
    },

    _updateReminderSelectionCount() {
        const visibleChecked = document.querySelectorAll('#reminder-candidates-tbody .rem-cb:checked').length;
        const totalVisible = document.querySelectorAll('#reminder-candidates-tbody .rem-cb').length;
        const counter = document.getElementById('rem-selected-count');
        if (counter) counter.textContent = `${visibleChecked} of ${totalVisible} selected`;
        const sendBtn = document.getElementById('rem-send-btn-text');
        if (sendBtn) sendBtn.textContent = `Send Reminders to ${visibleChecked} ${visibleChecked === 1 ? 'Party' : 'Parties'}`;
        const doSendBtn = document.getElementById('btn-do-send-reminders');
        if (doSendBtn) doSendBtn.disabled = visibleChecked === 0;
    },

    /** Preview a reminder email for a single party in a modal */
    async _previewReminderEmail(partyId, partyName) {
        const batchId = this._reminderBatchId || this._currentBatchId;
        if (!batchId) return;

        // Show a quick loading toast
        const loadingEl = document.createElement('div');
        loadingEl.style.cssText = 'position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);background:rgba(0,0,0,0.5);color:#fff;padding:16px 32px;border-radius:12px;z-index:10000;font-size:14px;';
        loadingEl.textContent = 'Loading preview…';
        document.body.appendChild(loadingEl);

        try {
            const [data, settings] = await Promise.all([
                API.previewReminder(batchId, partyId),
                App.cachedSettings ? Promise.resolve(App.cachedSettings) : API.getSettings(),
            ]);
            App.cachedSettings = settings;

            const orgName = settings.organization_name || 'Your Firm';
            const fromEmail = settings.email_address || '';

            document.body.removeChild(loadingEl);

            Modal.open({
                title: `Reminder Preview`,
                size: 'xl',
                body: `
                    <div style="margin-bottom:16px;padding-bottom:14px;border-bottom:1px solid var(--color-neutral-100);">
                        <div style="font-size:18px;font-weight:700;color:var(--color-neutral-900);margin-bottom:8px;line-height:1.2;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${partyName}">${partyName}</div>
                        <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
                            <span style="display:inline-flex;align-items:center;padding:4px 12px;border-radius:9999px;font-size:12px;font-weight:600;white-space:nowrap;${data.level === 1 ? 'background:var(--color-info-50);color:var(--color-info-700);border:1px solid var(--color-info-200);' : data.level === 2 ? 'background:var(--color-warning-50);color:var(--color-warning-700);border:1px solid var(--color-warning-200);' : 'background:var(--color-danger-50);color:var(--color-danger-700);border:1px solid var(--color-danger-200);'}">
                                ${data.reminder_label || 'Follow-up'} Reminder
                            </span>
                            <span style="font-size:13px;color:var(--color-neutral-500);">Preview of the email that will be sent to this party</span>
                        </div>
                    </div>
                    <div class="email-preview-shell">
                        <div class="email-preview-chrome">
                            <span class="email-preview-dot" style="background:#ff5f57"></span>
                            <span class="email-preview-dot" style="background:#ffbd2e"></span>
                            <span class="email-preview-dot" style="background:#28c840"></span>
                            <span class="email-preview-url">Reminder — ${orgName}</span>
                        </div>
                        <div class="email-preview-fields">
                            <div class="email-preview-field">
                                <span class="email-preview-field-label">From</span>
                                <span class="email-preview-field-value">${orgName} &lt;${fromEmail}&gt;</span>
                            </div>
                            <div class="email-preview-field">
                                <span class="email-preview-field-label">To</span>
                                <span class="email-preview-field-value"><span class="email-preview-chip">${data.to}</span></span>
                            </div>
                            ${data.cc ? `<div class="email-preview-field">
                                <span class="email-preview-field-label">CC</span>
                                <span class="email-preview-field-value">${data.cc}</span>
                            </div>` : ''}
                            ${data.subject ? `<div class="email-preview-field">
                                <span class="email-preview-field-label">Subject</span>
                                <span class="email-preview-field-value email-preview-subject">${data.subject}</span>
                            </div>` : '<div class="email-preview-field"><span class="email-preview-field-label">Subject</span><span class="email-preview-field-value" style="color:var(--color-neutral-400);font-style:italic;">Thread reply (no new subject)</span></div>'}
                        </div>
                        <div class="email-preview-body-area">
                            <div class="email-preview-body-text" style="background:none;padding:0;border-radius:0">${data.body ? data.body.replace(/\n/g, '<br>') : ''}</div>
                        </div>
                    </div>
                `,
                footer: `
                    <button class="btn btn-secondary" onclick="Modal.close()">Close</button>
                    <button class="btn btn-reminder" onclick="Modal.close(); setTimeout(() => BatchesPage._sendSelectedReminders(['${partyId}']), 200);">
                        <i data-lucide="bell"></i> Send to This Party
                    </button>
                `,
            });
            lucide.createIcons();
        } catch (err) {
            document.body.removeChild(loadingEl);
            Toast.error('Preview Error', err.message);
        }
    },

    /** Collect selected party IDs and trigger the send */
    async _sendSelectedReminders(overridePartyIds = null) {
        const batchId = this._reminderBatchId || this._currentBatchId;
        if (!batchId) return;

        let partyIds;
        if (overridePartyIds) {
            partyIds = overridePartyIds;
        } else {
            partyIds = Array.from(document.querySelectorAll('.rem-cb:checked')).map(cb => cb.value).filter(Boolean);
        }

        if (!partyIds.length) {
            Toast.warning('No Selection', 'Please select at least one party.');
            return;
        }

        try {
            const btn = document.getElementById('btn-do-send-reminders');
            if (btn) { btn.disabled = true; btn.innerHTML = '<i data-lucide="loader-2" class="spin"></i> Starting…'; lucide.createIcons({ nodes: [btn] }); }

            await API.sendReminders(batchId, partyIds);
            Modal.close();
            this._showReminderProgressModal(batchId);
        } catch (err) {
            Toast.error('Send Error', err.message);
            const btn = document.getElementById('btn-do-send-reminders');
            if (btn) { btn.disabled = false; btn.innerHTML = '<i data-lucide="bell"></i> Send Reminders'; lucide.createIcons({ nodes: [btn] }); }
        }
    },

    /** Show the reminder progress modal (same style as send-emails progress) */
    _showReminderProgressModal(batchId, subtitle = null) {
        Modal.open({
            title: 'Sending Reminders',
            body: `
                <div id="rem-progress-container" style="min-height:200px;">
                    ${subtitle ? `<p style="font-size:13px;color:var(--color-neutral-500);margin:0 0 12px;">${subtitle}</p>` : ''}
                    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;">
                        <span id="rem-sp-count" style="font-size:14px;font-weight:600;">Preparing…</span>
                        <span id="rem-sp-pct" style="font-size:13px;color:var(--color-neutral-500);">0%</span>
                    </div>
                    <div style="width:100%;height:8px;background:var(--color-neutral-100);border-radius:4px;overflow:hidden;margin-bottom:12px;">
                        <div id="rem-sp-bar" style="width:0%;height:100%;background:var(--color-warning-500);transition:width 0.4s;border-radius:4px;"></div>
                    </div>
                    <div id="rem-sp-current" style="font-size:12px;color:var(--color-neutral-500);margin-bottom:12px;"></div>
                    <div style="display:flex;gap:16px;margin-bottom:12px;">
                        <span id="rem-sp-sent" style="font-size:12px;color:var(--color-success-600);">✅ Sent: 0</span>
                        <span id="rem-sp-failed" style="font-size:12px;color:var(--color-danger-600);">❌ Failed: 0</span>
                    </div>
                    <div id="rem-sp-results" style="max-height:200px;overflow-y:auto;border:1px solid var(--color-neutral-100);border-radius:var(--radius-md);font-size:12px;"></div>
                </div>
            `,
            footer: `
                <button class="btn btn-secondary" id="rem-sp-cancel-btn" onclick="BatchesPage._cancelReminderSend('${batchId}')">Cancel Send</button>
            `,
        });

        this._reminderPollTimer = setInterval(() => this._pollReminderProgress(batchId), 1500);
    },

    async _pollReminderProgress(batchId) {
        try {
            const data = await API.reminderProgress(batchId);
            if (!data || data.status === 'idle') return;

            const total = data.total || 1;
            const done = (data.sent || 0) + (data.failed || 0);
            const pct = Math.round((done / total) * 100);

            const countEl = document.getElementById('rem-sp-count');
            const pctEl = document.getElementById('rem-sp-pct');
            const barEl = document.getElementById('rem-sp-bar');
            const curEl = document.getElementById('rem-sp-current');
            const sentEl = document.getElementById('rem-sp-sent');
            const failedEl = document.getElementById('rem-sp-failed');
            const resultsEl = document.getElementById('rem-sp-results');

            if (countEl) countEl.textContent = `${done} / ${total}`;
            if (pctEl) pctEl.textContent = `${pct}%`;
            if (barEl) barEl.style.width = `${pct}%`;
            if (curEl && data.status === 'sending') curEl.textContent = `Sending reminder to: ${data.current_party || '…'}`;
            if (sentEl) sentEl.textContent = `✅ Sent: ${data.sent || 0}`;
            if (failedEl) failedEl.textContent = `❌ Failed: ${data.failed || 0}`;

            if (resultsEl && data.results) {
                resultsEl.innerHTML = data.results.map(r => {
                    const icon = r.status === 'sent' ? '✅' : '❌';
                    const color = r.status === 'sent' ? 'var(--color-success-600)' : 'var(--color-danger-600)';
                    const levelTag = r.status === 'sent' && r.reminder_label
                        ? `<span class="reminder-level-badge reminder-level-badge--l${r.level}" style="font-size:9px;margin-left:4px;">${r.reminder_label}</span>`
                        : '';
                    return `<div style="padding:6px 10px;border-bottom:1px solid var(--color-neutral-50);display:flex;justify-content:space-between;align-items:center;">
                        <span>${icon} ${r.party_name || 'Unknown'}${levelTag}</span>
                        <span style="color:${color}">${r.error || r.status}</span>
                    </div>`;
                }).join('');
                resultsEl.scrollTop = resultsEl.scrollHeight;
            }

            if (['complete', 'cancelled', 'error'].includes(data.status)) {
                clearInterval(this._reminderPollTimer);

                if (curEl) curEl.innerHTML = data.status === 'complete'
                    ? `<span style="color:var(--color-success-600);font-weight:600;">✅ All Reminders Sent!</span>`
                    : data.status === 'cancelled'
                        ? `<span style="color:var(--color-warning-600);font-weight:600;">⚠ Send Cancelled</span>`
                        : `<span style="color:var(--color-danger-600);font-weight:600;">❌ Error: ${data.error || 'Unknown'}</span>`;

                if (barEl) barEl.style.background = data.status === 'complete' ? 'var(--color-success-500)' : 'var(--color-warning-500)';

                const cancelBtn = document.getElementById('rem-sp-cancel-btn');
                if (cancelBtn) {
                    cancelBtn.textContent = 'Close';
                    cancelBtn.onclick = () => {
                        Modal.close();
                        this.renderDetail(batchId);
                    };
                }
            }
        } catch (err) {
            // Polling can fail transiently — ignore
        }
    },

    async _cancelReminderSend(batchId) {
        try {
            await API.cancelReminders(batchId);
            Toast.info('Cancellation', 'Cancel request sent.');
        } catch (err) {
            Toast.error('Error', err.message);
        }
    },
};


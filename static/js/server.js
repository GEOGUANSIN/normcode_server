/**
 * NormCode Server UI JavaScript
 * Handles all client-side logic for the unified dashboard
 */

// ==================================================================
// Global State
// ==================================================================

const API = window.location.origin + '/api';
let plans = {};
let selectedPlanId = null;
let events = [];
let stats = { runs_started: 0, runs_completed: 0, inferences_executed: 0 };
let activeRuns = {};
let eventSource = null;

// ==================================================================
// Tab Management
// ==================================================================

document.querySelectorAll('.tab').forEach(tab => {
    tab.addEventListener('click', () => {
        document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
        document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
        tab.classList.add('active');
        document.getElementById(tab.dataset.tab + 'Panel').classList.add('active');
    });
});

// ==================================================================
// Plans Management
// ==================================================================

async function fetchPlans() {
    try {
        const resp = await fetch(`${API}/plans`);
        const data = await resp.json();
        plans = {};
        data.forEach(p => plans[p.id] = p);
        renderPlans(data);
        document.getElementById('statPlans').textContent = data.length;
    } catch (e) {
        showToast('Failed to fetch plans', 'error');
    }
}

function renderPlans(list) {
    const el = document.getElementById('plansList');
    if (!list.length) {
        el.innerHTML = '<div class="empty-state">No plans deployed</div>';
        return;
    }
    el.innerHTML = list.map(p => `
        <div class="plan-item ${p.id === selectedPlanId ? 'selected' : ''}" onclick="selectPlan('${p.id}')">
            <div class="plan-name">${p.name || 'Unnamed'}</div>
            <div class="plan-id">${p.id.slice(0, 16)}</div>
        </div>
    `).join('');
}

function selectPlan(id) {
    selectedPlanId = id;
    document.getElementById('runBtn').disabled = false;
    document.getElementById('removeBtn').disabled = false;
    renderPlans(Object.values(plans));
}

async function removePlan() {
    if (!selectedPlanId || !confirm('Remove this plan? This cannot be undone.')) return;
    try {
        const resp = await fetch(`${API}/plans/${selectedPlanId}`, { method: 'DELETE' });
        if (resp.ok) {
            showToast('Plan removed', 'success');
            selectedPlanId = null;
            document.getElementById('runBtn').disabled = true;
            document.getElementById('removeBtn').disabled = true;
            fetchPlans();
        } else {
            const err = await resp.json();
            showToast(err.detail || 'Failed to remove', 'error');
        }
    } catch (e) {
        showToast('Error: ' + e.message, 'error');
    }
}

// ==================================================================
// Deploy Modal
// ==================================================================

let currentDeployTab = 'upload';
let selectedFile = null;

function showDeployModal() {
    const modal = document.getElementById('deployModal');
    modal.classList.remove('hidden');
    modal.style.display = 'flex';
    resetDeployModal();
}

function hideDeployModal() {
    const modal = document.getElementById('deployModal');
    modal.classList.add('hidden');
    modal.style.display = 'none';
    resetDeployModal();
}

function resetDeployModal() {
    selectedFile = null;
    document.getElementById('uploadStatus').classList.add('hidden');
    document.getElementById('uploadProgressBar').style.width = '0%';
    document.getElementById('deployPath').value = '';
    document.getElementById('deployPlanId').value = '';
    document.getElementById('fileInput').value = '';
    document.getElementById('deployBtn').disabled = false;
    document.getElementById('deployBtn').textContent = 'Deploy';
}

function switchDeployTab(tab) {
    currentDeployTab = tab;
    document.querySelectorAll('.deploy-tab').forEach(t => {
        t.classList.toggle('active', t.dataset.deployTab === tab);
    });
    document.getElementById('uploadPanel').classList.toggle('active', tab === 'upload');
    document.getElementById('pathPanel').classList.toggle('active', tab === 'path');
}

// File upload handling
const uploadZone = document.getElementById('uploadZone');

uploadZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    uploadZone.classList.add('dragover');
});

uploadZone.addEventListener('dragleave', () => {
    uploadZone.classList.remove('dragover');
});

uploadZone.addEventListener('drop', (e) => {
    e.preventDefault();
    uploadZone.classList.remove('dragover');
    const files = e.dataTransfer.files;
    if (files.length && files[0].name.endsWith('.zip')) {
        handleFile(files[0]);
    } else {
        showToast('Please drop a .zip file', 'error');
    }
});

function handleFileSelect(e) {
    if (e.target.files.length) {
        handleFile(e.target.files[0]);
    }
}

function handleFile(file) {
    selectedFile = file;
    document.getElementById('uploadStatus').classList.remove('hidden');
    document.getElementById('uploadFileName').textContent = file.name + ' (' + formatSize(file.size) + ')';
    document.getElementById('uploadProgressBar').style.width = '0%';
}

function formatSize(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

async function deployPlan() {
    const btn = document.getElementById('deployBtn');
    btn.disabled = true;
    btn.textContent = 'Deploying...';
    
    try {
        // Check which method to use based on input content
        const pathValue = document.getElementById('deployPath').value.trim();
        
        if (pathValue) {
            // Path has content, deploy from path
            await deployFromPath();
        } else if (selectedFile) {
            // File is selected, deploy from file
            await deployFromFile();
        } else {
            showToast('Please enter a path or select a zip file', 'error');
        }
    } catch (e) {
        showToast('Error: ' + e.message, 'error');
    } finally {
        btn.disabled = false;
        btn.textContent = 'Deploy';
    }
}

async function deployFromFile() {
    if (!selectedFile) {
        showToast('Please select a zip file', 'error');
        return;
    }
    
    const progressBar = document.getElementById('uploadProgressBar');
    
    // Read file and upload
    const arrayBuffer = await selectedFile.arrayBuffer();
    progressBar.style.width = '30%';
    
    const formData = new FormData();
    formData.append('plan', new Blob([arrayBuffer]), selectedFile.name);
    
    const resp = await fetch(`${API}/plans/deploy-file`, {
        method: 'POST',
        body: formData
    });
    
    progressBar.style.width = '100%';
    
    if (resp.ok) {
        const data = await resp.json();
        showToast(`Plan '${data.plan_id}' deployed successfully`, 'success');
        hideDeployModal();
        fetchPlans();
    } else {
        const err = await resp.json();
        showToast(err.detail || 'Deploy failed', 'error');
    }
}

async function deployFromPath() {
    const path = document.getElementById('deployPath').value.trim();
    if (!path) {
        showToast('Please enter a directory path', 'error');
        return;
    }
    
    const planId = document.getElementById('deployPlanId').value.trim();
    
    const payload = { path };
    if (planId) payload.plan_id = planId;
    
    const resp = await fetch(`${API}/plans/deploy`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    
    if (resp.ok) {
        const data = await resp.json();
        showToast(`Plan '${data.plan_id}' deployed from ${data.source}`, 'success');
        hideDeployModal();
        fetchPlans();
    } else {
        const err = await resp.json();
        showToast(err.detail || 'Deploy failed', 'error');
    }
}

// ==================================================================
// Runs Management
// ==================================================================

async function fetchRuns() {
    try {
        const resp = await fetch(`${API}/runs`);
        const data = await resp.json();
        renderRuns(data);
    } catch (e) {
        console.error('Fetch runs error:', e);
    }
}

function renderRuns(list) {
    const tbody = document.getElementById('runsTable');
    if (!list.length) {
        tbody.innerHTML = '<tr><td colspan="6" class="empty-state">No runs</td></tr>';
        return;
    }
    
    tbody.innerHTML = list.map(r => {
        const plan = plans[r.plan_id];
        const planName = plan?.name || r.plan_id?.slice(0, 8) || '?';
        const prog = r.progress || {};
        const pct = prog.total_count ? Math.round(prog.completed_count / prog.total_count * 100) : 0;
        const started = r.started_at ? new Date(r.started_at).toLocaleTimeString() : '—';
        
        let actions = [];
        // Always add Inspect button for runs with a database
        actions.push(`<button class="btn-inspect" onclick="inspectRun('${r.run_id}')">🔍 Inspect</button>`);
        if (r.status === 'completed') actions.push(`<button class="action-btn" onclick="viewResult('${r.run_id}')">View</button>`);
        if (['running', 'paused'].includes(r.status)) actions.push(`<button class="action-btn danger" onclick="stopRun('${r.run_id}')">Stop</button>`);
        
        return `<tr>
            <td class="mono text-cyan">${r.run_id.slice(0, 12)}</td>
            <td>${planName}</td>
            <td><span class="badge badge-${r.status}">${r.status}</span></td>
            <td><div class="progress-bar"><div class="progress-fill" style="width:${pct}%"></div></div>${prog.completed_count||0}/${prog.total_count||0}</td>
            <td class="text-dim">${started}</td>
            <td>${actions.join(' ')}</td>
        </tr>`;
    }).join('');
}

async function startRun() {
    if (!selectedPlanId) return;
    const llm = document.getElementById('llmSelect').value;
    
    try {
        const resp = await fetch(`${API}/runs`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ plan_id: selectedPlanId, llm_model: llm })
        });
        
        if (resp.ok) {
            const data = await resp.json();
            showToast(`Run started: ${data.run_id.slice(0, 8)}`, 'success');
            fetchRuns();
        } else {
            const err = await resp.json();
            showToast(err.detail || 'Failed', 'error');
        }
    } catch (e) {
        showToast('Error: ' + e.message, 'error');
    }
}

async function stopRun(runId) {
    try {
        await fetch(`${API}/runs/${runId}/stop`, { method: 'POST' });
        showToast('Run stopped', 'success');
        fetchRuns();
    } catch (e) {
        showToast('Error: ' + e.message, 'error');
    }
}

let currentResultData = null;

async function viewResult(runId) {
    try {
        const resp = await fetch(`${API}/runs/${runId}/result`);
        if (!resp.ok) {
            const err = await resp.json();
            showToast(err.detail || 'Failed to load result', 'error');
            return;
        }
        
        const data = await resp.json();
        currentResultData = data;
        showResultModal(data);
    } catch (e) {
        showToast('Error: ' + e.message, 'error');
    }
}

function showResultModal(data) {
    const modal = document.getElementById('resultModal');
    const metaEl = document.getElementById('resultMeta');
    const conceptsEl = document.getElementById('resultConcepts');
    
    // Render metadata
    metaEl.innerHTML = `
        <div class="result-info">
            <div class="info-item">
                <span class="info-label">Run ID</span>
                <span class="info-value mono">${data.run_id || 'N/A'}</span>
            </div>
            <div class="info-item">
                <span class="info-label">Plan ID</span>
                <span class="info-value">${data.plan_id || 'N/A'}</span>
            </div>
            <div class="info-item">
                <span class="info-label">Status</span>
                <span class="badge badge-${data.status}">${data.status || 'N/A'}</span>
            </div>
            ${data.resumed_from ? `
            <div class="info-item">
                <span class="info-label">Resumed From</span>
                <span class="info-value mono">${data.resumed_from.original_run_id?.slice(0,12) || 'N/A'}... (cycle ${data.resumed_from.cycle})</span>
            </div>
            ` : ''}
        </div>
    `;
    
    // Render final concepts
    const concepts = data.final_concepts || [];
    if (!concepts.length) {
        conceptsEl.innerHTML = '<div class="empty-state">No final concepts</div>';
    } else {
        conceptsEl.innerHTML = `
            <h4 class="section-title">Final Concepts (${concepts.length})</h4>
            <div class="concepts-grid">
                ${concepts.map(c => renderConceptCard(c)).join('')}
            </div>
        `;
    }
    
    modal.style.display = 'flex';
}

function renderConceptCard(concept) {
    const hasValue = concept.has_value;
    const shape = concept.shape ? `[${concept.shape.join('×')}]` : '';
    
    let valueDisplay = '';
    if (hasValue && concept.value) {
        // Try to parse and pretty print the value
        let parsed = concept.value;
        try {
            parsed = JSON.parse(concept.value);
        } catch(e) {
            // Keep as string
        }
        
        // Format based on type
        if (typeof parsed === 'string') {
            valueDisplay = `<div class="concept-value concept-value-string">${escapeHtml(parsed)}</div>`;
        } else if (Array.isArray(parsed)) {
            if (parsed.length <= 10) {
                valueDisplay = `<div class="concept-value concept-value-array"><pre>${JSON.stringify(parsed, null, 2)}</pre></div>`;
            } else {
                valueDisplay = `
                    <div class="concept-value concept-value-array">
                        <div class="value-preview">${JSON.stringify(parsed.slice(0, 5))}...</div>
                        <details>
                            <summary>Show all ${parsed.length} items</summary>
                            <pre>${JSON.stringify(parsed, null, 2)}</pre>
                        </details>
                    </div>
                `;
            }
        } else if (typeof parsed === 'object') {
            const keys = Object.keys(parsed);
            if (keys.length <= 5) {
                valueDisplay = `<div class="concept-value concept-value-object"><pre>${JSON.stringify(parsed, null, 2)}</pre></div>`;
            } else {
                valueDisplay = `
                    <div class="concept-value concept-value-object">
                        <div class="value-preview">{${keys.slice(0, 3).join(', ')}... ${keys.length} keys}</div>
                        <details>
                            <summary>Show full object</summary>
                            <pre>${JSON.stringify(parsed, null, 2)}</pre>
                        </details>
                    </div>
                `;
            }
        } else {
            valueDisplay = `<div class="concept-value">${String(parsed)}</div>`;
        }
    } else {
        valueDisplay = `<div class="concept-value concept-value-empty">No value computed</div>`;
    }
    
    return `
        <div class="concept-card ${hasValue ? 'has-value' : 'no-value'}">
            <div class="concept-header">
                <span class="concept-name">${escapeHtml(concept.name)}</span>
                ${shape ? `<span class="concept-shape">${shape}</span>` : ''}
            </div>
            ${valueDisplay}
            <div class="concept-actions">
                <button class="btn btn-xs" onclick="copyConceptValue('${escapeHtml(concept.name)}')">📋 Copy</button>
            </div>
        </div>
    `;
}

function hideResultModal() {
    document.getElementById('resultModal').style.display = 'none';
}

function exportResult() {
    if (!currentResultData) return;
    
    const blob = new Blob([JSON.stringify(currentResultData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `result_${currentResultData.run_id?.slice(0,8) || 'unknown'}_${new Date().toISOString().slice(0,10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('Result exported', 'success');
}

function copyResult() {
    if (!currentResultData) return;
    
    navigator.clipboard.writeText(JSON.stringify(currentResultData, null, 2))
        .then(() => showToast('Result copied to clipboard', 'success'))
        .catch(e => showToast('Failed to copy: ' + e.message, 'error'));
}

function copyConceptValue(conceptName) {
    if (!currentResultData?.final_concepts) return;
    
    const concept = currentResultData.final_concepts.find(c => c.name === conceptName);
    if (!concept || !concept.value) {
        showToast('No value to copy', 'warning');
        return;
    }
    
    navigator.clipboard.writeText(concept.value)
        .then(() => showToast(`Copied "${conceptName}"`, 'success'))
        .catch(e => showToast('Failed to copy: ' + e.message, 'error'));
}

async function clearAllRuns() {
    if (!confirm('Clear ALL runs? This cannot be undone.')) return;
    try {
        await fetch(`${API}/runs`, { method: 'DELETE' });
        showToast('All runs cleared', 'success');
        fetchRuns();
    } catch (e) {
        showToast('Error: ' + e.message, 'error');
    }
}

// ==================================================================
// Event Stream
// ==================================================================

function connectEventStream() {
    eventSource = new EventSource(`${API}/monitor/stream`);
    
    eventSource.onopen = () => {
        document.getElementById('statusDot').classList.add('connected');
        document.getElementById('statusText').textContent = 'Connected';
    };
    
    eventSource.onerror = () => {
        document.getElementById('statusDot').classList.remove('connected');
        document.getElementById('statusText').textContent = 'Disconnected';
        setTimeout(connectEventStream, 3000);
    };
    
    eventSource.onmessage = (e) => {
        try {
            const data = JSON.parse(e.data);
            handleEvent(data);
        } catch {}
    };
}

function handleEvent(data) {
    const type = data.event;
    
    if (type === 'monitor:connected') {
        stats = data.stats || {};
        updateStats();
        return;
    }
    
    // Update stats
    if (type === 'run:started') stats.runs_started = (stats.runs_started || 0) + 1;
    if (type === 'run:completed') { stats.runs_completed = (stats.runs_completed || 0) + 1; fetchRuns(); }
    if (type === 'run:failed') fetchRuns();
    if (type === 'inference:completed') stats.inferences_executed = (stats.inferences_executed || 0) + 1;
    
    updateStats();
    addEvent(data);
}

function updateStats() {
    document.getElementById('statRuns').textContent = stats.runs_started || 0;
    document.getElementById('statCompleted').textContent = stats.runs_completed || 0;
    document.getElementById('statInferences').textContent = stats.inferences_executed || 0;
}

function addEvent(data) {
    events.unshift(data);
    if (events.length > 200) events = events.slice(0, 200);
    document.getElementById('eventCount').textContent = events.length + ' events';
    
    const container = document.getElementById('eventsList');
    const el = document.createElement('div');
    el.className = 'event-item new';
    
    const type = data.event || '?';
    let typeClass = '';
    if (type.startsWith('run:')) typeClass = 'run';
    else if (type.startsWith('inference:')) typeClass = 'inference';
    else if (type.includes('error') || type.includes('failed')) typeClass = 'error';
    
    const time = data.timestamp ? new Date(data.timestamp).toLocaleTimeString() : '';
    const details = [data.run_id?.slice(0,8), data.flow_index, data.concept_name].filter(Boolean).join(' · ');
    
    el.innerHTML = `
        <span class="event-time">${time}</span>
        <span class="event-type ${typeClass}">${type}</span>
        <span class="event-details">${details || '—'}</span>
    `;
    
    container.insertBefore(el, container.firstChild);
    while (container.children.length > 100) container.removeChild(container.lastChild);
}

function clearEvents() {
    events = [];
    document.getElementById('eventsList').innerHTML = '';
    document.getElementById('eventCount').textContent = '0 events';
}

// ==================================================================
// DB Inspector
// ==================================================================

let currentInspectRunId = null;
let currentInspectorView = 'overview';
let currentCheckpoints = [];
let selectedCheckpointCycle = null;

function inspectRun(runId) {
    currentInspectRunId = runId;
    document.getElementById('inspectRunId').textContent = runId.slice(0, 12) + '...';
    
    // Switch to Inspect tab
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
    document.querySelector('[data-tab="inspect"]').classList.add('active');
    document.getElementById('inspectPanel').classList.add('active');
    
    // Hide placeholder, show content
    document.getElementById('inspectorPlaceholder').classList.add('hidden');
    
    // Reset and load overview
    showInspectorView('overview');
}

function showInspectorView(view) {
    currentInspectorView = view;
    
    // Update nav
    document.querySelectorAll('.inspector-nav-item').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.view === view);
    });
    
    // Hide all views
    document.querySelectorAll('.inspector-view').forEach(v => {
        v.classList.remove('active');
        v.classList.add('hidden');
    });
    
    // Show selected view
    const viewEl = document.getElementById(view + 'View');
    if (viewEl) {
        viewEl.classList.remove('hidden');
        viewEl.classList.add('active');
    }
    
    // Load data for view
    if (!currentInspectRunId) return;
    
    switch(view) {
        case 'overview': loadDbOverview(); break;
        case 'executions': loadExecutions(); break;
        case 'checkpoints': loadCheckpoints(); break;
        case 'blackboard': loadBlackboard(); break;
        case 'concepts': loadConcepts(); break;
    }
}

async function loadDbOverview() {
    const runId = currentInspectRunId;
    
    try {
        // Load overview and stats in parallel
        const [overviewResp, statsResp] = await Promise.all([
            fetch(`${API}/runs/${runId}/db/overview`),
            fetch(`${API}/runs/${runId}/db/statistics`)
        ]);
        
        const overview = await overviewResp.json();
        const stats = await statsResp.json();
        
        // Render DB info
        document.getElementById('dbInfo').innerHTML = `
            <div class="info-row"><span class="info-label">Run ID</span><span class="info-value">${runId.slice(0, 16)}...</span></div>
            <div class="info-row"><span class="info-label">DB Size</span><span class="info-value">${formatSize(overview.size_bytes)}</span></div>
            <div class="info-row"><span class="info-label">Tables</span><span class="info-value">${overview.tables?.length || 0}</span></div>
            <div class="info-row"><span class="info-label">Executions</span><span class="info-value">${overview.total_executions || 0}</span></div>
            <div class="info-row"><span class="info-label">Checkpoints</span><span class="info-value">${overview.total_checkpoints || 0}</span></div>
        `;
        
        // Render stats
        document.getElementById('dbStats').innerHTML = `
            <div class="info-row"><span class="info-label">Completed</span><span class="info-value" style="color:var(--accent-green)">${stats.completed || 0}</span></div>
            <div class="info-row"><span class="info-label">Failed</span><span class="info-value" style="color:var(--accent-red)">${stats.failed || 0}</span></div>
            <div class="info-row"><span class="info-label">Cycles</span><span class="info-value">${stats.cycles_completed || 0}</span></div>
            <div class="info-row"><span class="info-label">Unique Concepts</span><span class="info-value">${stats.unique_concepts_inferred || 0}</span></div>
        `;
        
        // Render tables
        const tablesHtml = overview.tables?.map(t => `
            <div class="info-row">
                <span class="info-label">${t.name}</span>
                <span class="info-value">${t.row_count} rows · ${t.columns?.length} cols</span>
            </div>
        `).join('') || '<div class="empty-state">No tables</div>';
        document.getElementById('dbTables').innerHTML = tablesHtml;
        
    } catch (e) {
        document.getElementById('dbInfo').innerHTML = `<div class="text-dim">Error loading: ${e.message}</div>`;
    }
}

let currentExecutions = []; // Store executions for export

async function loadExecutions() {
    const runId = currentInspectRunId;
    const includeLogs = document.getElementById('showLogsCheckbox')?.checked || false;
    
    try {
        // Always fetch with logs for export capability
        const resp = await fetch(`${API}/runs/${runId}/db/executions?include_logs=true&limit=500`);
        const data = await resp.json();
        currentExecutions = data.executions || [];
        
        document.getElementById('execCount').textContent = `${data.total_count} executions`;
        document.getElementById('selectAllExec').checked = false;
        updateExportButton();
        
        const tbody = document.getElementById('execTable');
        if (!currentExecutions.length) {
            tbody.innerHTML = '<tr><td colspan="8" class="empty-state">No executions</td></tr>';
            return;
        }
        
        tbody.innerHTML = currentExecutions.map((e, idx) => {
            const hasLogs = e.log_content && e.log_content.trim();
            const logRow = includeLogs && hasLogs ? `
                <tr class="log-row">
                    <td colspan="8">
                        <details>
                            <summary class="log-summary">View logs (${e.log_content.split('\n').length} lines)</summary>
                            <pre class="log-content">${escapeHtml(e.log_content)}</pre>
                        </details>
                    </td>
                </tr>
            ` : '';
            
            return `
                <tr class="${hasLogs ? 'has-logs' : ''}" data-exec-idx="${idx}">
                    <td class="select-col">
                        <input type="checkbox" class="exec-select" data-idx="${idx}" onchange="updateExportButton()" ${hasLogs ? '' : 'disabled title="No logs"'}>
                    </td>
                    <td class="mono">${e.id}</td>
                    <td>${e.cycle}</td>
                    <td class="mono">${e.flow_index || '—'}</td>
                    <td>${e.inference_type || '—'}</td>
                    <td class="mono" title="${e.concept_inferred}">${(e.concept_inferred || '—').slice(0,20)}</td>
                    <td><span class="badge badge-${e.status}">${e.status}</span></td>
                    <td class="text-dim">
                        ${e.timestamp ? new Date(e.timestamp).toLocaleTimeString() : '—'}
                        ${hasLogs && !includeLogs ? '<span class="log-indicator" title="Has logs - enable Include logs to view">📋</span>' : ''}
                    </td>
                </tr>
                ${logRow}
            `;
        }).join('');
        
    } catch (e) {
        document.getElementById('execTable').innerHTML = `<tr><td colspan="8" class="empty-state">Error: ${e.message}</td></tr>`;
    }
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function toggleSelectAllExec() {
    const selectAll = document.getElementById('selectAllExec').checked;
    document.querySelectorAll('.exec-select:not([disabled])').forEach(cb => {
        cb.checked = selectAll;
    });
    updateExportButton();
}

function updateExportButton() {
    const selected = document.querySelectorAll('.exec-select:checked').length;
    const btn = document.getElementById('exportLogsBtn');
    btn.disabled = selected === 0;
    btn.textContent = selected > 0 ? `📥 Export Selected (${selected})` : '📥 Export Selected';
}

function getSelectedExecutions() {
    const selected = [];
    document.querySelectorAll('.exec-select:checked').forEach(cb => {
        const idx = parseInt(cb.dataset.idx);
        if (currentExecutions[idx]) {
            selected.push(currentExecutions[idx]);
        }
    });
    return selected;
}

function exportSelectedLogs() {
    const selected = getSelectedExecutions();
    if (!selected.length) return;
    
    exportLogsToFile(selected, `logs_selected_${selected.length}`);
}

function exportAllLogs() {
    const withLogs = currentExecutions.filter(e => e.log_content && e.log_content.trim());
    if (!withLogs.length) {
        alert('No logs to export');
        return;
    }
    exportLogsToFile(withLogs, 'logs_all');
}

function exportLogsToFile(executions, filenamePrefix) {
    const runId = currentInspectRunId || 'unknown';
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    
    let content = `# NormCode Execution Logs Export\n`;
    content += `# Run ID: ${runId}\n`;
    content += `# Exported: ${new Date().toLocaleString()}\n`;
    content += `# Executions: ${executions.length}\n`;
    content += `${'='.repeat(80)}\n\n`;
    
    executions.forEach((e, i) => {
        content += `${'─'.repeat(80)}\n`;
        content += `EXECUTION #${e.id} | Cycle ${e.cycle} | ${e.status.toUpperCase()}\n`;
        content += `Flow: ${e.flow_index || 'N/A'}\n`;
        content += `Type: ${e.inference_type || 'N/A'}\n`;
        content += `Concept: ${e.concept_inferred || 'N/A'}\n`;
        content += `Time: ${e.timestamp || 'N/A'}\n`;
        content += `${'─'.repeat(80)}\n`;
        content += e.log_content || '(No log content)';
        content += `\n\n`;
    });
    
    // Download file
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${filenamePrefix}_${runId.slice(0,8)}_${timestamp}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}

async function loadCheckpoints() {
    const runId = currentInspectRunId;
    
    try {
        const resp = await fetch(`${API}/runs/${runId}/db/checkpoints`);
        const data = await resp.json();
        currentCheckpoints = data.checkpoints || [];
        
        const list = document.getElementById('checkpointList');
        if (!currentCheckpoints.length) {
            list.innerHTML = '<div class="empty-state">No checkpoints</div>';
            return;
        }
        
        list.innerHTML = currentCheckpoints.map(cp => `
            <div class="checkpoint-item ${cp.cycle === selectedCheckpointCycle ? 'selected' : ''}" 
                 onclick="selectCheckpoint(${cp.cycle}, ${cp.inference_count})">
                <div class="cycle">Cycle ${cp.cycle}</div>
                <div class="meta">Inf: ${cp.inference_count} · ${formatSize(cp.state_size)}</div>
            </div>
        `).join('');
        
    } catch (e) {
        document.getElementById('checkpointList').innerHTML = `<div class="empty-state">Error: ${e.message}</div>`;
    }
}

async function selectCheckpoint(cycle, inferenceCount) {
    selectedCheckpointCycle = cycle;
    const runId = currentInspectRunId;
    
    // Update selection
    document.querySelectorAll('.checkpoint-item').forEach(el => el.classList.remove('selected'));
    event.currentTarget.classList.add('selected');
    
    // Show detail panel
    const detailEl = document.getElementById('checkpointDetail');
    detailEl.classList.remove('hidden');
    
    try {
        const resp = await fetch(`${API}/runs/${runId}/db/checkpoints/${cycle}?inference_count=${inferenceCount}`);
        const data = await resp.json();
        
        const stateEl = document.getElementById('checkpointState');
        stateEl.innerHTML = `
            <h4>Checkpoint: Cycle ${data.cycle}, Inference ${data.inference_count}</h4>
            <div class="info-row"><span class="info-label">Timestamp</span><span class="info-value">${data.timestamp}</span></div>
            <hr style="border-color: var(--border); margin: 12px 0;">
            <details open>
                <summary>Blackboard</summary>
                <pre style="max-height: 150px; overflow: auto; font-size: 0.75rem;">${JSON.stringify(data.blackboard, null, 2)}</pre>
            </details>
            <details>
                <summary>Tracker</summary>
                <pre style="max-height: 150px; overflow: auto; font-size: 0.75rem;">${JSON.stringify(data.tracker, null, 2)}</pre>
            </details>
            <details>
                <summary>Completed Concepts (${Object.keys(data.completed_concepts || {}).length})</summary>
                <pre style="max-height: 150px; overflow: auto; font-size: 0.75rem;">${JSON.stringify(Object.keys(data.completed_concepts || {}), null, 2)}</pre>
            </details>
        `;
    } catch (e) {
        document.getElementById('checkpointState').innerHTML = `<div class="empty-state">Error: ${e.message}</div>`;
    }
}

async function loadBlackboard() {
    const runId = currentInspectRunId;
    
    try {
        const resp = await fetch(`${API}/runs/${runId}/db/blackboard`);
        const data = await resp.json();
        
        // Concept statuses
        const conceptStatuses = data.concept_statuses || {};
        document.getElementById('conceptStatusCount').textContent = Object.keys(conceptStatuses).length;
        document.getElementById('conceptStatuses').innerHTML = Object.entries(conceptStatuses)
            .map(([name, status]) => `
                <div class="status-item">
                    <span class="name">${name}</span>
                    <span class="status ${status}">${status}</span>
                </div>
            `).join('') || '<div class="text-dim">No concepts</div>';
        
        // Item statuses
        const itemStatuses = data.item_statuses || {};
        document.getElementById('itemStatusCount').textContent = Object.keys(itemStatuses).length;
        document.getElementById('itemStatuses').innerHTML = Object.entries(itemStatuses)
            .map(([name, status]) => `
                <div class="status-item">
                    <span class="name">${name}</span>
                    <span class="status ${status}">${status}</span>
                </div>
            `).join('') || '<div class="text-dim">No items</div>';
            
    } catch (e) {
        document.getElementById('conceptStatuses').innerHTML = `<div class="text-dim">Error: ${e.message}</div>`;
    }
}

async function loadConcepts() {
    const runId = currentInspectRunId;
    
    try {
        const resp = await fetch(`${API}/runs/${runId}/db/concepts`);
        const data = await resp.json();
        
        const concepts = data.concepts || {};
        const grid = document.getElementById('conceptsList');
        
        if (!Object.keys(concepts).length) {
            grid.innerHTML = '<div class="empty-state">No completed concepts</div>';
            return;
        }
        
        grid.innerHTML = Object.entries(concepts).map(([name, info]) => `
            <div class="concept-card">
                <h5>
                    ${name}
                    ${info.has_tensor ? '<span class="tensor-badge">tensor</span>' : ''}
                </h5>
                ${info.shape ? `<div class="meta">Shape: ${JSON.stringify(info.shape)} · Axes: ${info.axes?.join(', ') || '—'}</div>` : ''}
                ${info.data_preview ? `<div class="preview">${info.data_preview}</div>` : 
                  info.value ? `<div class="preview">${info.value}</div>` : ''}
            </div>
        `).join('');
        
    } catch (e) {
        document.getElementById('conceptsList').innerHTML = `<div class="empty-state">Error: ${e.message}</div>`;
    }
}

// Checkbox event for executions
document.getElementById('showLogsCheckbox')?.addEventListener('change', () => {
    if (currentInspectorView === 'executions') loadExecutions();
});

// ==================================================================
// Utility Functions
// ==================================================================

function showToast(msg, type = 'info') {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = msg;
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 3000);
}

// ==================================================================
// Initialization
// ==================================================================

fetchPlans();
fetchRuns();
connectEventStream();
setInterval(fetchRuns, 5000);


const vscode = acquireVsCodeApi();
let interventionCount = 0;

// ── Button wiring (safe, no inline onclick needed) ──────────────────────────
document.addEventListener('DOMContentLoaded', () => {
    const btnRefresh   = document.getElementById('btn-refresh');

    if (btnRefresh)  btnRefresh.addEventListener('click',  () => vscode.postMessage({ type: 'refreshHardware' }));
    const btnWhat = document.getElementById('btn-what-can-i-run');
    if (btnWhat)     btnWhat.addEventListener('click',     () => vscode.postMessage({ type: 'whatCanIRun' }));
});

// ── Message handler ─────────────────────────────────────────────────────────
window.addEventListener('message', event => {
    const message = event.data;
    switch (message.type) {
        case 'updateStats':
            handleStats(message.payload);
            break;
        case 'authority_events':
            handleEvents(message.payload);
            break;
        case 'authority_event':
            addEvent(message.payload);
            break;
    }
});

// ── Stats update ─────────────────────────────────────────────────────────────
function handleStats(stats) {
    if (!stats) return;

    // GPU
    updateText('gpu-model', stats.gpuModel);

    // VRAM
    const used = stats.vramTotalGB - stats.vramAvailableGB;
    updateText('vram-text', `${used.toFixed(1)}GB / ${stats.vramTotalGB.toFixed(1)}GB`);
    const pct = (used / stats.vramTotalGB) * 100;
    const bar = document.getElementById('vram-bar');
    if (bar) {
        bar.style.width = `${pct}%`;
        bar.className = 'progress-bar';
        if (pct > 90) bar.classList.add('critical');
        else if (pct > 75) bar.classList.add('warning');
    }

    // Status badge — R1 Hardware Engine is fully free; all models unlocked.
    const banner = document.getElementById('pro-banner');
    if (banner) banner.style.display = 'none';

    const badge = document.getElementById('status-badge');
    if (badge) {
        badge.textContent = 'FULL LIBRARY';
        badge.className = 'badge free';
    }

    // Authority mode banner
    if (stats.authorityMode) {
        const dot  = document.getElementById('auth-dot');
        const text = document.getElementById('auth-text');
        if (dot)  dot.className  = 'dot ' + (stats.authorityMode === 'ENFORCED' ? 'enforced' : 'advisory');
        if (text) text.textContent = 'Authority Mode: ' + stats.authorityMode;
    }
}

// ── Authority log ─────────────────────────────────────────────────────────────
function handleEvents(events) {
    const list = document.getElementById('log-list');
    if (!list) return;
    list.innerHTML = '';
    events.forEach(e => list.appendChild(createLogItem(e)));
}

function addEvent(e) {
    const list = document.getElementById('log-list');
    if (!list) return;
    if (list.children.length === 1 && list.children[0].textContent.includes('No events')) {
        list.innerHTML = '';
    }
    list.insertBefore(createLogItem(e), list.firstChild);

    const dot  = document.getElementById('auth-dot');
    const text = document.getElementById('auth-text');
    if (dot)  dot.className  = 'dot ' + (e.authorityMode === 'ENFORCED' ? 'enforced' : 'advisory');
    if (text) text.textContent = 'Authority Mode: ' + e.authorityMode;

    if (e.decision.status !== 'ALLOW') {
        interventionCount++;
        const counter = document.getElementById('intervention-counter');
        if (counter) counter.textContent = 'Interventions: ' + interventionCount;
        showInterventionCard(e);
    }
}

function showInterventionCard(e) {
    const card  = document.getElementById('intervention-card');
    const msg   = document.getElementById('intervention-msg');
    const delta = document.getElementById('intervention-delta');
    if (!card) return;

    card.className = 'intervention-card visible ' + (e.decision.status === 'DENY' ? 'deny' : '');
    if (e.decision.status === 'DENY') {
        if (msg)   msg.textContent   = `Authority denied execution: ${e.decision.reason}`;
        if (delta) delta.textContent = 'No safe configuration available.';
    } else {
        if (msg)   msg.textContent   = 'Authority intervention prevented instability.';
        if (delta) delta.textContent = `Req: ${e.request.targetContext} ctx → Enforced: ${e.decision.enforcedConfig.context} ctx`;
    }
    setTimeout(() => card.classList.remove('visible'), 10000);
}

function createLogItem(e) {
    const div = document.createElement('div');
    div.className = 'log-entry';
    const time   = new Date(e.timestamp).toLocaleTimeString();
    const status = e.decision.status;

    let remediationHtml = '';
    if (status === 'DENY' && e.decision.remediation) {
        remediationHtml = `
            <div class="remediation-panel">
                <div><strong>Why:</strong> ${e.decision.reason}</div>
            </div>`;
    }

    div.innerHTML = `
        <div class="log-meta">
            <span>${time}</span>
            <span class="pill ${status}">${status}</span>
        </div>
        <div class="delta">${e.originalRequest.modelId} (${e.originalRequest.targetContext})</div>
        <div style="opacity:0.6;margin-top:2px;">${e.decision.reason || 'Approved safe configuration.'}</div>
        ${remediationHtml}`;

    return div;
}

function updateText(id, text) {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
}

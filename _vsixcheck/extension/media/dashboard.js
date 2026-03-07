
// Handle messages from the extension
window.addEventListener('message', event => {
    const message = event.data;
    switch (message.type) {
        case 'updateStats':
            updateStats(message.payload);
            break;
    }
});

function updateStats(stats) {
    if (!stats) return;

    // GPU
    updateText('gpu-model', stats.gpuModel);

    // VRAM
    updateText('vram-text', `${stats.vramAvailableGB.toFixed(1)}GB / ${stats.vramTotalGB.toFixed(1)}GB`);

    const percentage = (stats.vramUsedGB / stats.vramTotalGB) * 100;
    const bar = document.getElementById('vram-bar');
    if (bar) {
        bar.style.width = `${percentage}%`;

        // Color coding
        bar.className = 'progress-bar';
        if (percentage > 90) bar.classList.add('critical');
        else if (percentage > 75) bar.classList.add('warning');
    }

    // Status
    const isPro = stats.isPro || false;
    const statusBadge = document.getElementById('status-badge');
    if (statusBadge) {
        statusBadge.textContent = isPro ? 'PRO ACTIVE' : 'FREE MODE';
        statusBadge.className = isPro ? 'badge pro' : 'badge free';
    }
}

function updateText(id, text) {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
}

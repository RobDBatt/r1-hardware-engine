import * as vscode from 'vscode';
import { HardwareScanner } from '../utils/hardwareScanner';
import { LicenseService } from '../utils/licenseService';

export class HardwareWebviewProvider implements vscode.WebviewViewProvider {

    public static readonly viewType = 'r1-hardware-dashboard-v3';

    private _view?: vscode.WebviewView;

    constructor(
        private readonly _extensionUri: vscode.Uri,
    ) { }

    public resolveWebviewView(
        webviewView: vscode.WebviewView,
        context: vscode.WebviewViewResolveContext,
        _token: vscode.CancellationToken,
    ) {
        console.log('R1 Engine: resolving Hardware Webview View');
        this._view = webviewView;

        webviewView.webview.options = {
            // Allow scripts in the webview
            enableScripts: true,

            localResourceRoots: [
                this._extensionUri
            ]
        };

        webviewView.webview.html = this._getHtmlForWebview(webviewView.webview);

        // Listen for messages from the webview
        // Listen for messages from the webview
        webviewView.webview.onDidReceiveMessage(async (data) => {
            console.log('R1 Engine: Webview message received', data);
            switch (data.type) {
                case 'refreshHardware':
                    await this.refreshHardware();
                    break;
                // keep existing for backward compatibility
                case 'refresh':
                    await this.update();
                    break;
                case 'activatePro':
                    vscode.commands.executeCommand('r1-engine.enterProKey');
                    break;
                case 'activateKey':
                    vscode.commands.executeCommand('r1hardware.activateKey');
                    break;
                case 'upgradeToPro':
                    vscode.commands.executeCommand('r1hardware.upgradeToPro');
                    break;
            }
        });

        // Initial update
        this.update();
    }

    public async refreshHardware() {
        console.log('R1 Engine: Refresh hardware requested');
        await this.update();
    }

    public sendAuthorityEvent(event: any) {
        if (this._view) {
            this._view.webview.postMessage({
                type: 'authority_event',
                payload: event
            });
        }
    }

    public syncHistory(events: any[]) {
        if (this._view) {
            this._view.webview.postMessage({
                type: 'authority_events',
                payload: events
            });
        }
    }

    public async update() {
        if (!this._view) {
            return;
        }

        try {
            const stats = await HardwareScanner.scan();
            const isPro = await LicenseService.isPro();

            // 1. Add a feature flag
            type LicenseTier = "free" | "extract";
            const license: LicenseTier = isPro ? "extract" : "free";
            const isExtract = license === "extract";

            const authorityMode = await LicenseService.getAuthorityMode();

            this._view.webview.postMessage({
                type: 'updateStats',
                payload: {
                    ...stats,
                    vramUsedGB: stats.vramTotalGB - stats.vramAvailableGB,
                    isExtract,
                    authorityMode, // Added
                    scannedAt: new Date().toISOString(),
                    scanId: Date.now()
                }
            });
        } catch (e) {
            console.error('Failed to update hardware stats:', e);
        }
    }

    private _getHtmlForWebview(webview: vscode.Webview) {
        const scriptUri = webview.asWebviewUri(vscode.Uri.joinPath(this._extensionUri, 'media', 'dashboard.js'));
        const styleUri = webview.asWebviewUri(vscode.Uri.joinPath(this._extensionUri, 'media', 'dashboard.css'));
        const nonce = getNonce();

        return `<!DOCTYPE html>
            <html lang="en">
            <head>
                <meta charset="UTF-8">
                <meta name="viewport" content="width=device-width, initial-scale=1.0">
                <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';">
                <link href="${styleUri}" rel="stylesheet">
                <title>Hardware Dashboard</title>
                <style>
                    /* Existing Styles omitted for brevity but assumed present via link */
                    
                    /* Authority Styles */
                    .authority-banner {
                        background: var(--vscode-editor-background);
                        border-bottom: 1px solid var(--vscode-widget-border);
                        padding: 8px 16px;
                        display: flex;
                        justify-content: space-between;
                        align-items: center;
                        font-size: 0.85em;
                        position: sticky;
                        top: 0;
                        z-index: 100;
                    }
                    .mode-indicator { display: flex; align-items: center; gap: 6px; }
                    .dot { width: 8px; height: 8px; border-radius: 50%; background: #666; }
                    .dot.enforced { background: var(--vscode-testing-iconPassed); box-shadow: 0 0 4px var(--vscode-testing-iconPassed); }
                    .dot.advisory { background: var(--vscode-charts-yellow); }

                    .intervention-card {
                        background: var(--vscode-inputValidation-warningBackground);
                        border: 1px solid var(--vscode-inputValidation-warningBorder);
                        padding: 12px;
                        margin: 16px 0;
                        border-radius: 4px;
                        display: none; /* hidden by default */
                        animation: fadeIn 0.3s ease;
                        font-size: 0.9em;
                    }
                    .intervention-card.deny {
                        background: var(--vscode-inputValidation-errorBackground);
                        border: 1px solid var(--vscode-inputValidation-errorBorder);
                    }
                    .intervention-card.visible { display: block; }
                    
                    .log-container {
                        margin-top: 24px;
                        border: 1px solid var(--vscode-widget-border);
                        border-radius: 4px;
                        max-height: 300px;
                        overflow-y: auto;
                        font-size: 0.85em;
                    }
                    .log-header {
                        padding: 8px 12px;
                        background: var(--vscode-sideBarSectionHeader-background);
                        font-weight: 600;
                        display: flex;
                        justify-content: space-between;
                        position: sticky;
                        top: 0;
                    }
                    .log-entry {
                        padding: 8px 12px; /* Increased padding */
                        border-bottom: 1px solid var(--vscode-widget-border);
                        display: flex;
                        flex-direction: column;
                        gap: 2px;
                    }
                    .log-entry:last-child { border-bottom: none; }
                    .log-meta { display: flex; justify-content: space-between; opacity: 0.7; font-size: 0.9em; }
                    .pill { padding: 2px 6px; border-radius: 3px; font-size: 0.8em; font-weight: bold; }
                    .pill.ALLOW { background: var(--vscode-testing-iconPassed); color: #000; }
                    .pill.DOWNGRADED { background: var(--vscode-charts-yellow); color: #000; }
                    .pill.DENY { background: var(--vscode-charts-red); color: #fff; }
                    
                    .delta { font-family: monospace; opacity: 0.9; margin-top: 4px; white-space: pre-wrap; }
                    
                    .remediation-panel {
                         margin-top: 8px;
                         padding: 8px;
                         background: rgba(0,0,0,0.1);
                         border-radius: 3px;
                         border-left: 2px solid var(--vscode-charts-blue);
                    }
                    
                    @keyframes fadeIn { from { opacity: 0; transform: translateY(-5px); } to { opacity: 1; transform: translateY(0); } }
                </style>
            </head>
            <body>
                <div class="authority-banner">
                    <div class="mode-indicator" title="Decisions are enforced by the MCP authority engine.">
                        <div id="auth-dot" class="dot"></div>
                        <span id="auth-text">Authority Mode: Connecting...</span>
                    </div>
                    <div id="intervention-counter" style="opacity: 0.8;">Interventions: 0</div>
                </div>

                <div style="padding: 20px;">
                    <div class="header">
                        <h1>Hardware Authority</h1>
                        <span id="status-badge" class="badge free">WAITING...</span>
                    </div>

                     <!-- Stats Grid -->
                    <div class="stats-grid">
                        <div class="card">
                            <div class="card-title">GPU Model</div>
                            <div class="card-value primary" id="gpu-model">Scanning...</div>
                        </div>
                        <div class="card">
                            <div class="card-title">VRAM Allocation</div>
                            <div class="card-value" id="vram-text">-- / --</div>
                            <div class="progress-container" style="position: relative;">
                                <div class="progress-bar ghost" id="vram-ghost" style="width: 0%"></div>
                                <div class="progress-bar" id="vram-bar" style="width: 0%"></div>
                            </div>
                        </div>
                    </div>

                    <!-- Pro Upgrade Banner (Free users only) -->
                    <div id="pro-banner" style="display:none; margin: 16px 0; background: linear-gradient(135deg, #1a2744 0%, #0d1a33 100%); border: 1px solid #2a4a8a; border-radius: 6px; padding: 14px 16px;">
                        <div style="display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap;">
                            <div>
                                <div style="font-weight:700; font-size:0.95em; color:#58a6ff; margin-bottom:4px;">⚡ Unlock Pro — $19 Lifetime</div>
                                <div style="font-size:0.8em; opacity:0.75; line-height:1.4;">22 models: Llama 4, Qwen3, Mistral, Phi-4, Gemma 3 + 4-bit KV cache</div>
                            </div>
                            <div style="display:flex; gap:8px; flex-shrink:0;">
                                <button id="btn-enter-key" style="background:transparent; border:1px solid #58a6ff; color:#58a6ff; padding:5px 10px; font-size:0.8em; cursor:pointer; border-radius:3px;">Enter Key</button>
                                <button id="btn-buy-now" style="background:#58a6ff; border:none; color:#000; font-weight:700; padding:5px 12px; font-size:0.8em; cursor:pointer; border-radius:3px;">Buy Now</button>
                            </div>
                        </div>
                    </div>

                    <!-- Intervention Pop-up -->
                    <div id="intervention-card" class="intervention-card">
                        <div style="display:flex; align-items:center; gap:8px; margin-bottom:4px; font-weight:600;">
                            <span>🛡 Authority Intervention</span>
                        </div>
                        <div id="intervention-msg"></div>
                        <div id="intervention-delta" style="font-family:monospace; margin-top:4px; opacity:0.8; font-size:0.9em;"></div>
                    </div>

                    <!-- Authority Log -->
                    <div class="log-container">
                        <div class="log-header">
                            <span>Authority Log</span>
                            <span style="font-size:0.8em; font-weight:normal; opacity:0.6;">(Local Session)</span>
                        </div>
                        <div id="log-list">
                            <div style="padding:20px; text-align:center; opacity:0.5; font-style:italic;">No events recorded.</div>
                        </div>
                    </div>
                    
                    <!-- Legacy Dashboard Sections (Collapsed/Hidden for now or kept below) -->
                    <!-- We keep them but simplify for this authority-centric view -->
                    
                    <div class="actions" style="margin-top: 24px;">
                         <button id="btn-refresh">Refresh Hardware</button>
                    </div>
                </div>

                <script nonce="${nonce}" src="${scriptUri}"></script>
                <script nonce="${nonce}">
                    // All logic is in dashboard.js (loaded above)
                    // This block intentionally left minimal.
                </script>
            </body>
            </html>`;
    }
}

function getNonce() {
    let text = '';
    const possible = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    for (let i = 0; i < 32; i++) {
        text += possible.charAt(Math.floor(Math.random() * possible.length));
    }
    return text;
}

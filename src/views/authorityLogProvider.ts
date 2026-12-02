
import * as vscode from 'vscode';
import { AuthorityInterventionEvent } from '../types/authority';

export class AuthorityLogProvider implements vscode.WebviewViewProvider {

    public static readonly viewType = 'r1-authority-log';
    private _view?: vscode.WebviewView;
    private _log: AuthorityInterventionEvent[] = [];
    private _preventedCount = 0;

    constructor(private readonly _extensionUri: vscode.Uri) { }

    public resolveWebviewView(
        webviewView: vscode.WebviewView,
        context: vscode.WebviewViewResolveContext,
        _token: vscode.CancellationToken,
    ) {
        this._view = webviewView;

        webviewView.webview.options = {
            enableScripts: true,
            localResourceRoots: [this._extensionUri]
        };

        webviewView.webview.html = this._getHtml();
        this._update();
    }

    public addEvent(event: AuthorityInterventionEvent) {
        // Keep last 20
        this._log.unshift(event);
        if (this._log.length > 20) this._log.pop();

        // Check for "prevented" increments (severity warning/critical often means a risky launch was blocked or adjusted)
        if (event.severity !== 'info') {
            this._preventedCount++;
        }

        this._update();
    }

    public getPreventedCount(): number {
        return this._preventedCount;
    }

    private _update() {
        if (this._view) {
            this._view.webview.postMessage({
                type: 'update',
                log: this._log,
                count: this._preventedCount
            });
        }
    }

    private _getHtml() {
        return `<!DOCTYPE html>
            <html lang="en">
            <head>
                <meta charset="UTF-8">
                <style>
                    body { font-family: var(--vscode-font-family); font-size: 0.9em; padding: 10px; color: var(--vscode-foreground); background: var(--vscode-editor-background); }
                    .header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; border-bottom: 1px solid var(--vscode-widget-border); padding-bottom: 8px; }
                    .title { font-weight: 600; text-transform: uppercase; font-size: 0.8em; opacity: 0.8; }
                    .counter { font-size: 0.8em; background: var(--vscode-badge-background); color: var(--vscode-badge-foreground); padding: 2px 6px; border-radius: 4px; }
                    
                    .log-list { display: flex; flex-direction: column; gap: 8px; }
                    .log-item { 
                        border-left: 3px solid transparent; 
                        padding: 8px; 
                        background: var(--vscode-list-hoverBackground); 
                        border-radius: 0 4px 4px 0;
                        animation: fadeIn 0.3s ease;
                    }
                    .log-item.severity-info { border-left-color: var(--vscode-charts-blue); }
                    .log-item.severity-warning { border-left-color: var(--vscode-charts-yellow); }
                    .log-item.severity-critical { border-left-color: var(--vscode-charts-red); }

                    .meta { display: flex; justify-content: space-between; font-size: 0.75em; opacity: 0.6; margin-bottom: 4px; }
                    .reason { font-weight: 500; font-size: 0.9em; margin-bottom: 2px; }
                    .detail { font-size: 0.8em; opacity: 0.8; font-family: monospace; }
                    
                    @keyframes fadeIn { from { opacity: 0; transform: translateY(-5px); } to { opacity: 1; transform: translateY(0); } }
                </style>
            </head>
            <body>
                <div class="header">
                    <span class="title">Authority Log</span>
                    <span id="counter" class="counter" title="Launches blocked or adjusted">0 Prevented</span>
                </div>
                <div id="log-list" class="log-list">
                    <!-- Logs injection -->
                    <div style="opacity: 0.5; font-style: italic; text-align: center; margin-top: 20px;">No interventions recorded.</div>
                </div>

                <script>
                    const list = document.getElementById('log-list');
                    const counter = document.getElementById('counter');

                    window.addEventListener('message', event => {
                        const { log, count } = event.data;
                        
                        counter.textContent = count + ' Prevented';
                        
                        if (log.length === 0) {
                            list.innerHTML = '<div style="opacity: 0.5; font-style: italic; text-align: center; margin-top: 20px;">No interventions recorded.</div>';
                            return;
                        }

                        list.innerHTML = log.map(item => {
                            const time = new Date(item.timestamp).toLocaleTimeString();
                            const reason = item.decision ? item.decision.reason : (item.reason || 'Unknown Intervention');
                            const failure = item.decision && item.decision.metrics 
                                ? \`Predicted VRAM \${item.decision.metrics.predictedVramPct.toFixed(0)}%\` 
                                : (item.predictedFailure || '');
                                
                            return \`
                                <div class="log-item severity-\${item.severity}">
                                    <div class="meta">
                                        <span>\${time}</span>
                                        <span>\${item.authorityMode}</span>
                                    </div>
                                    <div class="reason">\${reason}</div>
                                    <div class="detail">\${failure}</div>
                                </div>
                            \`;
                        }).join('');
                    });
                </script>
            </body>
            </html>`;
    }
}

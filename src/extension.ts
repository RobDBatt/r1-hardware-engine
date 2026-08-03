import * as vscode from 'vscode';
import { HardwareScanner } from './utils/hardwareScanner';
import { HardwareWebviewProvider } from './views/hardwareDashboard';
import { ReasoningArtifactProvider } from './views/reasoningArtifact';
import { AuthorityLogProvider } from './views/authorityLogProvider';
import { AuthorityInterventionEvent, AuthorityDecision } from './types/authority';
import { requestExecutionAuthority } from './utils/requestExecutionAuthority';
import { launchModel } from './utils/modelLauncher';
// Note: HardwareMcpServer will be lazy‑loaded inside activate() to avoid top‑level import failures
import { ReleaseNotes } from './utils/releaseNotes';
import { FirstRun } from './utils/firstRun';
import { OutputConsole } from './utils/outputConsole';
import { LicenseService } from './utils/licenseService';

// Create a global output channel
const outputChannel = vscode.window.createOutputChannel("R1 Engine Status");

export async function activate(context: vscode.ExtensionContext) {
    vscode.window.showInformationMessage('R1 Engine Activating (Authority Mode)');
    outputChannel.appendLine('R1 Engine: Activation sequence started.');

    // Initialize Secrets / Authority
    await LicenseService.init(context);

    // 0. Status Bar & Log
    const statusItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
    statusItem.text = "$(shield) R1 Authority: OK";
    statusItem.tooltip = "R1 Hardware Authority is active and monitoring.";
    statusItem.show();
    context.subscriptions.push(statusItem);

    const authorityLogProvider = new AuthorityLogProvider(context.extensionUri);
    context.subscriptions.push(vscode.window.registerWebviewViewProvider(AuthorityLogProvider.viewType, authorityLogProvider));

    // 1. Register Hardware Dashboard Webview View (Moved to top priority)
    outputChannel.appendLine('R1 Engine: Registering Hardware Webview Provider...');

    let hardwareProvider: HardwareWebviewProvider | undefined;
    const interventionHistory: AuthorityInterventionEvent[] = context.globalState.get('r1.interventionHistory') || [];

    // Helper: Broadcast Authority Events to all UX surfaces
    function broadcastIntervention(event: AuthorityInterventionEvent) {
        // 1. Persist
        interventionHistory.unshift(event);
        if (interventionHistory.length > 50) interventionHistory.pop();
        context.globalState.update('r1.interventionHistory', interventionHistory);

        // 2. Log Provider (Sidebar)
        authorityLogProvider.addEvent(event);

        // 3. Webview Dashboard (Primary)
        if (hardwareProvider) {
            hardwareProvider.sendAuthorityEvent(event);
        }

        // 4. Status Bar
        if (event.decision.status !== 'ALLOW') {
            const reason = 'reason' in event.decision ? event.decision.reason : 'Unknown';
            statusItem.text = event.decision.status === 'DENY' ? "$(error) R1 Authority: Blocked" : "$(shield) R1 Authority: Intervened";
            statusItem.color = new vscode.ThemeColor(event.decision.status === 'DENY' ? 'charts.red' : 'charts.orange');
            statusItem.tooltip = `Last Intervention:\n${reason}\n${event.predictedFailure}`;
            setTimeout(() => { statusItem.text = "$(shield) R1 Authority: OK"; statusItem.color = undefined; }, 5000);
        }

        // 5. Reasoning Stream
        if (event.decision.status === 'DOWNGRADED') {
            ReasoningArtifactProvider.pushIntervention(event.decision.reason, `Enforced: ${event.decision.enforcedConfig.context} ctx`);
        } else if (event.decision.status === 'DENY') {
            ReasoningArtifactProvider.pushIntervention(event.decision.reason, "Execution Denied");
        }

        // 6. Output Console
        OutputConsole.log(`Authority Event [${event.authorityMode}]: ${event.decision.status}`, event);
    }

    try {
        hardwareProvider = new HardwareWebviewProvider(context.extensionUri);

        // Register Hardware Dashboard Webview View (v3)
        ['r1-hardware-dashboard-v3'].forEach(viewId => {
            outputChannel.appendLine(`R1 Engine: Binding to view ID ${viewId}`);

            try {
                context.subscriptions.push(vscode.window.registerWebviewViewProvider(viewId, hardwareProvider!));
                outputChannel.appendLine(`R1 Engine: Successfully registered provider for ${viewId}`);
            } catch (regError) {
                outputChannel.appendLine(`R1 Engine: Failed to register provider for ${viewId}: ${regError}`);
                vscode.window.showErrorMessage(`R1 Engine: Failed to register dashboard: ${regError}`);
            }
        });

        // Sync Initial History
        setTimeout(() => {
            if (hardwareProvider) hardwareProvider.syncHistory(interventionHistory);
        }, 1000);

    } catch (createError) {
        outputChannel.appendLine(`R1 Engine: Failed to create HardwareWebviewProvider: ${createError}`);
        vscode.window.showErrorMessage(`R1 Engine: Failed to initialize dashboard provider: ${createError}`);
    }

    // 0. First-run hardware demo (new installs only) — shows the tool working immediately
    FirstRun.maybeRun(context).catch(e => console.error('R1 Engine: FirstRun failed:', e));

    // Show Release Notes if version updated (existing users)
    try {
        ReleaseNotes.showIfNew(context);
    } catch (e) {
        console.error('R1 Engine: Failed to show release notes:', e);
    }
    // 2. Register Commands
    console.log('R1 Engine: Registering commands...');
    context.subscriptions.push(
        vscode.commands.registerCommand('r1-engine.scanHardware', async () => {
            const stats = await HardwareScanner.scan();
            vscode.window.showInformationMessage(
                `Hardware: ${stats.gpuModel} | VRAM: ${stats.vramTotalGB.toFixed(1)}GB`
            );
        })
    );

    context.subscriptions.push(
        vscode.commands.registerCommand('r1-engine.openReasoning', () => {
            ReasoningArtifactProvider.show();
        })
    );

    context.subscriptions.push(
        vscode.commands.registerCommand('r1-engine.reportPerformance', async (tps: number, ttft: number) => {
            await HardwareScanner.reportPerformance(tps, ttft);
        })
    );

    // Validate & Run Command
    context.subscriptions.push(
        vscode.commands.registerCommand('r1-engine.validateAndRun', async () => {
            // 1. Simple Configuration Wizard
            const modelLabel = await vscode.window.showQuickPick(['7B', '14B', '32B'], {
                placeHolder: 'Select Target Model'
            }) as "7B" | "14B" | "32B" | undefined;
            if (!modelLabel) return;

            const contextSize = await vscode.window.showQuickPick(['2048', '4096', '8192', '16384', '32768'], {
                placeHolder: 'Select Context Window'
            });
            if (!contextSize) return;

            const batch = await vscode.window.showQuickPick(['1', '2', '4'], {
                placeHolder: 'Select Batch Size'
            });
            if (!batch) return;

            // Map to real IDs
            const modelMap: Record<string, string> = {
                '7B': 'DeepSeek-R1-Distill-Qwen-7B',
                '14B': 'DeepSeek-R1-Distill-Qwen-14B',
                '32B': 'DeepSeek-R1-Distill-Qwen-32B'
            };
            const modelId = modelMap[modelLabel];

            // 2. Request Authority

            const targetContext = parseInt(contextSize);

            vscode.window.withProgress({
                location: vscode.ProgressLocation.Notification,
                title: "R1 Authority: Verifying Hardware Capabilities...",
                cancellable: false
            }, async () => {
                const decision = await requestExecutionAuthority({
                    modelId,
                    targetContext,
                    source: "ui"
                });

                // 3. Handle Decision
                if (decision.status === "ALLOW") {
                    vscode.window.showInformationMessage(
                        `R1 Authority: ALLOW (Tier: ${decision.metrics.tier})\nProceeding with efficient execution.`,
                        "Execute"
                    ).then(s => { if (s === "Execute") runModel(decision.enforcedConfig); });

                    // Update Status (Transient)
                    statusItem.text = "$(shield) R1 Authority: OK";

                } else {
                    // Unified Handling for DOWNGRADED and DENY
                    const mode = await LicenseService.getAuthorityMode();

                    const event: AuthorityInterventionEvent = {
                        timestamp: Date.now(),
                        severity: decision.status === 'DENY' ? "critical" : "warning",
                        originalRequest: { modelId, targetContext, quantPreference: undefined },
                        decision: decision,
                        authorityMode: mode,
                        // Legacy/Convenience accessors
                        reason: 'reason' in decision ? decision.reason : "Unknown",
                        predictedFailure: `Predicted VRAM ${decision.metrics.predictedVramPct.toFixed(0)}%`
                    };

                    // Broadcast via Event Bus
                    broadcastIntervention(event);

                    if (decision.status === "DOWNGRADED") {
                        vscode.window.showWarningMessage(
                            `R1 Authority Intervention: ${decision.reason}\nConfiguration adjusted for stability.`,
                            "Proceed with Enforced Config",
                            "Cancel"
                        ).then(s => { if (s === "Proceed with Enforced Config") runModel(decision.enforcedConfig); });

                    } else if (decision.status === "DENY") {
                        const opts = ["OK"];
                        if (decision.remediation && decision.remediation.length > 0) {
                            opts.push("View Upgrade Options");
                        }

                        vscode.window.showErrorMessage(
                            `R1 Authority Violation: ${decision.reason}\nExecution Denied to prevent system crash.`,
                            ...opts
                        ).then(s => {
                            if (s === "View Upgrade Options" && decision.remediation) {
                                decision.remediation.forEach(r => vscode.env.openExternal(vscode.Uri.parse(r.affiliateUrl)));
                            }
                        });
                    }
                }
            });
        })
    );

    function runModel(config: any) {
        outputChannel.appendLine(`R1 Engine: Launch requested (Enforced config): ${JSON.stringify(config)}`);

        vscode.window.withProgress({
            location: vscode.ProgressLocation.Notification,
            title: `R1: Launching ${config.modelId} via Ollama...`,
            cancellable: false
        }, async () => {
            const result = await launchModel(config);
            outputChannel.appendLine(`R1 Engine: Launch result — launched=${result.launched}, backend=${result.backend}. ${result.message}`);

            if (result.launched) {
                vscode.window.showInformationMessage(`✅ ${result.message}`);
            } else {
                vscode.window.showWarningMessage(`⚠️ Did not launch: ${result.message}`);
            }
        });
    }

    // Export Blessed Profile
    context.subscriptions.push(
        vscode.commands.registerCommand('r1-engine.exportBlessedProfile', async () => {
            // Wizard
            const modelLabel = await vscode.window.showQuickPick(['7B', '14B', '32B'], { placeHolder: 'Export: Select Target Model' }) as "7B" | "14B" | "32B" | undefined;
            if (!modelLabel) return;

            const contextSize = await vscode.window.showQuickPick(['2048', '4096', '8192', '16384'], { placeHolder: 'Export: Select Context Window' });
            if (!contextSize) return;

            const batch = await vscode.window.showQuickPick(['1', '2', '4'], { placeHolder: 'Export: Select Batch Size' });
            if (!batch) return;

            // Map to real IDs
            const modelMap: Record<string, string> = {
                '7B': 'DeepSeek-R1-Distill-Qwen-7B',
                '14B': 'DeepSeek-R1-Distill-Qwen-14B',
                '32B': 'DeepSeek-R1-Distill-Qwen-32B'
            };
            const modelId = modelMap[modelLabel];
            const targetContext = parseInt(contextSize);

            // Request Authority
            const decision = await requestExecutionAuthority({
                modelId,
                targetContext,
                source: "ui"
            });

            if (decision.status === "DENY") {
                vscode.window.showErrorMessage("Cannot export UNSAFE profile. Only ALLOW or DOWNGRADED (Authorized) profiles can be blessed.");
                return;
            }

            const receipt = {
                profile: { modelId, context: decision.enforcedConfig.context, batch: parseInt(batch) },
                validation: {
                    result: decision.status,
                    reason: 'reason' in decision ? decision.reason : "Blessed by R1 Authority Engine",
                    metrics: decision.metrics
                },
                metadata: {
                    blessedAt: new Date().toISOString(),
                    engine: "R1 Hardware Engine",
                    authorityMode: await LicenseService.getAuthorityMode()
                }
            };

            const json = JSON.stringify(receipt, null, 2);

            const selection = await vscode.window.showInformationMessage(
                `Blessed Profile Generated (${decision.status}).`,
                "Copy to Clipboard",
                "Save JSON"
            );

            if (selection === "Copy to Clipboard") {
                await vscode.env.clipboard.writeText(json);
                vscode.window.showInformationMessage("✅ Profile copied to clipboard.");
            } else if (selection === "Save JSON") {
                const uri = await vscode.window.showSaveDialog({
                    filters: { 'JSON': ['json'] },
                    saveLabel: 'Export Profile'
                });
                if (uri) {
                    await vscode.workspace.fs.writeFile(uri, Buffer.from(json, 'utf8'));
                    vscode.window.showInformationMessage("✅ Profile saved to disk.");
                }
            }
        })
    );

    // 3. Mock Agent Bridge (Interception demo)
    let mockToggle = false;
    let thinkingInterval: NodeJS.Timeout | undefined;

    context.subscriptions.push(
        vscode.commands.registerCommand('r1-engine.simulateThinking', () => {
            mockToggle = !mockToggle;
            if (thinkingInterval) {
                clearInterval(thinkingInterval);
                thinkingInterval = undefined;
            }

            if (mockToggle) {
                ReasoningArtifactProvider.show();
                let count = 0;
                thinkingInterval = setInterval(() => {
                    ReasoningArtifactProvider.pushContent(`Analyzing node ${count++}...\n`);
                    if (count > 20) {
                        clearInterval(thinkingInterval);
                        thinkingInterval = undefined;
                        mockToggle = false;
                    }
                }, 200);
            }
        })
    );

    // 4. Initialize & Start MCP Server (lazy‑loaded)
    try {
        import('./mcp/hardwareMcpServer.js')
            .then(async ({ HardwareMcpServer }) => {
                const mcpServer = new HardwareMcpServer();

                // Bridge MCP Interventions to VS Code UX
                mcpServer.onIntervention((event: AuthorityInterventionEvent) => {
                    // Route via integrated logic
                    broadcastIntervention(event);
                });

                // Run without awaiting; catch any async errors to prevent activation crash
                mcpServer.run()
                    .then(() => console.log(`R1 Engine: MCP Server is online.`))
                    .catch((err: unknown) => console.error('Failed to start R1 Hardware MCP Server:', err));
            })
            .catch((err: unknown) => console.error('Failed to load MCP module:', err));
    } catch (e: unknown) {
        console.error('Unexpected error initializing MCP Server:', e);
    }
}

export function deactivate() { }

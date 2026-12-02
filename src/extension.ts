import * as vscode from 'vscode';
import * as os from 'os';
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
import { maybePromptForFeedback } from './utils/feedbackPrompt';
import { listRunnableModels, groupOf } from './utils/whatFits';
import { FULL_MATRIX } from './utils/modelMatrix';
import { registerOllamaTools } from './commands/ollamaTools';
import { OutputConsole } from './utils/outputConsole';
import { LicenseService } from './utils/licenseService';

// Create a global output channel
const outputChannel = vscode.window.createOutputChannel("R1 Engine Status");

export async function activate(context: vscode.ExtensionContext) {
    outputChannel.appendLine('R1 Engine: Activation sequence started.');

    // Initialize Secrets / Authority
    await LicenseService.init(context);

    // 0. Status Bar & Log
    const statusItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
    statusItem.text = "$(shield) R1 Authority: OK";
    statusItem.tooltip = "R1 Hardware Authority is active and monitoring. Click to see what models can run on this machine.";
    statusItem.command = 'r1-engine.whatCanIRun';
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
    registerOllamaTools(context, outputChannel);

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
            const modelPick = await vscode.window.showQuickPick(
                Object.entries(FULL_MATRIX)
                    .sort(([, a], [, b]) => a.family.localeCompare(b.family) || a.paramsB - b.paramsB)
                    .map(([id, m]) => ({ label: m.name, description: m.family, modelId: id })),
                { placeHolder: 'Select Target Model', matchOnDescription: true }
            );
            if (!modelPick) return;
            const modelId = modelPick.modelId;

            const contextSize = await vscode.window.showQuickPick(['2048', '4096', '8192', '16384', '32768'], {
                placeHolder: 'Select Context Window'
            });
            if (!contextSize) return;

            const batch = await vscode.window.showQuickPick(['1', '2', '4'], {
                placeHolder: 'Select Batch Size'
            });
            if (!batch) return;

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
                            opts.push("View Hardware Options (no affiliate links)");
                        }

                        vscode.window.showErrorMessage(
                            `R1 Authority Violation: ${decision.reason}\nExecution denied: this model is predicted not to fit your hardware.`,
                            ...opts
                        ).then(s => {
                            if (s === "View Hardware Options (no affiliate links)" && decision.remediation) {
                                [...new Set(decision.remediation.map(r => r.affiliateUrl))]
                                    .forEach(u => vscode.env.openExternal(vscode.Uri.parse(u)));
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

            if (result.launched && result.warning) {
                outputChannel.appendLine(`R1 Engine: Launch warning — ${result.warning}`);
                vscode.window.showWarningMessage(`⚠️ ${result.message}\n${result.warning}`, 'Set up 4-bit KV cache')
                    .then(s => { if (s) vscode.commands.executeCommand('r1-engine.setupKvCache'); });
                maybePromptForFeedback(context).catch(e => console.error('R1 Engine: feedback prompt failed:', e));
            } else if (result.launched) {
                vscode.window.showInformationMessage(`✅ ${result.message}`);
                maybePromptForFeedback(context).catch(e => console.error('R1 Engine: feedback prompt failed:', e));
            } else {
                vscode.window.showWarningMessage(`⚠️ Did not launch: ${result.message}`);
            }
        });
    }

    // What can I run? — every model in the library, judged against this machine
    context.subscriptions.push(
        vscode.commands.registerCommand('r1-engine.whatCanIRun', async () => {
            const hw = await HardwareScanner.getVRAM();

            const ctxPick = await vscode.window.showQuickPick(
                ['4096', '8192', '16384', '32768'].map(c => ({ label: c, description: `${parseInt(c) / 1024}K tokens` })),
                { placeHolder: `${hw.gpuModel} · ${hw.free.toFixed(1)} GB free — what context window do you need?` }
            );
            if (!ctxPick) return;
            const targetContext = parseInt(ctxPick.label);

            // Offload plans need a discrete GPU with its own VRAM: on Apple Silicon the
            // "VRAM" is the system RAM, and with no GPU found there is nothing to split.
            const system = (!hw.unified && hw.total > 0)
                ? {
                    ramFreeGB: os.freemem() / 1024 ** 3,
                    ramBandwidthGBs: vscode.workspace.getConfiguration('r1-engine').get<number>('systemMemoryBandwidthGBs', 50)
                }
                : undefined;

            const all = listRunnableModels(hw, targetContext, system);
            const fits = all.filter(m => groupOf(m) === 'fits');
            const adjusted = all.filter(m => groupOf(m) === 'changes');
            const offloaded = all.filter(m => groupOf(m) === 'offload');
            const denied = all.length - fits.length - adjusted.length - offloaded.length;

            const toItem = (m: typeof all[number]): vscode.QuickPickItem & { modelId: string } => {
                const plan = m.offloadPlan;
                if (plan) {
                    return {
                        modelId: m.id,
                        label: m.name,
                        description: `${plan.gpuGB.toFixed(1)} GB GPU + ${plan.cpuGB.toFixed(1)} GB RAM · ~${m.estimatedTPS} tok/s (estimate)`,
                        detail: plan.kind === 'moe'
                            ? `${m.family} — ${plan.expertsOnGpuPct}% of experts on the GPU, the rest in RAM`
                            : `${m.family} — ${plan.gpuLayers} of ${plan.totalLayers} layers on the GPU`
                    };
                }
                const changes: string[] = [];
                if (m.context < targetContext) changes.push(`context ${m.context / 1024}K`);
                if (m.kvCacheMode === 'q4') changes.push('4-bit KV cache');
                if (m.cpuOffload !== 'none') changes.push('CPU offload');
                return {
                    modelId: m.id,
                    label: m.name,
                    description: `${m.predictedVramGB.toFixed(1)} GB · up to ~${m.estimatedTPS} tok/s`,
                    detail: m.status === 'ALLOW' ? m.family : `${m.family} — needs: ${changes.join(', ')}`
                };
            };

            const items: Array<vscode.QuickPickItem & { modelId?: string }> = [];
            const addGroup = (title: string, list: typeof all) => {
                if (!list.length) return;
                items.push({ label: `${title} (${list.length})`, kind: vscode.QuickPickItemKind.Separator });
                items.push(...list.map(toItem));
            };
            addGroup('Fits as asked', fits);
            addGroup('Fits with changes', adjusted);
            addGroup('Runs with CPU offload — slower', offloaded);
            if (!items.length) {
                vscode.window.showWarningMessage(
                    `Nothing in the library is predicted to fit ${hw.free.toFixed(1)} GB free at ${targetContext / 1024}K context.`
                );
                return;
            }

            const pick = await vscode.window.showQuickPick(items, {
                placeHolder: `${fits.length} fit, ${adjusted.length} need changes, ${offloaded.length} run with offload, ${denied} won't fit`,
                matchOnDescription: true,
                matchOnDetail: true
            });
            if (!pick || !pick.modelId) return;

            const chosen = all.find(m => m.id === pick.modelId)!;
            if (chosen.offloadPlan) {
                const plan = chosen.offloadPlan;
                const buttons = ['Copy llama.cpp flags'];
                if (chosen.status !== 'DENY') buttons.push('Launch via Ollama');
                const sel = await vscode.window.showInformationMessage(
                    `${chosen.name} can run split across GPU and RAM at roughly ${chosen.estimatedTPS} tok/s `
                    + `(an estimate from memory bandwidth, not a measurement). ${plan.cpuGB.toFixed(1)} GB will live in system RAM.`
                    + (chosen.status === 'DENY' ? ' The launch gate will not start this one for you, so use the flags with llama.cpp.' : ''),
                    ...buttons
                );
                if (sel === 'Copy llama.cpp flags') {
                    await vscode.env.clipboard.writeText(`llama-server -m <path-to-model.gguf> ${plan.llamaCppArgs.join(' ')}`);
                    vscode.window.showInformationMessage('Copied. Replace <path-to-model.gguf> with your model file.');
                } else if (sel === 'Launch via Ollama') {
                    const d = await requestExecutionAuthority({ modelId: chosen.id, targetContext, source: 'ui' });
                    if (d.status !== 'DENY') runModel(d.enforcedConfig);
                }
                return;
            }

            const decision = await requestExecutionAuthority({ modelId: pick.modelId, targetContext, source: 'ui' });
            if (decision.status === 'DENY') {
                vscode.window.showErrorMessage(`R1 Authority: ${decision.reason}`);
                return;
            }
            const sel = await vscode.window.showInformationMessage(
                decision.status === 'ALLOW'
                    ? `${pick.label} fits at ${targetContext / 1024}K context. Launch via Ollama?`
                    : `${pick.label} needs adjustments (${decision.reason}). Launch with the adjusted config?`,
                'Launch'
            );
            if (sel === 'Launch') runModel(decision.enforcedConfig);
        })
    );

    // Export Blessed Profile
    context.subscriptions.push(
        vscode.commands.registerCommand('r1-engine.exportBlessedProfile', async () => {
            // Wizard
            const modelPick = await vscode.window.showQuickPick(
                Object.entries(FULL_MATRIX)
                    .sort(([, x], [, y]) => x.family.localeCompare(y.family) || x.paramsB - y.paramsB)
                    .map(([id, m]) => ({ label: m.name, description: m.family, modelId: id })),
                { placeHolder: 'Export: Select Target Model', matchOnDescription: true }
            );
            if (!modelPick) return;
            const modelId = modelPick.modelId;

            const contextSize = await vscode.window.showQuickPick(['2048', '4096', '8192', '16384'], { placeHolder: 'Export: Select Context Window' });
            if (!contextSize) return;

            const batch = await vscode.window.showQuickPick(['1', '2', '4'], { placeHolder: 'Export: Select Batch Size' });
            if (!batch) return;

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

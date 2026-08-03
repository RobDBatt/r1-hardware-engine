import * as vscode from 'vscode';
import { HardwareScanner } from './hardwareScanner';
import { requestExecutionAuthority } from './requestExecutionAuthority';

const FIRST_RUN_KEY = 'r1-engine.firstRunComplete';

/**
 * On first install only: auto-scan hardware, pick a realistic model,
 * run an authority decision, and show the result so the user sees the
 * tool working before they've done anything.
 */
export class FirstRun {
    static async maybeRun(context: vscode.ExtensionContext): Promise<void> {
        const done = context.globalState.get<boolean>(FIRST_RUN_KEY);
        if (done) return;

        // Mark complete immediately so a crash can't loop this
        await context.globalState.update(FIRST_RUN_KEY, true);

        // Small delay — let the sidebar render first
        await new Promise(r => setTimeout(r, 2500));

        try {
            await FirstRun._run(context);
        } catch (e) {
            console.error('R1 Engine: First-run scan failed silently', e);
        }
    }

    private static async _run(_context: vscode.ExtensionContext): Promise<void> {
        // 1. Scan hardware
        const stats = await HardwareScanner.scan();
        const vramGB = stats.vramTotalGB;
        const gpu = stats.gpuModel;

        // 2. Pick a model that will produce a meaningful result for this hardware
        //    Strategy: pick the largest model that is *plausible* to attempt,
        //    so the authority decision is interesting (not a trivial ALLOW on tiny model)
        const modelId = FirstRun._pickChallengeModel(vramGB);
        const context = 16384;

        // 3. Run authority decision
        const decision = await requestExecutionAuthority({
            modelId,
            targetContext: context,
            source: 'first-run'
        });

        const modelShort = modelId.replace('DeepSeek-R1-Distill-', '').replace('DeepSeek-R1-', '');
        const vramStr = `${vramGB.toFixed(1)}GB`;
        const predPct = decision.metrics.predictedVramPct.toFixed(0);

        // 4. Show the result as a notification
        if (decision.status === 'ALLOW') {
            const tps = decision.metrics.estimatedTPS;
            const selection = await vscode.window.showInformationMessage(
                `🛡 R1 Authority: ${gpu} (${vramStr}) — ${modelShort} at 16K context is safe. Est. ${tps} tok/s. (${predPct}% VRAM)`,
                'Try Another Model',
                'View Dashboard'
            );
            if (selection === 'Try Another Model') {
                vscode.commands.executeCommand('r1-engine.validateAndRun');
            } else if (selection === 'View Dashboard') {
                vscode.commands.executeCommand('workbench.view.extension.r1-engine-sidebar');
            }

        } else if (decision.status === 'DOWNGRADED') {
            const enforced = decision.enforcedConfig;
            const selection = await vscode.window.showWarningMessage(
                `⚠️ R1 Authority Intervened: ${modelShort} at 16K context would use ${predPct}% VRAM on your ${gpu}. Stabilized to ${enforced.context} ctx.`,
                'Run Stabilized Config',
                'View Dashboard'
            );
            if (selection === 'Run Stabilized Config') {
                vscode.commands.executeCommand('r1-engine.validateAndRun');
            } else if (selection === 'View Dashboard') {
                vscode.commands.executeCommand('workbench.view.extension.r1-engine-sidebar');
            }

        } else {
            // DENY — this is the most dramatic / compelling first impression
            const hasRemediation = decision.status === 'DENY' && decision.remediation && decision.remediation.length > 0;
            const opts = ['Try a Smaller Model'];
            if (hasRemediation) opts.push('View Upgrade Options');

            const selection = await vscode.window.showErrorMessage(
                `🚫 R1 Authority: ${modelShort} at 16K context would crash your system — ${predPct}% predicted VRAM on ${gpu} (${vramStr}). Execution blocked.`,
                ...opts
            );
            if (selection === 'Try a Smaller Model') {
                vscode.commands.executeCommand('r1-engine.validateAndRun');
            } else if (selection === 'View Upgrade Options' && decision.status === 'DENY' && decision.remediation) {
                decision.remediation.forEach(r => vscode.env.openExternal(vscode.Uri.parse(r.affiliateUrl)));
            }
        }
    }

    /**
     * Pick a model that will produce a *meaningful* authority decision
     * for the detected VRAM. We want something that stresses the hardware —
     * not a trivially safe run on a tiny model.
     */
    private static _pickChallengeModel(vramGB: number): string {
        // Target: a model that needs roughly 60-120% of available VRAM at Q4_K_M + 16K context
        // So the decision is interesting (DOWNGRADED or DENY is actually more compelling than ALLOW)
        if (vramGB >= 40) {
            return 'DeepSeek-R1-Distill-Llama-70B';   // will challenge 40-48GB setups
        } else if (vramGB >= 20) {
            return 'DeepSeek-R1-Distill-Qwen-32B';    // will stress 20-24GB
        } else if (vramGB >= 12) {
            return 'DeepSeek-R1-Distill-Qwen-14B';    // will stress 12-16GB (10GB gets 7B — 14B won't fit at any context)
        } else {
            return 'DeepSeek-R1-Distill-Qwen-7B';     // <=11GB: 7B fits cleanly
        }
    }
}

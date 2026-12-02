import * as vscode from 'vscode';
import * as os from 'os';
import { execFile } from 'child_process';
import { HardwareScanner } from '../utils/hardwareScanner';
import { OllamaClient, OllamaInstalled } from '../utils/ollamaClient';
import { judgeInstalled, InstalledVerdict } from '../utils/installedModels';
import { compareBenchmark, formatBenchmark } from '../utils/benchmark';
import { KvCacheType, flashAttentionOn, kvSetupInstructions, parseKvCacheType } from '../utils/kvCache';

const CONTEXTS = ['4096', '8192', '16384', '32768'];

function sh(cmd: string, args: string[]): Promise<string> {
    return new Promise(resolve => execFile(cmd, args, { timeout: 3000 }, (err, out) => resolve(err ? '' : out)));
}

/** Environment the running Ollama server was started with (macOS/Linux only). */
async function ollamaServerEnv(): Promise<string> {
    if (process.platform === 'win32') return '';
    const pids = (await sh('pgrep', ['-x', 'ollama'])).trim().split('\n').filter(Boolean);
    for (const pid of pids) {
        const env = await sh('ps', ['eww', '-p', pid]);
        if (env.includes('OLLAMA_') || env.includes('HOME=')) return env;
    }
    return '';
}

async function detectKv(): Promise<{ type: KvCacheType; flash: boolean }> {
    const env = await ollamaServerEnv();
    return { type: parseKvCacheType(env), flash: flashAttentionOn(env) };
}

async function pickContext(placeHolder: string): Promise<number | undefined> {
    const pick = await vscode.window.showQuickPick(
        CONTEXTS.map(c => ({ label: c, description: `${parseInt(c) / 1024}K tokens` })),
        { placeHolder }
    );
    return pick ? parseInt(pick.label) : undefined;
}

async function requireOllama(): Promise<boolean> {
    if (await OllamaClient.isAvailable()) return true;
    vscode.window.showWarningMessage('Ollama isn\'t reachable at 127.0.0.1:11434. Start Ollama and try again.');
    return false;
}

async function judgeAll(installed: OllamaInstalled[], context: number): Promise<InstalledVerdict[]> {
    const hw = await HardwareScanner.getVRAM();
    const out: InstalledVerdict[] = [];
    for (const m of installed) {
        const show = await OllamaClient.show(m.name);
        out.push(judgeInstalled(m, show?.modelInfo, hw, context));
    }
    return out;
}

const ICON: Record<string, string> = { ALLOW: '$(check)', DOWNGRADED: '$(warning)', DENY: '$(error)' };

export function registerOllamaTools(context: vscode.ExtensionContext, log: vscode.OutputChannel) {
    // --- 4-bit KV cache setup ------------------------------------------------
    async function setupKvCache() {
        const kv = await detectKv();
        const inst = kvSetupInstructions(process.platform);
        const state =
            kv.type === 'unknown' ? 'I could not read the running Ollama server\'s settings.'
            : kv.type === 'q4_0' && kv.flash ? 'Your Ollama server already uses a 4-bit KV cache.'
            : kv.type === 'q4_0' ? 'KV cache is set to q4_0 but flash attention is off, so Ollama ignores it.'
            : `Your Ollama server uses a ${kv.type} KV cache.`;
        const text = inst.commands.join('\n');
        log.appendLine(`R1 Engine: KV cache check — ${state}\n${inst.title}:\n${text}`);
        const pick = await vscode.window.showInformationMessage(
            `${state} To use a 4-bit KV cache, Ollama must be restarted with the two settings below (${inst.title}). The extension can't change another program's environment, so this is a copy-and-run step.`,
            'Copy commands'
        );
        if (pick === 'Copy commands') {
            await vscode.env.clipboard.writeText(text);
            vscode.window.showInformationMessage('Commands copied. Run them in a terminal, then restart Ollama.');
        }
    }

    // --- Installed models ----------------------------------------------------
    async function installedModels() {
        if (!(await requireOllama())) return;
        const installed = await OllamaClient.listInstalled();
        if (installed.length === 0) {
            vscode.window.showInformationMessage('Ollama has no models installed yet. Run "R1 Hardware: What Can I Run?" to see what to pull.');
            return;
        }
        const ctx = await pickContext(`${installed.length} installed models — what context window do you need?`);
        if (!ctx) return;

        const verdicts = (await vscode.window.withProgress(
            { location: vscode.ProgressLocation.Notification, title: 'R1: checking installed models…' },
            () => judgeAll(installed, ctx)
        )).sort((a, b) => Number(a.status === 'DENY') - Number(b.status === 'DENY') || b.sizeGB - a.sizeGB);

        const items = verdicts.map(v => ({
            label: `${ICON[v.status]} ${v.tag}`,
            description: v.unjudged
                ? 'could not be judged'
                : v.status === 'ALLOW' ? `fits at ${v.context} · ~${v.estimatedTPS} tok/s`
                : v.status === 'DOWNGRADED' ? `fits with changes (${v.context} ctx${v.kvCacheMode === 'q4' ? ', 4-bit KV' : ''})`
                : 'predicted not to fit',
            detail: v.unjudged ?? `${v.sizeGB.toFixed(1)} GB on disk · needs ~${v.predictedVramGB.toFixed(1)} GB · judged from ${v.source === 'library' ? 'the verified library entry' : 'the model\'s own metadata (estimate)'}`,
            tag: v.tag,
        }));
        const chosen = await vscode.window.showQuickPick(items, { placeHolder: 'Pick a model to benchmark (or Esc)', matchOnDetail: true });
        if (chosen) await benchmark(chosen.tag, ctx);
    }

    // --- Measured vs predicted ----------------------------------------------
    async function benchmark(preselected?: string, preContext?: number) {
        if (!(await requireOllama())) return;
        const installed = await OllamaClient.listInstalled();
        let model = installed.find(m => m.name === preselected);
        if (!model) {
            const pick = await vscode.window.showQuickPick(
                installed.map(m => ({ label: m.name, description: `${(m.sizeBytes / 1024 ** 3).toFixed(1)} GB` })),
                { placeHolder: 'Which installed model should I measure?' }
            );
            model = installed.find(m => m.name === pick?.label);
        }
        if (!model) return;
        const ctx = preContext ?? await pickContext('Context window to measure at');
        if (!ctx) return;

        const hw = await HardwareScanner.getVRAM();
        const show = await OllamaClient.show(model.name);
        const verdict = judgeInstalled(model, show?.modelInfo, hw, ctx);
        if (verdict.unjudged) {
            vscode.window.showWarningMessage(`Can't compare ${model.name}: ${verdict.unjudged}`);
            return;
        }
        if (verdict.status === 'DENY') {
            const go = await vscode.window.showWarningMessage(
                `${model.name} is predicted not to fit. Measuring it will load it anyway and may be very slow. Continue?`,
                { modal: true }, 'Measure anyway'
            );
            if (go !== 'Measure anyway') return;
        }

        const report = await vscode.window.withProgress(
            { location: vscode.ProgressLocation.Notification, title: `R1: measuring ${model.name}…` },
            async () => {
                const run = await OllamaClient.generateTimed(
                    model!.name, 'Write a short paragraph about the history of the bicycle.', ctx, 128);
                if (!run.ok) return { error: run.error };
                const loaded = (await OllamaClient.running()).find(r => r.name === model!.name);
                if (!loaded) return { error: 'Ollama did not report the model as loaded after the run.' };
                const r = compareBenchmark({
                    tag: model!.name, context: ctx,
                    predictedTPS: verdict.estimatedTPS, predictedVramGB: verdict.predictedVramGB,
                    evalCount: run.evalCount, evalDurationNs: run.evalDurationNs,
                    sizeBytes: loaded.sizeBytes, sizeVramBytes: loaded.sizeVramBytes,
                });
                return r ? { r } : { error: 'Ollama did not report generation timing.' };
            }
        );
        if ('error' in report) {
            vscode.window.showWarningMessage(`Measurement failed: ${report.error}`);
            return;
        }
        const hwLabel = `${hw.gpuModel}, ${hw.total.toFixed(0)} GB${hw.unified ? ' unified' : ' VRAM'}, ${os.platform()}`;
        const text = formatBenchmark(report.r, hwLabel);
        log.appendLine(text);
        const doc = await vscode.workspace.openTextDocument({ content: text, language: 'markdown' });
        await vscode.window.showTextDocument(doc, { preview: true });
        const act = await vscode.window.showInformationMessage(
            `Measured ${report.r.measuredTPS.toFixed(1)} tok/s vs ${report.r.predictedTPS.toFixed(1)} predicted.`,
            'Copy & open GitHub issue'
        );
        if (act) {
            await vscode.env.clipboard.writeText(text);
            vscode.env.openExternal(vscode.Uri.parse('https://github.com/RobDBatt/r1-hardware-engine/issues/new?template=hardware_report.md'));
        }
    }

    context.subscriptions.push(
        vscode.commands.registerCommand('r1-engine.installedModels', installedModels),
        vscode.commands.registerCommand('r1-engine.benchmark', () => benchmark()),
        vscode.commands.registerCommand('r1-engine.setupKvCache', setupKvCache),
    );
}

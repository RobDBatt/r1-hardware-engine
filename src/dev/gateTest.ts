/**
 * Launch gate self-test. Run with: npm test
 *
 * The one promise this extension makes that matters: when the engine says
 * DENY, nothing is started. These pin that against the real gate function
 * (runLocalModelGate, the code behind the run_local_model MCP tool) with
 * Ollama's HTTP client replaced by a recorder, so the assertion is "Ollama was
 * never contacted", not "we returned the right label".
 */
import * as fs from 'fs';
import * as path from 'path';
import { runLocalModelGate } from '../mcp/runLocalModelGate';
import { OllamaClient } from '../utils/ollamaClient';
import { FULL_MATRIX } from '../utils/modelMatrix';

const fails: string[] = [];
const check = (ok: boolean, msg: string) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); if (!ok) fails.push(msg); };

// Replace Ollama with a recorder.
const calls: Array<{ kind: 'isAvailable' | 'generate'; tag?: string; context?: number }> = [];
let ollamaUp = true;
(OllamaClient as any).isAvailable = async () => { calls.push({ kind: 'isAvailable' }); return ollamaUp; };
(OllamaClient as any).generate = async (tag: string, _prompt: string, context: number) => {
    calls.push({ kind: 'generate', tag, context });
    return { ok: true, response: 'running' };
};
const reset = (up = true) => { calls.length = 0; ollamaUp = up; };
const contacted = () => calls.length > 0;

const card = (freeGB: number, totalGB: number) => ({ free: freeGB, total: totalGB, bandwidth: 900, gpuModel: 'Mock GPU' });

async function main() {
    // 1. DENY never touches Ollama
    reset();
    let r = await runLocalModelGate({ modelId: 'DeepSeek-R1-Distill-Llama-70B', targetContext: 8192 }, card(10, 12));
    check(r.decision.status === 'DENY' && !r.launched && r.backend === 'none', 'a 70B on a 12 GB card is denied and not launched');
    check(!contacted(), 'a DENY does not so much as check whether Ollama is running');

    // 2. Unknown model ids deny
    reset();
    r = await runLocalModelGate({ modelId: 'Not-A-Real-Model', targetContext: 4096 }, card(22, 24));
    check(r.decision.status === 'DENY' && !r.launched && !contacted(), 'an unknown model id is denied without contacting Ollama');

    // 3. Every model in the library, on a card too small for any of them
    reset();
    let launchedAny = 0;
    for (const id of Object.keys(FULL_MATRIX)) {
        const res = await runLocalModelGate({ modelId: id, targetContext: 8192 }, card(0.5, 1));
        if (res.launched || res.decision.status !== 'DENY') launchedAny++;
    }
    check(launchedAny === 0 && !contacted(), `none of the ${Object.keys(FULL_MATRIX).length} models launch on a 0.5 GB card, and Ollama is never contacted`);

    // 4. ALLOW launches, with the right tag and the enforced context
    reset();
    r = await runLocalModelGate({ modelId: 'DeepSeek-R1-Distill-Qwen-7B', targetContext: 4096 }, card(22, 24));
    const gen = calls.find(c => c.kind === 'generate');
    check(r.decision.status === 'ALLOW' && r.launched, 'a 7B on a 24 GB card is allowed and launched');
    check(gen?.tag === 'deepseek-r1:7b' && gen?.context === 4096, 'it launches the mapped Ollama tag at the requested context');

    // 5. DOWNGRADED launches the adjusted config, never the original request
    reset();
    r = await runLocalModelGate({ modelId: 'Qwen3-32B', targetContext: 32768 }, card(22, 24));
    const adj = calls.find(c => c.kind === 'generate');
    const enforced = r.decision.status === 'DOWNGRADED' ? r.decision.enforcedConfig.context : undefined;
    check(r.decision.status === 'DOWNGRADED' && enforced! < 32768, `a 32B at 32K on a 24 GB card is downgraded to ${enforced} context`);
    check(!!adj && adj.context === enforced, `the launch uses the enforced context (${adj?.context}), not the 32768 that was asked for`);

    // 5b. A downgrade that relies on a 4-bit KV cache launches, but says so
    check(r.launched && !!r.warning && /OLLAMA_KV_CACHE_TYPE/.test(r.warning),
        'a launch that depends on a 4-bit KV cache goes ahead with a warning naming the Ollama setting');
    reset();
    const plain = await runLocalModelGate({ modelId: 'DeepSeek-R1-Distill-Qwen-7B', targetContext: 4096 }, card(22, 24));
    check(plain.launched && plain.warning === undefined, 'a launch that needs no adjustment carries no warning');

    // 6. Allowed but Ollama is down: reports it, starts nothing
    reset(false);
    r = await runLocalModelGate({ modelId: 'DeepSeek-R1-Distill-Qwen-7B', targetContext: 4096 }, card(22, 24));
    check(!r.launched && !calls.some(c => c.kind === 'generate'), 'when Ollama is not running, nothing is generated');

    // 7. Structural: nothing else in the source calls Ollama or the launcher
    const srcDir = path.resolve(__dirname, '..');
    const files: string[] = [];
    const walk = (d: string) => fs.readdirSync(d, { withFileTypes: true }).forEach(e => {
        const p = path.join(d, e.name);
        if (e.isDirectory()) { if (e.name !== 'dev') walk(p); } else if (p.endsWith('.ts')) files.push(p);
    });
    walk(srcDir);
    const rel = (p: string) => path.relative(srcDir, p).split(path.sep).join('/');
    const referencing = (needle: string) => files.filter(f => fs.readFileSync(f, 'utf8').includes(needle)).map(rel).sort();

    const generateCallers = referencing('OllamaClient.generate(');
    check(JSON.stringify(generateCallers) === JSON.stringify(['utils/modelLauncher.ts']),
        `only modelLauncher.ts calls OllamaClient.generate (found: ${generateCallers.join(', ')})`);
    const launchCallers = referencing('launchModel(');
    check(JSON.stringify(launchCallers) === JSON.stringify(['extension.ts', 'mcp/runLocalModelGate.ts', 'utils/modelLauncher.ts']),
        `launchModel is called only from the gate and the extension's runModel (found: ${launchCallers.join(', ')}). A new caller must be reviewed against the DENY path`);

    console.log(`\n${fails.length ? 'FAILED' : 'all passed'}`);
    if (fails.length) process.exit(1);
}

main();

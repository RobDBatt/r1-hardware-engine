/**
 * Authority engine self-test.
 *
 * Run with: npm test
 *
 * These assert, they do not just print. The KV cache model was wrong twice in
 * quick succession — first understated 4x (crash risk), then overstated for
 * models with interleaved local attention (false DENY) — and neither was
 * caught by anything automated. Each case below pins a specific failure so a
 * regression fails the build instead of shipping.
 */
import { evaluateAuthorityDecision } from '../utils/authorityEngine';
import { AuthorityStatus } from '../types/authority';

function mockHardware(freeGB: number, totalGB: number) {
    return { free: freeGB, total: totalGB, bandwidth: 500, gpuModel: 'Mock GPU' };
}

interface Case {
    name: string;
    modelId: string;
    ctx: number;
    freeGB: number;
    totalGB: number;
    unified?: boolean;
    expect: AuthorityStatus | AuthorityStatus[];
    why: string;
}

const CASES: Case[] = [
    {
        name: '7B at small context on 24 GB',
        modelId: 'DeepSeek-R1-Distill-Qwen-7B', ctx: 2048, freeGB: 19.2, totalGB: 24,
        expect: 'ALLOW',
        why: 'comfortable fit; if this ever denies, the engine is over-predicting',
    },
    {
        name: '32B at 32K on 24 GB',
        modelId: 'DeepSeek-R1-Distill-Qwen-32B', ctx: 32768, freeGB: 19.2, totalGB: 24,
        expect: ['DOWNGRADED', 'DENY'],
        why: '20.2 GB of weights plus KV cannot fit 19.2 GB free untouched',
    },
    {
        name: '14B at 32K on 16 GB — the false ALLOW',
        modelId: 'DeepSeek-R1-Distill-Qwen-14B', ctx: 32768, freeGB: 12.8, totalGB: 16,
        expect: ['DOWNGRADED', 'DENY'],
        why: 'KV at 32K is ~6 GB, not the ~1.25 GB the old size-tier latentDim implied. '
            + 'A plain ALLOW here means the 4x understatement is back',
    },
    {
        name: '14B at 4K on 16 GB',
        modelId: 'DeepSeek-R1-Distill-Qwen-14B', ctx: 4096, freeGB: 12.8, totalGB: 16,
        expect: 'ALLOW',
        why: '9.1 GB weights plus ~0.75 GB KV fits; denying this means over-correction',
    },
    {
        name: 'Gemma 3 27B at 32K on 24 GB — local attention',
        modelId: 'Gemma-3-27B', ctx: 32768, freeGB: 22, totalGB: 24,
        expect: 'ALLOW',
        why: 'only 1 layer in 6 holds full context, so KV is ~2.9 GB not ~15.5 GB. '
            + 'A DENY here means localAttention is being ignored',
    },
    {
        name: 'Llama 4 Scout at 8K on 96 GB — chunk size boundary',
        modelId: 'Llama-4-Scout-17B', ctx: 8192, freeGB: 90, totalGB: 96,
        expect: 'ALLOW',
        why: 'chunk size is exactly 8192, so nothing is capped yet and KV must match '
            + 'the plain formula. Needs a machine that can actually hold 67 GB of '
            + 'weights — on 24 GB this correctly denies, which is a different test',
    },
    {
        name: 'Llama 4 Scout on a 24 GB card — MoE footprint',
        modelId: 'Llama-4-Scout-17B', ctx: 8192, freeGB: 22, totalGB: 24,
        expect: 'DENY',
        why: 'Scout is 109B total (17B active) and needs ~67 GB at Q4. Sizing it from '
            + 'the 17B in its name gave 11 GB and a confident ALLOW on a 4090',
    },
    {
        name: 'Llama 4 Maverick on a 96 GB card — MoE footprint',
        modelId: 'Llama-4-Maverick-17B', ctx: 8192, freeGB: 90, totalGB: 96,
        expect: 'DENY',
        why: '400B total needs ~245 GB at Q4; it does not fit even a 96 GB machine',
    },
    {
        name: '70B on a 12 GB card',
        modelId: 'DeepSeek-R1-Distill-Llama-70B', ctx: 8192, freeGB: 10, totalGB: 12,
        expect: 'DENY',
        why: '43 GB of weights is not recoverable by any stabilisation strategy',
    },
    {
        name: 'gpt-oss 20B at 32K on 24 GB — sliding window',
        modelId: 'GPT-OSS-20B', ctx: 32768, freeGB: 22, totalGB: 24,
        expect: 'ALLOW',
        why: '14 GB of weights plus ~0.75 GB KV: half the layers cap at a 128-token '
            + 'window. A DENY here means localAttention is being ignored',
    },
    {
        name: 'gpt-oss 120B on a 24 GB card — MoE footprint',
        modelId: 'GPT-OSS-120B', ctx: 8192, freeGB: 22, totalGB: 24,
        expect: 'DENY',
        why: '117B total needs ~65 GB resident; sizing it from the 5.1B active '
            + 'parameters would wrongly allow it',
    },
    {
        name: 'Qwen3.5 9B at 128K on 16 GB — hybrid linear attention',
        modelId: 'Qwen3.5-9B', ctx: 131072, freeGB: 12.8, totalGB: 16,
        expect: 'ALLOW',
        why: 'only 8 of 32 layers hold a growing KV cache, ~4 GB at 128K. Treating '
            + 'every layer as full attention gives ~16 GB and a false DENY',
    },
    {
        name: 'Qwen3.5 122B on a 24 GB card — MoE footprint',
        modelId: 'Qwen3.5-122B-A10B', ctx: 8192, freeGB: 22, totalGB: 24,
        expect: 'DENY',
        why: '81 GB resident at Q4_K_M; the 10B active parameters are not the footprint',
    },
    {
        name: 'Gemma 4 12B at 128K on 24 GB — mixed head widths',
        modelId: 'Gemma-4-12B', ctx: 131072, freeGB: 22, totalGB: 24,
        expect: 'ALLOW',
        why: '8 GB of weights plus ~2.3 GB KV: 8 global layers use 1024-wide K+V and the '
            + 'rest cap at a 1024-token window. Using the local 4096 width for every '
            + 'layer gives ~51 GB and a false DENY'
    },
    {
        name: 'Gemma 4 31B at 32K on 24 GB',
        modelId: 'Gemma-4-31B', ctx: 32768, freeGB: 22, totalGB: 24,
        expect: ['DOWNGRADED', 'DENY'],
        why: '20 GB of weights plus ~3.3 GB KV cannot fit 22 GB free untouched. A plain '
            + 'ALLOW means the KV estimate has been understated',
    },
    {
        name: 'Llama 3.1 8B at 4K on a 12 GB card',
        modelId: 'Llama-3.1-8B', ctx: 4096, freeGB: 10, totalGB: 12,
        expect: 'ALLOW',
        why: '4.9 GB of weights plus a small KV cache is a comfortable fit',
    },
    {
        name: 'Qwen3-Coder 480B on a 96 GB machine — MoE footprint',
        modelId: 'Qwen3-Coder-480B-A35B', ctx: 8192, freeGB: 90, totalGB: 96,
        expect: 'DENY',
        why: '480B total needs ~290 GB resident; the 35B active parameters are not the footprint',
    },
    {
        name: '32B at 16K on a 24 GB Mac — offload cannot help',
        modelId: 'DeepSeek-R1-Distill-Qwen-32B', ctx: 16384, freeGB: 16.8, totalGB: 24, unified: true,
        expect: 'DENY',
        why: '20.2 GB of weights against 16.8 GB usable. Offload used to be allowed to '
            + 'rescue this (DOWNGRADED to 2K context), but on unified memory the CPU and GPU '
            + 'share one pool, so nothing is freed. A DOWNGRADED here is a false fit',
    },
    {
        name: 'the same 32B on a discrete 24 GB-class card can still offload',
        modelId: 'DeepSeek-R1-Distill-Qwen-32B', ctx: 16384, freeGB: 16.8, totalGB: 24,
        expect: 'DOWNGRADED',
        why: 'with separate system RAM, partial offload is a real option, so only unified '
            + 'memory should lose it',
    },
    {
        name: 'unknown model id',
        modelId: 'Not-A-Real-Model', ctx: 4096, freeGB: 22, totalGB: 24,
        expect: 'DENY',
        why: 'unknown ids must deny, never fall through to a default',
    },
];

let failed = 0;

for (const c of CASES) {
    const want = Array.isArray(c.expect) ? c.expect : [c.expect];
    let got: AuthorityStatus | 'THREW';
    let detail = '';

    try {
        const d = evaluateAuthorityDecision(
            { modelId: c.modelId, targetContext: c.ctx },
            { ...mockHardware(c.freeGB, c.totalGB), unified: c.unified }
        );
        got = d.status;
        detail = `predicted ${d.metrics.predictedVramGB.toFixed(2)} GB `
            + `of ${c.freeGB} GB free, tier "${d.metrics.tier}"`;
    } catch (e) {
        got = 'THREW';
        detail = String(e);
    }

    const ok = want.includes(got as AuthorityStatus);
    if (!ok) failed++;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${c.name}`);
    console.log(`      expected ${want.join(' or ')}, got ${got}`);
    console.log(`      ${detail}`);
    if (!ok) console.log(`      why this matters: ${c.why}`);
}

console.log(`\n${CASES.length - failed}/${CASES.length} passed`);
if (failed) {
    console.error(`${failed} assertion(s) failed — the authority engine changed behaviour.`);
    process.exit(1);
}

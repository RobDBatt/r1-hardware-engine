/**
 * Installed-model judging, KV-cache detection and measured-vs-predicted maths.
 * Run with: npm test
 */
import { parseInstalled, parseRunning } from '../utils/ollamaClient';
import { specFromModelInfo, judgeInstalled } from '../utils/installedModels';
import { compareBenchmark } from '../utils/benchmark';
import { parseKvCacheType, flashAttentionOn, kvSetupInstructions } from '../utils/kvCache';
import { getModelIdForTag } from '../utils/ollamaModelMap';
import { ModelCalculator } from '../utils/modelMatrix';

const fails: string[] = [];
const check = (ok: boolean, msg: string) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); if (!ok) fails.push(msg); };
const GB = 1024 ** 3;

// --- /api/tags and /api/ps parsing
const tags = parseInstalled({ models: [
    { name: 'qwen3:8b', size: 5.2 * GB, details: { parameter_size: '8.2B', quantization_level: 'Q4_K_M', family: 'qwen3' } },
    { garbage: true },
] });
check(tags.length === 1 && tags[0].name === 'qwen3:8b' && tags[0].parameterSize === '8.2B', 'tags: parses installed models, drops malformed entries');
check(parseInstalled(null).length === 0 && parseRunning(undefined).length === 0, 'parsers tolerate empty or missing bodies');
const ps = parseRunning({ models: [{ name: 'a', size: 10, size_vram: 8 }] });
check(ps[0].sizeBytes === 10 && ps[0].sizeVramBytes === 8, 'ps: reads size and size_vram');

// --- spec from GGUF metadata: a Llama-3-8B-shaped model
const llama = { name: 'custom:8b', sizeBytes: 4.7 * GB, parameterSize: '8.0B' };
const info = {
    'general.architecture': 'llama', 'general.parameter_count': 8.03e9,
    'llama.block_count': 32, 'llama.attention.head_count': 32,
    'llama.attention.head_count_kv': 8, 'llama.embedding_length': 4096,
};
const spec = specFromModelInfo(info, llama)!;
check(!!spec && spec.layers === 32 && spec.latentDim === 2048, 'metadata: 32 layers, 8 KV heads of 128 -> latentDim 2048 (matches Llama 3 8B)');
check(Math.abs(spec.vramGB.Q4_K_M - 4.7) < 0.01, 'metadata: weight size is the real file size');
const kv = ModelCalculator.calculateReasoningBufferGB(spec, 8192, 2);
check(Math.abs(kv - 1.0) < 0.01, 'metadata: 8K fp16 KV cache for that shape is 1.0 GB');
check(specFromModelInfo({ 'general.architecture': 'llama' }, llama) === undefined, 'metadata: missing fields -> no spec, never a guess');
check(specFromModelInfo({}, llama) === undefined, 'metadata: no architecture -> no spec');

// --- judging
const big = { free: 22, total: 24, bandwidth: 900 };
const small = { free: 4, total: 6, bandwidth: 200 };
const v1 = judgeInstalled(llama, info, big, 8192);
check(v1.status === 'ALLOW' && v1.source === 'metadata', 'unknown model that fits is ALLOWed and flagged as metadata-derived');
const v2 = judgeInstalled(llama, info, small, 8192);
check(v2.status !== 'ALLOW', 'the same model on a 4 GB-free card is not ALLOWed');
const v3 = judgeInstalled(llama, undefined, big, 8192);
check(v3.status === 'DENY' && !!v3.unjudged, 'no metadata -> reported as could-not-judge, not a made-up verdict');
const libTag = 'qwen3:8b';
const libId = getModelIdForTag(libTag);
const v4 = judgeInstalled({ name: libTag, sizeBytes: 5.2 * GB }, undefined, big, 8192);
check(!!libId && v4.source === 'library' && v4.status === 'ALLOW', 'a tag in the library is judged from the verified library entry');

// --- KV cache detection
check(parseKvCacheType('PATH=/x OLLAMA_KV_CACHE_TYPE=q4_0 HOME=/y') === 'q4_0', 'kv: reads q4_0 from the server env');
check(parseKvCacheType('PATH=/x HOME=/y') === 'f16', 'kv: variable absent -> f16 default');
check(parseKvCacheType('') === 'unknown', 'kv: empty env -> unknown, not "not set"');
check(parseKvCacheType('OLLAMA_KV_CACHE_TYPE=weird') === 'unknown', 'kv: unrecognised value -> unknown');
check(flashAttentionOn('OLLAMA_FLASH_ATTENTION=1') && !flashAttentionOn('OLLAMA_FLASH_ATTENTION=0') && !flashAttentionOn('x'), 'flash attention flag parsing');
check(['darwin', 'win32', 'linux'].every(p => kvSetupInstructions(p as NodeJS.Platform).commands.some(c => c.includes('q4_0'))), 'setup instructions exist for each OS and name q4_0');

// --- measured vs predicted
const r = compareBenchmark({
    tag: 't', context: 4096, predictedTPS: 40, predictedVramGB: 6,
    evalCount: 100, evalDurationNs: 2.5e9, sizeBytes: 8 * GB, sizeVramBytes: 6 * GB,
})!;
check(Math.abs(r.measuredTPS - 40) < 1e-9 && Math.abs(r.tpsError) < 1e-9, 'benchmark: 100 tokens in 2.5 s = 40 tok/s, 0% error');
check(Math.abs(r.measuredVramGB - 6) < 1e-9 && r.gpuShare === 0.75, 'benchmark: VRAM and GPU share come from ps');
const slow = compareBenchmark({ tag: 't', context: 1, predictedTPS: 40, predictedVramGB: 6, evalCount: 100, evalDurationNs: 5e9, sizeBytes: 1, sizeVramBytes: 1 })!;
check(Math.abs(slow.tpsError - -0.5) < 1e-9, 'benchmark: half the predicted speed is -50%');
check(compareBenchmark({ tag: 't', context: 1, predictedTPS: 1, predictedVramGB: 1, sizeBytes: 1, sizeVramBytes: 1 }) === undefined,
    'benchmark: no timing from Ollama -> no result rather than a fabricated one');

// --- overhead calibration
import { evaluateAuthorityDecision } from '../utils/authorityEngine';
const discrete = evaluateAuthorityDecision({ modelId: 'Llama-3.2-3B', targetContext: 4096 }, { free: 24, total: 24, bandwidth: 100 });
const unified = evaluateAuthorityDecision({ modelId: 'Llama-3.2-3B', targetContext: 4096 }, { free: 24, total: 24, bandwidth: 100, unified: true });
check(Math.abs(discrete.metrics.predictedVramGB - unified.metrics.predictedVramGB - 0.5) < 0.01,
    'overhead: unified memory budgets 0.3 GB, discrete keeps 0.8 GB (0.5 GB apart for the same model)');

if (fails.length) { console.error(`\n${fails.length} FAILED`); process.exit(1); }
console.log('\nAll ollama-tools checks passed.');

/**
 * Offload planner self-test. Run with: npm test
 *
 * The planner's speeds are estimates, so these pin the properties that must
 * hold whatever the constants are: more VRAM or faster RAM never makes a plan
 * slower, MoE models spill far better than dense ones, and a plan that does not
 * fit in RAM is refused rather than shown.
 */
import { planOffload, OffloadHardware } from '../utils/offloadPlanner';
import { listRunnableModels, groupOf } from '../utils/whatFits';
import { estimateNvidiaBandwidth } from '../utils/hardwareScanner';

const fails: string[] = [];
const check = (ok: boolean, msg: string) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); if (!ok) fails.push(msg); };

const card12: OffloadHardware = { vramFreeGB: 11, gpuBandwidthGBs: 360, ramFreeGB: 48, ramBandwidthGBs: 50 };
const ctx = { context: 8192 };

const dense = planOffload('DeepSeek-R1-Distill-Qwen-32B', card12, ctx)!;
const moe = planOffload('Qwen3.6-35B-A3B', card12, ctx)!;

check(dense.feasible && moe.feasible, 'a 32B dense and a 35B MoE both have a plan on a 12 GB card with 48 GB RAM');
check(moe.estimatedTPS > dense.estimatedTPS * 5,
    `the MoE runs far faster than the dense model it is similar in size to (${moe.estimatedTPS.toFixed(1)} vs ${dense.estimatedTPS.toFixed(1)} tok/s)`);

const bigger = planOffload('DeepSeek-R1-Distill-Qwen-32B', { ...card12, vramFreeGB: 16 }, ctx)!;
check(bigger.estimatedTPS >= dense.estimatedTPS && bigger.gpuLayers! >= dense.gpuLayers!,
    'more VRAM never gives fewer GPU layers or a slower plan');

const fasterRam = planOffload('DeepSeek-R1-Distill-Qwen-32B', { ...card12, ramBandwidthGBs: 100 }, ctx)!;
check(fasterRam.estimatedTPS > dense.estimatedTPS, 'faster RAM gives a faster plan');

const tiny = planOffload('GPT-OSS-120B', { ...card12, ramFreeGB: 16 }, ctx)!;
check(!tiny.feasible && /RAM/.test(tiny.reason ?? ''), 'a plan that does not fit in free RAM is refused, with the reason');

const small = planOffload('DeepSeek-R1-Distill-Qwen-7B', card12, ctx)!;
check(small.feasible && small.gpuLayers === small.totalLayers && small.cpuGB === 0,
    'a model that fits in VRAM keeps every layer on the GPU and uses no RAM');

check(moe.llamaCppArgs.includes('--n-cpu-moe') && !dense.llamaCppArgs.includes('--n-cpu-moe'),
    'MoE plans emit --n-cpu-moe, dense plans do not');
check(dense.llamaCppArgs.join(' ') === `-ngl ${dense.gpuLayers} -c 8192`, 'dense plans emit -ngl and -c');

const q4kv = planOffload('DeepSeek-R1-Distill-Qwen-32B', card12, { ...ctx, kvCacheMode: 'q4' })!;
check(q4kv.gpuLayers! >= dense.gpuLayers!, 'a 4-bit KV cache leaves room for at least as many GPU layers');

check(planOffload('Not-A-Real-Model', card12, ctx) === undefined, 'an unknown model has no plan');

// GPU bandwidth table: the cases that were wrong or ambiguous
check(estimateNvidiaBandwidth('NVIDIA GeForce RTX 3060') === 360, 'RTX 3060 is 360 GB/s (it used to fall through to the 100 default)');
check(estimateNvidiaBandwidth('NVIDIA GeForce RTX 4070') === 504, 'RTX 4070 is 504 GB/s, not 256');
check(estimateNvidiaBandwidth('NVIDIA GeForce RTX 4070 Ti SUPER') === 672, 'a 4070 Ti SUPER is not mistaken for a plain 4070');
check(estimateNvidiaBandwidth('NVIDIA GeForce RTX 3060 Ti') === 448, 'a 3060 Ti is not mistaken for a 3060');
check(estimateNvidiaBandwidth('Some Unknown GPU') === 100, 'an unknown card gets the conservative default');

// Wired into the list
const gpu24 = { free: 22, total: 24, bandwidth: 900 };
const ram128 = { ramFreeGB: 110, ramBandwidthGBs: 60 };
const without = listRunnableModels(gpu24, 8192);
const withRam = listRunnableModels(gpu24, 8192, ram128);

check(without.every(m => groupOf(m) !== 'offload'), 'without system memory info, no model is offered as an offload');
const oss = withRam.find(m => m.id === 'GPT-OSS-120B')!;
check(oss.status === 'DENY' && groupOf(oss) === 'offload' && !!oss.offloadPlan,
    'a 117B MoE the gate denies is offered as an offload plan when RAM allows');
const offloads = withRam.filter(m => groupOf(m) === 'offload');
check(offloads.every((m, i) => i === 0 || offloads[i - 1].estimatedTPS >= m.estimatedTPS),
    'offload entries are ordered fastest first');
check(withRam.length === without.length, 'adding system memory info never adds or drops a model');
check(withRam.filter(m => groupOf(m) === 'fits').length === without.filter(m => groupOf(m) === 'fits').length,
    'adding system memory info does not change which models fit as asked');

console.log(`\n${fails.length ? 'FAILED' : 'all passed'}`);
if (fails.length) process.exit(1);

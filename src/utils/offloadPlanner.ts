import { FULL_MATRIX, ModelCalculator, QUANT_BITS, Quantization } from './modelMatrix';

/**
 * Offload planner: how a model that is too big for VRAM could still run by
 * keeping part of it in system RAM, and roughly how fast that would be.
 *
 * This is an ESTIMATE from memory bandwidth, not a measurement. It is
 * deliberately separate from the authority gate: the gate decides what the
 * extension will launch; this explains what is possible by other means.
 *
 *  - Dense models: a share of the layers stays on the GPU, the rest runs from
 *    RAM, and every token reads all of the weights.
 *  - MoE models: attention and the output head stay on the GPU; the experts
 *    spill to RAM. Only a few experts are read per token, which is why a big
 *    MoE can be usable on a small card where a dense model of the same size
 *    would crawl.
 */

export interface OffloadHardware {
    vramFreeGB: number;
    gpuBandwidthGBs: number;
    ramFreeGB: number;
    ramBandwidthGBs: number;
}

export interface OffloadPlan {
    feasible: boolean;
    /** Why not, when infeasible. */
    reason?: string;
    kind: 'dense' | 'moe';
    modelId: string;
    quant: Quantization;
    context: number;
    gpuGB: number;
    cpuGB: number;
    /** Dense: layers on the GPU. */
    gpuLayers?: number;
    totalLayers: number;
    /** MoE: layers whose experts stay in RAM (llama.cpp --n-cpu-moe). */
    cpuMoeLayers?: number;
    /** MoE: share of expert weights held in VRAM, 0-100. */
    expertsOnGpuPct?: number;
    estimatedTPS: number;
    /** Arguments for llama.cpp's llama-server / llama-cli. */
    llamaCppArgs: string[];
}

/** VRAM kept back for the CUDA context and compute buffers (same as the gate). */
const OVERHEAD_GB = 0.8;
/** Always keep this much RAM free for the OS and everything else. */
const RAM_RESERVE_GB = 2;
/** CPUs rarely reach peak DRAM bandwidth; assume this fraction. */
const CPU_BANDWIDTH_EFFICIENCY = 0.6;
/** Token embeddings and output head, resident on the GPU for MoE models. */
const EMBEDDING_GB = 0.8;
/** The output head is read in full for every token. */
const OUTPUT_HEAD_READ_GB = 0.4;
/** Below this the plan is not worth showing. */
export const MIN_USEFUL_TPS = 1;

function infeasible(
    base: Pick<OffloadPlan, 'kind' | 'modelId' | 'quant' | 'context' | 'totalLayers'>,
    reason: string
): OffloadPlan {
    return { ...base, feasible: false, reason, gpuGB: 0, cpuGB: 0, estimatedTPS: 0, llamaCppArgs: [] };
}

export function planOffload(
    modelId: string,
    hw: OffloadHardware,
    opts: { context: number; quant?: Quantization; kvCacheMode?: 'fp16' | 'q4' }
): OffloadPlan | undefined {
    const spec = FULL_MATRIX[modelId];
    if (!spec) return undefined;

    const quant = opts.quant ?? Quantization.Q4_K_M;
    const context = opts.context;
    const bytesPerParam = opts.kvCacheMode === 'q4' ? 0.5 : 2.0;
    const weightGB = spec.vramGB[quant];
    const kvGB = ModelCalculator.calculateReasoningBufferGB(spec, context, bytesPerParam);
    const L = spec.layers;
    const cpuBW = hw.ramBandwidthGBs * CPU_BANDWIDTH_EFFICIENCY;
    const ctxArgs = ['-c', String(context)];

    const isMoE = spec.activeParamsB !== undefined && spec.activeParamsB < spec.paramsB;
    const base = { kind: isMoE ? 'moe' as const : 'dense' as const, modelId, quant, context, totalLayers: L };

    const budget = hw.vramFreeGB - OVERHEAD_GB;
    const ramAvail = hw.ramFreeGB - RAM_RESERVE_GB;

    if (!isMoE) {
        const perLayer = (weightGB + kvGB) / L;
        const gpuLayers = Math.max(0, Math.min(L, Math.floor(budget / perLayer)));
        const cpuGB = (L - gpuLayers) * perLayer;

        if (cpuGB > ramAvail) {
            return infeasible(base, `needs ${cpuGB.toFixed(0)} GB of free RAM, ${Math.max(0, ramAvail).toFixed(0)} GB available`);
        }

        const t = (gpuLayers / L) * weightGB / hw.gpuBandwidthGBs + ((L - gpuLayers) / L) * weightGB / cpuBW;
        return {
            ...base, feasible: true,
            gpuGB: gpuLayers * perLayer + OVERHEAD_GB, cpuGB,
            gpuLayers,
            estimatedTPS: 1 / t,
            llamaCppArgs: ['-ngl', String(gpuLayers), ...ctxArgs],
        };
    }

    // MoE: non-expert weights (attention + embeddings) are pinned to the GPU.
    const bits = QUANT_BITS[quant];
    const activeGB = spec.activeParamsB! * bits / 8;
    const attnParams = L * spec.hiddenSize * (2 * spec.hiddenSize + spec.latentDim);
    const attnGB = Math.min((attnParams * bits / 8) / 1e9, activeGB * 0.5);
    const nonExpertGB = attnGB + EMBEDDING_GB;
    const expertGB = Math.max(weightGB - nonExpertGB, 0);

    const leftover = budget - kvGB - nonExpertGB;
    if (leftover < 0) {
        return infeasible(base, `attention, embeddings and the KV cache alone need ${(nonExpertGB + kvGB + OVERHEAD_GB).toFixed(1)} GB of VRAM`);
    }

    const e = expertGB > 0 ? Math.min(1, leftover / expertGB) : 1;
    const cpuGB = expertGB * (1 - e);
    if (cpuGB > ramAvail) {
        return infeasible(base, `needs ${cpuGB.toFixed(0)} GB of free RAM, ${Math.max(0, ramAvail).toFixed(0)} GB available`);
    }

    const expertRead = Math.max(activeGB - attnGB - OUTPUT_HEAD_READ_GB, 0);
    const gpuRead = attnGB + OUTPUT_HEAD_READ_GB + expertRead * e;
    const cpuRead = expertRead * (1 - e);
    const t = gpuRead / hw.gpuBandwidthGBs + cpuRead / cpuBW;
    const cpuMoeLayers = Math.ceil((1 - e) * L);

    return {
        ...base, feasible: true,
        gpuGB: nonExpertGB + kvGB + expertGB * e + OVERHEAD_GB, cpuGB,
        cpuMoeLayers,
        expertsOnGpuPct: Math.round(e * 100),
        estimatedTPS: 1 / t,
        llamaCppArgs: ['-ngl', '99', ...(cpuMoeLayers > 0 ? ['--n-cpu-moe', String(cpuMoeLayers)] : []), ...ctxArgs],
    };
}

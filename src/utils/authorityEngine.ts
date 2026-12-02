import { AuthorityDecision, RuntimeConfig, DecisionMetrics } from '../types/authority';
import { HardwareStats } from './hardwareScanner';
import { ModelMatrix, Quantization, QUANT_BITS, ModelCalculator, FULL_MATRIX, ModelSpec } from './modelMatrix';
import { AffiliateMapper } from './affiliateMapper';

export interface AuthorityInput {
    modelId: string;
    targetContext: number;
    quantPreference?: string;
    /** Judge a model that is not in the library (e.g. one read from a local Ollama install). */
    spec?: ModelSpec;
}

export function evaluateAuthorityDecision(
    input: AuthorityInput,
    hardware: { free: number, total: number, bandwidth: number, unified?: boolean }
): AuthorityDecision {
    const modelSpec = input.spec ?? FULL_MATRIX[input.modelId];
    if (!modelSpec) {
        return {
            status: "DENY",
            reason: `Unknown model ID: ${input.modelId}`,
            metrics: getEmptyMetrics(hardware)
        };
    }

    // 1. Initial Config
    let config: RuntimeConfig = {
        modelId: input.modelId,
        quantization: input.quantPreference || Quantization.Q4_K_M,
        context: input.targetContext,
        kvCacheMode: "fp16",
        cpuOffload: "none"
    };

    // 2. Initial Viability Check
    let check = checkViability(config, modelSpec, hardware);
    if (check.isViable) {
        return {
            status: "ALLOW",
            enforcedConfig: config,
            metrics: check.metrics
        };
    }

    // 3. Stabilization Strategies (Salvage Paths)
    // We apply strategies in order of preference. Everyone gets every strategy —
    // there is no gated tier here.
    const strategies = [];

    // Strategy A: Compress KV Cache
    strategies.push(() => {
        config.kvCacheMode = "q4";
        return checkViability(config, modelSpec, hardware);
    });

    // Strategy B: Reduce Context
    const safeContexts = [32768, 16384, 8192, 4096, 2048];
    safeContexts.forEach(ctx => {
        if (ctx < config.context) {
            strategies.push(() => {
                config.context = ctx;
                return checkViability(config, modelSpec, hardware);
            });
        }
    });

    // Strategy C: CPU Offload (Last Resort). Not on unified memory: on Apple
    // Silicon the "VRAM" and the system RAM are the same pool, so moving layers
    // to the CPU frees nothing and would report a fit that does not exist.
    if (!hardware.unified) {
        strategies.push(() => {
            config.cpuOffload = "partial";
            return checkViability(config, modelSpec, hardware, true);
        });
    }

    // Execute Strategies
    for (const strategy of strategies) {
        check = strategy();
        if (check.isViable) {
            return downgradeResult(config, "Optimized configuration applied", check.metrics);
        }
    }

    // 4. Final Verdict Analysis
    // We exhausted every strategy and found nothing viable.
    return {
        status: "DENY",
        reason: "Hardware insufficient for requested model tier.",
        metrics: check.metrics,
        remediation: AffiliateMapper.getRecommendation(hardware.free, check.requiredVRAM) ? [AffiliateMapper.getRecommendation(hardware.free, check.requiredVRAM)] : []
    };
}

// CPU offload can genuinely rescue a config that doesn't fit in VRAM alone —
// llama.cpp-style backends can keep some layers in system RAM. But that only
// works up to a point: it still has to physically fit somewhere, and paging
// gets catastrophically slow well before that. This caps how far offload is
// allowed to stretch past free VRAM before we call it what it is —
// impossible, not "degraded."
const MAX_OFFLOAD_OVERCOMMIT_RATIO = 2.0;

// Runtime memory beyond weights + KV cache that a launch needs to leave free.
//
// Unified memory (Apple Silicon): measured with Ollama on an M-series Mac, 24 GB,
// across three installed models at 2K-16K context — the memory Ollama reports
// loaded (/api/ps size_vram) came out within -0.18..+0.03 GB of file size + the
// predicted KV cache. There is no separate CUDA context or driver allocation, so
// 0.3 GB is a margin, not a measured cost.
//
// Discrete GPUs keep the original 0.8 GB: CUDA/ROCm context and scratch buffers
// sit outside what Ollama reports, and there are no discrete-GPU measurements
// behind a lower number. Lowering it blind would turn near-misses into false
// "fits".
export const UNIFIED_OVERHEAD_GB = 0.3;
export const DISCRETE_OVERHEAD_GB = 0.8;

function checkViability(
    config: RuntimeConfig,
    model: any,
    hardware: { free: number, bandwidth: number, unified?: boolean },
    allowOffload = false
): { isViable: boolean, metrics: DecisionMetrics, requiredVRAM: number } {
    const quant = config.quantization as Quantization;
    const weightSize = model.vramGB?.[quant] ?? ModelMatrix.getWeightVRAM(config.modelId, quant);
    const bytesPerParam = config.kvCacheMode === "q4" ? 0.5 : 2.0;

    const cacheSize = ModelCalculator.calculateReasoningBufferGB(model, config.context, bytesPerParam);
    const overhead = hardware.unified ? UNIFIED_OVERHEAD_GB : DISCRETE_OVERHEAD_GB;
    const totalNeeded = weightSize + cacheSize + overhead;

    // The real, unconditional answer to "does this fit in VRAM alone?" —
    // never overridden by allowOffload. Everything downstream (TPS, tier)
    // reasons from this, not from a flag that used to force it to true.
    const fitsInVRAM = totalNeeded <= hardware.free;
    const offloadViable = allowOffload && !fitsInVRAM && totalNeeded <= hardware.free * MAX_OFFLOAD_OVERCOMMIT_RATIO;
    const fits = fitsInVRAM || offloadViable;

    const bitsPerWeight = QUANT_BITS[quant] || 4.5;
    const activeParams = model.activeParams || model.paramsB || 7; // Fallback
    const tps = ModelCalculator.predictTPS(hardware.bandwidth, activeParams, bitsPerWeight, fitsInVRAM);

    let tier: DecisionMetrics['tier'] = "Optimal";
    if (offloadViable) tier = "Degraded (Slow Reasoning)"; // offloaded execution is never "Optimal"
    if (tps < 5) tier = "Degraded (Slow Reasoning)";
    if (!fits) tier = "Non-Viable (Decoupled)";

    return {
        isViable: fits && tier !== "Non-Viable (Decoupled)",
        requiredVRAM: totalNeeded,
        metrics: {
            vramTotalGB: 0, // Not passed here, irrelevant for this check
            vramFreeGB: hardware.free,
            predictedVramGB: totalNeeded,
            predictedVramPct: (totalNeeded / hardware.free) * 100, // can be > 100
            estimatedTPS: fits ? Math.round(tps) : 0,
            tier
        }
    };
}

function downgradeResult(config: RuntimeConfig, reason: string, metrics: DecisionMetrics): AuthorityDecision {
    return {
        status: "DOWNGRADED",
        enforcedConfig: config,
        reason,
        metrics
    };
}

function getEmptyMetrics(hw: any): DecisionMetrics {
    return {
        vramTotalGB: hw.total,
        vramFreeGB: hw.free,
        predictedVramGB: 0,
        predictedVramPct: 0,
        estimatedTPS: 0,
        tier: "Non-Viable"
    };
}

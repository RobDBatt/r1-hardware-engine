import { AuthorityDecision, AuthorityMode, RuntimeConfig, DecisionMetrics } from '../types/authority';
import { HardwareStats } from './hardwareScanner';
import { ModelMatrix, Quantization, QUANT_BITS, ModelCalculator, FULL_MATRIX } from './modelMatrix';
import { AffiliateMapper } from './affiliateMapper';
import { LicenseService } from './licenseService';

export interface AuthorityInput {
    modelId: string;
    targetContext: number;
    quantPreference?: string;
}

// --- Constants for Free (Advisory) Hard Wall ---
const HARD_DENY_PCT_ADVISORY = 110;
const SAFE_TARGET_PCT_ADVISORY = 98; // raised from 95: 95 was falsely denying models that genuinely fit
const HARD_DENY_ABS_GB_MARGIN = 0.5;

export function evaluateAuthorityDecision(
    input: AuthorityInput,
    hardware: { free: number, total: number, bandwidth: number },
    mode: AuthorityMode
): AuthorityDecision {
    const modelSpec = FULL_MATRIX[input.modelId];
    if (!modelSpec) {
        return {
            status: "DENY",
            reason: `Unknown model ID: ${input.modelId}`,
            metrics: getEmptyMetrics(hardware)
        };
    }

    const isPro = mode === "ENFORCED";

    // 1. Initial Config
    let config: RuntimeConfig = {
        modelId: input.modelId,
        quantization: input.quantPreference || Quantization.Q4_K_M,
        context: input.targetContext,
        kvCacheMode: "fp16",
        cpuOffload: "none"
    };

    // 2. Initial Viability Check
    let check = checkViability(config, modelSpec, hardware, isPro);
    if (check.isViable) {
        return {
            status: "ALLOW",
            enforcedConfig: config,
            metrics: check.metrics
        };
    }

    // 3. Stabilization Strategies (Salvage Paths)
    // We apply strategies in order of preference.
    const strategies = [];

    // [Premium Only] Strategy A: Compress KV Cache
    if (isPro) {
        strategies.push(() => {
            config.kvCacheMode = "q4";
            return checkViability(config, modelSpec, hardware, isPro);
        });
    }

    // Strategy B: Reduce Context (Allowed for All)
    const safeContexts = [32768, 16384, 8192, 4096, 2048];
    safeContexts.forEach(ctx => {
        if (ctx < config.context) {
            strategies.push(() => {
                config.context = ctx;
                // revert KV mode to fp16 if we are iterating down (unless pro already set it, but simpler to reset)
                // Actually, if pro, we keep q4. If free, fp16.
                // But let's simplify: reset to base preference of the user/default + strategies applied so far?
                // For simplicity: context reduction is orthogonal.
                return checkViability(config, modelSpec, hardware, isPro);
            });
        }
    });

    // Strategy C: CPU Offload (Last Resort)
    strategies.push(() => {
        config.cpuOffload = "partial";
        // Free mode 'hard wall' check happens after this strategy application
        return checkViability(config, modelSpec, hardware, isPro, true);
    });

    // Execute Strategies
    for (const strategy of strategies) {
        check = strategy();
        if (check.isViable) {
            // Found a path!

            // SPECIAL CHECK FOR ADVISORY SALVAGE SAFETY
            if (!isPro) {
                // In Advisory, we only "approve" (DOWNGRADE) if it is ACTUALLY safe.
                // If it "fits" via offload but is still effectively failing (e.g. huge VRAM spill),
                // checkViability might say 'isViable' (because allows offload), 
                // but we need to check the SAFETY CEILING.

                // However, checkViability sets isViable=true if it fits. 
                // If offload enabled, totalNeeded might be > free.

                // Let's rely on the predicted pct check below instead of strict isViable here?
                // Actually, if we found a viable config, let's return it.
                // The 'hard wall' applies if we FAIL to find a viable config OR if the viable config is still risky?

                // Implementation: If we found a viable config in Advisory, checks:
                if (check.metrics.predictedVramPct <= SAFE_TARGET_PCT_ADVISORY) {
                    return downgradeResult(config, `Stabilized for free safety (Pred: ${check.metrics.predictedVramPct.toFixed(0)}%)`, check.metrics);
                }
                // If > SAFE_TARGET, we continue searching? Or accept it as 'degraded'?
                // We continue searching for a *safer* one.
                continue;
            } else {
                // Pro accepts any viable config (even if risky/slow, because Pro has tools)
                return downgradeResult(config, "Optimized configuration applied", check.metrics);
            }
        }
    }

    // 4. Final Verdict Analysis

    // If we are here, we exhausted strategies and found NOTHING that fully satisfies 'isViable' (or safety target in Free).
    // The 'config' and 'check' now hold the LAST attempted configuration (likely cpu offload or min context).

    // If Advisory Mode: Check usage against HARD WALL
    if (!isPro) {
        const vramPct = check.metrics.predictedVramPct;
        const vramDiff = check.metrics.predictedVramGB - hardware.free;

        if (vramPct >= HARD_DENY_PCT_ADVISORY || vramDiff > HARD_DENY_ABS_GB_MARGIN) {
            return {
                status: "DENY",
                reason: `Denied: Predicted crash (${vramPct.toFixed(0)}% VRAM). No safe configuration found.`,
                metrics: check.metrics,
                remediation: AffiliateMapper.getRecommendation(hardware.free, check.requiredVRAM) ? [AffiliateMapper.getRecommendation(hardware.free, check.requiredVRAM)] : []
            };
        }

        // If below Hard Wall but above Safe Target (e.g. 105%), we allow as DOWNGRADED warning
        return {
            status: "DOWNGRADED",
            enforcedConfig: config,
            reason: `Warning: High VRAM usage (${vramPct.toFixed(0)}%). Instability possible.`,
            metrics: check.metrics,
            remediation: AffiliateMapper.getRecommendation(hardware.free, check.requiredVRAM) ? [AffiliateMapper.getRecommendation(hardware.free, check.requiredVRAM)] : []
        };
    }

    // If Enforced Mode: Strict Deny if not viable
    // (We already returned overrides above if they were viable)
    return {
        status: "DENY",
        reason: "Hardware insufficient for requested model tier.",
        metrics: check.metrics,
        remediation: AffiliateMapper.getRecommendation(hardware.free, check.requiredVRAM) ? [AffiliateMapper.getRecommendation(hardware.free, check.requiredVRAM)] : []
    };
}

function checkViability(
    config: RuntimeConfig,
    model: any,
    hardware: { free: number, bandwidth: number },
    isPro: boolean,
    allowOffload = false
): { isViable: boolean, metrics: DecisionMetrics, requiredVRAM: number } {
    const quant = config.quantization as Quantization;
    const weightSize = ModelMatrix.getWeightVRAM(config.modelId, quant);
    const bytesPerParam = config.kvCacheMode === "q4" ? 0.5 : 2.0;

    // If user is NOT pro, they can't actually use q4 kv cache physically (hypothetically), 
    // but the conflict is handled in downgrade loop (we only set q4 if isPro).

    const cacheSize = ModelCalculator.calculateReasoningBufferGB(model, config.context, bytesPerParam);
    const overhead = 0.8;
    const totalNeeded = weightSize + cacheSize + overhead;

    const fits = totalNeeded <= hardware.free || allowOffload;

    const bitsPerWeight = QUANT_BITS[quant] || 4.5;
    const activeParams = model.activeParams || model.paramsB || 7; // Fallback
    const tps = ModelCalculator.predictTPS(hardware.bandwidth, activeParams, bitsPerWeight, fits);

    let tier: DecisionMetrics['tier'] = "Optimal";
    if (tps < 5) tier = "Degraded (Slow Reasoning)";
    if (!fits && !allowOffload) tier = "Non-Viable (Decoupled)";
    if (tps < 1 && allowOffload) tier = "Degraded (Slow Reasoning)"; // or Non-Viable

    return {
        isViable: fits && tier !== "Non-Viable (Decoupled)",
        requiredVRAM: totalNeeded,
        metrics: {
            vramTotalGB: 0, // Not passed here, irrelevant for this check
            vramFreeGB: hardware.free,
            predictedVramGB: totalNeeded,
            predictedVramPct: (totalNeeded / hardware.free) * 100, // can be > 100
            estimatedTPS: Math.round(tps),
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

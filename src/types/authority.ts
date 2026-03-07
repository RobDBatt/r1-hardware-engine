
import { UpgradeRecommendation } from '../utils/affiliateMapper';

export type AuthorityMode = "ADVISORY" | "ENFORCED";

export type AuthorityStatus = "ALLOW" | "DOWNGRADED" | "DENY";

export interface DecisionMetrics {
    vramTotalGB: number;
    vramFreeGB: number;
    predictedVramGB: number;
    predictedVramPct: number;
    estimatedTPS: number;
    tier: "Optimal" | "Degraded" | "Non-Viable" | "Degraded (Slow Reasoning)" | "Non-Viable (Decoupled)";
}

export interface RuntimeConfig {
    modelId: string;
    quantization: string; // e.g., "Q4_K_M"
    context: number;
    kvCacheMode: "fp16" | "q4";
    cpuOffload: "none" | "partial" | "full";
}

export type PremiumPreview = {
    enforcedConfig: RuntimeConfig;
    metrics: DecisionMetrics;
    reason?: string;
};

export type AuthorityDecision =
    | {
        status: "ALLOW";
        enforcedConfig: RuntimeConfig;
        metrics: DecisionMetrics;
        premiumResolves?: boolean;
    }
    | {
        status: "DOWNGRADED";
        enforcedConfig: RuntimeConfig;
        reason: string;
        metrics: DecisionMetrics;
        remediation?: UpgradeRecommendation[];
        premiumResolves?: boolean;
    }
    | {
        status: "DENY";
        reason: string;
        metrics: DecisionMetrics;
        remediation?: UpgradeRecommendation[];
        premiumResolves?: boolean;
        premiumPreview?: PremiumPreview;
    };

// Authority Intervention Event Type
export interface AuthorityInterventionEvent {
    timestamp: number;
    severity: "info" | "warning" | "critical";
    originalRequest: {
        modelId: string;
        targetContext: number;
        quantPreference?: string;
    };
    // Embedded decision for full context
    decision: AuthorityDecision;
    authorityMode: AuthorityMode;

    // Legacy/Convenience accessors (optional or derived)
    enforcedConfig?: RuntimeConfig;
    reason?: string;
    predictedFailure?: string;
}


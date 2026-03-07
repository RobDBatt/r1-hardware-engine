import { AuthorityDecision, AuthorityInterventionEvent } from '../types/authority';
import { HardwareScanner } from './hardwareScanner';
import { LicenseService } from './licenseService';
import { evaluateAuthorityDecision } from './authorityEngine';

import { LocalTelemetry } from './telemetry';
import { TelemetryGuard } from './telemetryGuard';

export interface AuthorityRequest {
    modelId: string;
    targetContext: number;
    quantPreference?: string;
    preferGpuOnly?: boolean;
    source: "ui" | "mcp" | "first-run";
}

export async function requestExecutionAuthority(input: AuthorityRequest): Promise<AuthorityDecision> {
    const hardware = await HardwareScanner.getVRAM();
    const mode = await LicenseService.getAuthorityMode();

    const decision = evaluateAuthorityDecision(
        {
            modelId: input.modelId,
            targetContext: input.targetContext,
            quantPreference: input.quantPreference
        },
        hardware,
        mode
    );

    // Shadow Evaluation for Advisory Denies
    if (mode === "ADVISORY" && decision.status === "DENY") {
        const shadowEnforced = evaluateAuthorityDecision(
            {
                modelId: input.modelId,
                targetContext: input.targetContext,
                quantPreference: input.quantPreference
            },
            hardware,
            "ENFORCED" // Shadow mode
        );

        if (shadowEnforced.status !== "DENY") {
            decision.premiumResolves = true;
            decision.premiumPreview = {
                enforcedConfig: shadowEnforced.enforcedConfig,
                metrics: shadowEnforced.metrics,
                reason: 'reason' in shadowEnforced ? shadowEnforced.reason : undefined
            };
            // Telemetry: Count meaningful crossing points
            const tKey = TelemetryGuard.generateKey({ modelId: input.modelId, context: input.targetContext, quant: input.quantPreference || 'Q4_K_M' }, { freeRGB: hardware.free, totalRGB: hardware.total });
            if (TelemetryGuard.shouldCount(tKey)) {
                LocalTelemetry.incrementPremiumCrossingPoint();
            }
        } else {
            decision.premiumResolves = false;
        }
    }

    return decision;
}

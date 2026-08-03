import { AuthorityDecision } from '../types/authority';
import { HardwareScanner } from './hardwareScanner';
import { evaluateAuthorityDecision } from './authorityEngine';

export interface AuthorityRequest {
    modelId: string;
    targetContext: number;
    quantPreference?: string;
    preferGpuOnly?: boolean;
    source: "ui" | "mcp" | "first-run";
}

export async function requestExecutionAuthority(input: AuthorityRequest): Promise<AuthorityDecision> {
    const hardware = await HardwareScanner.getVRAM();

    return evaluateAuthorityDecision(
        {
            modelId: input.modelId,
            targetContext: input.targetContext,
            quantPreference: input.quantPreference
        },
        hardware
    );
}

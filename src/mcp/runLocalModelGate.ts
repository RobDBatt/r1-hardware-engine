import { HardwareScanner } from '../utils/hardwareScanner';
import { evaluateAuthorityDecision } from '../utils/authorityEngine';
import { launchModel, LaunchResult } from '../utils/modelLauncher';
import { AuthorityDecision } from '../types/authority';

export interface RunLocalModelArgs {
    modelId: string;
    targetContext: number;
    quantPreference?: string;
}

export interface RunLocalModelResult extends LaunchResult {
    decision: AuthorityDecision;
}

/**
 * The actual hard gate behind the `run_local_model` MCP tool, pulled out of
 * the transport layer so it can be exercised directly in tests. The
 * contract this function exists to guarantee: if `decision.status` is
 * "DENY", `launchModel` is never called — there is no code path here that
 * reaches the launcher after a DENY.
 */
export async function runLocalModelGate(
    args: RunLocalModelArgs,
    hardware?: { total: number; free: number; bandwidth: number; gpuModel: string; unified?: boolean }
): Promise<RunLocalModelResult> {
    const hw = hardware || await HardwareScanner.getVRAM();

    const decision = evaluateAuthorityDecision(
        {
            modelId: args.modelId,
            targetContext: args.targetContext,
            quantPreference: args.quantPreference
        },
        hw
    );

    if (decision.status === "DENY") {
        return {
            decision,
            launched: false,
            backend: 'none',
            message: "Refused to launch: hardware authority decision was DENY. No process was started."
        };
    }

    const result = await launchModel(decision.enforcedConfig);
    return { decision, ...result };
}

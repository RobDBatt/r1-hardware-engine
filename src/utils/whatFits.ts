import { AuthorityStatus } from '../types/authority';
import { evaluateAuthorityDecision } from './authorityEngine';
import { FULL_MATRIX } from './modelMatrix';
import { OffloadPlan, MIN_USEFUL_TPS, planOffload } from './offloadPlanner';

export interface RunnableModel {
    id: string;
    name: string;
    family: string;
    paramsB: number;
    status: AuthorityStatus;
    /** Context actually enforced: lower than requested when DOWNGRADED. */
    context: number;
    kvCacheMode: 'fp16' | 'q4';
    cpuOffload: 'none' | 'partial' | 'full';
    predictedVramGB: number;
    estimatedTPS: number;
    /**
     * Set when the model only runs by spilling into system RAM. The launch gate
     * would refuse (or only partly allow) these, so the plan is advice for running
     * it with other tools, and estimatedTPS is the plan's, not the gate's.
     */
    offloadPlan?: OffloadPlan;
}

/** Free system RAM and its speed; omit on unified-memory machines and when no GPU was found. */
export interface SystemMemory {
    ramFreeGB: number;
    ramBandwidthGBs: number;
}

export type Group = 'fits' | 'changes' | 'offload' | 'no';

export function groupOf(m: RunnableModel): Group {
    if (m.offloadPlan?.feasible) return 'offload';
    if (m.status === 'ALLOW') return 'fits';
    if (m.status === 'DOWNGRADED') return 'changes';
    return 'no';
}

const GROUP_ORDER: Record<Group, number> = { fits: 0, changes: 1, offload: 2, no: 3 };

/**
 * Every model in the matrix, judged by the same engine that gates real launches,
 * at the requested context. Models that fit come first, largest first, so the
 * top of the list is "the most capable thing this machine can run".
 *
 * Only Q4_K_M is evaluated: it is what the Ollama tags in ollamaModelMap resolve
 * to, so a verdict here is a verdict for what would actually be launched.
 */
export function listRunnableModels(
    hardware: { free: number; total: number; bandwidth: number; unified?: boolean },
    targetContext: number,
    system?: SystemMemory
): RunnableModel[] {
    const out: RunnableModel[] = [];

    for (const [id, spec] of Object.entries(FULL_MATRIX)) {
        const d = evaluateAuthorityDecision({ modelId: id, targetContext }, hardware);
        const cfg = d.status === 'DENY' ? undefined : d.enforcedConfig;
        const needsOffload = d.status === 'DENY' || (cfg !== undefined && cfg.cpuOffload !== 'none');
        let offloadPlan: OffloadPlan | undefined;
        if (system && needsOffload) {
            const plan = planOffload(
                id,
                {
                    vramFreeGB: hardware.free,
                    gpuBandwidthGBs: hardware.bandwidth,
                    ramFreeGB: system.ramFreeGB,
                    ramBandwidthGBs: system.ramBandwidthGBs,
                },
                { context: targetContext }
            );
            if (plan?.feasible && plan.estimatedTPS >= MIN_USEFUL_TPS) offloadPlan = plan;
        }

        out.push({
            id,
            name: spec.name,
            family: spec.family,
            paramsB: spec.paramsB,
            status: d.status,
            context: cfg?.context ?? targetContext,
            kvCacheMode: cfg?.kvCacheMode ?? 'fp16',
            cpuOffload: cfg?.cpuOffload ?? 'none',
            predictedVramGB: d.metrics.predictedVramGB,
            estimatedTPS: offloadPlan ? Math.round(offloadPlan.estimatedTPS) : d.metrics.estimatedTPS,
            offloadPlan,
        });
    }

    return out.sort((a, b) => {
        const g = GROUP_ORDER[groupOf(a)] - GROUP_ORDER[groupOf(b)];
        if (g) return g;
        // Offloaded models are ranked by how fast they would run; the rest by size.
        return groupOf(a) === 'offload' ? b.estimatedTPS - a.estimatedTPS : b.paramsB - a.paramsB;
    });
}

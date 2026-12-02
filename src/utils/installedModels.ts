import { AuthorityStatus } from '../types/authority';
import { evaluateAuthorityDecision } from './authorityEngine';
import { ModelSpec, Quantization } from './modelMatrix';
import { getModelIdForTag } from './ollamaModelMap';
import { OllamaInstalled } from './ollamaClient';

const GB = 1024 ** 3;

export interface InstalledVerdict {
    tag: string;
    sizeGB: number;
    status: AuthorityStatus;
    context: number;
    kvCacheMode: 'fp16' | 'q4';
    predictedVramGB: number;
    estimatedTPS: number;
    /** 'library' = judged from the verified library entry; 'metadata' = derived from the model's own file. */
    source: 'library' | 'metadata';
    /** Why this model could not be judged, when it could not. */
    unjudged?: string;
}

function num(v: unknown): number | undefined {
    return typeof v === 'number' && isFinite(v) && v > 0 ? v : undefined;
}

/**
 * Builds a ModelSpec from the metadata Ollama reports for a model it has
 * installed (GGUF fields: block_count, head_count_kv, embedding_length, ...).
 * Returns undefined when the fields the KV-cache formula needs are missing,
 * rather than guessing them.
 *
 * Limits: the weight size is the real file size. Interleaved local attention
 * and MoE active-parameter counts are not in these fields, so those models are
 * treated as fully global / fully active — the footprint can come out high and
 * the speed low, never the other way round.
 */
export function specFromModelInfo(
    info: Record<string, unknown>,
    installed: OllamaInstalled
): ModelSpec | undefined {
    const arch = typeof info['general.architecture'] === 'string' ? info['general.architecture'] as string : undefined;
    if (!arch) return undefined;

    const layers = num(info[`${arch}.block_count`]);
    const heads = num(info[`${arch}.attention.head_count`]);
    const embedding = num(info[`${arch}.embedding_length`]);
    if (!layers || !heads || !embedding) return undefined;

    const kvHeads = num(info[`${arch}.attention.head_count_kv`]) ?? heads;
    const keyLen = num(info[`${arch}.attention.key_length`]) ?? embedding / heads;
    const valLen = num(info[`${arch}.attention.value_length`]) ?? keyLen;

    const sizeGB = installed.sizeBytes / GB;
    const paramCount = num(info['general.parameter_count']);
    const paramsB = paramCount ? paramCount / 1e9 : parseParamSize(installed.parameterSize) ?? sizeGB * 2;

    return {
        name: installed.name,
        family: installed.family ?? arch,
        paramsB,
        layers,
        hiddenSize: embedding,
        latentDim: kvHeads * (keyLen + valLen),
        vramGB: { Q4_K_M: sizeGB, Q8_0: sizeGB, IQ4_XS: sizeGB },
    };
}

function parseParamSize(s?: string): number | undefined {
    const m = s?.match(/([\d.]+)\s*([BMK])/i);
    if (!m) return undefined;
    const n = parseFloat(m[1]);
    return m[2].toUpperCase() === 'B' ? n : m[2].toUpperCase() === 'M' ? n / 1000 : n / 1e6;
}

export function judgeInstalled(
    installed: OllamaInstalled,
    modelInfo: Record<string, unknown> | undefined,
    hardware: { free: number; total: number; bandwidth: number; unified?: boolean },
    targetContext: number
): InstalledVerdict {
    const sizeGB = installed.sizeBytes / GB;
    const base = { tag: installed.name, sizeGB };
    const libraryId = getModelIdForTag(installed.name);

    let spec: ModelSpec | undefined;
    let source: InstalledVerdict['source'] = 'library';
    if (!libraryId) {
        source = 'metadata';
        spec = modelInfo ? specFromModelInfo(modelInfo, installed) : undefined;
        if (!spec) {
            return {
                ...base, status: 'DENY', context: targetContext, kvCacheMode: 'fp16',
                predictedVramGB: 0, estimatedTPS: 0, source,
                unjudged: 'Ollama did not report the architecture fields needed to estimate its memory use.',
            };
        }
    }

    const d = evaluateAuthorityDecision(
        { modelId: libraryId ?? installed.name, targetContext, quantPreference: Quantization.Q4_K_M, spec },
        hardware
    );
    const cfg = d.status === 'DENY' ? undefined : d.enforcedConfig;
    return {
        ...base,
        status: d.status,
        context: cfg?.context ?? targetContext,
        kvCacheMode: cfg?.kvCacheMode ?? 'fp16',
        predictedVramGB: d.metrics.predictedVramGB,
        estimatedTPS: d.metrics.estimatedTPS,
        source,
    };
}

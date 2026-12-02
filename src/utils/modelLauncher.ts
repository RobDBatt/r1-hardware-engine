import { RuntimeConfig } from '../types/authority';
import { OllamaClient } from './ollamaClient';
import { getOllamaTag } from './ollamaModelMap';

export interface LaunchResult {
    launched: boolean;
    backend: 'ollama' | 'none';
    message: string;
    /** Set when the model launched but part of the enforced config could not be applied. */
    warning?: string;
}

/**
 * Actually launches a model — this is the real execution path, not a log
 * line. Callers are expected to have already checked the authority decision
 * and to pass in the ENFORCED config (post-downgrade), never the raw request.
 *
 * This does not attempt to be a universal launcher. It supports one backend
 * (Ollama) because it's the most standardized local runtime with a stable
 * HTTP API. If Ollama isn't installed/running, or the model has no known
 * Ollama tag, this returns launched:false with a clear reason instead of
 * pretending to have done something.
 */
export async function launchModel(config: RuntimeConfig): Promise<LaunchResult> {
    const tag = getOllamaTag(config.modelId);
    if (!tag) {
        return {
            launched: false,
            backend: 'none',
            message: `No known Ollama tag for "${config.modelId}" — this integration can't launch it automatically. Run it manually with your own backend using this enforced config: context=${config.context}, kvCache=${config.kvCacheMode}, cpuOffload=${config.cpuOffload}.`
        };
    }

    const available = await OllamaClient.isAvailable();
    if (!available) {
        return {
            launched: false,
            backend: 'none',
            message: `Ollama isn't reachable at 127.0.0.1:11434 — install/start Ollama, or run manually. Enforced config: model=${tag}, context=${config.context}, kvCache=${config.kvCacheMode}, cpuOffload=${config.cpuOffload}.`
        };
    }

    const result = await OllamaClient.generate(
        tag,
        'Respond with a single word confirming you are running.',
        config.context
    );

    if (!result.ok) {
        return {
            launched: false,
            backend: 'ollama',
            message: `Ollama refused or failed to run ${tag}: ${result.error}`
        };
    }

    // Ollama sets the KV cache type for the whole server (OLLAMA_KV_CACHE_TYPE,
    // which needs OLLAMA_FLASH_ATTENTION=1), not per request, so a "q4" KV cache
    // in the enforced config is not something this launch can apply. The launch
    // goes ahead, but the caller is told, rather than being shown a setting that
    // was never in effect.
    const warning = config.kvCacheMode === 'q4'
        ? 'The adjusted config assumed a 4-bit KV cache. Ollama only applies that if the server was started with OLLAMA_KV_CACHE_TYPE=q4_0 and OLLAMA_FLASH_ATTENTION=1; otherwise this run uses more memory than predicted.'
        : undefined;
    return {
        launched: true,
        backend: 'ollama',
        message: `Launched ${tag} via Ollama (context=${config.context}). Response: ${(result.response || '').trim().slice(0, 200)}`,
        ...(warning ? { warning } : {})
    };
}

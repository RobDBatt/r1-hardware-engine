// Maps R1 Hardware Engine's internal model IDs to the tag Ollama's library
// uses for the same model. This is what makes real execution possible: the
// authority engine's decision is keyed on the internal ID, but launching a
// model requires the tag the local Ollama daemon actually recognizes.
//
// Best-effort mapping — Ollama's library naming can shift over time, and not
// every model in the matrix has a published Ollama equivalent yet. Entries
// left unmapped simply aren't launchable via this integration; the hardware
// fit decision is still returned, the user just has to run it manually with
// whatever backend they use.
//
// Coverage last verified against ollama.com/library on 2026-08-03: 20 of the
// 22 matrix models are launchable. Re-check when adding models — a tag that
// does not exist fails at pull time, after the user has already been told the
// configuration is safe to run.
export const OLLAMA_MODEL_MAP: Record<string, string> = {
    'DeepSeek-R1-Distill-Qwen-1.5B': 'deepseek-r1:1.5b',
    'DeepSeek-R1-Distill-Qwen-7B': 'deepseek-r1:7b',
    'DeepSeek-R1-Distill-Qwen-14B': 'deepseek-r1:14b',
    'DeepSeek-R1-Distill-Qwen-32B': 'deepseek-r1:32b',
    'DeepSeek-R1-Distill-Llama-70B': 'deepseek-r1:70b',
    'DeepSeek-R1-Full': 'deepseek-r1:671b',
    'Llama-3.2-3B': 'llama3.2:3b',
    'Llama-3.3-70B': 'llama3.3:70b',
    'Mistral-7B-v0.3': 'mistral:7b',
    'Mistral-Small-24B': 'mistral-small:24b',
    'Phi-4-14B': 'phi4:14b',
    'Phi-4-Mini-3.8B': 'phi4-mini:3.8b',
    'Gemma-3-4B': 'gemma3:4b',
    'Gemma-3-12B': 'gemma3:12b',
    'Gemma-3-27B': 'gemma3:27b',

    // Verified against ollama.com/library on 2026-08-03. Llama 4 ships as an
    // expert-count tag rather than an active-parameter one: 16x17b is Scout,
    // 128x17b is Maverick.
    'Llama-4-Scout-17B': 'llama4:16x17b',
    'Llama-4-Maverick-17B': 'llama4:128x17b',
    'Qwen3-14B': 'qwen3:14b',
    'Qwen3-32B': 'qwen3:32b',
    'Qwen3-235B-MoE': 'qwen3:235b',

    // Deliberately unmapped — these two matrix entries describe sizes Qwen
    // never published. Qwen3 ships 0.6b/1.7b/4b/8b/14b/30b/32b/235b: there is
    // no 7b (the small tier is 8b) and no 72b (that is qwen2.5:72b, a
    // different family). Mapping them to a near-neighbour would launch a model
    // whose real footprint does not match the verdict the engine just gave, so
    // they stay unlaunchable until the matrix entries themselves are corrected.
    // Qwen3-7B, Qwen3-72B
};

export function getOllamaTag(modelId: string): string | undefined {
    return OLLAMA_MODEL_MAP[modelId];
}

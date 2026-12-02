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
// Coverage last verified against ollama.com/library on 2026-12-02: every model
// in the matrix is launchable. Re-check when adding models — a tag that does
// not exist fails at pull time, after the user has already been told the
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
    'Qwen3-8B': 'qwen3:8b',
    'Qwen3-14B': 'qwen3:14b',
    'Qwen3-32B': 'qwen3:32b',
    'Qwen3-235B-MoE': 'qwen3:235b',

    // Verified against ollama.com/library on 2026-12-02. `qwen3.5:35b` is the
    // A3B MoE and `qwen3.5:122b` the A10B; both are the q4_K_M build.
    'GPT-OSS-20B': 'gpt-oss:20b',
    'GPT-OSS-120B': 'gpt-oss:120b',
    'Qwen3.5-2B': 'qwen3.5:2b',
    'Qwen3.5-4B': 'qwen3.5:4b',
    'Qwen3.5-9B': 'qwen3.5:9b',
    'Qwen3.5-27B': 'qwen3.5:27b',
    'Qwen3.5-35B-A3B': 'qwen3.5:35b',
    'Qwen3.5-122B-A10B': 'qwen3.5:122b',

    // Verified against ollama.com/library on 2026-12-02. gemma4 e2b/e4b are the
    // effective-parameter edge models; 26b is the A4B MoE.
    'Llama-3.1-8B': 'llama3.1:8b',
    'Llama-3.1-70B': 'llama3.1:70b',
    'Gemma-4-E2B': 'gemma4:e2b',
    'Gemma-4-E4B': 'gemma4:e4b',
    'Gemma-4-12B': 'gemma4:12b',
    'Gemma-4-26B-A4B': 'gemma4:26b',
    'Gemma-4-31B': 'gemma4:31b',
    'Qwen3.6-27B': 'qwen3.6:27b',
    'Qwen3.6-35B-A3B': 'qwen3.6:35b-a3b',
    'Qwen3.8-27B': 'qwen3.8:27b',
    'Qwen3-Coder-30B-A3B': 'qwen3-coder:30b',
    'Qwen3-Coder-480B-A35B': 'qwen3-coder:480b',
};

export function getOllamaTag(modelId: string): string | undefined {
    return OLLAMA_MODEL_MAP[modelId];
}

/** Reverse lookup: which library model an installed Ollama tag corresponds to. */
export function getModelIdForTag(tag: string): string | undefined {
    return Object.entries(OLLAMA_MODEL_MAP).find(([, t]) => t === tag)?.[0];
}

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
    // Not currently known to have a published Ollama tag:
    // Llama-4-Scout-17B, Llama-4-Maverick-17B, Qwen3-* (verify before relying
    // on these — pull availability changes; check `ollama pull` yourself).
};

export function getOllamaTag(modelId: string): string | undefined {
    return OLLAMA_MODEL_MAP[modelId];
}

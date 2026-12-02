// ============================================================
// R1 Hardware Engine — Model Matrix v1.1
// Free tier: DeepSeek-R1 family only
// Pro tier: Full library (Llama 4, Qwen3, Mistral, Phi-4, Gemma 3)
// ============================================================

export interface ModelSpec {
  name: string;
  family: string;
  paramsB: number;
  layers: number;
  hiddenSize: number;
  latentDim: number;
  /** Total params live in paramsB. MoE models also declare the subset that is
   *  active per token — used for throughput only, never for footprint. */
  activeParamsB?: number;
  vramGB: {
    Q4_K_M: number;
    Q8_0: number;
    IQ4_XS: number;
  };
  /**
   * Interleaved local attention. Most layers attend only to a fixed window, so
   * their KV cache stops growing once context passes it; only every Nth layer
   * holds the full context. Absent means every layer is global.
   *   Gemma 3  — window 1024, every 6th layer global
   *   Llama 4  — chunked attention 8192, every 4th layer global (NoPE)
   */
  localAttention?: { window: number; globalEvery: number };
  /** K+V width of the local (windowed) layers when it differs from the global
   *  layers' `latentDim`. Gemma 4 uses narrower heads on its global layers than
   *  its local ones, so one width for both would be wrong either way. */
  localLatentDim?: number;
  proOnly?: boolean;
}

// ------------------------------------------------------------------
// FREE TIER — DeepSeek R1 Family
// ------------------------------------------------------------------
export const R1_MATRIX: Record<string, ModelSpec> = {
  'DeepSeek-R1-Distill-Qwen-1.5B': {
    name: 'R1-1.5B (Distilled)',
    family: 'DeepSeek R1',
    paramsB: 1.5,
    layers: 28,
    hiddenSize: 1536,
    latentDim: 512,
    vramGB: { Q4_K_M: 1.1, Q8_0: 1.8, IQ4_XS: 1.0 },
  },
  'DeepSeek-R1-Distill-Qwen-7B': {
    name: 'R1-7B (Distilled)',
    family: 'DeepSeek R1',
    paramsB: 7,
    layers: 28,
    hiddenSize: 3584,
    latentDim: 1024,
    vramGB: { Q4_K_M: 4.7, Q8_0: 7.5, IQ4_XS: 4.3 },
  },
  'DeepSeek-R1-Distill-Qwen-14B': {
    name: 'R1-14B (Distilled)',
    family: 'DeepSeek R1',
    paramsB: 14,
    layers: 48,
    hiddenSize: 5120,
    latentDim: 2048,
    vramGB: { Q4_K_M: 9.1, Q8_0: 15.2, IQ4_XS: 8.2 },
  },
  'DeepSeek-R1-Distill-Qwen-32B': {
    name: 'R1-32B (Distilled)',
    family: 'DeepSeek R1',
    paramsB: 32,
    layers: 64,
    hiddenSize: 5120,
    latentDim: 2048,
    vramGB: { Q4_K_M: 20.2, Q8_0: 34.5, IQ4_XS: 18.1 },
  },
  'DeepSeek-R1-Distill-Llama-70B': {
    name: 'R1-70B (Distilled)',
    family: 'DeepSeek R1',
    paramsB: 70,
    layers: 80,
    hiddenSize: 8192,
    latentDim: 2048,
    vramGB: { Q4_K_M: 43.1, Q8_0: 74.9, IQ4_XS: 39.5 },
  },
  'DeepSeek-R1-Full': {
    name: 'R1-671B (MoE)',
    family: 'DeepSeek R1',
    paramsB: 671,
    activeParamsB: 37,
    layers: 61,
    hiddenSize: 7168,
    latentDim: 576,
    vramGB: { Q4_K_M: 404.0, Q8_0: 710.0, IQ4_XS: 365.0 },
  },
};

// ------------------------------------------------------------------
// PRO TIER — Extended Model Library
// ------------------------------------------------------------------
export const PRO_MATRIX: Record<string, ModelSpec> = {
  // Meta Llama 4
  // Llama 4 is MoE: every expert is resident in VRAM, only the compute is
  // sparse. Sizing these from the 17B in their name — the ACTIVE parameter
  // count — understated Scout by 6x and Maverick by 22x. paramsB is total.
  // Footprints verified against ollama.com/library/llama4/tags, 2026-08-03.
  'Llama-4-Scout-17B': {
    name: 'Llama 4 Scout (109B MoE)',
    family: 'Meta Llama 4',
    paramsB: 109,
    activeParamsB: 17,
    layers: 48,
    hiddenSize: 5120,
    latentDim: 2048,
    vramGB: { Q4_K_M: 67.0, Q8_0: 117.0, IQ4_XS: 60.3 },
    localAttention: { window: 8192, globalEvery: 4 },
    proOnly: true,
  },
  'Llama-4-Maverick-17B': {
    name: 'Llama 4 Maverick (400B MoE)',
    family: 'Meta Llama 4',
    paramsB: 400,
    activeParamsB: 17,
    layers: 48,
    hiddenSize: 5120,
    latentDim: 2048,
    vramGB: { Q4_K_M: 245.0, Q8_0: 428.0, IQ4_XS: 220.5 },
    localAttention: { window: 8192, globalEvery: 4 },
    proOnly: true,
  },
  'Llama-3.3-70B': {
    name: 'Llama 3.3 (70B)',
    family: 'Meta Llama 3',
    paramsB: 70,
    layers: 80,
    hiddenSize: 8192,
    latentDim: 2048,
    vramGB: { Q4_K_M: 43.0, Q8_0: 74.5, IQ4_XS: 39.0 },
    proOnly: true,
  },
  'Llama-3.2-3B': {
    name: 'Llama 3.2 (3B)',
    family: 'Meta Llama 3',
    paramsB: 3,
    layers: 28,
    hiddenSize: 3072,
    latentDim: 2048,
    vramGB: { Q4_K_M: 2.0, Q8_0: 3.4, IQ4_XS: 1.8 },
    proOnly: true,
  },

  // Qwen 3 — published sizes are 0.6b/1.7b/4b/8b/14b/30b/32b/235b.
  // There is no 7B (the small tier is 8B) and no 72B (that is qwen2.5).
  'Qwen3-8B': {
    name: 'Qwen3 (8B)',
    family: 'Alibaba Qwen3',
    paramsB: 8,
    layers: 36,
    hiddenSize: 4096,
    latentDim: 2048,
    vramGB: { Q4_K_M: 5.2, Q8_0: 8.9, IQ4_XS: 4.7 },
    proOnly: true,
  },
  'Qwen3-14B': {
    name: 'Qwen3 (14B)',
    family: 'Alibaba Qwen3',
    paramsB: 14,
    layers: 40,
    hiddenSize: 5120,
    latentDim: 2048,
    vramGB: { Q4_K_M: 9.2, Q8_0: 15.4, IQ4_XS: 8.3 },
    proOnly: true,
  },
  'Qwen3-32B': {
    name: 'Qwen3 (32B)',
    family: 'Alibaba Qwen3',
    paramsB: 32,
    layers: 64,
    hiddenSize: 5120,
    latentDim: 2048,
    vramGB: { Q4_K_M: 20.5, Q8_0: 34.8, IQ4_XS: 18.4 },
    proOnly: true,
  },
  'Qwen3-235B-MoE': {
    name: 'Qwen3 (235B MoE)',
    family: 'Alibaba Qwen3',
    paramsB: 235,
    activeParamsB: 22,
    layers: 94,
    hiddenSize: 4096,
    latentDim: 1024,
    vramGB: { Q4_K_M: 142.0, Q8_0: 247.0, IQ4_XS: 128.0 },
    proOnly: true,
  },

  // Mistral
  'Mistral-7B-v0.3': {
    name: 'Mistral (7B)',
    family: 'Mistral AI',
    paramsB: 7,
    layers: 32,
    hiddenSize: 4096,
    latentDim: 2048,
    vramGB: { Q4_K_M: 4.6, Q8_0: 7.2, IQ4_XS: 4.2 },
    proOnly: true,
  },
  'Mistral-Small-24B': {
    name: 'Mistral Small (24B)',
    family: 'Mistral AI',
    paramsB: 24,
    layers: 40,
    hiddenSize: 5120,
    latentDim: 2048,
    vramGB: { Q4_K_M: 15.2, Q8_0: 25.8, IQ4_XS: 13.8 },
    proOnly: true,
  },

  // Microsoft Phi-4
  'Phi-4-14B': {
    name: 'Phi-4 (14B)',
    family: 'Microsoft Phi',
    paramsB: 14,
    layers: 40,
    hiddenSize: 5120,
    latentDim: 2560,
    vramGB: { Q4_K_M: 8.9, Q8_0: 14.8, IQ4_XS: 8.0 },
    proOnly: true,
  },
  'Phi-4-Mini-3.8B': {
    name: 'Phi-4 Mini (3.8B)',
    family: 'Microsoft Phi',
    paramsB: 3.8,
    layers: 32,
    hiddenSize: 3072,
    latentDim: 2048,
    vramGB: { Q4_K_M: 2.5, Q8_0: 4.1, IQ4_XS: 2.3 },
    proOnly: true,
  },

  // Google Gemma 3 — the 4B/12B/27B builds are multimodal. Their vramGB
  // figures come from the shipped Ollama packages, which bundle the SigLIP
  // vision tower (~400M params) alongside the text weights, so the projector
  // is already accounted for. Not modelled: each image also consumes 256
  // context tokens (mm_tokens_per_image), so image-heavy sessions grow the KV
  // cache faster than the context slider implies.
  'Gemma-3-4B': {
    name: 'Gemma 3 (4B)',
    family: 'Google Gemma',
    paramsB: 4,
    layers: 34,
    hiddenSize: 2560,
    latentDim: 2048,
    vramGB: { Q4_K_M: 3.3, Q8_0: 5.0, IQ4_XS: 3.0 },
    localAttention: { window: 1024, globalEvery: 6 },
    proOnly: true,
  },
  'Gemma-3-12B': {
    name: 'Gemma 3 (12B)',
    family: 'Google Gemma',
    paramsB: 12,
    layers: 48,
    hiddenSize: 3840,
    latentDim: 4096,
    vramGB: { Q4_K_M: 8.1, Q8_0: 13.2, IQ4_XS: 7.4 },
    localAttention: { window: 1024, globalEvery: 6 },
    proOnly: true,
  },
  'Gemma-3-27B': {
    name: 'Gemma 3 (27B)',
    family: 'Google Gemma',
    paramsB: 27,
    layers: 62,
    hiddenSize: 5376,
    latentDim: 4096,
    vramGB: { Q4_K_M: 17.2, Q8_0: 28.8, IQ4_XS: 15.6 },
    localAttention: { window: 1024, globalEvery: 6 },
    proOnly: true,
  },

  // OpenAI gpt-oss
  // MoE with every expert resident (paramsB is total, activeParamsB drives
  // throughput only). Attention alternates sliding-window (128) and full
  // layers, hence globalEvery: 2. latentDim = 2 x 8 KV heads x 64 head_dim.
  // Architecture from each model's config.json on Hugging Face; footprints
  // from ollama.com/library/gpt-oss/tags, 2026-12-02. The weights ship as
  // native MXFP4, so Ollama has one tag and Q4_K_M / IQ4_XS are that same
  // size. Q8_0 is estimated (params x 8.5 bits) because no such tag exists.
  'GPT-OSS-20B': {
    name: 'gpt-oss (20B MoE)',
    family: 'OpenAI gpt-oss',
    paramsB: 21,
    activeParamsB: 3.6,
    layers: 24,
    hiddenSize: 2880,
    latentDim: 1024,
    vramGB: { Q4_K_M: 14.0, Q8_0: 22.3, IQ4_XS: 14.0 },
    localAttention: { window: 128, globalEvery: 2 },
    proOnly: true,
  },
  'GPT-OSS-120B': {
    name: 'gpt-oss (120B MoE)',
    family: 'OpenAI gpt-oss',
    paramsB: 117,
    activeParamsB: 5.1,
    layers: 36,
    hiddenSize: 2880,
    latentDim: 1024,
    vramGB: { Q4_K_M: 65.0, Q8_0: 124.3, IQ4_XS: 65.0 },
    localAttention: { window: 128, globalEvery: 2 },
    proOnly: true,
  },

  // Alibaba Qwen3.5
  // Hybrid: 3 of every 4 layers are Gated DeltaNet (linear attention) whose
  // state is a fixed size, independent of context; only every 4th layer is
  // full attention and grows a KV cache. That fits the localAttention shape
  // with globalEvery: 4. The window is not an attention window here: it is
  // the number of tokens whose KV bytes equal one linear layer's recurrent
  // state (value_heads x 128 x 128 x 4 B fp32, divided by latentDim x 2 B),
  // so the constant state is counted rather than assumed free.
  // latentDim = 2 x KV heads x 256 head_dim. Architecture from each model's
  // config.json on Hugging Face; footprints are the q4_K_M and q8_0 tag sizes
  // on ollama.com/library/qwen3.5/tags, 2026-12-02 (they include the vision
  // encoder). IQ4_XS is not published and is 0.9 x Q4_K_M, as elsewhere.
  'Qwen3.5-2B': {
    name: 'Qwen3.5 (2B)',
    family: 'Alibaba Qwen3.5',
    paramsB: 2,
    layers: 24,
    hiddenSize: 2048,
    latentDim: 1024,
    vramGB: { Q4_K_M: 1.9, Q8_0: 2.7, IQ4_XS: 1.7 },
    localAttention: { window: 512, globalEvery: 4 },
    proOnly: true,
  },
  'Qwen3.5-4B': {
    name: 'Qwen3.5 (4B)',
    family: 'Alibaba Qwen3.5',
    paramsB: 4,
    layers: 32,
    hiddenSize: 2560,
    latentDim: 2048,
    vramGB: { Q4_K_M: 3.3, Q8_0: 5.2, IQ4_XS: 3.0 },
    localAttention: { window: 512, globalEvery: 4 },
    proOnly: true,
  },
  'Qwen3.5-9B': {
    name: 'Qwen3.5 (9B)',
    family: 'Alibaba Qwen3.5',
    paramsB: 9,
    layers: 32,
    hiddenSize: 4096,
    latentDim: 2048,
    vramGB: { Q4_K_M: 6.6, Q8_0: 10.0, IQ4_XS: 5.9 },
    localAttention: { window: 512, globalEvery: 4 },
    proOnly: true,
  },
  'Qwen3.5-27B': {
    name: 'Qwen3.5 (27B)',
    family: 'Alibaba Qwen3.5',
    paramsB: 27,
    layers: 64,
    hiddenSize: 5120,
    latentDim: 2048,
    vramGB: { Q4_K_M: 17.0, Q8_0: 30.0, IQ4_XS: 15.3 },
    localAttention: { window: 768, globalEvery: 4 },
    proOnly: true,
  },
  'Qwen3.5-35B-A3B': {
    name: 'Qwen3.5 (35B MoE)',
    family: 'Alibaba Qwen3.5',
    paramsB: 35,
    activeParamsB: 3,
    layers: 40,
    hiddenSize: 2048,
    latentDim: 1024,
    vramGB: { Q4_K_M: 22.0, Q8_0: 39.0, IQ4_XS: 19.8 },
    localAttention: { window: 1024, globalEvery: 4 },
    proOnly: true,
  },
  // Q8_0 is estimated: Ollama publishes only q4_K_M for the 122B.
  'Qwen3.5-122B-A10B': {
    name: 'Qwen3.5 (122B MoE)',
    family: 'Alibaba Qwen3.5',
    paramsB: 122,
    activeParamsB: 10,
    layers: 48,
    hiddenSize: 3072,
    latentDim: 1024,
    vramGB: { Q4_K_M: 81.0, Q8_0: 135.0, IQ4_XS: 72.9 },
    localAttention: { window: 2048, globalEvery: 4 },
    proOnly: true,
  },

  // Meta Llama 3.1
  // Same 70B architecture as Llama 3.3. Footprints from ollama.com/library/
  // llama3.1/tags, 2026-12-02 (8B config read from Hugging Face; the 70B repo is
  // gated, so its architecture is taken from the identical 3.3 entry). The 405B
  // (243 GB at Q4) is left out: nobody runs it on a single machine here.
  'Llama-3.1-8B': {
    name: 'Llama 3.1 (8B)',
    family: 'Meta Llama 3',
    paramsB: 8,
    layers: 32,
    hiddenSize: 4096,
    latentDim: 2048,
    vramGB: { Q4_K_M: 4.9, Q8_0: 8.5, IQ4_XS: 4.4 },
    proOnly: true,
  },
  'Llama-3.1-70B': {
    name: 'Llama 3.1 (70B)',
    family: 'Meta Llama 3',
    paramsB: 70,
    layers: 80,
    hiddenSize: 8192,
    latentDim: 2048,
    vramGB: { Q4_K_M: 43.0, Q8_0: 75.0, IQ4_XS: 38.7 },
    proOnly: true,
  },

  // Google Gemma 4
  // Interleaved attention like Gemma 3, but the global layers use wider heads
  // (global_head_dim 512, few KV heads) than the local ones (head_dim 256), so
  // latentDim is the global width and localLatentDim the local one. Both K and V
  // are counted even though the config sets attention_k_eq_v, which is the safe
  // direction. The E2B/E4B configs also share KV across their last 20/18 layers;
  // that saving is ignored, so their cache is slightly overstated at long
  // context. Architecture from each model's config.json on Hugging Face;
  // footprints are the it-q4_K_M and it-q8_0 tag sizes on ollama.com/library/
  // gemma4/tags, 2026-12-02. IQ4_XS is 0.9 x Q4_K_M, as elsewhere.
  'Gemma-4-E2B': {
    name: 'Gemma 4 (E2B)',
    family: 'Google Gemma',
    paramsB: 5,
    layers: 35,
    hiddenSize: 1536,
    latentDim: 1024,
    localLatentDim: 512,
    vramGB: { Q4_K_M: 4.6, Q8_0: 6.0, IQ4_XS: 4.1 },
    localAttention: { window: 512, globalEvery: 5 },
    proOnly: true,
  },
  'Gemma-4-E4B': {
    name: 'Gemma 4 (E4B)',
    family: 'Google Gemma',
    paramsB: 8,
    layers: 42,
    hiddenSize: 2560,
    latentDim: 2048,
    localLatentDim: 1024,
    vramGB: { Q4_K_M: 6.6, Q8_0: 9.0, IQ4_XS: 5.9 },
    localAttention: { window: 512, globalEvery: 6 },
    proOnly: true,
  },
  'Gemma-4-12B': {
    name: 'Gemma 4 (12B)',
    family: 'Google Gemma',
    paramsB: 12,
    layers: 48,
    hiddenSize: 3840,
    latentDim: 1024,
    localLatentDim: 4096,
    vramGB: { Q4_K_M: 8.0, Q8_0: 13.0, IQ4_XS: 7.2 },
    localAttention: { window: 1024, globalEvery: 6 },
    proOnly: true,
  },
  'Gemma-4-26B-A4B': {
    name: 'Gemma 4 (26B MoE)',
    family: 'Google Gemma',
    paramsB: 26,
    activeParamsB: 4,
    layers: 30,
    hiddenSize: 2816,
    latentDim: 2048,
    localLatentDim: 4096,
    vramGB: { Q4_K_M: 18.0, Q8_0: 28.0, IQ4_XS: 16.2 },
    localAttention: { window: 1024, globalEvery: 6 },
    proOnly: true,
  },
  'Gemma-4-31B': {
    name: 'Gemma 4 (31B)',
    family: 'Google Gemma',
    paramsB: 31,
    layers: 60,
    hiddenSize: 5376,
    latentDim: 4096,
    localLatentDim: 8192,
    vramGB: { Q4_K_M: 20.0, Q8_0: 34.0, IQ4_XS: 18.0 },
    localAttention: { window: 1024, globalEvery: 6 },
    proOnly: true,
  },

  // Alibaba Qwen3.6 / Qwen3.8
  // Same hybrid architecture as Qwen3.5 (see the note above those entries), and
  // the same windows for the same shapes. Qwen3.8 currently ships only a 27B on
  // Ollama. Footprints are q4_K_M / q8_0 tag sizes, 2026-12-02.
  'Qwen3.6-27B': {
    name: 'Qwen3.6 (27B)',
    family: 'Alibaba Qwen3.6',
    paramsB: 27,
    layers: 64,
    hiddenSize: 5120,
    latentDim: 2048,
    vramGB: { Q4_K_M: 17.0, Q8_0: 30.0, IQ4_XS: 15.3 },
    localAttention: { window: 768, globalEvery: 4 },
    proOnly: true,
  },
  'Qwen3.6-35B-A3B': {
    name: 'Qwen3.6 (35B MoE)',
    family: 'Alibaba Qwen3.6',
    paramsB: 35,
    activeParamsB: 3,
    layers: 40,
    hiddenSize: 2048,
    latentDim: 1024,
    vramGB: { Q4_K_M: 24.0, Q8_0: 39.0, IQ4_XS: 21.6 },
    localAttention: { window: 1024, globalEvery: 4 },
    proOnly: true,
  },
  'Qwen3.8-27B': {
    name: 'Qwen3.8 (27B)',
    family: 'Alibaba Qwen3.8',
    paramsB: 27,
    layers: 64,
    hiddenSize: 5120,
    latentDim: 2048,
    vramGB: { Q4_K_M: 18.0, Q8_0: 30.0, IQ4_XS: 16.2 },
    localAttention: { window: 768, globalEvery: 4 },
    proOnly: true,
  },

  // Alibaba Qwen3-Coder
  // Plain full-attention MoE (no sliding window). latentDim = 2 x KV heads x 128.
  // Footprints from the q4_K_M / q8_0 tags, 2026-12-02.
  'Qwen3-Coder-30B-A3B': {
    name: 'Qwen3-Coder (30B MoE)',
    family: 'Alibaba Qwen3-Coder',
    paramsB: 30,
    activeParamsB: 3.3,
    layers: 48,
    hiddenSize: 2048,
    latentDim: 1024,
    vramGB: { Q4_K_M: 19.0, Q8_0: 32.0, IQ4_XS: 17.1 },
    proOnly: true,
  },
  'Qwen3-Coder-480B-A35B': {
    name: 'Qwen3-Coder (480B MoE)',
    family: 'Alibaba Qwen3-Coder',
    paramsB: 480,
    activeParamsB: 35,
    layers: 62,
    hiddenSize: 6144,
    latentDim: 2048,
    vramGB: { Q4_K_M: 290.0, Q8_0: 510.0, IQ4_XS: 261.0 },
    proOnly: true,
  },
};

// Combined for Pro users
export const FULL_MATRIX: Record<string, ModelSpec> = {
  ...R1_MATRIX,
  ...PRO_MATRIX,
};

export enum Quantization {
  Q4_K_M = 'Q4_K_M',
  Q8_0 = 'Q8_0',
  IQ4_XS = 'IQ4_XS',
}

export const QUANT_BITS: Record<Quantization, number> = {
  [Quantization.Q4_K_M]: 4.5,
  [Quantization.Q8_0]: 8,
  [Quantization.IQ4_XS]: 4.25,
};

/** Estimated tok/s when weights spill from VRAM into system RAM. */
const SPILL_TPS = 3;

export class ModelCalculator {
  /**
   * KV cache size.
   *
   * Base formula: layers × latentDim × bytesPerParam × tokenCount / 1024³,
   * where latentDim is the per-token, per-layer K+V width (2 × kv_heads ×
   * head_dim for GQA/MHA, or kv_lora_rank + qk_rope_head_dim for MLA).
   *
   * Models with interleaved local attention do not grow every layer with
   * context: only the global layers hold the full sequence, and the rest cap
   * out at their window. Treating those as fully global overstates the cache
   * several-fold at long context and produces false DENYs.
   */
  static calculateReasoningBufferGB(
    model: ModelSpec,
    tokenCount: number = 1024,
    bytesPerParam: number = 2
  ): number {
    const la = model.localAttention;

    if (la && la.globalEvery > 1) {
      const globalLayers = Math.floor(model.layers / la.globalEvery);
      const localLayers = model.layers - globalLayers;
      const localWidth = model.localLatentDim ?? model.latentDim;
      const elements =
        globalLayers * tokenCount * model.latentDim +
        localLayers * Math.min(tokenCount, la.window) * localWidth;
      return (elements * bytesPerParam) / 1024 ** 3;
    }

    return (model.layers * tokenCount * model.latentDim * bytesPerParam) / 1024 ** 3;
  }

  /**
   * Refined TPS Heuristic:
   * bandwidth / (active_params × bits_per_weight / 8)
   */
  static predictTPS(
    bandwidthGBs: number,
    activeParamsB: number,
    bitsPerWeight: number,
    fitsInVRAM: boolean
  ): number {
    if (!fitsInVRAM) {
      // Spilling to system RAM is typically 2–5 tok/s. A fixed figure inside
      // that range, not a random one: the same setup must give the same answer.
      return SPILL_TPS;
    }
    const bytesPerWeight = bitsPerWeight / 8;
    return bandwidthGBs / (activeParamsB * bytesPerWeight);
  }
}

export class ModelMatrix {
  /**
   * Returns the appropriate model set based on Pro status.
   * Free: R1 family only. Pro: full library.
   */
  static getModels(isPro: boolean = false): Array<ModelSpec & { id: string; activeParams: number }> {
    const matrix = isPro ? FULL_MATRIX : R1_MATRIX;
    return Object.entries(matrix).map(([id, model]) => {
      // MoE models have fewer active params during inference
      const isMoE = model.name.includes('MoE') || id === 'DeepSeek-R1-Full';
      /* Prefer the declared figure. The 5.5% fallback was calibrated on
         DeepSeek R1 (37B of 671B) and is wrong elsewhere — Llama 4 Scout is
         17B of 109B, or 15.6%. It only affects throughput, never footprint. */
      const activeParams = model.activeParamsB
        ?? (isMoE ? Math.round(model.paramsB * 0.055) : model.paramsB);
      return { id, activeParams, ...model };
    });
  }

  static getModel(modelId: string): ModelSpec | undefined {
    return FULL_MATRIX[modelId];
  }

  static getWeightVRAM(modelId: string, quant: Quantization): number {
    return FULL_MATRIX[modelId]?.vramGB[quant] || 0;
  }

  static calculateMLACache(
    modelId: string,
    targetContext: number,
    bytesPerParam: number = 2
  ): number {
    const model = FULL_MATRIX[modelId];
    if (!model) return 0;
    return ModelCalculator.calculateReasoningBufferGB(model, targetContext, bytesPerParam);
  }

  /**
   * Get unique model families for UI grouping.
   */
  static getFamilies(isPro: boolean = false): string[] {
    const matrix = isPro ? FULL_MATRIX : R1_MATRIX;
    return [...new Set(Object.values(matrix).map((m) => m.family))];
  }
}

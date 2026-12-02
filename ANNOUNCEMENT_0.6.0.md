# 0.6.0 announcement drafts

Links: https://marketplace.visualstudio.com/items?itemName=R1Hardware.r1-hardware-engine
       https://open-vsx.org/extension/R1Hardware/r1-hardware-engine
       https://github.com/RobDBatt/r1-hardware-engine

## Reddit (r/LocalLLaMA, r/vscode)

**Title:** I built a VS Code extension that tells you which local models your GPU can actually run — and how to run bigger ones with CPU offload

Before you `ollama pull` 40 GB, it checks weights + KV cache + overhead against your free VRAM and estimates one of: fits, fits with changes (4-bit KV cache, smaller context), or doesn't fit.

0.6.0 adds:
- **What Can I Run?** — every model in the library (41, incl. gpt-oss, Qwen3.5/3.6, Gemma 4, Llama 3.1, Qwen3-Coder) judged against your machine at the context you pick
- **CPU/GPU offload planner** — for a model too big for your VRAM, it estimates tokens/sec with layers (dense) or experts (MoE) spilling to system RAM, and gives you the llama.cpp flags
- Apple Silicon handled as unified memory (offload doesn't free anything there, so it doesn't pretend to)
- Free, GPL-3.0, no telemetry

These are estimates, and the speed numbers are not benchmarked: on the two models I measured on an M-series Mac, predicted tok/s was off by about -19% and +30%, and the memory estimate ran roughly 1 GB high on purpose (a safety margin). 0.6.1 adds a "Measure vs Predicted" command so people can send me real numbers. The README says exactly how everything is computed. Feedback on wrong verdicts is very welcome; the "Report Hardware Stats" button helps me fix the model table.

Repo: https://github.com/RobDBatt/r1-hardware-engine

## X / Bluesky

Which local LLMs fit your GPU? R1 Hardware Engine for VS Code estimates it from weights + KV cache vs free VRAM before you download 40 GB.
0.6.0: "What can I run?" across 41 models (gpt-oss, Qwen3.5, Gemma 4…) + a CPU/GPU offload planner with llama.cpp flags. Free, open source. Estimates, not benchmarks.
https://marketplace.visualstudio.com/items?itemName=R1Hardware.r1-hardware-engine

## Hacker News (Show HN)

**Show HN: Check whether a local LLM fits your GPU before downloading it (VS Code extension)**
Same body as Reddit, shorter; lead with the method (weights + KV cache + 0.8 GB overhead vs free VRAM, MoE footprint follows total params but speed follows active params) since HN rewards the how.

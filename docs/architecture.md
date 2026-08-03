# R1 Hardware Engine - Capabilities & Architecture

## Overview
This document outlines the capabilities, performance heuristics, and compliance
features of the R1 Hardware Engine. All capabilities below are free and
available to everyone — there is no paid tier.

## Advanced Capabilities
- **Advanced Quantization**: Support for IQ4_XS (Aggressive) and Q8_0 (High Precision) model weights.
- **Multi-GPU Load Balancing**: Distribution logic for splitting model weights across multiple local GPUs.
- **MCP Integration**: Exposes two tools via Model Context Protocol — see "Enforcement vs. Prediction" below.

## Enforcement vs. Prediction

It's important to be precise about what "enforced" means here, since it's
easy to overstate. The MCP server exposes two distinct tools:

- **`check_hardware_fit`** — read-only. Returns the ALLOW/DOWNGRADED/DENY
  prediction. Does not execute anything, ever. Whether a calling agent
  respects a DENY here is up to the agent — this tool has no way to stop it.
- **`run_local_model`** — checks fit, and only if the result is ALLOW or
  DOWNGRADED does it call through to a locally running
  [Ollama](https://ollama.com) instance to actually launch the model with the
  enforced config. On DENY, the launcher is never called — there is no code
  path from a DENY decision to a running process. This guarantee is covered
  by an automated test (`enforcementSelfTest.ts`), not just asserted here.

The real enforcement only exists for the Ollama-backed path. If you're using
a different local inference backend, or a model with no known Ollama tag (see
`ollamaModelMap.ts`), you still get an accurate prediction — you just have to
apply it yourself. Nothing in this project can stop a process it doesn't
launch.

## Hardware Calculations & Heuristics

### Reasoning Buffer (MLA)
The engine reserves memory for the KV cache and robust "Reasoning Actions" (thoughts) using a specific formula:
`MLA_Buffer = (Layers * LatentDim * 2 bytes) / 1024^3` GB per 1k tokens.

### Performance Tiering
Predictions are categorized into three tiers based on estimated tokens per second (TPS):
- **Optimal (≥15 TPS)**: Recommended for real-time applications and rapid iteration.
- **Degraded (≥5 TPS)**: Suitable for deep architecture reasoning where latency is acceptable.
- **Non-Viable (<5 TPS)**: Execution is discouraged; triggers upgrade path suggestions.

## Hardware Upgrade Recommendations
When a model won't fit, the engine suggests options — a higher-VRAM local card
(e.g., RTX 4090, RTX 6000 Ada) or a cloud GPU rental (A100/H100 clusters) —
with plain links to the vendor. R1 Hardware Engine doesn't take a cut of these.

## Community Intelligence
To maintain **No Telemetry**, we rely on voluntary feedback. Users can "Tune the Matrix" by sharing performance reports via GitHub issues, helping us refine the bandwidth heuristics for diverse hardware configurations.

## Configuration
Model preference settings are stored locally in `.agent-settings`:
```json
{
  "model": "DeepSeek-R1-Distill-Qwen-32B",
  "quantization": "Q4_K_M",
  "timestamp": "2026-01-18T..."
}
```

## Roadmap (v1.1+)
- **Multi-GPU Orchestration**: Distributed KV-cache and model weight splitting.
- **Automated Quantization Selection**: Real-time calibration based on VRAM pressure.
- **Enterprise "Air-Gapped" Mode**: Local-only model download management for fully offline environments.
- **Virtualized High-Context Artifacts**: Enhanced virtual scrolling for context windows up to 128k.

# R1 Hardware Engine - Capabilities & Architecture

## Overview
This document outlines the advanced capabilities, performance heuristics, and enterprise compliance features of the R1 Hardware Engine.

## Advanced Capabilities (Pro)
- **Advanced Quantization**: Support for IQ4_XS (Aggressive) and Q8_0 (High Precision) model weights.
- **Multi-GPU Load Balancing**: Distribution logic for splitting model weights across multiple local GPUs.
- **Cryptographic Receipts**: Generates `auditHash` and `compliance` artifacts for every execution.
- **MCP Integration**: Fully exposes `get_hardware_limit` tool to other agents via Model Context Protocol.

## Hardware Calculations & Heuristics

### Reasoning Buffer (MLA)
The engine reserves memory for the KV cache and robust "Reasoning Actions" (thoughts) using a specific formula:
`MLA_Buffer = (Layers * LatentDim * 2 bytes) / 1024^3` GB per 1k tokens.

### Performance Tiering
Predictions are categorized into three tiers based on estimated tokens per second (TPS):
- **Optimal (≥15 TPS)**: Recommended for real-time applications and rapid iteration.
- **Degraded (≥5 TPS)**: Suitable for deep architecture reasoning where latency is acceptable.
- **Non-Viable (<5 TPS)**: Execution is discouraged; triggers upgrade path suggestions.

## Business & Enterprise Logic

### Monetization & Upgrade Hooks
The engine identifies "Moments of Pain" where local hardware is insufficient:
- **Local Upgrade**: Recommendations for high-VRAM cards (e.g., RTX 4090, RTX 6000 Ada).
- **Cloud Transition**: Latency-aware suggestions for A100/H100 clusters.

### Enterprise Compliance Artifacts
Every agent response includes a verifiable compliance object:
```json
{
  "compliance": {
    "dataEgress": false,
    "modelExecution": "local-only",
    "auditHash": "sha256-..." 
  }
}
```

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
- **Enterprise "Air-Gapped" Mode**: Hardened compliance receipts and local-only model download management.
- **Virtualized High-Context Artifacts**: Enhanced virtual scrolling for context windows up to 128k.

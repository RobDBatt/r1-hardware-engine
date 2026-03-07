# Audit Report: Premium Resolution Analysis

**Date:** 2026-02-01T17:34:07.711Z
**Total Scenarios Tested:** 135

## Summary Metrics
- **Total Advisory DENY Events:** 48
- **Premium-Resolvable Denies:** 48 (100.0%)
- **Hard Denies (Hardware Limit):** 0

## Rules of Upsell
- **Trigger:** Only show upsell if `premiumResolves === true`.
- **No-Go:** Never show upsell on Hard DENY.

## Detailed Resolution Table (Grouped by Hardware)

### Profile: 8GB VRAM / 16GB RAM
| Model | Context | Quant | Advisory Reason | Pred. VRAM | Enforced Status | Enforced Reason | Premium Resolves? |
|---|---|---|---|---|---|---|---|
| 7B | 8192 | Q8_0 | Denied: Predicted crash (111% VRAM). No safe configuration found. | 111% | **DOWNGRADED** | Optimized configuration applied | ✅ YES |
| 7B | 16384 | Q8_0 | Denied: Predicted crash (111% VRAM). No safe configuration found. | 111% | **DOWNGRADED** | Optimized configuration applied | ✅ YES |
| 7B | 32768 | Q8_0 | Denied: Predicted crash (111% VRAM). No safe configuration found. | 111% | **DOWNGRADED** | Optimized configuration applied | ✅ YES |
| 14B | 8192 | Q4_K_M | Denied: Predicted crash (133% VRAM). No safe configuration found. | 133% | **DOWNGRADED** | Optimized configuration applied | ✅ YES |
| 14B | 8192 | Q8_0 | Denied: Predicted crash (214% VRAM). No safe configuration found. | 214% | **DOWNGRADED** | Optimized configuration applied | ✅ YES |
| 14B | 8192 | IQ4_XS | Denied: Predicted crash (121% VRAM). No safe configuration found. | 121% | **DOWNGRADED** | Optimized configuration applied | ✅ YES |
| 14B | 16384 | Q4_K_M | Denied: Predicted crash (133% VRAM). No safe configuration found. | 133% | **DOWNGRADED** | Optimized configuration applied | ✅ YES |
| 14B | 16384 | Q8_0 | Denied: Predicted crash (214% VRAM). No safe configuration found. | 214% | **DOWNGRADED** | Optimized configuration applied | ✅ YES |
| 14B | 16384 | IQ4_XS | Denied: Predicted crash (121% VRAM). No safe configuration found. | 121% | **DOWNGRADED** | Optimized configuration applied | ✅ YES |
| 14B | 32768 | Q4_K_M | Denied: Predicted crash (133% VRAM). No safe configuration found. | 133% | **DOWNGRADED** | Optimized configuration applied | ✅ YES |
| 14B | 32768 | Q8_0 | Denied: Predicted crash (214% VRAM). No safe configuration found. | 214% | **DOWNGRADED** | Optimized configuration applied | ✅ YES |
| 14B | 32768 | IQ4_XS | Denied: Predicted crash (121% VRAM). No safe configuration found. | 121% | **DOWNGRADED** | Optimized configuration applied | ✅ YES |
| 32B | 8192 | Q4_K_M | Denied: Predicted crash (282% VRAM). No safe configuration found. | 282% | **DOWNGRADED** | Optimized configuration applied | ✅ YES |
| 32B | 8192 | Q8_0 | Denied: Predicted crash (472% VRAM). No safe configuration found. | 472% | **DOWNGRADED** | Optimized configuration applied | ✅ YES |
| 32B | 8192 | IQ4_XS | Denied: Predicted crash (254% VRAM). No safe configuration found. | 254% | **DOWNGRADED** | Optimized configuration applied | ✅ YES |
| 32B | 16384 | Q4_K_M | Denied: Predicted crash (282% VRAM). No safe configuration found. | 282% | **DOWNGRADED** | Optimized configuration applied | ✅ YES |
| 32B | 16384 | Q8_0 | Denied: Predicted crash (472% VRAM). No safe configuration found. | 472% | **DOWNGRADED** | Optimized configuration applied | ✅ YES |
| 32B | 16384 | IQ4_XS | Denied: Predicted crash (254% VRAM). No safe configuration found. | 254% | **DOWNGRADED** | Optimized configuration applied | ✅ YES |
| 32B | 32768 | Q4_K_M | Denied: Predicted crash (282% VRAM). No safe configuration found. | 282% | **DOWNGRADED** | Optimized configuration applied | ✅ YES |
| 32B | 32768 | Q8_0 | Denied: Predicted crash (472% VRAM). No safe configuration found. | 472% | **DOWNGRADED** | Optimized configuration applied | ✅ YES |
| 32B | 32768 | IQ4_XS | Denied: Predicted crash (254% VRAM). No safe configuration found. | 254% | **DOWNGRADED** | Optimized configuration applied | ✅ YES |

### Profile: 12GB VRAM / 32GB RAM
| Model | Context | Quant | Advisory Reason | Pred. VRAM | Enforced Status | Enforced Reason | Premium Resolves? |
|---|---|---|---|---|---|---|---|
| 14B | 8192 | Q8_0 | Denied: Predicted crash (140% VRAM). No safe configuration found. | 140% | **DOWNGRADED** | Optimized configuration applied | ✅ YES |
| 14B | 16384 | Q8_0 | Denied: Predicted crash (140% VRAM). No safe configuration found. | 140% | **DOWNGRADED** | Optimized configuration applied | ✅ YES |
| 14B | 32768 | Q8_0 | Denied: Predicted crash (140% VRAM). No safe configuration found. | 140% | **DOWNGRADED** | Optimized configuration applied | ✅ YES |
| 32B | 8192 | Q4_K_M | Denied: Predicted crash (184% VRAM). No safe configuration found. | 184% | **DOWNGRADED** | Optimized configuration applied | ✅ YES |
| 32B | 8192 | Q8_0 | Denied: Predicted crash (308% VRAM). No safe configuration found. | 308% | **DOWNGRADED** | Optimized configuration applied | ✅ YES |
| 32B | 8192 | IQ4_XS | Denied: Predicted crash (165% VRAM). No safe configuration found. | 165% | **DOWNGRADED** | Optimized configuration applied | ✅ YES |
| 32B | 16384 | Q4_K_M | Denied: Predicted crash (184% VRAM). No safe configuration found. | 184% | **DOWNGRADED** | Optimized configuration applied | ✅ YES |
| 32B | 16384 | Q8_0 | Denied: Predicted crash (308% VRAM). No safe configuration found. | 308% | **DOWNGRADED** | Optimized configuration applied | ✅ YES |
| 32B | 16384 | IQ4_XS | Denied: Predicted crash (165% VRAM). No safe configuration found. | 165% | **DOWNGRADED** | Optimized configuration applied | ✅ YES |
| 32B | 32768 | Q4_K_M | Denied: Predicted crash (184% VRAM). No safe configuration found. | 184% | **DOWNGRADED** | Optimized configuration applied | ✅ YES |
| 32B | 32768 | Q8_0 | Denied: Predicted crash (308% VRAM). No safe configuration found. | 308% | **DOWNGRADED** | Optimized configuration applied | ✅ YES |
| 32B | 32768 | IQ4_XS | Denied: Predicted crash (165% VRAM). No safe configuration found. | 165% | **DOWNGRADED** | Optimized configuration applied | ✅ YES |

### Profile: 16GB VRAM / 32GB RAM
| Model | Context | Quant | Advisory Reason | Pred. VRAM | Enforced Status | Enforced Reason | Premium Resolves? |
|---|---|---|---|---|---|---|---|
| 14B | 8192 | Q8_0 | Denied: Predicted crash (104% VRAM). No safe configuration found. | 104% | **DOWNGRADED** | Optimized configuration applied | ✅ YES |
| 14B | 16384 | Q8_0 | Denied: Predicted crash (104% VRAM). No safe configuration found. | 104% | **DOWNGRADED** | Optimized configuration applied | ✅ YES |
| 14B | 32768 | Q8_0 | Denied: Predicted crash (104% VRAM). No safe configuration found. | 104% | **DOWNGRADED** | Optimized configuration applied | ✅ YES |
| 32B | 8192 | Q4_K_M | Denied: Predicted crash (136% VRAM). No safe configuration found. | 136% | **DOWNGRADED** | Optimized configuration applied | ✅ YES |
| 32B | 8192 | Q8_0 | Denied: Predicted crash (229% VRAM). No safe configuration found. | 229% | **DOWNGRADED** | Optimized configuration applied | ✅ YES |
| 32B | 8192 | IQ4_XS | Denied: Predicted crash (123% VRAM). No safe configuration found. | 123% | **DOWNGRADED** | Optimized configuration applied | ✅ YES |
| 32B | 16384 | Q4_K_M | Denied: Predicted crash (136% VRAM). No safe configuration found. | 136% | **DOWNGRADED** | Optimized configuration applied | ✅ YES |
| 32B | 16384 | Q8_0 | Denied: Predicted crash (229% VRAM). No safe configuration found. | 229% | **DOWNGRADED** | Optimized configuration applied | ✅ YES |
| 32B | 16384 | IQ4_XS | Denied: Predicted crash (123% VRAM). No safe configuration found. | 123% | **DOWNGRADED** | Optimized configuration applied | ✅ YES |
| 32B | 32768 | Q4_K_M | Denied: Predicted crash (136% VRAM). No safe configuration found. | 136% | **DOWNGRADED** | Optimized configuration applied | ✅ YES |
| 32B | 32768 | Q8_0 | Denied: Predicted crash (229% VRAM). No safe configuration found. | 229% | **DOWNGRADED** | Optimized configuration applied | ✅ YES |
| 32B | 32768 | IQ4_XS | Denied: Predicted crash (123% VRAM). No safe configuration found. | 123% | **DOWNGRADED** | Optimized configuration applied | ✅ YES |

### Profile: 24GB VRAM / 64GB RAM
| Model | Context | Quant | Advisory Reason | Pred. VRAM | Enforced Status | Enforced Reason | Premium Resolves? |
|---|---|---|---|---|---|---|---|
| 32B | 8192 | Q8_0 | Denied: Predicted crash (151% VRAM). No safe configuration found. | 151% | **DOWNGRADED** | Optimized configuration applied | ✅ YES |
| 32B | 16384 | Q8_0 | Denied: Predicted crash (151% VRAM). No safe configuration found. | 151% | **DOWNGRADED** | Optimized configuration applied | ✅ YES |
| 32B | 32768 | Q8_0 | Denied: Predicted crash (151% VRAM). No safe configuration found. | 151% | **DOWNGRADED** | Optimized configuration applied | ✅ YES |


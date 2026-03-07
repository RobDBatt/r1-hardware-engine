# Changelog

## 0.2.5
- Fix: SAFE_TARGET_PCT raised from 95% to 98% — the 95% threshold was causing false DENYs on 6GB cards where models genuinely fit. RTX 4050 6GB users now correctly see DOWNGRADED (stabilized to 8K context) instead of a crash warning for the 7B model.

## 0.2.4
- Fix: outputConsole.ts had import statement after class definition — compile error in strict module mode.
- Fix: Pro activation now syncs MCP server authority mode immediately (no restart required).
- Fix: Dashboard now refreshes instantly on Pro activation — upgrade banner disappears without reload.

## 0.2.3
- Fix: authority log sidebar was broken — missing `log.map()` and `time` variable causing JS error on every intervention event. Log panel now renders correctly.

## 0.2.2
- Fix: authority engine now uses FULL_MATRIX so Pro model IDs (Llama 4, Qwen3, Mistral, Phi-4, Gemma 3) resolve correctly instead of silently returning DENY: Unknown model ID.

## 0.2.1
- First-run experience: on new install, automatically scans hardware and runs a live authority decision so users see the tool working within seconds.
- Authority result shown as VS Code notification (ALLOW / DOWNGRADED / DENY) with actionable next steps.
- Model selected for first-run is calibrated to the user's VRAM to produce a meaningful (non-trivial) decision.

## 0.1.5
- Fixed sidebar error by declaring view type as "webview".
- Bumped version to 0.1.5.

## 0.1.6
- Hardened activation to ensure dashboard availability on startup.

## 0.1.7
- Hardened MCP startup to prevent activation crashes.
- Ensured runtime dependency `zod` is packaged.

## 0.1.8
- Fix: package runtime dependency (zod) and harden MCP startup.

## 0.1.9
- Bundle extension output to include runtime dependencies (fix missing zod in VSIX).

## 0.1.10
- Fixed "Refresh Hardware" button in dashboard to correctly trigger a re-scan.
- Improved logging for hardware refresh actions.

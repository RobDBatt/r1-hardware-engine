# Changelog

## 0.5.1

Packaging only — no functional change from 0.5.0.

0.5.0 shipped with neither a `.vscodeignore` nor an npm `files` property, so
vsce packaged the whole working tree: internal audit and planning documents,
build logs, three extracted copies of previous releases, an old `.vsix`, and
the full TypeScript source. 222 files, of which about a dozen were the
extension.

Nothing sensitive was in it — no credentials, tokens or payment configuration
were present, verified by scanning the published package — but it was several
megabytes of things users should never have received.

Adds `.vscodeignore`, and `out/` is now cleaned before packaging so stale
per-file artifacts from an older `tsc` build stop being included.

  222 files / 2.11 MB  ->  15 files / 623 KB

Anyone on 0.5.0 can update at their convenience; the extension itself behaves
identically.

## 0.5.0

Minor rather than patch: verdicts change. Configurations that previously
returned ALLOW may now return DOWNGRADED or DENY, and some false DENYs are
gone. Nothing about how you use the extension changes — what it decides does.

### Fixed — the engine was under-predicting memory

- **KV cache was understated ~4x on every model.** `latentDim` was not
  architecture data: across all models it took one of three values
  (128/256/512) assigned by rough model size, and 512 is DeepSeek's MLA
  `kv_lora_rank` — correct for the one genuinely-MLA model and wrongly
  generalised to fifteen GQA models with no KV compression at all. It is now
  derived per model from its `config.json` as `2 × num_key_value_heads ×
  head_dim`; `DeepSeek-R1-Full` keeps real MLA math (`kv_lora_rank +
  qk_rope_head_dim` = 576). Worked example — DeepSeek R1 14B at 32K on a
  16 GB card predicted 11.4 GB and allowed the run; it actually needs
  ~16.2 GB. That ALLOW was a crash.

- **MoE models were sized by active parameters.** Llama 4 was sized from the
  17B in its name. MoE keeps every expert resident in VRAM and only the
  compute is sparse, so footprint follows total parameters. Scout 11 GB → 67 GB
  (109B total), Maverick 11.2 GB → 245 GB (400B total). The engine was telling
  anyone with a 24 GB card that Scout fit comfortably.

- **Interleaved local attention was ignored**, which over-corrected the above.
  Gemma 3 (window 1024, every 6th layer global) and Llama 4 (chunked 8192,
  every 4th) cap most layers rather than holding full context. Counting them
  as fully global overstated Gemma 3 27B at 32K as 15.5 GB against a real
  ~2.9 GB, producing false DENYs.

- **Four wrong structural values**, found by auditing every entry against its
  published config: DeepSeek R1 14B layers 40 → 48, Gemma 3 12B layers 46 → 48,
  Gemma 3 27B hidden 4608 → 5376, Qwen3 235B hidden 7168 → 4096.

- **Gemma 3 vision weights** were missing. The 4B/12B/27B builds are
  multimodal; footprints now come from the shipped packages, which bundle the
  SigLIP tower. 4B 2.6 → 3.3 GB, 12B 7.8 → 8.1 GB.

### Fixed — the MCP server was unreachable

`HardwareMcpServer` was only constructed inside `activate()`, where a stdio
transport binds to a pipe the editor owns. With no `bin` and no
`mcpServerDefinitionProviders` contribution, no client could spawn it and none
could discover it. `check_hardware_fit` and `run_local_model` worked and
answered to nobody.

- Added a standalone entry point, built to `out/mcp-server.js` and exposed as
  the `r1-hardware-mcp` bin, so agents that are separate processes (Claude
  Code, Cursor) can spawn it over stdio.
- `run()` logged to **stdout** immediately after connecting the transport,
  injecting a non-protocol line into the JSON-RPC stream. Moved to stderr.

### Changed — model library

- Two phantom entries removed. Qwen3 publishes 0.6b/1.7b/4b/8b/14b/30b/32b/235b:
  `Qwen3-7B` was retagged `Qwen3-8B` with its real config, and `Qwen3-72B`
  deleted (72B is qwen2.5, a different family).
- Llama 4 and Qwen3 mapped to real Ollama tags — `llama4:16x17b`,
  `llama4:128x17b`, `qwen3:8b/14b/32b/235b`. Every model in the matrix is now
  launchable; previously seven returned a verdict that could not be acted on.
- MoE models declare `activeParamsB` for throughput. The old blanket "5.5% of
  total" was calibrated on DeepSeek R1 and wrong elsewhere.

### Internal

- `npm test` now asserts instead of printing, with ten cases pinning the
  failures above, and exits non-zero on regression. It previously called a
  removed three-argument API and pointed at a file that does not exist in this
  repository.
- Removed `premiumResolutionAudit` and `premiumResolution`: they compared
  ADVISORY against ENFORCED outcomes to decide whether a Pro tier would rescue
  a config, and 0.4.x removed tiers entirely.

## 0.4.1
- Discoverability fix, no functional changes: `package.json` had `categories: ["Other"]`
  and no `keywords` at all, meaning the listing couldn't surface in Open VSX /
  VS Code Marketplace searches for "LLM," "Ollama," "GPU," or "MCP" — exactly
  the terms the actual target audience searches for. Added `Machine Learning`
  and `Data Science` categories and a keywords list (llm, ollama, mcp, model
  context protocol, gpu, vram, local llm, ai agent, hardware).

## 0.4.0
- **Real enforcement, not just prediction.** Added a second MCP tool,
  `run_local_model`, that actually launches a model via a locally running
  [Ollama](https://ollama.com) instance — and refuses to launch anything if
  the hardware-fit decision is DENY. The existing tool was renamed
  `check_hardware_fit` to make clear it's read-only prediction only; it never
  executes anything and never did. This is a real behavior change, not a
  rename for its own sake: previously, the only MCP tool available
  (`enforce_hardware_authority`) computed an accurate decision but had no way
  to act on it — nothing stopped an agent from ignoring a DENY. Now there's a
  tool where DENY genuinely means nothing gets launched. New files:
  `utils/ollamaClient.ts`, `utils/ollamaModelMap.ts`, `utils/modelLauncher.ts`,
  `mcp/runLocalModelGate.ts`. Scope: this only covers models with a known
  Ollama tag (see `ollamaModelMap.ts`) and requires Ollama running locally —
  everything else still gets the same accurate prediction, just not the hard
  gate. The VS Code dashboard's "Execute"/"Proceed with Enforced Config"
  buttons now go through the same launcher instead of a mock log line.
- **Fixed a real correctness bug in the decision engine.** The CPU-offload
  stabilization strategy in `authorityEngine.ts` treated any configuration as
  viable the moment offload was attempted, regardless of magnitude — a 671B
  model on a machine with 0.1GB free VRAM (a ~400,000% overcommit) came back
  `DOWNGRADED / Degraded (Slow Reasoning)` instead of `DENY`. In practice this
  meant DENY was nearly unreachable for any known model ID. Fixed by capping
  how far offload is allowed to stretch past free VRAM (2x) before it's
  correctly classified `Non-Viable (Decoupled)` / DENY, and by fixing the TPS
  heuristic to use the real fit status instead of the offload-forced one.
  This surfaced while adding the automated enforcement test below — worth
  knowing about if you built anything against the old (too permissive)
  behavior.
- Added `dev/enforcementSelfTest.ts` (run via `npm test`), which proves —
  without needing a real Ollama install — that a DENY decision never reaches
  the launcher, and that an ALLOW/DOWNGRADED decision does attempt to, and
  degrades gracefully (no crash) when Ollama isn't reachable.
- Fixed `hardwareScanner.ts` importing `vscode` at module scope even though
  only one method (`reportPerformance`) needs it — this made the module
  impossible to import from a plain Node context (like the new test), so it's
  now a lazy `import('vscode')` inside that one method only.
- Updated README, `docs/architecture.md`, `SECURITY.md`, and `CONTRIBUTING.md`
  to describe the two-tool MCP model accurately, fixed a stale MCP tool name
  in the README (`get_hardware_limit` never matched the actual exported tool
  name), and removed leftover "anonymous local telemetry counters" and
  "license key activation" language in `SECURITY.md` that referred to
  mechanisms already removed in 0.3.0/this release.

## 0.3.1 (folded into 0.4.0 above, never separately published)
- Removed the dead "Advisory mode" code path from the authority engine and all
  its call sites (`requestExecutionAuthority`, the MCP server, the self-test) —
  the engine has run in "Enforced" mode unconditionally since 0.3.0, so the
  branching, the shadow-evaluation "premium crossing point" telemetry, and the
  local telemetry counters that only existed to support it were all unused
  dead code. Deleted `telemetry.ts`, `telemetryGuard.ts`, `premiumResolution.ts`,
  and their test harnesses, along with the unused (and never-called)
  `complianceAudit.ts`, which generated a mock "cryptographic receipt" using a
  hardcoded placeholder key.
- Fixed a docs/code mismatch: `docs/architecture.md` claimed the engine
  generates "Cryptographic Receipts" and per-execution "Compliance Artifacts."
  Neither was ever implemented or wired into any code path — removed the claim.
- Removed stale "don't circumvent Pro licensing" language from
  `CONTRIBUTING.md` and the PR template now that there is no Pro tier.
- Added a GitHub Actions CI workflow (`.github/workflows/ci.yml`) that runs
  typecheck, compile, and the authority engine self-test on every push/PR to
  `main`. Added a `test` script (`tsx src/dev/authoritySelfTest.ts`) and `tsx`
  as a dev dependency to support it.

## 0.3.0
- R1 Hardware Engine is now fully free and open-source. The Pro paywall, license-key
  activation, and Stripe purchase flow have been removed — the full 22-model
  library, 4-bit KV-cache quantization, multi-GPU load balancing, and every
  other capability are unlocked for everyone, no license required.
- The engine always runs in its best ("Enforced") mode.
- Hardware-upgrade recommendations now use plain, non-affiliate links.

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

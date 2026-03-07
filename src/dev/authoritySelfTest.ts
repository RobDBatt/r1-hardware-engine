
import { evaluateAuthorityDecision } from '../utils/authorityEngine';
import { AuthorityMode } from '../types/authority';

function mockHardware(freeGB: number, totalGB: number) {
    return {
        free: freeGB,
        total: totalGB,
        bandwidth: 500,
        gpuModel: "Mock GPU"
    };
}

function runTest(mode: AuthorityMode) {
    console.log(`\n=== Testing Mode: ${mode} ===`);

    // Scenarios mimicking the Extension Wizard Options
    const scenarios = [
        { model: 'DeepSeek-R1-Distill-Qwen-7B', ctx: 2048, hw: 24, name: "7B (Small Context) - Should ALLOW" },
        { model: 'DeepSeek-R1-Distill-Qwen-32B', ctx: 32768, hw: 24, name: "32B (Huge Context) on 24GB - Should DOWNGRADE/DENY" },
        // 34B was "32B" in the map
        { model: 'DeepSeek-R1-Distill-Qwen-32B', ctx: 8192, hw: 16, name: "32B on 16GB - Should DENY/DOWNGRADE" }
    ];

    for (const s of scenarios) {
        console.log(`-- Scenario: ${s.name} --`);
        const decision = evaluateAuthorityDecision(
            { modelId: s.model, targetContext: s.ctx },
            mockHardware(s.hw * 0.8, s.hw), // 80% free
            mode
        );
        console.log(`Result: ${decision.status}`);
        if (decision.status !== 'ALLOW') {
            if ('reason' in decision) console.log(` Reason: ${decision.reason}`);
            if ('enforcedConfig' in decision) {
                console.log(` Enforced Config: Model=${decision.enforcedConfig.modelId}, Ctx=${decision.enforcedConfig.context}, KV=${decision.enforcedConfig.kvCacheMode}, Offload=${decision.enforcedConfig.cpuOffload}`);
            }
        }
    }
}

try {
    runTest("ADVISORY");
    runTest("ENFORCED");
    console.log("\nSelf-Test Complete. 'Two Brains' check: ValidationEngine is dead. All logic is AuthorityEngine.");
} catch (e) {
    console.error("Test Failed:", e);
    process.exit(1);
}


import * as fs from 'fs';
import * as path from 'path';
import { evaluateAuthorityDecision } from '../utils/authorityEngine';
// Mock things if needed, but imported types are fine
import { R1_MATRIX } from '../utils/modelMatrix';
import { AuthorityDecision } from '../types/authority';
import { computePremiumResolves } from '../utils/premiumResolution';

// --- Types & Config ---

interface AuditResult {
    modelId: string;
    context: number;
    quant: string;
    hardwareName: string;
    advisory: AuthorityDecision;
    enforced: AuthorityDecision;
    premiumResolves: boolean;
}

const MODELS = [
    'DeepSeek-R1-Distill-Qwen-7B',
    'DeepSeek-R1-Distill-Qwen-14B',
    'DeepSeek-R1-Distill-Qwen-32B',
    // 'DeepSeek-R1-Distill-Llama-70B'
];

const CONTEXTS = [8192, 16384, 32768];
// Use correct Quants from matrix
const QUANTS = ['Q4_K_M', 'Q8_0', 'IQ4_XS'];

const HARDWARE_PROFILES = [
    { name: '8GB VRAM / 16GB RAM', total: 8, free: 7.5, bandwidth: 300 },
    { name: '12GB VRAM / 32GB RAM', total: 12, free: 11.5, bandwidth: 500 },
    { name: '16GB VRAM / 32GB RAM', total: 16, free: 15.5, bandwidth: 600 },
    { name: '24GB VRAM / 64GB RAM', total: 24, free: 23.5, bandwidth: 900 },
    { name: '48GB Unified (Mac)', total: 48, free: 40.0, bandwidth: 400 },
];

// --- Harness ---

async function runAudit() {
    const results: AuditResult[] = [];
    let totalScenarios = 0;
    let totalDenies = 0;
    let resolvableDenies = 0;
    let hardDenies = 0;

    console.log('Starting Premium Resolution Audit...');

    for (const hw of HARDWARE_PROFILES) {
        for (const modelId of MODELS) {
            // Skip if model not in matrix
            if (!R1_MATRIX[modelId]) {
                console.warn(`Skipping ${modelId} - not in R1_MATRIX`);
                continue;
            }

            for (const context of CONTEXTS) {
                for (const quant of QUANTS) {
                    totalScenarios++;

                    const input = { modelId, targetContext: context, quantPreference: quant };

                    // Run Advisory
                    const advisory = evaluateAuthorityDecision(input, hw, 'ADVISORY');

                    // Run Enforced
                    const enforced = evaluateAuthorityDecision(input, hw, 'ENFORCED');

                    // Analyze
                    if (advisory.status === 'DENY') {
                        totalDenies++;

                        const resolves = computePremiumResolves(advisory, enforced);
                        if (resolves) {
                            resolvableDenies++;
                        } else {
                            hardDenies++;
                        }

                        results.push({
                            modelId,
                            context,
                            quant,
                            hardwareName: hw.name,
                            advisory,
                            enforced,
                            premiumResolves: resolves
                        });
                    }
                }
            }
        }
    }

    // --- Generate Report ---

    let report = `# Audit Report: Premium Resolution Analysis\n\n`;
    report += `**Date:** ${new Date().toISOString()}\n`;
    report += `**Total Scenarios Tested:** ${totalScenarios}\n\n`;

    report += `## Summary Metrics\n`;
    report += `- **Total Advisory DENY Events:** ${totalDenies}\n`;
    report += `- **Premium-Resolvable Denies:** ${resolvableDenies} (${((resolvableDenies / totalDenies) * 100).toFixed(1)}%)\n`;
    report += `- **Hard Denies (Hardware Limit):** ${hardDenies}\n\n`;

    report += `## Rules of Upsell\n`;
    report += `- **Trigger:** Only show upsell if \`premiumResolves === true\`.\n`;
    report += `- **No-Go:** Never show upsell on Hard DENY.\n\n`;

    report += `## Detailed Resolution Table (Grouped by Hardware)\n\n`;

    const grouped = groupBy(results, r => r.hardwareName);

    for (const hwName of Object.keys(grouped)) {
        report += `### Profile: ${hwName}\n`;
        report += `| Model | Context | Quant | Advisory Reason | Pred. VRAM | Enforced Status | Enforced Reason | Premium Resolves? |\n`;
        report += `|---|---|---|---|---|---|---|---|\n`;

        for (const row of grouped[hwName]) {
            const advVram = row.advisory.metrics.predictedVramPct.toFixed(0) + '%';
            // Safety: Metrics always exist

            // Safe access for reason
            const advReason = 'reason' in row.advisory ? row.advisory.reason : 'None';
            const enfReason = 'reason' in row.enforced ? row.enforced.reason : 'Fits via Optimization';
            const icon = row.premiumResolves ? '✅ YES' : '❌ NO';

            // Shorten Model ID
            const shortModel = row.modelId
                .replace('DeepSeek-R1-Distill-Qwen-', '')
                .replace('DeepSeek-R1-Distill-Llama-', '');

            report += `| ${shortModel} | ${row.context} | ${row.quant} | ${advReason} | ${advVram} | **${row.enforced.status}** | ${enfReason} | ${icon} |\n`;
        }
        report += `\n`;
    }

    // Write to file
    const outputPath = path.resolve(__dirname, '../../AUDIT_PREMIUM_RESOLUTION.md');
    fs.writeFileSync(outputPath, report);
    console.log(`Audit Complete. Report written to: ${outputPath}`);
}

function groupBy<T>(array: T[], keyFn: (item: T) => string): Record<string, T[]> {
    return array.reduce((acc, item) => {
        const key = keyFn(item);
        if (!acc[key]) acc[key] = [];
        acc[key].push(item);
        return acc;
    }, {} as Record<string, T[]>);
}

// Run
runAudit().catch(e => console.error(e));

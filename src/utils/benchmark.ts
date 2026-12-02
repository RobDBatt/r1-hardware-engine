export interface BenchmarkInput {
    tag: string;
    context: number;
    predictedTPS: number;
    predictedVramGB: number;
    evalCount?: number;
    evalDurationNs?: number;
    /** From Ollama's /api/ps while the model is loaded. */
    sizeBytes: number;
    sizeVramBytes: number;
}

export interface BenchmarkResult {
    tag: string;
    context: number;
    measuredTPS: number;
    predictedTPS: number;
    /** (measured - predicted) / predicted. Positive = faster than predicted. */
    tpsError: number;
    measuredVramGB: number;
    predictedVramGB: number;
    vramError: number;
    /** Share of the loaded model Ollama actually put in VRAM. */
    gpuShare: number;
}

const GB = 1024 ** 3;

export function compareBenchmark(i: BenchmarkInput): BenchmarkResult | undefined {
    if (!i.evalCount || !i.evalDurationNs || i.evalDurationNs <= 0) return undefined;
    const measuredTPS = i.evalCount / (i.evalDurationNs / 1e9);
    const measuredVramGB = i.sizeVramBytes / GB;
    return {
        tag: i.tag,
        context: i.context,
        measuredTPS,
        predictedTPS: i.predictedTPS,
        tpsError: i.predictedTPS > 0 ? (measuredTPS - i.predictedTPS) / i.predictedTPS : NaN,
        measuredVramGB,
        predictedVramGB: i.predictedVramGB,
        vramError: i.predictedVramGB > 0 ? (measuredVramGB - i.predictedVramGB) / i.predictedVramGB : NaN,
        gpuShare: i.sizeBytes > 0 ? i.sizeVramBytes / i.sizeBytes : 0,
    };
}

const pct = (x: number) => (isFinite(x) ? `${x >= 0 ? '+' : ''}${(x * 100).toFixed(0)}%` : 'n/a');

/** Plain-text report suitable for pasting into a GitHub issue. */
export function formatBenchmark(r: BenchmarkResult, hardware: string): string {
    return [
        `### Measured vs predicted — ${r.tag}`,
        '',
        `Hardware: ${hardware}`,
        `Context: ${r.context}`,
        '',
        '| | Predicted | Measured | Error |',
        '|---|---|---|---|',
        `| Speed (tok/s) | ${r.predictedTPS.toFixed(1)} | ${r.measuredTPS.toFixed(1)} | ${pct(r.tpsError)} |`,
        `| Memory in VRAM (GB) | ${r.predictedVramGB.toFixed(1)} | ${r.measuredVramGB.toFixed(1)} | ${pct(r.vramError)} |`,
        '',
        `Share of model in VRAM: ${(r.gpuShare * 100).toFixed(0)}%`,
    ].join('\n');
}

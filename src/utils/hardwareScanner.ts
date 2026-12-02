import { exec } from 'child_process';
import { promisify } from 'util';
import * as os from 'os';
// NOTE: 'vscode' is intentionally NOT imported at module scope. Everything in
// this file except reportPerformance() is pure hardware-detection logic with
// no VS Code dependency, which is what lets it run under plain Node (e.g. in
// the self-tests and CI) instead of only inside the extension host. The one
// method that needs the VS Code API loads it lazily, on demand.

const execAsync = promisify(exec);

export interface HardwareStats {
    vramTotalGB: number;
    vramAvailableGB: number;
    gpuModel: string;
    isAppleSilicon: boolean;
    memoryBandwidthGBs?: number;
}

/**
 * Memory bandwidth in GB/s for an NVIDIA card, from its name as nvidia-smi
 * reports it. These are the published figures for the common models; anything
 * unrecognised gets a deliberately low default so estimates err slow.
 * Order matters: a longer name must be tested before the shorter one it contains.
 */
export function estimateNvidiaBandwidth(name: string): number {
    const table: Array<[RegExp, number]> = [
        [/5090/, 1792], [/5080/, 960], [/5070 Ti/, 896], [/5070/, 672], [/5060/, 448],
        [/4090/, 1008], [/4080/, 717],
        [/4070 Ti SUPER/i, 672], [/4070 Ti/, 504], [/4070/, 504], [/4060 Ti/, 288], [/4060/, 272],
        [/3090/, 936], [/3080 Ti/, 912], [/3080/, 760], [/3070/, 448], [/3060 Ti/, 448], [/3060/, 360],
        [/A100/, 1555], [/H100/, 3350],
    ];
    for (const [re, bw] of table) if (re.test(name)) return bw;
    return 100;
}

export class HardwareScanner {
    /**
     * Legacy method for structured stats.
     */
    static async scan(): Promise<HardwareStats> {
        const platform = os.platform();
        if (platform === 'win32' || platform === 'linux') {
            return await this.scanNvidia();
        } else if (platform === 'darwin') {
            return await this.scanMac();
        } else {
            return this.getFallbackStats();
        }
    }

    /**
     * Primary API matching the MCP server requirements.
     */
    static async getVRAM(): Promise<{ total: number, free: number, bandwidth: number, gpuModel: string, unified: boolean }> {
        const platform = os.platform();
        let stats: HardwareStats;

        if (platform === 'win32' || platform === 'linux') {
            stats = await this.scanNvidia();
        } else if (platform === 'darwin') {
            stats = await this.scanMac();
        } else {
            stats = this.getFallbackStats();
        }

        return {
            total: stats.vramTotalGB,
            free: stats.vramAvailableGB,
            bandwidth: stats.memoryBandwidthGBs || 50, // Default heuristic
            gpuModel: stats.gpuModel,
            // Apple Silicon: the GPU's memory and the system's RAM are one pool
            unified: stats.isAppleSilicon
        };
    }

    private static async scanNvidia(): Promise<HardwareStats> {
        try {
            const { stdout } = await execAsync('nvidia-smi --query-gpu=name,memory.total,memory.free --format=csv,noheader,nounits');
            const lines = stdout.trim().split('\n');
            if (lines.length === 0 || !lines[0].includes(',')) {
                throw new Error('Invalid nvidia-smi output');
            }

            const [name, total, free] = lines[0].split(',').map(s => s.trim());
            const vramTotalGB = parseFloat(total) / 1024;

            const bandwidth = estimateNvidiaBandwidth(name);

            return {
                vramTotalGB,
                vramAvailableGB: parseFloat(free) / 1024,
                gpuModel: name,
                isAppleSilicon: false,
                memoryBandwidthGBs: bandwidth
            };
        } catch (error) {
            console.error('NVIDIA-SMI failed:', error);
            // Fallback to CPU RAM if no NVIDIA GPU found
            return this.getFallbackStats();
        }
    }

    private static async scanMac(): Promise<HardwareStats> {
        try {
            // Check if Apple Silicon
            const { stdout: cpuInfo } = await execAsync('sysctl -n machdep.cpu.brand_string');
            const isAppleSilicon = cpuInfo.includes('Apple');

            // Get total memory (Unified Memory for Apple Silicon)
            const { stdout: memInfo } = await execAsync('sysctl -n hw.memsize');
            const totalMemoryGB = parseInt(memInfo) / (1024 ** 3);

            // Get GPU info
            const { stdout: gpuInfo } = await execAsync('system_profiler SPDisplaysDataType');
            const gpuLines = gpuInfo.split('\n');
            const gpuModel = gpuLines.find(line => line.includes('Chipset Model'))?.split(':')[1].trim() || 'Apple GPU';

            // Bandwidth heuristic for Apple Silicon
            let bandwidth = 100; // Base default
            if (gpuModel.includes('Ultra')) bandwidth = 800;
            else if (gpuModel.includes('Max')) bandwidth = 400;
            else if (gpuModel.includes('Pro')) bandwidth = 200;

            return {
                vramTotalGB: totalMemoryGB, // Apple Silicon uses Unified Memory
                vramAvailableGB: totalMemoryGB * 0.7, // Heuristic: ~70% available for LLM
                gpuModel: gpuModel,
                isAppleSilicon: isAppleSilicon,
                memoryBandwidthGBs: bandwidth
            };
        } catch (error) {
            console.error('Mac hardware scan failed:', error);
            return this.getFallbackStats();
        }
    }

    private static _anomalyReported = false;

    /**
     * Detects unusual performance drops and encourages community reporting.
     */
    static async reportPerformance(tps: number, ttft: number) {
        if (this._anomalyReported) return;

        const stats = await this.scan();
        const isHighEnd = stats.gpuModel.includes('3090') ||
            stats.gpuModel.includes('4090') ||
            stats.gpuModel.includes('A100') ||
            stats.gpuModel.includes('M2 Max') ||
            stats.gpuModel.includes('M3 Max');

        if (isHighEnd && (tps < 2 || ttft > 10)) {
            this._anomalyReported = true;
            /* Editor-only affordance. This module is also bundled into the
               standalone MCP server, where there is no extension host and no
               window to prompt in. The .catch lets esbuild leave `vscode`
               unresolved in that build, and this no-ops at runtime. */
            const vscode = await import('vscode').catch(() => null);
            if (!vscode) return;
            const selection = await vscode.window.showInformationMessage(
                "Unusual performance detected. Help us tune the heuristics for your hardware by sharing a report.",
                "Share Report"
            );

            if (selection === "Share Report") {
                vscode.env.openExternal(vscode.Uri.parse('https://github.com/RobDBatt/r1-hardware-engine/issues/new?template=hardware_report.md'));
            }
        }
    }

    private static getFallbackStats(): HardwareStats {
        return {
            vramTotalGB: 0,
            vramAvailableGB: 0,
            gpuModel: 'N/A (CPU Only)',
            isAppleSilicon: false
        };
    }
}

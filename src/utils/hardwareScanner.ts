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
    static async getVRAM(): Promise<{ total: number, free: number, bandwidth: number, gpuModel: string }> {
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
            gpuModel: stats.gpuModel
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

            // Heuristic for memory bandwidth based on model names
            let bandwidth = 100; // Default
            if (name.includes('4090')) bandwidth = 1008;
            else if (name.includes('3090')) bandwidth = 936;
            else if (name.includes('4080')) bandwidth = 716;
            else if (name.includes('3080')) bandwidth = 760;
            else if (name.includes('A100')) bandwidth = 1555;
            else if (name.includes('H100')) bandwidth = 3350;
            else if (name.includes('4070')) bandwidth = 256;
            else if (name.includes('4060')) bandwidth = 256;
            else if (name.includes('4050')) bandwidth = 192;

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

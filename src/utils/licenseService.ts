import * as vscode from 'vscode';
import { AuthorityMode } from '../types/authority';

/**
 * R1 Hardware Engine is fully free and open-source — there is no paid tier.
 * This service is kept as a thin, always-unlocked stub so the rest of the
 * codebase (dashboard, authority engine, MCP server) doesn't need to special
 * case licensing. The engine always runs in its best ("ENFORCED") mode with
 * the full model library available to everyone.
 */
export class LicenseService {
    static async init(_context: vscode.ExtensionContext): Promise<void> {
        await vscode.commands.executeCommand('setContext', 'r1hardware.isPro', true);
    }

    static isPro(): boolean {
        return true;
    }

    static async getAuthorityMode(): Promise<AuthorityMode> {
        return "ENFORCED";
    }

    static async isProAsync(): Promise<boolean> {
        return true;
    }

    /** Everyone gets 4-bit Quantized MLA Cache (doubling context window). */
    static getKVBytesPerParam(_isPro: boolean = true): number {
        return 0.5;
    }

    static getCapabilities(_isPro: boolean = true) {
        return {
            kvQuantization: "active",
            autoOrchestration: "active",
            sovereignAudit: "active",
            modelLibrary: "full",
        };
    }
}

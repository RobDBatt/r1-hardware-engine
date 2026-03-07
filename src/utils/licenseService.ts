import * as vscode from 'vscode';
import { AuthorityMode } from '../types/authority';
import { LicenseManager } from './licenseManager';

export class LicenseService {
    private static _secrets: vscode.SecretStorage;
    private static readonly LICENSE_KEY = 'r1_hardware_license_token';

    // v1.1 — runtime Pro state (hydrated via init())
    private static _isPro: boolean = false;
    private static _context: vscode.ExtensionContext | undefined;

    static async init(context: vscode.ExtensionContext): Promise<void> {
        this._secrets = context.secrets;
        this._context = context;
        // Hydrate Pro state from encrypted secrets (new LicenseManager flow)
        this._isPro = await LicenseManager.isProActive(context);
        await vscode.commands.executeCommand('setContext', 'r1hardware.isPro', this._isPro);
    }

    // ── v1.1 sync helpers ─────────────────────────────────────────────────

    /** Synchronous Pro check — use after init() has been awaited. */
    static isPro(): boolean {
        return this._isPro;
    }

    /** Called after successful key activation to update runtime state. */
    static setProActive(value: boolean): void {
        this._isPro = value;
    }

    // ── Legacy API (preserved for existing codebase) ─────────────────────

    /**
     * Determines whether the engine runs in ADVISORY (free) or ENFORCED (premium) mode.
     * This is the source of truth for the MCP server.
     */
    static async getAuthorityMode(): Promise<AuthorityMode> {
        if (!this._secrets) return "ADVISORY";
        const token = await this._secrets.get(this.LICENSE_KEY);
        if (this.verifyLicenseToken(token)) return "ENFORCED";
        // Also check new LicenseManager secrets key
        if (this._isPro) return "ENFORCED";
        return "ADVISORY";
    }

    static async setLicenseToken(token: string): Promise<void> {
        if (this._secrets) {
            await this._secrets.store(this.LICENSE_KEY, token);
        }
    }

    static async clearLicenseToken(): Promise<void> {
        if (this._secrets) {
            await this._secrets.delete(this.LICENSE_KEY);
        }
    }

    /**
     * Verifies the token format.
     */
    static verifyLicenseToken(token: string | undefined): boolean {
        if (!token) return false;
        return /^R1-PRO-[A-Z0-9]{8}$/.test(token);
    }

    /**
     * Async Pro check — backward compat.
     */
    static async isProAsync(): Promise<boolean> {
        return (await this.getAuthorityMode()) === "ENFORCED";
    }

    /**
     * Pro users get 4-bit Quantized MLA Cache (doubling context window)
     */
    static getKVBytesPerParam(isPro: boolean): number {
        return isPro ? 0.5 : 2.0;
    }

    static getCapabilities(isPro: boolean) {
        return {
            kvQuantization: isPro ? "active" : "pro-only",
            autoOrchestration: isPro ? "active" : "pro-only",
            sovereignAudit: "active",
            modelLibrary: isPro ? "full" : "r1-only",
        };
    }
}

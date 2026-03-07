import * as vscode from 'vscode';

/**
 * Manages mostly-anonymous, local-only counters for engineering insights.
 * STRICTLY NO NETWORK CALLS. NO EXPORTS. NO PII.
 */
export class LocalTelemetry {
    private static _globalState: vscode.Memento;
    private static readonly KEY_PREMIUM_CROSSING = 'r1.authority.premiumCrossingPointCount';

    static init(context: vscode.ExtensionContext) {
        this._globalState = context.globalState;

        // Dev-only visibility check
        if (process.env.NODE_ENV === 'development') {
            const count = this.getPremiumCrossingPointCount();
            console.log(`[Dev] Local Telemetry - Premium Crossing Points Hit: ${count}`);
        }
    }

    /**
     * Increments the "Premium Crossing Point" counter.
     * This tracks how often a legitimate safety-deny in Free mode
     * could have been resolved by Premium mode.
     */
    static incrementPremiumCrossingPoint() {
        if (!this._globalState) return;

        const current = this.getPremiumCrossingPointCount();
        this._globalState.update(this.KEY_PREMIUM_CROSSING, current + 1);
    }

    static getPremiumCrossingPointCount(): number {
        if (!this._globalState) return 0;
        return this._globalState.get<number>(this.KEY_PREMIUM_CROSSING, 0);
    }

    // For testing/reset purposes if needed locally
    static async resetMetrics() {
        if (this._globalState) {
            await this._globalState.update(this.KEY_PREMIUM_CROSSING, 0);
        }
    }

    static getSnapshot() {
        return {
            premiumCrossingPointCount: this.getPremiumCrossingPointCount()
        };
    }
}

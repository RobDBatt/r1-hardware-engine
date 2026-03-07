
/**
 * In-memory guard to prevent double-counting telemetry events 
 * due to rapid retries, UI refreshes, or aggressive re-evaluation.
 * 
 * DESIGN:
 * - In-memory only (dies with VS Code window reload)
 * - Short TTL (Time-To-Live)
 * - Uses coarse, non-identifying keys
 */
export class TelemetryGuard {
    private static _lastSeenBuffer: Map<string, number> = new Map();
    private static readonly TTL_MS = 5000;
    private static readonly MAX_ENTRIES = 100; // Prevent memory leak

    /**
     * Determines if an event should be counted based on a unique key.
     * Returns true if the key has NOT been seen recently.
     * Updates the last seen timestamp if returning true.
     */
    static shouldCount(key: string): boolean {
        const now = Date.now();
        this._cleanup(now);

        const lastSeen = this._lastSeenBuffer.get(key);
        if (lastSeen && (now - lastSeen < this.TTL_MS)) {
            // Seen recently -> suppress
            return false;
        }

        // New or expired -> record and allow
        // Enforce max size (FIFO-ish purge if full, simplistic)
        if (this._lastSeenBuffer.size >= this.MAX_ENTRIES) {
            const firstKey = this._lastSeenBuffer.keys().next().value;
            if (firstKey) this._lastSeenBuffer.delete(firstKey);
        }

        this._lastSeenBuffer.set(key, now);
        return true;
    }

    private static _cleanup(now: number) {
        // Opportunistic cleanup: if map gets big, iterate and purge
        if (this._lastSeenBuffer.size > 20) {
            for (const [key, time] of this._lastSeenBuffer.entries()) {
                if (now - time > this.TTL_MS) {
                    this._lastSeenBuffer.delete(key);
                }
            }
        }
    }

    /**
     * Generate a safe, non-identifying key for telemetry deduplication.
     */
    static generateKey(req: { modelId: string, context: number, quant: string }, hw: { freeRGB: number, totalRGB: number }): string {
        // Round HW to coarse buckets to avoid fingerprinting
        const free = Math.round(hw.freeRGB * 10) / 10;
        const total = Math.round(hw.totalRGB);
        return `${req.modelId}|${req.context}|${req.quant}|v:${free}|t:${total}`;
    }
}

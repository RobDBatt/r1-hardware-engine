import * as http from 'http';

const OLLAMA_HOST = '127.0.0.1';
const OLLAMA_PORT = 11434;
const REQUEST_TIMEOUT_MS = 4000;

function request(path: string, method: 'GET' | 'POST', body?: unknown, timeoutMs = REQUEST_TIMEOUT_MS): Promise<{ status: number, body: string }> {
    return new Promise((resolve, reject) => {
        const payload = body ? JSON.stringify(body) : undefined;
        const req = http.request(
            {
                host: OLLAMA_HOST,
                port: OLLAMA_PORT,
                path,
                method,
                headers: payload
                    ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) }
                    : undefined,
                timeout: timeoutMs
            },
            (res) => {
                let data = '';
                res.on('data', (chunk) => { data += chunk; });
                res.on('end', () => resolve({ status: res.statusCode || 0, body: data }));
            }
        );

        req.on('timeout', () => {
            req.destroy(new Error('Ollama request timed out'));
        });
        req.on('error', (err) => reject(err));

        if (payload) req.write(payload);
        req.end();
    });
}

export interface OllamaGenerateResult {
    ok: boolean;
    response?: string;
    error?: string;
}

export class OllamaClient {
    /**
     * True if a local Ollama server is reachable. This is a real network
     * check — not a guess — so callers can tell the difference between
     * "Ollama isn't running" and "the model won't fit."
     */
    static async isAvailable(): Promise<boolean> {
        try {
            const res = await request('/api/tags', 'GET', undefined, 1500);
            return res.status === 200;
        } catch {
            return false;
        }
    }

    /**
     * Local model tags Ollama already has pulled, so we can tell a user
     * "you need to `ollama pull <tag>` first" instead of failing silently.
     */
    static async listInstalledTags(): Promise<string[]> {
        try {
            const res = await request('/api/tags', 'GET');
            if (res.status !== 200) return [];
            const parsed = JSON.parse(res.body) as { models?: Array<{ name: string }> };
            return (parsed.models || []).map(m => m.name);
        } catch {
            return [];
        }
    }

    /**
     * Actually loads and runs the model via Ollama's HTTP API. This is the
     * real execution path — if this call never happens, nothing was ever
     * loaded into VRAM. Enforcement means gating THIS call, not just
     * reporting a decision alongside it.
     */
    static async generate(modelTag: string, prompt: string, numCtx: number): Promise<OllamaGenerateResult> {
        try {
            const res = await request('/api/generate', 'POST', {
                model: modelTag,
                prompt,
                stream: false,
                options: { num_ctx: numCtx }
            }, 120000); // model load + generation can legitimately take a while

            if (res.status === 404) {
                return { ok: false, error: `Model "${modelTag}" is not pulled locally. Run: ollama pull ${modelTag}` };
            }
            if (res.status !== 200) {
                return { ok: false, error: `Ollama returned HTTP ${res.status}: ${res.body.slice(0, 300)}` };
            }

            const parsed = JSON.parse(res.body) as { response?: string; error?: string };
            if (parsed.error) {
                return { ok: false, error: parsed.error };
            }
            return { ok: true, response: parsed.response };
        } catch (err) {
            return { ok: false, error: err instanceof Error ? err.message : String(err) };
        }
    }
}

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

export interface OllamaTimedResult {
    ok: boolean;
    error?: string;
    /** Generated tokens and the time Ollama spent generating them, as Ollama reports them. */
    evalCount?: number;
    evalDurationNs?: number;
}

export interface OllamaRunning {
    name: string;
    sizeBytes: number;
    sizeVramBytes: number;
    contextLength?: number;
}

export interface OllamaInstalled {
    name: string;
    sizeBytes: number;
    parameterSize?: string;
    quantization?: string;
    family?: string;
}

export interface OllamaShow {
    /** `general.architecture` plus the architecture-prefixed fields we need. */
    modelInfo: Record<string, unknown>;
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

    static async listInstalled(): Promise<OllamaInstalled[]> {
        try {
            const res = await request('/api/tags', 'GET');
            if (res.status !== 200) return [];
            return parseInstalled(JSON.parse(res.body));
        } catch {
            return [];
        }
    }

    static async show(tag: string): Promise<OllamaShow | undefined> {
        try {
            const res = await request('/api/show', 'POST', { model: tag });
            if (res.status !== 200) return undefined;
            const parsed = JSON.parse(res.body) as { model_info?: Record<string, unknown> };
            return parsed.model_info ? { modelInfo: parsed.model_info } : undefined;
        } catch {
            return undefined;
        }
    }

    /** Models Ollama currently has loaded, with how much of each is really in VRAM. */
    static async running(): Promise<OllamaRunning[]> {
        try {
            const res = await request('/api/ps', 'GET');
            if (res.status !== 200) return [];
            return parseRunning(JSON.parse(res.body));
        } catch {
            return [];
        }
    }

    /** One generation with Ollama's own timing, for measuring real speed. */
    static async generateTimed(modelTag: string, prompt: string, numCtx: number, numPredict: number): Promise<OllamaTimedResult> {
        try {
            const res = await request('/api/generate', 'POST', {
                model: modelTag,
                prompt,
                stream: false,
                options: { num_ctx: numCtx, num_predict: numPredict }
            }, 300000);
            if (res.status !== 200) return { ok: false, error: `Ollama returned HTTP ${res.status}: ${res.body.slice(0, 200)}` };
            const p = JSON.parse(res.body) as { eval_count?: number; eval_duration?: number; error?: string };
            if (p.error) return { ok: false, error: p.error };
            return { ok: true, evalCount: p.eval_count, evalDurationNs: p.eval_duration };
        } catch (err) {
            return { ok: false, error: err instanceof Error ? err.message : String(err) };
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

export function parseInstalled(json: any): OllamaInstalled[] {
    const models = Array.isArray(json?.models) ? json.models : [];
    return models
        .filter((m: any) => typeof m?.name === 'string' && typeof m?.size === 'number')
        .map((m: any) => ({
            name: m.name,
            sizeBytes: m.size,
            parameterSize: m.details?.parameter_size,
            quantization: m.details?.quantization_level,
            family: m.details?.family,
        }));
}

export function parseRunning(json: any): OllamaRunning[] {
    const models = Array.isArray(json?.models) ? json.models : [];
    return models
        .filter((m: any) => typeof m?.name === 'string')
        .map((m: any) => ({
            name: m.name,
            sizeBytes: Number(m.size) || 0,
            sizeVramBytes: Number(m.size_vram) || 0,
            contextLength: typeof m.context_length === 'number' ? m.context_length : undefined,
        }));
}

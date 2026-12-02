export type KvCacheType = 'f16' | 'q8_0' | 'q4_0' | 'unknown';

/**
 * Reads OLLAMA_KV_CACHE_TYPE out of a process environment dump (the text
 * `ps eww` prints). Ollama applies the setting server-wide, so what matters is
 * what the *running server* was started with, not what the shell has now.
 * 'unknown' means "could not tell" — never treated as "not set".
 */
export function parseKvCacheType(envText: string): KvCacheType {
    if (!envText) return 'unknown';
    const m = envText.match(/OLLAMA_KV_CACHE_TYPE=(\S+)/);
    if (!m) return 'f16'; // the server's default when the variable is absent
    const v = m[1].toLowerCase();
    return v === 'q8_0' || v === 'q4_0' || v === 'f16' ? v : 'unknown';
}

export function flashAttentionOn(envText: string): boolean {
    const m = envText.match(/OLLAMA_FLASH_ATTENTION=(\S+)/);
    return !!m && (m[1] === '1' || m[1].toLowerCase() === 'true');
}

/** What to do to make a 4-bit KV cache real on this OS. Text only — the extension cannot set a server's environment. */
export function kvSetupInstructions(platform: NodeJS.Platform): { title: string; commands: string[] } {
    if (platform === 'darwin') {
        return {
            title: 'macOS (Ollama app)',
            commands: [
                'launchctl setenv OLLAMA_FLASH_ATTENTION 1',
                'launchctl setenv OLLAMA_KV_CACHE_TYPE q4_0',
                '# then quit and reopen the Ollama app',
            ],
        };
    }
    if (platform === 'win32') {
        return {
            title: 'Windows',
            commands: [
                'setx OLLAMA_FLASH_ATTENTION 1',
                'setx OLLAMA_KV_CACHE_TYPE q4_0',
                '# then quit Ollama from the tray and start it again',
            ],
        };
    }
    return {
        title: 'Linux (systemd)',
        commands: [
            'sudo systemctl edit ollama.service   # add under [Service]:',
            '#   Environment="OLLAMA_FLASH_ATTENTION=1"',
            '#   Environment="OLLAMA_KV_CACHE_TYPE=q4_0"',
            'sudo systemctl restart ollama',
        ],
    };
}

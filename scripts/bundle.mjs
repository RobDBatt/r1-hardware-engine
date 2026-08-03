import esbuild from "esbuild";

const shared = {
    bundle: true,
    platform: "node",
    format: "cjs",
    target: "node18",
    sourcemap: true,
    logLevel: "info",
};

// The VS Code extension. `vscode` is supplied by the host at runtime.
await esbuild.build({
    ...shared,
    entryPoints: ["src/extension.ts"],
    outfile: "out/extension.js",
    external: ["vscode"],
});

// The standalone MCP server, spawned over stdio by agents that are separate
// processes (Claude Code, Cursor). Note there is no `external: ["vscode"]`
// here — the MCP dependency chain must stay free of the editor API, and this
// build fails loudly if that ever stops being true.
await esbuild.build({
    ...shared,
    entryPoints: ["src/mcp/standalone.ts"],
    outfile: "out/mcp-server.js",
    banner: { js: "#!/usr/bin/env node" },
});

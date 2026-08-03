/**
 * Standalone MCP entry point.
 *
 * The extension also constructs HardwareMcpServer during activate(), but that
 * instance is unreachable: a stdio transport started inside the VS Code
 * extension host is bound to a pipe VS Code owns, so no MCP client can speak
 * to it. Agents that are separate processes — Claude Code, Cursor — need a
 * server they can spawn themselves. That is this file.
 *
 * Bundled to out/mcp-server.js and exposed as the `r1-hardware-mcp` bin.
 *
 * Nothing here may write to stdout: the client parses it as JSON-RPC. All
 * diagnostics go to stderr.
 */
import { HardwareMcpServer } from './hardwareMcpServer';

async function main() {
    const server = new HardwareMcpServer();

    /* Interventions have nowhere to surface outside the editor — there is no
       VS Code UX to bridge to — so they are logged to stderr where a client
       will show them as server output rather than swallowing them. */
    server.onIntervention(event => {
        console.error('[r1] intervention: ' + event.decision.status
            + ' for ' + event.originalRequest.modelId);
    });

    await server.run();
}

main().catch((err: unknown) => {
    console.error('[r1] MCP server failed to start:', err);
    process.exit(1);
});

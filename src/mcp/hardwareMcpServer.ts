import { Server } from "@modelcontextprotocol/sdk/server";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
    CallToolRequestSchema,
    ListToolsRequestSchema
} from "@modelcontextprotocol/sdk/types.js";
import { HardwareScanner } from "../utils/hardwareScanner";
import { AuthorityInterventionEvent, AuthorityMode } from "../types/authority";
import { evaluateAuthorityDecision } from "../utils/authorityEngine";

export class HardwareMcpServer {
    private server: Server;
    private _interventionListener?: (e: AuthorityInterventionEvent) => void;

    constructor() {
        this.server = new Server(
            { name: "antigravity-gpu-optimizer", version: "1.3.0" },
            { capabilities: { tools: {} } }
        );

        this.setupHandlers();
    }

    public onIntervention(listener: (e: AuthorityInterventionEvent) => void) {
        this._interventionListener = listener;
    }

    private getAuthorityMode(): AuthorityMode {
        return (process.env.R1_AUTH_MODE as AuthorityMode) || "ADVISORY";
    }

    private setupHandlers() {
        this.server.setRequestHandler(ListToolsRequestSchema, async () => ({
            tools: [
                {
                    name: "enforce_hardware_authority",
                    description: "Authoritative resource check. Returns ALLOW, DOWNGRADED, or DENY with enforced config.",
                    inputSchema: {
                        type: "object",
                        properties: {
                            modelId: { type: "string" },
                            targetContext: { type: "number" },
                            quantPreference: { type: "string" },
                            preferGpuOnly: { type: "boolean" }
                        },
                        required: ["modelId", "targetContext"]
                    }
                }
            ]
        }));

        this.server.setRequestHandler(CallToolRequestSchema, async (request) => {
            if (request.params.name !== "enforce_hardware_authority") {
                throw new Error("Tool not found");
            }

            const args = request.params.arguments as {
                modelId: string;
                targetContext: number;
                quantPreference?: string;
                preferGpuOnly?: boolean;
            };

            const hardware = await HardwareScanner.getVRAM();
            const mode = this.getAuthorityMode();

            // Execute Decision Engine
            const decision = evaluateAuthorityDecision(
                {
                    modelId: args.modelId,
                    targetContext: args.targetContext,
                    quantPreference: args.quantPreference
                },
                hardware,
                mode
            );

            // Construct Intervention Event if needed
            if ((decision.status === "DOWNGRADED" || decision.status === "DENY") && this._interventionListener) {
                const event: AuthorityInterventionEvent = {
                    timestamp: Date.now(),
                    severity: decision.status === "DENY" ? (mode === "ENFORCED" ? "critical" : "warning") : "warning",
                    originalRequest: args,
                    decision: decision,
                    authorityMode: mode,
                    // Legacy compat
                    reason: 'reason' in decision ? decision.reason : "Unknown",
                    predictedFailure: `VRAM Usage: ${decision.metrics.predictedVramPct.toFixed(0)}%`
                };

                // Emit asynchronously
                setTimeout(() => this._interventionListener?.(event), 0);
            }

            return {
                content: [{
                    type: "text",
                    text: JSON.stringify(decision, null, 2)
                }]
            };
        });
    }

    async run() {
        const transport = new StdioServerTransport();
        await this.server.connect(transport);
        console.log(`R1 MCP Server running in ${this.getAuthorityMode()} mode.`);
    }
}

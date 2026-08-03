import { Server } from "@modelcontextprotocol/sdk/server";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
    CallToolRequestSchema,
    ListToolsRequestSchema
} from "@modelcontextprotocol/sdk/types.js";
import { HardwareScanner } from "../utils/hardwareScanner";
import { AuthorityInterventionEvent } from "../types/authority";
import { evaluateAuthorityDecision } from "../utils/authorityEngine";
import { runLocalModelGate } from "./runLocalModelGate";

interface ToolArgs {
    modelId: string;
    targetContext: number;
    quantPreference?: string;
    preferGpuOnly?: boolean;
}

export class HardwareMcpServer {
    private server: Server;
    private _interventionListener?: (e: AuthorityInterventionEvent) => void;

    constructor() {
        this.server = new Server(
            { name: "r1-hardware-engine", version: "1.4.0" },
            { capabilities: { tools: {} } }
        );

        this.setupHandlers();
    }

    public onIntervention(listener: (e: AuthorityInterventionEvent) => void) {
        this._interventionListener = listener;
    }

    private inputSchema() {
        return {
            type: "object" as const,
            properties: {
                modelId: { type: "string" },
                targetContext: { type: "number" },
                quantPreference: { type: "string" },
                preferGpuOnly: { type: "boolean" }
            },
            required: ["modelId", "targetContext"]
        };
    }

    private setupHandlers() {
        this.server.setRequestHandler(ListToolsRequestSchema, async () => ({
            tools: [
                {
                    name: "check_hardware_fit",
                    description:
                        "Predicts whether a model configuration will fit and run safely on this machine's " +
                        "GPU/VRAM. Read-only — does NOT load or run anything. Returns ALLOW, DOWNGRADED " +
                        "(with a safe fallback config), or DENY (with the reason). Use this when you just " +
                        "want the prediction, e.g. to reason about which model/context to pick.",
                    inputSchema: this.inputSchema()
                },
                {
                    name: "run_local_model",
                    description:
                        "Checks hardware fit AND, if the configuration is safe (ALLOW or DOWNGRADED), " +
                        "actually launches the model via a locally running Ollama instance using the " +
                        "enforced (possibly downgraded) config. If the decision is DENY, this tool refuses " +
                        "to launch anything — it does not proceed. This is a real hard gate, not advisory: " +
                        "there is no separate 'launch' path that bypasses the check. Requires Ollama running " +
                        "locally with the target model already pulled; if Ollama isn't available or the model " +
                        "has no known Ollama tag, this returns launched:false with the enforced config so you " +
                        "can run it yourself with a different backend.",
                    inputSchema: this.inputSchema()
                }
            ]
        }));

        this.server.setRequestHandler(CallToolRequestSchema, async (request) => {
            const name = request.params.name;
            if (name !== "check_hardware_fit" && name !== "run_local_model") {
                throw new Error("Tool not found");
            }

            const args = request.params.arguments as unknown as ToolArgs;

            // check_hardware_fit: pure prediction, no execution, no gate to test.
            if (name === "check_hardware_fit") {
                const hardware = await HardwareScanner.getVRAM();
                const decision = evaluateAuthorityDecision(
                    {
                        modelId: args.modelId,
                        targetContext: args.targetContext,
                        quantPreference: args.quantPreference
                    },
                    hardware
                );
                this.maybeBroadcast(decision, args);
                return {
                    content: [{ type: "text", text: JSON.stringify(decision, null, 2) }]
                };
            }

            // run_local_model: routed through the shared gate so the same
            // DENY-never-launches guarantee is exercised in tests.
            const result = await runLocalModelGate({
                modelId: args.modelId,
                targetContext: args.targetContext,
                quantPreference: args.quantPreference
            });
            this.maybeBroadcast(result.decision, args);

            return {
                content: [{ type: "text", text: JSON.stringify(result, null, 2) }]
            };
        });
    }

    private maybeBroadcast(decision: AuthorityInterventionEvent['decision'], args: ToolArgs) {
        if ((decision.status === "DOWNGRADED" || decision.status === "DENY") && this._interventionListener) {
            const event: AuthorityInterventionEvent = {
                timestamp: Date.now(),
                severity: decision.status === "DENY" ? "critical" : "warning",
                originalRequest: args,
                decision: decision,
                authorityMode: "ENFORCED",
                reason: 'reason' in decision ? decision.reason : "Unknown",
                predictedFailure: `VRAM Usage: ${decision.metrics.predictedVramPct.toFixed(0)}%`
            };
            setTimeout(() => this._interventionListener?.(event), 0);
        }
    }

    async run() {
        const transport = new StdioServerTransport();
        await this.server.connect(transport);
        /* stderr, never stdout. On a stdio transport the client reads stdout as
           newline-delimited JSON-RPC, so a plain console.log injects a
           non-protocol line into the stream and breaks the session. */
        console.error(`R1 MCP Server running.`);
    }
}

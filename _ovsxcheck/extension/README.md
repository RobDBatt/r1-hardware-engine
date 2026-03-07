# R1 Hardware Engine
**Local-First Hardware Orchestration for High-Performance AI**

R1 Hardware Engine predicts AI model performance based on your local hardware and executes workloads entirely on-device.
It estimates VRAM fit, quantization tiers, and throughput before execution — no cloud required.

---

### **Infrastructure Guarantees**
- **No Telemetry** — No usage, hardware, or model data is collected.
- **Local-Only by Design** — Code and weights never leave your machine.
- **No Background Network Activity** — Network access occurs only during explicit user actions (e.g., license activation or opening external links).

---

### **Core Capabilities**
- **Hardware Autodetection** — GPU VRAM and system memory analysis (CUDA + Apple Silicon).
- **Compatibility Matrix** — Fit analysis across model sizes and quantization tiers.
- **Performance Tiering** — Predicts Optimal / Degraded / Non-Viable execution before load.
- **VRAM Heatmap** — Visualizes current usage and upgrade impact.

### **Advanced Capabilities (Pro)**
- Advanced quantization support (IQ4_XS, Q8_0)
- Multi-GPU load balancing
- Cryptographic execution receipts for compliance
- MCP integration for agent-level hardware awareness

### **Supported Models**
Designed for specialized reasoning models (e.g. DeepSeek-R1 / v3) and general-purpose LLMs.

---

### **Install / Next Step**

[Install via Open VSX](https://open-vsx.org/extension/R1Hardware/r1-hardware-engine) | [Documentation](https://github.com/RobDBatt/r1-hardware-engine/blob/HEAD/docs/architecture.md) | [Source](https://github.com/RobDBatt/r1-hardware-engine)

### Support
- GitHub Issues: https://github.com/RobDBatt/r1-hardware-engine/issues
- Security / Private Contact: security@r1hardware.com

Security issues: see SECURITY.md

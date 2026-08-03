---
# Security Policy

## Reporting a Vulnerability

If you discover a security vulnerability in R1 Hardware Engine, please report it privately.

- Email: security@r1hardware.com
- Subject: Security disclosure – R1 Hardware Engine

Please include:
- A clear description of the issue
- Steps to reproduce (if applicable)
- Potential impact
- Any relevant logs or screenshots

Do not open a public GitHub issue for security-sensitive reports.

---

## Scope

This security policy applies to:
- The R1 Hardware Engine VS Code extension
- Associated local services (e.g. MCP server)
- Project documentation and build artifacts

---

## Data Handling & Trust Model

R1 Hardware Engine is designed as a local-first infrastructure tool.

- No telemetry is collected or transmitted. There are no analytics endpoints, local or remote.
- No user data, model data, or hardware metrics are transmitted off the machine.
- Hardware detection runs locally only (`nvidia-smi` / `sysctl` / `system_profiler`), with no network activity.
- The `run_local_model` MCP tool and the dashboard's "Execute" action make an HTTP call to a locally running Ollama instance (`127.0.0.1:11434`) to actually launch a model — this never leaves the machine, but it is a real local network call, not just an external-link open.
- Beyond that, network access only occurs when you explicitly open an external link (e.g. a hardware-upgrade recommendation or the project website).

---

## Disclosure Process

- We will acknowledge receipt of your report as soon as possible.
- We will assess the issue and determine appropriate remediation.
- We aim to release fixes promptly and responsibly.

We appreciate responsible disclosure and collaboration from the community.

---

## Supported Versions

Only the latest published version of R1 Hardware Engine is supported with security updates.

Please keep your extension up to date.
---

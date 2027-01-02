---
guards_spec: "1.1"
mode: enforce
actions:
  publish_package: deny
  deploy: ask
deny_paths:
  - "**/.env"
  - "**/.env.*"
  - "**/*.pem"
  - "**/*.key"
  - "**/*id_rsa*"
  - "**/*id_ed25519*"
  - "secrets/**"
---

# GUARDS.md

Repository guardrails policy for Paracosm (`framerslab/paracosm`). `.github/workflows/guards.yml` validates this policy in CI via `framerslab/guards.md@v1`; to enforce these rules before local coding-agent or MCP tool calls, run `npx guards-md init --hooks` (and optional `npx guards-md lock`).

---
guards_spec: "1.1"
mode: enforce
actions:
  publish_package: deny
  deploy: ask
deny_paths:
  - "**/.env"
  - "**/.env.local"
  - "**/.env.production"
  - "**/.env.development"
  - "**/*.pem"
  - "**/*.key"
  - "**/*id_rsa*"
  - "**/*id_ed25519*"
  - "secrets/**"
---

# GUARDS.md

Repository guardrails for coding agents and MCP tools working on Paracosm (`framerslab/paracosm`).

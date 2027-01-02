---
guards_spec: "1.1"
mode: enforce
actions:
  publish_package: deny
  deploy: ask
deny_paths:
  - "**/.env"
  - "**/.env.*"
  - "!**/.env.example"
  - "**/*.pem"
  - "**/*.key"
  - "secrets/**"
---

# GUARDS.md

Repository guardrails for coding agents and MCP tools working on Paracosm (`framerslab/paracosm`).

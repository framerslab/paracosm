# Provenance of the pictures

Every picture under `sets/` was drawn by an image model from the prompt file named beside it; none was rendered by code, and none is a capture of the built product. The live captures under `live/` are the product itself (version 0.9.1263, 2026-12-06).

- **Engine:** Gemini image generation through the Antigravity CLI's image generator (`gemini-3.1-flash-image`, as its own log names it), one request a picture, on 2026-12-06.
- **The second engine** of a round, Codex's image tool, was not available: `seat missing: codex (weekly limit, resets 2026-12-10 07:27 UTC)`. The round has one drawing engine and says so in `DECISIONS.md`.
- **References** given with each request, by name: `chat-live-dark.png` is `live/chat-1440-dark.png`; `chat-live-light.png` is `live/chat-1440-light.png`; `chat-live-phone-dark.png` is `live/chat-390-dark.png`; `chat-live-phone-light.png` is `live/chat-390-light.png`; `run-tab-dark.png` is `docs/design/sim-frame/1440-dark-free-run.png`; `run-tab-light.png` is `docs/design/sim-frame/1440-light-free-run.png`; `run-tab-phone-dark.png` is `docs/design/sim-frame/390-dark-free-run.png`; `run-tab-phone-light.png` is `docs/design/sim-frame/390-light-free-run.png`; `living-grid-dark.png` is a capture of the live pair of living grids at turn 6 (not in this folder).
- The image route rewrites a prompt before it draws; the prompt files are what was sent.

| Picture | Prompt | References | Drawn | sha256 |
|---|---|---|---|---|
| `sets/gemini/r1/d1-live-refined.jpg` | `prompts/r1-d1-live-refined.txt` | chat-live-dark.png, run-tab-dark.png | 2026-12-06 22:22 UTC | `b29c4f76eb85b3d180db0d36f3c93af71a50578772d0538bb877264e09bf4fa2` |
| `sets/gemini/r1/d2-event-rail.png` | `prompts/r1-d2-event-rail.txt` | chat-live-dark.png, run-tab-dark.png | 2026-12-06 22:20 UTC | `00a9993cc0db58e980dab5e3fc87829b65ee471cf0be299ea21c452edb8c5c61` |
| `sets/gemini/r1/d3-turn-spine.jpg` | `prompts/r1-d3-turn-spine.txt` | chat-live-dark.png, run-tab-dark.png | 2026-12-06 22:23 UTC | `ac1e59ca559fccb0ce90565fad4ea7e118d9c86737bff628a112f644837e9c88` |
| `sets/gemini/r1/d4-grid-roster.png` | `prompts/r1-d4-grid-roster.txt` | chat-live-dark.png, run-tab-dark.png, living-grid-dark.png | 2026-12-06 22:21 UTC | `5d5da1ce9ba4bde20301bf82c0bc53be98bf2d656c33d038c3bb1f3173bf2f8d` |
| `sets/gemini/r1/d5-run-log.jpg` | `prompts/r1-d5-run-log.txt` | chat-live-dark.png, run-tab-dark.png | 2026-12-06 22:23 UTC | `48ddd8f396d79fe8dd08cd30e74574a95aa1c9dc7021fc38e4ea47b74b33f00a` |

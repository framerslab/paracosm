# Provenance of the pictures

Every picture under `sets/` was drawn by an image model from the prompt file named beside it; none was rendered by code, and none is a capture of the built product. The live captures under `live/` are the product itself (version 0.9.1263, 2026-12-06).

- **Engine:** Gemini image generation through the Antigravity CLI's image generator (`gemini-3.1-flash-image`, as its own log names it), one request a picture, on 2026-12-06.
- **The second engine** of a round, Codex's image tool, was not available: `seat missing: codex (weekly limit, resets 2026-12-10 07:27 UTC)`. The round has one drawing engine and says so in `DECISIONS.md`.
- **References** given with each request, by name: `chat-live-dark.png` is `live/chat-1440-dark.png`; `chat-live-light.png` is `live/chat-1440-light.png`; `chat-live-phone-dark.png` is `live/chat-390-dark.png`; `chat-live-phone-light.png` is `live/chat-390-light.png`; `run-tab-dark.png` is `docs/design/sim-frame/1440-dark-free-run.png`; `run-tab-light.png` is `docs/design/sim-frame/1440-light-free-run.png`; `run-tab-phone-dark.png` is `docs/design/sim-frame/390-dark-free-run.png`; `run-tab-phone-light.png` is `docs/design/sim-frame/390-light-free-run.png`; `living-grid-dark.png` is a capture of the live pair of living grids at turn 6 (not in this folder).
- The image route rewrites a prompt before it draws; the prompt files are what was sent.
- Round 3's six prompts (`prompts/r3-*.txt`) were written on 2026-12-06 and not drawn that day: the image quota ran out a second time. Pictures drawn from them later are listed here when they are added.
- Two pictures of round 2 whose names start with `first-` are first drawings that were set aside and drawn again; they are kept and not picked.

| Picture | Prompt | References | Drawn | sha256 |
|---|---|---|---|---|
| `sets/gemini/r1/d1-live-refined.jpg` | `prompts/r1-d1-live-refined.txt` | chat-live-dark.png, run-tab-dark.png | 2026-12-06 22:22 UTC | `b29c4f76eb85b3d180db0d36f3c93af71a50578772d0538bb877264e09bf4fa2` |
| `sets/gemini/r1/d2-event-rail.png` | `prompts/r1-d2-event-rail.txt` | chat-live-dark.png, run-tab-dark.png | 2026-12-06 22:20 UTC | `00a9993cc0db58e980dab5e3fc87829b65ee471cf0be299ea21c452edb8c5c61` |
| `sets/gemini/r1/d3-turn-spine.jpg` | `prompts/r1-d3-turn-spine.txt` | chat-live-dark.png, run-tab-dark.png | 2026-12-06 22:23 UTC | `ac1e59ca559fccb0ce90565fad4ea7e118d9c86737bff628a112f644837e9c88` |
| `sets/gemini/r1/d4-grid-roster.png` | `prompts/r1-d4-grid-roster.txt` | chat-live-dark.png, run-tab-dark.png, living-grid-dark.png | 2026-12-06 22:21 UTC | `5d5da1ce9ba4bde20301bf82c0bc53be98bf2d656c33d038c3bb1f3173bf2f8d` |
| `sets/gemini/r1/d5-run-log.jpg` | `prompts/r1-d5-run-log.txt` | chat-live-dark.png, run-tab-dark.png | 2026-12-06 22:23 UTC | `48ddd8f396d79fe8dd08cd30e74574a95aa1c9dc7021fc38e4ea47b74b33f00a` |
| `sets/gemini/r2/empty-1440-dark.png` | `prompts/r2-empty-1440-dark.txt` | @full-1440-dark, chat-live-dark.png | 2026-12-06 22:39 UTC | `a79f4e40fecfcfcef6e70bce8743155ef4dbbc68a078e45897aa44937cfac677` |
| `sets/gemini/r2/empty-1440-light.jpg` | `prompts/r2-empty-1440-light.txt` | @empty-1440-dark, chat-live-light.png, run-tab-light.png | 2026-12-06 22:41 UTC | `7faf643492319e687026a93beef32dd15924c980bc73bb728a996f4eaf5e6898` |
| `sets/gemini/r2/empty-390-dark.png` | `prompts/r2-empty-390-dark.txt` | chat-live-phone-dark.png, run-tab-phone-dark.png, @full-1440-dark | 2026-12-06 22:38 UTC | `12ec7cd0b56e6b9de87233e2b04e16424e4f3b79386915e0ad80230aec6546da` |
| `sets/gemini/r2/empty-390-light.png` | `prompts/r2-empty-390-light.txt` | @empty-390-dark, chat-live-phone-light.png, run-tab-phone-light.png | 2026-12-06 22:41 UTC | `c4f6d23fb8cf283751975fed2ac594c5d4fb030cb4b4e480a9a515669bd6115a` |
| `sets/gemini/r2/first-empty-1440-dark.png` | `prompts/r2-first-empty-1440-dark.txt` | chat-live-dark.png, run-tab-dark.png | 2026-12-06 22:33 UTC | `7c82665c3e991714c067deedd69785d2f3ae49e8b6b66da74168679c9bac45a7` |
| `sets/gemini/r2/first-empty-1440-light.jpg` | `prompts/r2-first-empty-1440-light.txt` | @first-empty-1440-dark, chat-live-light.png, run-tab-light.png | 2026-12-06 22:37 UTC | `cf195eb926400569262c6d3db4c24e93e5dcbee61d9cb1bc337446c73f07dc3a` |
| `sets/gemini/r2/full-1440-dark.png` | `prompts/r2-full-1440-dark.txt` | r1-turn-spine.jpg, run-tab-dark.png, chat-live-dark.png | 2026-12-06 22:33 UTC | `5e38ed3c2744b737469e0b5af36eb3cf4dad755c9cd94950bd25eef14ba49e52` |
| `sets/gemini/r2/full-1440-light.png` | `prompts/r2-full-1440-light.txt` | @full-1440-dark, chat-live-light.png, run-tab-light.png | 2026-12-06 22:37 UTC | `ecb0b7310370bc1f9cef44011d3502061dc84611b106253ec9a268e7ada8a861` |
| `sets/gemini/r2/full-390-dark.png` | `prompts/r2-full-390-dark.txt` | chat-live-phone-dark.png, run-tab-phone-dark.png, @full-1440-dark | 2026-12-06 22:39 UTC | `6960f0bedd9e66b7575c842cba66264c14d8d1de708acb3ad5295eb8575847eb` |
| `sets/gemini/r2/full-390-light.png` | `prompts/r2-full-390-light.txt` | @full-390-dark, chat-live-phone-light.png, run-tab-phone-light.png | 2026-12-06 22:41 UTC | `79a6606cecd2686d7ed72953a8d00ff79b6f58ae052cc20e7954fb1365c3e83b` |
| `sets/gemini/r2/scale-1440-dark.jpg` | `prompts/r2-scale-1440-dark.txt` | @full-1440-dark, chat-live-dark.png | 2026-12-06 22:43 UTC | `1cc16884a4193d3fd4a868c4458781f67235266bee8160582c6df8ed79a3a066` |

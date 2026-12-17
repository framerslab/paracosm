---
title: "Paracosm Demo Video: Captions and Chapters"
length: "59 seconds (full cut), 22 seconds (hero loop)"
target: "The home page, README and llms.txt"
recorded: "16 December 2026 on https://paracosm.agentos.sh, live run"
---

# Paracosm Demo Video: Captions and Chapters

The demo is a captioned screen recording of the live site with no narration. Its words are the captions below, one per chapter. The files live under `assets/demo/` with the stem `press-2026-12-16`:

- `press-2026-12-16.mp4`: The full cut, 59 seconds, 1280 by 720, with `press-2026-12-16.vtt` (captions) and `press-2026-12-16-chapters.vtt` (chapters).
- `press-2026-12-16-hero.mp4` and `press-2026-12-16-hero.gif`: The hero loop, 22 seconds, Watch and Reports only.
- `press-2026-12-16-part-choose.mp4`, `-part-write`, `-part-watch`, `-part-reports` and `-part-fork`: One clip per chapter, cut from the same recording as the full cut.
- `press-2026-12-16-poster.jpg`, `press-2026-12-16-hero-poster.jpg`, three stills (`-still-write`, `-still-watch`, `-still-reports`) and two contact sheets.

The earlier `calm-2026-12-03` files stay in `assets/demo/`, and the package keeps their poster and tracks, so links to them keep working.

The recorder is `scripts/remotion/record-demo.mjs`, run by the `demo-video` workflow. See `docs/design/demo-video/README.md` for how a new cut is recorded and checked.

## Full cut

| Time | Chapter | Caption |
|---|---|---|
| 0:02 to 0:13 | Choose a scenario | Pick a ready-made scenario and read who leads each side. |
| 0:13 to 0:24 | Write your own what-if | Or describe your own what-if. One press builds the scenario and runs it. |
| 0:24 to 0:34 | Watch the run play | Step through decisions and see how they change each colony on the map. |
| 0:34 to 0:45 | Reports and the verdict | Compare the leaders' results and read the verdict that explains the outcome. |
| 0:45 to 0:56 | Fork and replay | Replay a past turn and choose a different leader to try that turn again. |

The what-if typed on the home page in the recording:

> What if a port city of 400,000 closes its harbour for a week after a chemical spill? The mayor must choose: close it fully, reopen one terminal for food and fuel, or send ships to a rival port. The port authority has to keep food and fuel moving while protecting dock workers and nearby residents.

## Hero loop

| Time | Caption |
|---|---|
| 0:00 to 0:11 | Step through decisions and see how they change each colony on the map. |
| 0:11 to 0:22 | Compare the leaders' results and read the verdict that explains the outcome. |

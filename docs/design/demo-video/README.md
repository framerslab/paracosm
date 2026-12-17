# The end-to-end demo video

Run the Demo video workflow (`.github/workflows/demo-video.yml`) by hand from master once the dashboard changes have deployed. Choose the host when dispatching:

```sh
gh workflow run demo-video.yml -f host=https://paracosm.agentos.sh
```

The run uploads one artifact, `demo-video`:

| File | What it is |
|---|---|
| `paracosm-demo-full.mp4` | The full demo, at most 60 seconds and 12 MB |
| `paracosm-demo-hero.mp4` | The hero loop, at most 25 seconds and 6 MB |
| `paracosm-demo-hero.gif` | The hero loop at 720 px wide and 12 frames per second, at most 8 MB |
| `clips/` | One captioned H.264 clip per full-cut component, at most 4 MB each |
| `paracosm-demo-<cut>.vtt` | The cut's captions as WebVTT, the same lines burned into the video |
| `paracosm-demo-<cut>-chapters.vtt` | The component names and their times in the cut |
| `paracosm-demo-<cut>-poster.jpg` | A poster still from the cut |
| `paracosm-demo-<cut>-contact.png` | A contact sheet: one still every 4 seconds (full) or 2 seconds (hero) |
| `stills/` | The same stills at 1280 by 720 |
| `segments.json`, `manifest.json` | The recorder's marks and each cut's pieces, speeds and captions |

Both cuts are H.264 at 1280 by 720 with no audio track.

## What it shows, in order

1. **Choose a scenario**. Pick a ready-made scenario on Run and read its leaders' profiles.
2. **Write your own what-if**. Type one on the home page and press Run this what-if once. Watch builds the scenario and starts the run.
3. **Watch the run play**. Step through decisions and see the colonies at the selected turn.
4. **Reports and the verdict**. Compare the leaders and read the explanation of the outcome.
5. **Fork and replay**. Revisit a turn and choose a different leader for a fork.

The what-if's run is the one Watch, Reports and the fork show. When no free run is left, the saved Mars run takes its place. The hero loop pairs Watch and Reports. The full cut has a two-second title and a three-second end card.

## How it is made

| Step | File |
|---|---|
| Record, marking each step's start and end; controls found by role and accessible name | `scripts/remotion/record-demo.mjs` |
| Plan each cut: the spans kept, their speeds, their captions | `scripts/remotion/demo-plan.mjs` |
| Title card, caption band with component chip and speed mark, end card | `scripts/remotion/src/DemoCut.tsx` |
| Cut, render, encode, captions, chapters, posters, stills, GIF and slide clips | `scripts/remotion/render-demo.mjs` |
| Check the cuts, GIF, clips, captions and chapters | `scripts/remotion/check-demo.mjs` |

The recording fills the top 620 px of the frame. The caption band uses the site's dark tokens and holds one caption and chapter label per component. Each screen opens wide on a 1.5-second still, then the viewer follows the controls at normal speed. A speed mark appears during accelerated compile or turn waits. A slow push-in holds on the result before the next screen dissolves in over 0.4 seconds.

## The current cut

[Full demo](https://paracosm.agentos.sh/demo/press-2026-12-16.mp4) (59 seconds) and [hero loop](https://paracosm.agentos.sh/demo/press-2026-12-16-hero.mp4) (about 22 seconds). Both have captions and chapters. The full demo plays in the page under **Use it today** on the landing page, in the "In your browser" way: its poster shows before play, and the player's own controls give captions, chapters, fullscreen and picture-in-picture.

## The first cut

The pictures here are from the first cut, recorded from the live site on 2 December 2026 by [run 46870776354](https://github.com/framerslab/paracosm/actions/runs/46870776354), before the own-scenario compile on Run and the Watch comparison of colonies and verdicts shipped. The host took a new run, so the cut shows a live pair run of Mars Genesis.

| Cut | Length | Size | Speed marks |
|---|---|---|---|
| Full | 142.7 s | 8.28 MB | the run's turns 4x, Visualization 2x, the fork 2x |
| Hero | 36.2 s | 3.51 MB | the run's turns 32x, the landing page 1x, the other steps 2x or 4x |

| File | What it shows |
|---|---|
| `contact-sheet-full.png` | The full cut, one still every 4 seconds |
| `still-run-scenario-dropdown.jpg` | Run with the scenario dropdown open, at 22 s |
| `still-watch-live-run.jpg` | Watch while the run plays, at 62 s |
| `still-reports-verdict.jpg` | Reports at the verdict, at 122 s |

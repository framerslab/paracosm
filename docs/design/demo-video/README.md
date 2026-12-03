# The end-to-end demo video

Run the Demo video workflow (`.github/workflows/demo-video.yml`) by hand from master once the dashboard changes have deployed. Choose the host when dispatching:

```sh
gh workflow run demo-video.yml -f host=https://paracosm.agentos.sh
```

The run uploads one artifact, `demo-video`:

| File | What it is |
|---|---|
| `paracosm-demo-full.mp4` | The full demo, two to three minutes, at most 20 MB |
| `paracosm-demo-hero.mp4` | The hero loop, 30 to 45 seconds, at most 6 MB |
| `paracosm-demo-hero.gif` | The hero loop at 720 px wide and 12 frames per second, at most 8 MB |
| `clips/` | One captioned H.264 clip per full-cut segment, at most 4 MB each |
| `paracosm-demo-<cut>.vtt` | The cut's captions as WebVTT, the same lines burned into the video |
| `paracosm-demo-<cut>-poster.jpg` | A poster still from the cut |
| `paracosm-demo-<cut>-contact.png` | A contact sheet: one still every 4 seconds (full) or 2 seconds (hero) |
| `stills/` | The same stills at 1280 by 720 |
| `segments.json`, `manifest.json` | The recorder's marks and each cut's pieces, speeds and captions |

Both cuts are H.264 at 1280 by 720 with no audio track.

## What it shows, in order

1. The landing page: the claim, then a what-if typed into "Bring your own what-if" and "Run this what-if" pressed.
2. Run: Write your own, the three steps, Write, Link and PDF, then Compile, Read it and Load it. The scenario dropdown and leaders lead into Start.
3. Watch while the run plays: turns, decisions and the run line.
4. Watch: the colonies side by side at the same turn, then the verdict and scores.
5. Reports: the verdict and the comparison.
6. A fork from a turn.
7. The run's saved file (Save in the run actions menu), or the replay of a saved run.

When the host refuses a new run, the recorder opens the team's saved run that Run or the landing page offers and records its replay. That cut has no live turns to speed through, so it can run shorter than two minutes; the check reports it as a warning.

## How it is made

| Step | File |
|---|---|
| Record, marking each step's start and end; controls found by role and accessible name | `scripts/remotion/record-demo.mjs` |
| Plan each cut: the spans kept, their speeds, their captions | `scripts/remotion/demo-plan.mjs` |
| Title card, caption band with speed mark, end card | `scripts/remotion/src/DemoCut.tsx` |
| Cut, render, encode, captions, posters, stills, GIF and slides clips | `scripts/remotion/render-demo.mjs` |
| Check the cuts, GIF, clips, captions and steps | `scripts/remotion/check-demo.mjs` |

The recording fills the top 620 px of the frame and the captions sit in a 100 px band below it, so a caption never covers the control in use. Captions are one line a step in Inter at 30 px, #f5f0e4 on #0a0806 (the site's dark tokens, 17.6:1). A sped-up span carries its speed ("8x") in the band. Page loads and dismissed overlays are cut.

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

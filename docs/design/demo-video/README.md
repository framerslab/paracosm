# The end-to-end demo video

Run the Demo video workflow (`.github/workflows/demo-video.yml`) by hand from master once the dashboard changes have deployed. Choose the host when dispatching:

```sh
gh workflow run demo-video.yml -f host=https://paracosm.agentos.sh
```

The run uploads one artifact, `demo-video`:

| File | What it is |
|---|---|
| `paracosm-demo-full.mp4` | The full demo, at most 60 seconds and 12 MB |
| `paracosm-demo-hero.mp4` | The hero loop, at most 30 seconds and 6 MB |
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

1. **What-if**. Enter a what-if on the landing page.
2. **Write your own**. Continue with the editable brief on Run.
3. **Compile**. Compile the brief and read the resulting scenario.
4. **Run**. Choose Mars Genesis, review its preset leaders and start.
5. **Watch**. Step through turns and compare the colonies.
6. **Reports**. Read the verdict and compare leaders.
7. **Fork**. Open the fork controls for a past turn.
8. **Replay**. Save the run file or step through the saved run.

If the compiler stops after showing progress, the edit keeps that progress and the recorder continues with a ready scenario. When a new run is unavailable, the recorder continues with the team's saved run from the landing page. The caption for Watch names the saved run.

The hero loop keeps What-if, Run, Watch, Reports and Fork. The title and end cards together take four seconds per cut.

## How it is made

| Step | File |
|---|---|
| Record, marking each step's start and end; controls found by role and accessible name | `scripts/remotion/record-demo.mjs` |
| Plan each cut: the spans kept, their speeds, their captions | `scripts/remotion/demo-plan.mjs` |
| Title card, caption band with component chip and speed mark, end card | `scripts/remotion/src/DemoCut.tsx` |
| Cut, render, encode, captions, chapters, posters, stills, GIF and slide clips | `scripts/remotion/render-demo.mjs` |
| Check the cuts, GIF, clips, captions and chapters | `scripts/remotion/check-demo.mjs` |

The recording fills the top 620 px of the frame and the captions sit in a 100 px band below it, so a caption never covers the control in use. Each component has one caption line in Inter at 30 px, #f5f0e4 on #0a0806 (the site's dark tokens, 17.6:1). Each component name appears in the band and in the chapter track. A sped-up span carries its playback speed in the band. Page loads and dismissed overlays are cut.

## The current cut

[Full demo](https://paracosm.agentos.sh/demo/e2e-2026-12-03.mp4) (48 seconds) and [hero loop](https://paracosm.agentos.sh/demo/e2e-2026-12-03-hero.mp4) (21 seconds). Both have captions and chapters. Open the full player from **Use it today** on the landing page.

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

# Provenance of the pictures

**No picture of this round has been drawn by an image model.** The only pictures in this folder are captures of the product itself.

## The live captures

`live/` holds the Library tab of the hosted demo (https://paracosm.agentos.sh/sim?tab=library) as it was served on 2026-12-08 at about 11:27 UTC, captured by a headless Chromium at twice the pixel density, on a first visit with the analytics bar answered "Reject all". The text sizes and colours read from the same pages are in `research/live-measures.json`.

| Picture | Viewport | Look | sha256 |
|---|---|---|---|
| `live/library-1440-light.png` | 1440 by 900 | light | `69f537efad67d8beba177d0687098533eedae8c27d976d7fca2fae1457159bee` |
| `live/library-1440-dark.png` | 1440 by 900 | dark | `e0d090cef2cad0fb51426256c6a247eece007c72bcc89be35aa30f3aab85385e` |
| `live/library-390-light.png` | 390 by 844 | light | `1db6047c7b2c9e74987ae1039029e9d51e8a73a22b0802e584f2841672eab13c` |
| `live/library-390-dark.png` | 390 by 844 | dark | `7d9356357924cdb9176bd2b0bfa950520eefa2c84d5393a2d053499792ab581c` |
| `live/contact-sheet.jpg` | the four above on one sheet, made with ImageMagick | both | `5c1894c74f45ea5636c11ebc84721f900b17a679f8e3b902cc0fbafc9615ab10` |

Only the first-visit state could be captured: a fresh browser holds no run and this round made none.

## The drawing seats

- `seat missing: codex (weekly limit, resets 2026-12-10 07:27 UTC)`
- `seat missing: gemini (weekly quota, resets about 2026-12-12 22:07 UTC)`

Both were probed on 2026-12-08. No keyed image service was used and nothing was bought.

## The prompts and their references

`prompts/` holds the text that will be sent, one file a picture; `prompts/README.md` gives the order. A prompt names its reference pictures by short names. They are these files of this repository:

| Name in a prompt | File |
|---|---|
| `library-live-dark.png` | `live/library-1440-dark.png` |
| `library-live-light.png` | `live/library-1440-light.png` |
| `library-live-phone-dark.png` | `live/library-390-dark.png` |
| `library-live-phone-light.png` | `live/library-390-light.png` |
| `run-tab-dark.png` | `docs/design/sim-frame/1440-dark-free-run.png` |
| `run-tab-phone-dark.png` | `docs/design/sim-frame/390-dark-free-run.png` |
| `@full-1440-dark` and the other names that start with `@` | the picture of this round drawn from the prompt of that name, once it exists |

When pictures are drawn, each gets a row here: its file, its prompt, the references sent, the engine as its own log names it, the time and its sha256. A picture rendered by code is never added to this folder as a design.

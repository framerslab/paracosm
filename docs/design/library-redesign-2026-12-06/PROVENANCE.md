# Provenance of the pictures

The pictures in `pictures/` were drawn by an image model on 14 December 2026; every other picture in this folder is a capture of the product itself. A picture rendered by code is never added to `pictures/` as a design.

## The drawn pictures

Each was drawn by Codex with gpt-6.3-astra at high reasoning effort (the model its own log names), one image generation call a picture, then saved as JPEG for this folder. The prompts are in `prompts/drawn-2026-12-14.md`.

| Picture | Round, drawn (UTC, 14 Dec 2026) | Prompt | References sent | Size | sha256 |
|---|---|---|---|---|---|
| `pictures/structure-3-run-open.jpg` | round 1, 15:31 to 15:35 | `prompts/r1-d3-run-open.txt` | the live Library with one run, the live Library on a first visit, the live Watch screen | 1586 by 992 | `b8fc1346f13487b4fab0bc2962f75145cc47bf56581a3f4333a1fc7158deeec0` |
| `pictures/library-full-dark.jpg` | round 2, 15:38 to 15:45 | `library-full-dark` | the decided Watch design, structure 3, the live Library on a first visit | 1586 by 992 | `d956f039ae3c4e191b25df3c1bf55500d1fab134aa731d27e53835176c534c8d` |
| `pictures/library-full-light.jpg` | round 2, 15:38 to 15:45 | `library-full-light` | the same | 1585 by 992 | `21a1b21455ac2a2449db5a14cfe73ae90d55fe519207bb386031d65600be9b7f` |
| `pictures/library-first-dark.jpg` | round 2, 15:38 to 15:45 | `library-first-dark` | the same | 1585 by 992 | `b84c7f0e33ca123bbacedc073a2239f701f46f7fcd93c55e8126306b6d6cc616` |
| `pictures/library-phone-dark.jpg` | round 3, 15:52 to 16:00 | `library-phone-dark` | the decided Watch screen, the Library as round 2 drew it | 852 by 1846 | `2eec3399761d046b2c48514f17dbadce745a8571861ffe257f87ec0c51d14e45` |
| `pictures/library-many-dark.jpg` | round 3, 15:52 to 16:00 | `library-many-dark` | the same | 1586 by 992 | `65aafa9d6d93e97ab4a261dd09d81ecfbbd1cc9a0dc59944e1419e1717c94b8f` |
| `pictures/library-table-dark.jpg` | round 3, 15:52 to 16:00 | `library-table-dark` | the same | 1586 by 992 | `b9b2b72b04cba9f87a2906948ced1153ff3d9d3f46b3caf4b3268605f69b5f79` |

No keyed image service was used and nothing was bought.

## The live captures of 14 December 2026

`live-2026-12-14/` holds the Library tab of the hosted demo as served on 14 December 2026 at about 22:46 UTC, on a first visit with the analytics bar answered "Reject all", captured by a headless Chromium at one pixel a CSS pixel. It is the screen this round's pictures and build are judged beside.

| Picture | Viewport | Look | sha256 |
|---|---|---|---|
| `live-2026-12-14/1440-dark.png` | 1440 by 900 | dark | `0785653d0d4a9d3677bae992f0b2280edd0d17831ba6cfa14e09da3eed506de0` |
| `live-2026-12-14/1440-light.png` | 1440 by 900 | light | `d5ddeba2494d578a29c0bdc8e8da218504cc67605776f810f8d6e259914bcc6f` |
| `live-2026-12-14/390-dark.png` | 390 by 844 | dark | `761528488e7ab1153f2ec7ddd0544a5fbd7437622f785a602d8c9954dfb20909` |
| `live-2026-12-14/390-light.png` | 390 by 844 | light | `2fa8d0640abac59269e0352371bdbb69acb78d95385e3a11be2a88db125ac61b` |

## The live captures of 8 December 2026

`live/` holds the Library tab of the hosted demo (https://paracosm.agentos.sh/sim?tab=library) as it was served on 2026-12-08 at about 11:27 UTC, captured by a headless Chromium at twice the pixel density, on a first visit with the analytics bar answered "Reject all". The text sizes and colours read from the same pages are in `research/live-measures.json`.

| Picture | Viewport | Look | sha256 |
|---|---|---|---|
| `live/library-1440-light.png` | 1440 by 900 | light | `69f537efad67d8beba177d0687098533eedae8c27d976d7fca2fae1457159bee` |
| `live/library-1440-dark.png` | 1440 by 900 | dark | `e0d090cef2cad0fb51426256c6a247eece007c72bcc89be35aa30f3aab85385e` |
| `live/library-390-light.png` | 390 by 844 | light | `1db6047c7b2c9e74987ae1039029e9d51e8a73a22b0802e584f2841672eab13c` |
| `live/library-390-dark.png` | 390 by 844 | dark | `7d9356357924cdb9176bd2b0bfa950520eefa2c84d5393a2d053499792ab581c` |
| `live/contact-sheet.jpg` | the four above on one sheet, made with ImageMagick | both | `5c1894c74f45ea5636c11ebc84721f900b17a679f8e3b902cc0fbafc9615ab10` |

Only the first-visit state could be captured: a fresh browser holds no run and this round made none.

## The drawing seats on 8 December 2026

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

Each drawn picture has its row under "The drawn pictures" above.

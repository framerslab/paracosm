# Provenance of the pictures

**No picture in this folder was drawn by an image model.** The round's candidate pictures do not exist: both drawing seats refused on 2026-12-08 (`seat missing: codex (weekly limit, resets 2026-12-10 07:27 UTC)`; `seat missing: gemini (weekly quota, resets 2026-12-12 22:07 UTC)`), and no keyed image model was used. `DECISIONS.md`, "The pictures", says what is drawn when a seat answers. Pictures drawn later are listed here when they are added, each with its engine, its prompt file, its references, its time and its sha256.

## The live captures

Everything under `live/` is the product itself, captured from https://paracosm.agentos.sh on 2026-12-08 (the site showed version 0.9.1286) with one headless Chromium at a device scale of 1: a 1440 by 900 window and a 390 by 844 window, the light and the dark look each set through the site's own look setting. The consent bar was declined once before each capture so the page itself shows. A name ending in `-full` is the whole page; every other capture is the first window. The Run tab does not scroll as a page, so its capture is its first window.

| Capture | What it shows |
|---|---|
| `about-*`, `faq-*` | The small-page template the new page shares |
| `run-digital-twin-*` | The Run tab's Digital twin section at `/sim?tab=quickstart&make=twin` |
| `home-*` | The home page's first screen, whose lead names the digital twin API |

`live-contact-sheet-1440.jpg` and `live-contact-sheet-390.jpg` are montages of those captures, made with ImageMagick; they hold no other pixels.

| File | sha256 |
|---|---|
| `live/about-1440-dark.png` | `d1dabeda3695902a59bd6d72cc92ffdbb184e189d89b28c067c148d4087b130c` |
| `live/about-1440-light-full.png` | `5a07a38482edada0524b5e378f3eec4c8fa2121d64e5139fc13fe70f4f4cd7da` |
| `live/about-1440-light.png` | `89d1f20fb742d981eafeb1aea6977af7897640579b35236639e8500bc519f2e6` |
| `live/about-390-dark.png` | `90c1173cda7bd2e6cbb3de64c3deac5a9c811bb74b1d6ca4a21e30376fa08257` |
| `live/about-390-light-full.png` | `51b2785ee4b1059381d77f8a909066bff39957d79d10c2b1993221cae001c5f0` |
| `live/about-390-light.png` | `57ec59017eab4ba49df490ffb349776638825f17f2d55a071ad804ddee300cd1` |
| `live/faq-1440-dark.png` | `342cd783336c3afbc08912de02808f1931e03bb6170d456161024bcc2f370611` |
| `live/faq-1440-light.png` | `15fdf3108e3e574f1b0d8b72404f1833dd06411bcb39b0c70c550bcfd96ee3a3` |
| `live/faq-390-dark.png` | `cd8d135de80448840d292ac9f79c7731a2a651cea20d4264a7ae5c6cc7751efb` |
| `live/faq-390-light.png` | `a9d1bfdf6d97838c9d92e1dba637da30f41096cb2b47e3b98a3c93c47c664ee7` |
| `live/home-1440-light.png` | `663d4f8194cffe098cb22d6b5fd8cbb5c10307384f5389635b0454eb6174bcb2` |
| `live/home-390-light.png` | `eb0d890f6b2f15c217594d7d7dee35ce2fc799b4293356160a2c9fdac7a3fc18` |
| `live/run-digital-twin-1440-dark.png` | `02c1be744a6d231646164b8c183048119ddbe1badd37479257d4ca39f87da3be` |
| `live/run-digital-twin-1440-light.png` | `f73b48dc7942745f557cab9954932fc62cd52cb5fbedb81f55cafe646c75af3a` |
| `live/run-digital-twin-390-dark.png` | `44600715f107607ea692d8f84fd378be7c975a112c46382d22a1e0a053b72d32` |
| `live/run-digital-twin-390-light.png` | `b026a7e4ecdbc11b74e6e2906d5f220f130655a7d38f8d2e27da36c2e051136e` |

## The prompts

`prompts/brief.md` and `prompts/r1-*.txt` were written on 2026-12-08 and sent to no engine that day. The references each prompt names are `live/about-1440-dark.png`, `live/run-digital-twin-1440-dark.png` and `live/home-1440-light.png`.

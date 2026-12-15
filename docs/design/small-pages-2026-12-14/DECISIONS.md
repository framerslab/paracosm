# The small pages: decisions (14 December 2026)

Issue #449. About (`/about`), FAQ (`/faq`), Contact (`/contact`), the docs home (`/docs`, which opens `/docs/modules.html`), the email unsubscribe page (`/unsubscribe`) and the missing page. The pictures in `pictures/` were drawn by an image model (gpt-6.3-astra) from the live screens in `live/`. They set the direction; the build uses the product's own components and data. Where a picture and a row below differ, the row wins. `INVENTORY.md` lists every control, figure, link and sentence of the live pages and where each one is in the build.

## For every screen
1. Nothing a person can do or read on the live screen is lost. A figure or control used on every visit stays in view; the rest may go in a labelled menu.
2. One system: the live header with its capitals, every block on the header's edges, the same key shape and corner as the live site, Inter and JetBrains Mono, body 18 px and nothing under 15 px, targets 44 px.
3. Every mark has a key or a word: tile brightness, rings, event marks.
4. People beat tiles: near-white rings (near-black in the light look) on a ground-coloured disc, 4.5:1 against any tile.
5. A colour means one thing. Amber is the first leader and teal the second.

## The small pages
- Every sentence and link of the live page stays, under its heading. Each page keeps its title, description, canonical link, headings and structured data, and loads fast.
- **Contact** (`contact-dark`): the address once, large, with a Copy key, then one row a way: email the team (investment, partnerships, private deployment, custom scenarios, government work, this site's data), report a bug (GitHub issues, the issue forms, AgentOS's issues), report a security issue (the security policy), contribute (the repository, CONTRIBUTING.md), ask a question (Discord).
- **FAQ** (`faq-dark`): a search field and the groups in a column at the left, the questions at the right. Each question is a heading that opens its answer in place, and its address (`/faq#q-cost`) opens it. Each group opens on an answer that shows the product where it can: the cost answer shows the saved run's real cost, and the forging answer shows a real tool with its judge's verdict.
- **Docs home** (`docs-dark`): the heading, its explanation and a search field at the left; at the right a short example that runs, taken from the README, under `npm install paracosm`, each with a Copy key; then the modules, two columns of rows, beside the reference's version. Inner pages keep their side tree.
- **About** (`about-dark`, `about-phone`): the lead beside the saved run drawn as one shared start and the two timelines it split into. The shared start is neutral on every width, with every person alive drawn; "Same start" is plain text. Then What it does, Who builds it, Open source and Try it.
- **Missing page and unsubscribe** (`missing-dark`): the glider moves across a field under the words and keys; under reduced motion it stands still and the field is shorter.

## What the pictures get wrong, and what the build does
| # | Picture | Fault | The build |
|---|---|---|---|
| 1 | `about-phone` | The shared start is amber, a leader's colour | The shared start is neutral on every width: quiet tiles on the panel's ground |
| 2 | `about-phone` | "Same start" sits in a filled label box | "Same start" is plain text, with the year and the people it starts with |
| 3 | `about-dark` | The shared start says "Turn 1" | The shared start is the colony both leaders take before turn 1; the two timelines say their last turn |
| 4 | `about-dark`, `about-phone` | Fewer people than the colony holds, and outlined fields | Every living person is drawn, and the fields have no frame beyond their tiles |
| 5 | `about-dark` | What it does, Who builds it and Try it are cut short; Open source is gone | Every sentence and link stays under its heading |
| 6 | `faq-dark` | The lead and two of the five groups are gone | The lead and all five groups stay, each in the left column |
| 7 | `faq-dark` | The cost line's figures are made up | The saved run's own figures, read from the build's digest of the run the home page plays |
| 8 | `faq-dark` | The tool card carries a pin | The card is part of the answer, so it has nothing to pin or close |
| 9 | `contact-dark` | The address shows twice, and the rows lose investment, partnerships, the issue forms and AgentOS's issues | The address shows once; every row keeps its words and links |
| 10 | `docs-dark` | The code panel lists four method names; the explanation is gone | A short example from the README that runs; the explanation stays under the heading |
| 11 | `missing-dark` | No still state | Under reduced motion the glider stands still and the field is shorter |
| 12 | `missing-dark` | A rule on every cell | The field has no frame and no lines beyond its tiles, as every field |

## How the glider is drawn
The missing page and the unsubscribe page draw the glider with CSS from its four shapes, which Conway's B3/S23 steps through as it moves one tile down and one tile right. A tile born in the step on screen is at full strength and a tile that lives on is a step dimmer, as on every field; the tiles it leaves behind fade over the next two steps. The unsubscribe page's link carries a token, so that page loads nothing beyond itself (no script, stylesheet, font or picture request), and the one drawing serves both pages.

## Settled in review (15 December 2026)

- **The glider can be paused.** It moves for as long as the page is open, so the field carries Pause in its top right corner, where the glider never crosses. It is a checkbox the page's style reads, so the unsubscribe page still loads nothing and needs no script. Under reduced motion the glider stands still and Pause is not shown.
- **The FAQ's answers are written open, and the page folds them itself.** The lines that fold them stand in the page after the questions. An answer can be read with scripts off, and its key works when the page's own script does not load.
- **A card of the home page's run holds Close before its links**, so the keyboard goes from Close into the links. It looks as it did.

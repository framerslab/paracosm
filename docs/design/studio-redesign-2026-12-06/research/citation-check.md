# Citation check: every quote of this round read again at its source

Round: Studio's Author tab (`/sim?tab=studio`), 2026-12-06 round. Checked 2026-12-08.

## How it was checked

Every line of `personas.md`, `competitors.md` and `../FEATURES.md` that holds a quoted passage and a link was read by a script, not by the person who wrote the line. The script pulled each quote and its link, then fetched the source and searched it for the quote's words, ignoring case, curly quotes and markup:

- **Reddit:** the whole thread from the public archive that `reddit-thread.py` reads (Arctic Shift): the post and every comment. The quote was searched in the comment the link names, and the comment's day was read from the archive. A quote found in another comment of the same thread was reported as a wrong link.
- **Hacker News:** the item's public record (the Firebase API), its text and its title.
- **Other pages:** the pages the search tools (Firecrawl search and scrape, Serper) scraped in this round's run of 8 December, and those scraped on 3 December for the earlier Settings and Studio round.

The script found the quote at its link for 79 of the 85 quoted passages. The other six were read by hand, each at its source, and all six hold:

| Line | Why the script missed it | Read by hand |
|---|---|---|
| `competitors.md`, Home Assistant, "there are lots of things you can’t do with the UI …" | the line's link stood after a second quotation, so the script paired the quote with the next link | found in comment `moogf3f` of thread `1k62ucu` (2025-04-23) through `reddit-thread.py`; the link now stands beside the quote |
| `competitors.md`, AnyLogic, four reviews | four quotes share one link at the end of the line, so the script read them as one passage | each of the four found on https://www.softwareadvice.com/simulation/anylogic-profile/reviews/ , scraped again on 2026-12-08 |
| `competitors.md`, LibreChat, "exits with an error (exit code 1) …" | the page was read on 3 December and not kept | found on https://www.librechat.ai/docs/configuration/librechat_yaml/setup , scraped again on 2026-12-08 |
| `FEATURES.md`, Playwright's trace viewer, "upload a trace file using drag and drop …" | the page was not in either scrape | found on https://playwright.dev/docs/trace-viewer , scraped on 2026-12-08 (the page sets "Select file" as code) |
| `FEATURES.md`, Hacker News 34820303, "'Sign up to save' is a quite common pattern these days" | the item writes its quotation marks as HTML entities | found in the item, a comment of 2023-02-16 |
| `FEATURES.md`, AI Town issue 129, "What is the consumption of OpenAI API Key? …" | GitHub served the scraper a page with no body | found by reading the issue through GitHub's API: its title and body, 2023-08-24 |

**Two lines were wrong and are corrected.**
- The AI Town quote in feature 1 read "A MIT-licensed, deployable starter kit …", words that are not in the Hacker News item it links. It now quotes the item: "a deployable starter kit for building and customizing your own version of AI simulation" (Show HN, 2023-08-14).
- A quote in feature 3 linked a Reddit thread's post, and the words are in comment `p566ucw` (2026-08-22). The link now names the comment.

After the corrections the script finds both at their links. It still reports the six lines above as missed, for the reasons in the table.

## Days

The day beside each quote is the one the source states: a Reddit comment's or a Hacker News item's creation time read from its record, a review's own date where the page shows one. Three AnyLogic reviews show no day on the page read, and `personas.md` says "day not read" beside them. The ODD protocol's line is a 2020 paper, a standard of the field, not a user's post, and `personas.md` says so.

## Claims that rest on no page read

These are marked UNVERIFIED where they stand and decide nothing:

- What Swagger's editor and JSON Editor Online do badly: no complaint by their users was read.
- The price of each top product for this job.
- Whether AnyLogic or AgentSociety shows a setup's file beside its form, or lists a setup's problems by field and line.
- Every "what makes them leave" and "what they would pay for" line in `personas.md` that says ASSUMED.

## The queries run

Twenty-six queries in three streams on 2026-12-08, each through `verify-claim.sh` (Firecrawl search and scrape, Serper; Tavily refused every query at its plan's limit), and every Reddit thread found was then read whole with the archive reader.

- **Config files in a form and as text:** Home Assistant's visual editor against YAML; hand-editing JSON config files; JSON Schema errors that name no field or line; a form and raw JSON side by side; LLM multi-agent simulation configs kept as files; Concordia's setup; a prompt wanted as a reusable scenario file; VS Code's settings UI against settings.json.
- **Scenarios before a run:** NetLogo's BehaviorSpace; AnyLogic's experiment setup; RimWorld's scenario editor and its XML errors; AI Dungeon's scenario creator; SillyTavern's character card editor; a blank page against a template; ABM researchers sharing a model's parameters (the ODD protocol).
- **Editors:** Stoplight Studio's form and code views; Grafana's JSON model; JSON Editor Online; react-jsonschema-form; MiroFish's seed document; AgentSociety's web configuration; Inky's live preview; Monaco on a phone; work lost with no autosave; Postman's JSON body errors.

Searched with nothing quotable found for this job: Stoplight Studio, Grafana's JSON model, Postman, NetLogo's BehaviorSpace, Concordia and Inky. MiroFish's setup was found only in third parties' install guides. No post by a researcher about writing a simulation's scenario file was found.

## What this check is not

No cold agent read the files: the Mac this round ran on was under memory and disk pressure, and every session on it was told to start no new agent. The check is the script's reading of the sources plus the six lines read by hand above. A second reader is still owed: the first cold seat to run on this round reads `personas.md` and `competitors.md` against this file before the build starts. The raw search output and the threads read are kept outside the repository with the round's working files.

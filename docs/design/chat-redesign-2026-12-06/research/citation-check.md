# Citation check: personas.md and competitors.md

Round: Chat (`/sim?tab=chat`), 2026-12-06. Two checks, neither by the author of the two files.

## 1. Every quote re-read at its source

A script re-read each quoted span of both files on 2026-12-06: Reddit quotes in the whole thread through the public archives (post, every comment, dates and permalinks), every other quote in the page as scraped that day. 126 spans were read: 112 were found word for word at their source. The 14 not found were all in `competitors.md`: 13 were two quotes of one line joined by the file's own words (each half was found on its own), and 1 was a quote printed without its link ("colonists with similar names no longer talk to themselves", since found on EchoColony's Steam page and linked). One quote of `personas.md` ("Simplicity" here would just be them letting you run the demo.) was found on its thread's page and not under the comment link first given; it now cites the thread.

## 2. A cold read of every claim

A separate reader that had seen none of the round's other work (a language model, Gemini `gemini-4-neon-high`, given only the two files and the words around each quote at its source) read 155 claims and returned 40 findings. Line numbers are those of the files as first committed (commit `a833a756`). Each finding was then folded into the files; the last section says how.

Kinds: WRONG (the source does not say it), OUT OF CONTEXT (said of something else), OVERSTATED (the source supports less), UNSOURCED (no quote or page behind it), OK-BUT-NOTE (true, with a caveat a reader needs).

- personas.md:15 UNSOURCED: Run watcher looks for "who is in the run" and "what each person lived through" -> no quote supports either; must be marked ASSUMED.
- personas.md:16 UNSOURCED: Leaves at "a page that asks them to run something first" -> no quote mentions leaving over being asked to run first; not marked ASSUMED.
- personas.md:17 UNSOURCED: Would pay for "runs on their own scenario and their own key" -> no quote mentions paying for runs or BYO key; not marked ASSUMED.
- personas.md:39 UNSOURCED: First-time visitor looks for "a person to pick; a question to press; an answer within seconds; what it costs to go on" -> none appear in quotes; not marked ASSUMED.
- personas.md:40 UNSOURCED: Leaves at "an empty page that tells them to do something else first" or "a demo that is only a recording" -> no quote mentions an empty page; `o3c6sky` says "only the demo" (linking an article), not a recording; not marked ASSUMED.
- personas.md:41 UNSOURCED: "A free first use decides whether they come back with a key" -> no quote supports returning with a key after a free try; not marked ASSUMED.
- personas.md:42 WRONG: "Their words" includes "free" -> "free" never appears in any Persona 2 quote or source context (file's own wording).
- personas.md:45-46 OK-BUT-NOTE: API-key complaints (`40868312`, `40868985`) used for a general first-time visitor -> source specifically criticizes "Google, of all companies" for not funding a free demo.
- personas.md:47 UNSOURCED: Quote `"Simplicity" here would just be them letting you run the demo.` (`40870571`) -> absent from evidence.md (not verified by re-read).
- personas.md:63 OVERSTATED: Agent builder looks for "what the call cost" -> `o7uyr0u` logs "token count, elapsed ms", not dollar cost; not marked ASSUMED.
- personas.md:65 UNSOURCED: Would pay for "replay and a decision trail they did not have to build" -> no quote mentions paying (`o7uyr0u` spent 2h building logs and asks if anything decent exists); not marked ASSUMED.
- personas.md:87 UNSOURCED: Skeptical researcher looks for "whether anything can be exported and checked" -> no quote mentions exporting; not marked ASSUMED.
- personas.md:89 UNSOURCED: Would pay for "early stress tests of questions and assumptions" -> `o7uodpw` says "I'd use" them as a sparring partner, with no mention of paying; not marked ASSUMED.
- personas.md:90 WRONG: "Their words" includes "verify" -> "verify" never appears in Persona 4's quotes or source contexts (sources say "validated" and "check").
- personas.md:98-100 OUT OF CONTEXT: Quotes from r/OpenAI (`olgs4jk`) and r/aeo (`pe92spm`, `pe6yny5`) under UX/market researcher -> sources discuss general AI answers and search citations, not synthetic users.
- personas.md:111,119 OUT OF CONTEXT: `"who do you think i am to you colonist?"` used as "Job, in their words" -> `mmz17ok` is a RimWorld joke/meme, not a literal statement of the player's job.
- personas.md:112 OVERSTATED: RimTalk and EchoColony run "on a free model key or a free desktop app" -> evidence only shows EchoColony using desktop app Player2 (nothing for RimTalk; no "free model key").
- personas.md:115 UNSOURCED: Calls Longsqueak a "paid memory tier" and uses it for colony-sim willingness to pay -> `p2jibzw` is a Character.AI user and does not define Longsqueak as a paid memory tier.
- personas.md:116 WRONG: "Their words" includes "in character" -> "in character" never appears in Persona 5's quotes or source contexts.
- personas.md:123-124 OK-BUT-NOTE: Character.AI quotes (`p2nfxhe`, `jvblkoq`) listed under "The colony-sim player" -> commenters are Character.AI roleplay users, not colony-sim players.
- personas.md:137 UNSOURCED: Team lead looks for "who it is for; what it costs" -> neither appears in Persona 6's quotes; not marked ASSUMED.
- personas.md:145 OK-BUT-NOTE: Strategy-meeting dialogue (`mw7fj5g`) omits "can you imagine a conversation about this in a strategy meeting?" -> hypothetical scenario, not an actual transcript.
- personas.md:157 OVERSTATED: "What every persona shares: ... no key, no run, no setup" -> contradicts Persona 1 (wants own key, line 17) and Persona 2 Q6 (praises BYO key, line 50); no quote says "no run".
- competitors.md:9 OVERSTATED: Calls MiroFish "the most starred project of the category" (77.6k stars) and RimTalk "the most rated mod" (1,693 ratings) -> superlatives lack category-wide proof, and neither count appears in evidence.md.
- competitors.md:23 OUT OF CONTEXT: Quotes `pf7rf07` ("one opinion in a thousand costumes") under MiroFish's "Does badly" -> source critiques agent swarms generally ("I've run agent swarms for a while"), not MiroFish specifically.
- competitors.md:37 OVERSTATED: Claims `pgp0bhy` (`1x5nvp5`) is in a thread "that name[s] this product" (Synthetic Users) -> evidence shows `1x5nvp5` discusses generic synthetic users (and `pgo2fl7` names Qualtrics), not the vendor.
- competitors.md:48 OVERSTATED: Director "gave it a headline he knew did not work" -> `44767925` says "for a service I'm pretty sure does not work based on engagement", not that he knew the headline failed.
- competitors.md:62 OK-BUT-NOTE: "Do not copy: asking set up in a configuration file" (AgentSociety) -> paper (evidence.md:152) states the GUI itself supports instant conversations and sending surveys.
- competitors.md:69-70 OVERSTATED: Attributes the colonist button, "a free model key", and Player2 ("without needing API keys or technical setup") to both RimTalk and EchoColony -> quotes are EchoColony-only, "free model key" is absent, and Player2 requires installing and logging into a desktop app.
- competitors.md:71 OUT OF CONTEXT: Quotes `mmz17ok` ("who do you think i am to you colonist?") under "Does well, in players' words" for "a mod of this kind" -> comment is a joke, not praise, and post `1jyjov5` directly links to EchoColony.
- competitors.md:72 WRONG: Says thread `1jyjov5` "does not name the mod" -> post body (evidence.md:70) links directly to EchoColony (`?id=3463505750`).
- competitors.md:72,152 UNSOURCED: Quotes EchoColony change notes `"colonists with similar names no longer talk to themselves"` -> no change-notes URL given, and evidence.md:177-178 reports `FOUND: False`.
- competitors.md:82 OUT OF CONTEXT: Quotes `"is primarily intended for debugging purposes"` to show there is nothing to try -> README (evidence.md:180) only explains why uncompressed replay sprites look identical before compression.
- competitors.md:114 UNSOURCED: Table lists RimTalk under "Talk with one named person of the simulation" -> RimTalk evidence only quotes the Expand Memory add-on, not RimTalk's own chat feature.
- competitors.md:120,128,144 WRONG: Claims "the two mods through a free app" / "the mods' free app" need "no key and no setup", and lists `OASIS (own key and setup)` -> Player2 is EchoColony-only and needs installing + logging in (+ RimWorld/mod); OASIS evidence does not mention an API key.
- competitors.md:121,148 OVERSTATED: Claims "all" competitors lack events shown beside answers ("No product read does") -> line 162 admits no product was run; only marketing pages and READMEs were read.
- competitors.md:124-130 WRONG: Heading claims "What every one of them has" for items 1-5 -> items 3-5 cite only 1-3 products, and items 1-2 fail for MiroFish, Synthetic Users, Generative Agents, and OASIS.
- competitors.md:137 OVERSTATED: "none of the products read holds one population in two worlds" -> unverified since no product was run and AgentSociety supports environment-intervention experiments on citizen agents.
- competitors.md:143 OVERSTATED: "Take (EchoColony, RimTalk): open a person from where they are seen" -> colonist-button quote (evidence.md:166) is EchoColony-only.
- competitors.md:145 WRONG: "Take (Synthetic Users): one line that says what this is and is not, where the conversation starts" -> that line is on the marketing homepage (evidence.md:128); line 35 says the app was never seen.

The reader's summary: 155 claims read, 40 findings; fix first before relying on either file.

## 3. What was folded in

- **Wants, reasons to leave and things paid for with no quote behind them** (personas 1 to 6): each now names the quote that supports it or carries ASSUMED. An ASSUMED line decides nothing in `../FEATURES.md` or `../DECISIONS.md`.
- **Words listed as a persona's own that no quote holds** ("free", "verify", "in character"): replaced by words the quotes hold or removed.
- **Quotes said of something else**: each now says what it was said of (a Google developer demo; AI answers in general; AI search answers; Character.AI role play; a joke; an imagined meeting; agent swarms in general).
- **RimTalk and EchoColony told apart**: the colonist button, the export and the free desktop app are EchoColony's alone; the app is installed and logged in to; what RimTalk itself ships is UNVERIFIED.
- **Superlatives and claims about all products**: "most starred", "most rated", "every one of them", "all" and "no product does" are replaced by what was read on the pages named. No product was installed or run.
- **Two wrong readings corrected**: the EchoColony thread does name the mod (its post links to it); the market-research director's headline was for a service he was "pretty sure does not work", not one he knew had failed.
- **One quote removed**: the Generative Agents README's line on debugging, which explains something else.
- **Kept as written, with the caveat added**: the two Hacker News key complaints (said of one Google demo) and the Character.AI memory quotes (the nearest public evidence on memory, not colony-sim players).

## Limits

The cold reader checked the files against the words around each quote, not against the live pages; the script did the live re-read. Prices, star counts and ratings are as printed on 2026-12-06.

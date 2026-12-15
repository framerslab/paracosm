# FEATURES: the /digital-twin page (round of 2026-12-08)

Route: /digital-twin
Repository: framerslab/paracosm
Decided by: the round's one designer session, 2026-12-08, Fable 5.2
Owner's words: none
Pays for: Nothing is sold on this page. The person who decides, a developer or a product lead, does the whole job here without leaving the site: reads which kind of digital twin this is, watches a run, reads the request and what comes back, copies either, and opens the demo's Digital twin tab for a free run on the host's keys. A run on their own provider key is the paid path, and it is said beside the free one, never in front of it. Every control a competing page offers for this job is here (a request and its response as code, a free way to try, the install line) except a booked call, which is under Not taken.
Short today: 1, 2, 5, 4, 6, 3, 7, 8
Personas: the developer who tests a change in code (their own loop of model calls), the product person weighing a change (interviews and A/B tests; a synthetic-respondent vendor), the researcher comparing simulation tools (NetLogo, Mesa, plain Python), the searcher who means machines (Azure Digital Twins, Eclipse Ditto) | research/personas.md
Reactions: 12 people on the pictures of today's screen, engine A, 2026-12-08 | research/reactions.md
Competitors read: top neuroflash Digital Twins API, Synthetic Users, Artificial Societies, Azure Digital Twins; weak Roundtable, a tool pitched as 1000 agents that predict A/B tests, WorldSim, the blog post ranking second for "LLM digital twin" | research/competitors.md
Counts: arms of a twin run the page compares: minimum 2, typical 2, maximum 2 (README.md, "Digital twins: subjects and interventions": `twin.intervene` and `twin.simulate`); turns of a twin run: minimum 1, typical 2, maximum 6 (docs/HTTP_API.md, the `options` line under `POST /api/quickstart/simulate-intervention`; the demo's tab runs 2, src/dashboard/src/components/digital-twin/InterventionDemoCard.tsx line 228); signals and markers of a subject: minimum 0, typical 1, maximum 40 each (docs/HTTP_API.md, the `subject` line of the same section)

The spec is issue #483. The page is new: every feature below is "no" on master, where `/digital-twin` answers 404 (read 2026-12-08). It is served by the small-page frame of `src/server/site-pages.ts`, beside `/about` and `/faq`, under the shared header (`assets/site-header.js`) and over the shared foot (`src/server/site-footer-links.ts`), with the landing page's stylesheet and tokens (`assets/landing.css`). Widths are the stylesheet's own stops: phone by default, tablet from 600 px, desktop from 1100 px, wide from 1440 px.

One worked example runs through the page, the same one `README.md` and `docs/HTTP_API.md` use: the subject Dana Okafor (`persona-dana`), the intervention "Three-step setup". It is not medical. Every figure the page shows of a run comes from a recording of that example made in CI; no figure is typed by hand.

## Readability
- ink: light #1a1208 on #f0e6d2 14.95:1; dark #f5f0e4 on #0a0806 17.58:1
- quiet tone: light #4a3e2c on #f0e6d2 8.41:1; dark #d8ccb0 on #0a0806 12.55:1
- glyphs and edges: light #6a5c44 on #f0e6d2 5.25:1; dark #a89878 on #0a0806 7.07:1 (the edges of the keys, the install line and the figure's cells)
- accent: light #6b4700 on #f0e6d2 6.71:1; dark #e8b44a on #0a0806 10.53:1; uses: the focus ring, the mark of the open page in the header, the tick on a copied key; never running text
- problem colour: none: the problem words (a refused copy, a clip that did not load) are set in the ink, with a warning glyph in the accent before them
- body size: 18 px
- other words: 15 px
- smallest: 15 px
- line height: body 1.55, other words 1.4
- line length: body 45 to 72 characters
- faces: Inter (headings, body, keys), JetBrains Mono (code alone: the install line, the request, the response, the TypeScript example, the figure's values)
- weights: 400, 600
- capitals: none
- first screen: controls 4, text styles 6, rules and boxes 3, colours 5; replaced screen: none (a new screen; the shared header's keys are not counted)
- primary action: Run a digital twin, the one filled key of the page
- views: none: the page carries its text and one layer beyond it, the code
- pictures shown: the clip's poster, a capture of the Digital twin tab's result for the worked example; the two-arm figure drawn from the recorded run, one row of turn cells an arm; drawn states: empty the figure's frame with the two arm names and the sentence under it, loading the poster with the browser's own progress ring over it, error the poster with the warning glyph and the sentence beside it

## 1. The heading, the lead and the line that says which kind of twin
- Exists on master: no (`SITE_PAGE_PATHS` in src/server/site-pages.ts holds about, faq, contact, privacy and terms; `/digital-twin` answers 404)
- Does: Says in the heading what the product is and the one thing it does that the ranking pages do not, says in the lead how, and says in one quiet line that this is the people kind of digital twin.
- Wanted by: the searcher who means machines: "Some people use "digital twin" to mean any simulation or digital model." https://www.reddit.com/r/ControlTheory/comments/1xb37if/what_do_you_think_about_digital_twins/phxx4c4/ | the developer: "What exactly are these tools doing that I can't do by typing [...] into ChatGPT?" https://www.reddit.com/r/AI_Agents/comments/1sj4ogh/most_synthetic_user_ai_tools_are_just_chatgpt/ | SIMULATED: all three people of the machine searcher, and Helen Moreau (S1)
- Controls:
  - none: the three texts hold no control; the links in them are plain links with the page's link style, rest, hover (underline thickens), focus (the ring), visited (the same tone)
- States:
  - empty: the server writes the texts into the page; there is no state without them
  - loading: the texts are in the first bytes of the document and paint before any script or the clip
  - error: a server fault answers the site's own error page, which keeps the header and a link home
  - offline: a page already open stays whole; a reload shows the browser's own offline page
  - at a limit: none applies to reading; the demo's limits are said beside the key (feature 2) and in feature 6
  - signed out: the site has no sign-in; every visitor reads the same texts
- Integration: none
- Words: "Digital twin API: run one person with your change and without it" / "Paracosm is an open-source digital twin API. Describe one person, team or market and the change you are weighing. AI agents play it forward turn by turn, once with the change and once without it, from the same seed." / "A twin here is a person, a team or a market, and it models decisions. The machine kind of digital twin, fed by sensors, is a different tool."
- Layouts: phone the heading at 28 px on three lines of about 21 characters, balanced, the lead under it on about seven lines, the quiet line under the lead; tablet the heading at 32 px on two lines, the lead at most 72 characters a line; desktop the heading at 36 px on two balanced lines across the column, the lead under it at most 72 characters a line; wide the heading at 40 px on two balanced lines, the lead on three lines
- Accessibility:
  - contrast: heading and lead light #1a1208 on #f0e6d2 14.95:1, dark #f5f0e4 on #0a0806 17.58:1; the quiet line light #4a3e2c on #f0e6d2 8.41:1, dark #d8ccb0 on #0a0806 12.55:1
  - focus: the skip link is the first stop and lands on the heading; the texts' links follow in reading order with the 2 px ring, light #6b4700 on #f0e6d2 6.71:1 as a ring, dark #e8b44a on #0a0806 10.53:1 as a ring; the header is not fixed, so no stop is hidden under it
  - target size: the texts hold links in running text only, each on a line 28 px tall; the 44 px rule binds the keys of feature 2
  - reflow: at 320 px the heading is 28 px on four lines with no word broken and no sideways scroll
  - text spacing: at 200 per cent text and with the spacing overrides the heading wraps to more lines and pushes the lead down; nothing is cut
  - motion: none (the texts do not move)
  - names and roles: one h1, the page's only one; the lead and the quiet line are paragraphs
  - media: none (the texts hold no image, sound or video)
  - errors: none (the texts raise no error)
- QA:
  1. Open /digital-twin -> one h1 reading "Digital twin API: run one person with your change and without it", 1440 px, light, any visitor
  2. Count the h1's lines -> 2 at 1440, 2 at 1100, 2 at 768, 3 at 390, 4 at 320, none ending on one word, both looks, any visitor
  3. Read the first screen without scrolling -> the quiet line "A twin here is a person, a team or a market, and it models decisions. The machine kind of digital twin, fed by sensors, is a different tool." is inside the first 844 px, 390 px, dark, any visitor
  4. Measure the computed styles -> the h1 600 weight, the lead 18 px at 1.55, the quiet line 15 px, each ratio at or over this list's figures, 390 and 1440 px, both looks, any visitor
  5. Search the page for a small uppercase word above any heading -> none, 1440 px, light, any visitor
  6. Set text to 200 per cent -> no clipped or overlapping word in the three texts, 390 px, light, any visitor
- Competitors: neuroflash: "One API for the entire neuroflash stack." over a line on querying a million people https://neuroflash.com/digital-twins-api/ | Synthetic Users: "From 1 to 1 million interviews, before lunch." https://www.syntheticusers.com/ | Artificial Societies: "Simulate decisions that matter." https://societies.io/ | Azure: the page's heading is its product's name and "APIs and SDKs" https://learn.microsoft.com/en-us/azure/digital-twins/concepts-apis-sdks

## 2. The ways on: the run key, the request key and the install line
- Exists on master: no (the page is absent; the home page's key row, src/dashboard/landing.html lines 189 to 198, is the nearest sibling and its install line and Copy are reused)
- Does: One row under the lead: the filled key that opens the demo's Digital twin tab, a second key that jumps to the request, and the install line with its Copy key.
- Wanted by: the product file's first-time visitor: "It seems like Google, of all companies, can afford to let prospective developers at least try the thing they want you to pay for." https://news.ycombinator.com/item?id=40868985 | the developer: "three things i'd want first-class" https://www.reddit.com/r/LLMDevs/comments/1seq3ky/using_llm_agents_to_simulate_user_behavior_before/of3i3m7/ | SIMULATED: Wren Achebe, Noor Haddad, Jonah Pike (S5)
- Controls:
  - Run a digital twin (a link styled as the filled key, to /sim?tab=quickstart&make=twin): rest, two lines, the label over the second line; hover, the key's hover fill; pressed, down 1 px; focus, the ring; on a server that is not the hosted demo the second line reads "On this server's keys"
  - API request (a link styled as the outlined key, to the page's own #the-call): rest; hover, the edge in the ink; pressed; focus, the ring; on arrival the section's heading takes focus
  - the install line (a code line that can be selected, with its "$" drawn before it and not copied): rest; focus, the ring
  - Copy (a button inside the install line's box): rest "Copy"; pressed and copied, "Copied" with a tick for two seconds; refused, the key returns to "Copy" and the line under the row says why; without script the key is absent and the line can be selected
- States:
  - empty: the row is written by the server; it has no state without its keys
  - loading: the two links work before any script loads; Copy appears when the page's script has run
  - error: a refused copy shows "The browser did not copy the line. Select it and copy it." under the row, and the line is selected for the visitor
  - offline: the request key and Copy work; the run key leads to the browser's own offline page
  - at a limit: the page does not read a visitor's allowance; when the day's free run is used the Digital twin tab says so and offers Settings for the visitor's own key (docs/design/sim-first-screen/1440-light-no-free-run-left.png), and feature 6 says the limit in words
  - signed out: the site has no sign-in; every visitor gets the same row
- Integration: none on the page; the run key opens the demo, whose runs go through AgentOS inside the dashboard (not this page's code)
- Words: "Run a digital twin" / "A free run, 2 turns" (the 2 is the twin tab's turn count, read from the server when the page is written) / "On this server's keys" / "API request" / "npm install paracosm" / "Copy" / "Copied" / "The line was copied." / "The browser did not copy the line. Select it and copy it."
- Layouts: phone two rows, each one row: the run key (about 210 px) beside API request (about 116 px), then the install line with Copy inside its box, full width; tablet one row of three: the run key, API request, the install line with Copy; desktop the same one row, left-aligned under the lead; wide the same row, the install line 308 px wide as on the home page
- Accessibility:
  - contrast: primary key label light #faf6ee on #8e2c0c 7.74:1, dark primary key label #0a0806 on #e06530 5.78:1; the outlined key's words light #1a1208 on #f0e6d2 14.95:1, dark #f5f0e4 on #0a0806 17.58:1; its edge light #6a5c44 on #f0e6d2 5.25:1, dark edge #a89878 on #0a0806 7.07:1; the install line's words light #1a1208 on #f3eada 15.51:1, dark #f5f0e4 on #14110e 16.54:1; the refused sentence in the ink, light #1a1208 on #f0e6d2 14.95:1, dark #f5f0e4 on #0a0806 17.58:1
  - focus: after the texts' links: the run key, API request, the install line, Copy; the 2 px ring outside each, light ring #6b4700 on #f0e6d2 6.71:1, dark ring #e8b44a on #0a0806 10.53:1
  - target size: the run key 60 px tall, API request and Copy 44 px tall and at least 88 px wide at the phone width
  - reflow: at 320 px the run key and API request share one row (the request key narrows to its label), and the install line with Copy is the second row; no sideways scroll, no key alone on a row
  - text spacing: at 200 per cent text the run key grows taller and keeps both lines; the install line scrolls inside its own box
  - motion: the copied tick appears with no movement; reduced motion changes nothing
  - names and roles: a link named "Run a digital twin, a free run, 2 turns"; a link named "API request"; a region named "Install command"; a button named "Copy the install command"; "The line was copied." and the refused sentence are announced politely from a status region without taking focus
  - media: none (the row holds no image, sound or video)
  - errors: the refused copy is named in text under the row with the way forward, select and copy
- QA:
  1. Press Run a digital twin -> the address is /sim?tab=quickstart&make=twin and the Digital twin tab is open, 1440 px, light, any visitor
  2. Press API request -> the view moves to the heading "The call" and that heading holds focus, 390 px, dark, any visitor
  3. Press Copy -> the key reads "Copied" for two seconds and the clipboard holds "npm install paracosm" with no "$", 1440 px, dark, any visitor
  4. Press Copy with the clipboard blocked -> "The browser did not copy the line. Select it and copy it." under the row, the line selected, 390 px, light, any visitor
  5. Measure the row -> the run key and API request on one row and the install line with Copy on the next, each control at least 44 px tall, at 320, 360, 390, 430 and 480 px; all three on one row at 768 px, both looks, any visitor
  6. Tab from the heading -> the order is the run key, API request, the install line, Copy, each with a visible ring, 1440 px, light, keyboard only
  7. Open the page on a server that is not the hosted demo -> the run key's second line reads "On this server's keys", 1440 px, light, any visitor
  8. Read the page's sent events after the two presses -> one demo-open event with the page's own from value and one copy event with what install and result copied, 1440 px, light, a visitor who accepted counting
- Competitors: neuroflash: "Get a free API key", "Read the docs", and "Includes 5,000 free credits per day, self-serve, no subscription." https://neuroflash.com/digital-twins-api/ | Synthetic Users: "Book demo" https://www.syntheticusers.com/ | Artificial Societies: "Book demo" over a form https://societies.io/

## 3. The clip of a twin run, with its poster
- Exists on master: no (assets/demo holds twin clips of an earlier interface and of a patient, digital-twin-atlas-lab-hero.mp4 and digital-twin-maria-2-hero.mp4; none shows the worked example in today's Digital twin tab)
- Does: Shows the product working: a short silent clip of the worked example run in the demo's Digital twin tab, with its poster shown until a visitor presses play.
- Wanted by: the searcher who means machines: "I guess I'm waiting for someone to point at something and say this is my digital twin." https://www.reddit.com/r/digitaltwin/comments/rgnpyo/i_get_what_a_digital_twin_is_but_i_dont_know_what/honuuzi/ | SIMULATED: Wren Achebe, Noor Haddad, Jonah Pike (S5)
- Controls:
  - Play the clip (a key in the row under the picture, never over it): rest; hover; pressed; focus, the ring; while the clip plays it reads Pause the clip
  - the clip (the browser's own player, whose own controls show only once it plays): the poster before play, with no control drawn over it; playing; paused; ended, back on the poster
  - What the clip shows (a fold under the clip that opens in place): closed; open, the clip's caption lines as a list; focus, the ring
- States:
  - empty: a build with no clip file shows the poster as a plain picture with its caption and no player
  - loading: nothing of the clip is fetched before a press (at about half a megabyte, a metadata preload reads the whole file, so the player preloads none); after a press the poster stays under the browser's own progress ring until the first frame
  - error: the poster stays and "The clip did not load. The picture shows the same run's result." stands under it
  - offline: as error; the poster, already loaded, stays
  - at a limit: none: the clip is a file and no allowance counts it
  - signed out: the site has no sign-in; every visitor gets the same clip
- Integration: none on the page; the clip and its poster are made by the demo video workflow (.github/workflows/demo-video.yml, scripts/remotion/record-demo.mjs) from the live Digital twin tab
- Words: "A twin run in the demo's Digital twin tab: the subject and the change go in, the turns arrive, the result opens." / "Play the clip" / "Pause the clip" / "What the clip shows" / "The clip did not load. The picture shows the same run's result." / the fold's lines are the clip's own caption lines, in order
- Layouts: phone the clip the full column width at 16 to 9, under the key rows, the first 120 px of it inside the first 844 px, then the caption, then Play the clip and the fold's title on one row; tablet the full column width; desktop the clip in the right half of the first screen beside the texts and keys, 560 px wide, or under them at the column's width, as the picked picture shows; wide as desktop, at most 640 px wide beside the texts
- Accessibility:
  - contrast: the caption and the error sentence light #4a3e2c on #f0e6d2 8.41:1, dark #d8ccb0 on #0a0806 12.55:1; the fold's title in the ink, light #1a1208 on #f0e6d2 14.95:1, dark #f5f0e4 on #0a0806 17.58:1; the clip's frame edge light #6a5c44 on #f0e6d2 5.25:1, dark edge #a89878 on #0a0806 7.07:1
  - focus: after Copy: Play the clip, then the fold; once the clip plays, the player is a stop too; Space and Enter on the key play and pause
  - target size: Play the clip 44 px tall and at least 120 px wide at the phone width; the fold's title row 48 px tall
  - reflow: at 320 px the clip is 288 px wide at 16 to 9 with no sideways scroll
  - text spacing: at 200 per cent text the caption wraps under the clip and the fold's lines wrap; nothing is cut
  - motion: nothing plays without a press, for every visitor, so reduced motion and full motion show the same poster; the clip has no flashing frame
  - names and roles: a button named "Play the clip", then "Pause the clip", with its pressed state announced; the player is named "A twin run in the demo's Digital twin tab"; the fold is a disclosure whose state, open or closed, is announced
  - media: the clip is silent, with its captions burned in and the same lines as a captions track; the fold gives the lines as text; the poster's text equivalent is the caption
  - errors: "The clip did not load. The picture shows the same run's result." in text under the poster
- QA:
  1. Open the page and wait -> the poster shows and nothing plays, 1440 px, light, any visitor
  2. Read the network log before any press -> no request for the clip's files was made, 390 px, dark, any visitor
  3. Press Play the clip -> the clip plays with captions visible and the key reads "Pause the clip"; press it again -> the clip pauses, 1440 px, dark, keyboard only
  4. Set the system to reduced motion and open the page -> the poster until a press, 390 px, light, any visitor
  5. Block the clip's address and press Play the clip -> "The clip did not load. The picture shows the same run's result." under the poster, 1440 px, light, any visitor
  6. Open What the clip shows -> the caption lines as a list, in place, with no dialog, 390 px, light, screen reader
  7. Look at the poster -> the Digital twin tab with the subject "Dana Okafor" and the intervention "Three-step setup", no patient and no clinical measure, 1440 px, both looks, any visitor
  8. Look at the poster before any press -> no key, glyph or bar is drawn over it; Play the clip and What the clip shows share one row under the caption at 320, 390 and 1440 px, both looks, any visitor
- Competitors: neuroflash: a panel of pre-made answers a visitor switches between, labelled "Pre-produced Digital Twins responses" https://neuroflash.com/digital-twins-api/ | Synthetic Users, Artificial Societies: no run shown on the page read https://www.syntheticusers.com/ https://societies.io/

## 4. One run, two arms: the figure
- Exists on master: no (the page is absent; the two arms exist in the package: `twin.intervene` and `twin.simulate`, README.md, "Digital twins: subjects and interventions")
- Does: Explains what a twin run is, one subject, one change and a control arm from the same seed, and draws the worked example's two recorded arms turn by turn so the difference can be read.
- Wanted by: the developer: "a way to define what success and failure look like that's separate from the agent's own judgment" https://www.reddit.com/r/LLMDevs/comments/1seq3ky/using_llm_agents_to_simulate_user_behavior_before/of3i3m7/ | the researcher: "whether the actual outcome matched what your simulation predicted? I'm a stats nerd, so I'm just here for the data." https://news.ycombinator.com/item?id=44766808 | SIMULATED: Tomás Rey, Helen Moreau, Ingrid Solheim, Marta Weiss (S3)
- Controls:
  - the arm switch (phone and tablet only; two segments on one row): With the change, chosen at first; Control; the chosen segment is marked by a filled ground and a tick, never by colour alone; focus, the ring; the arrow keys move between the two
  - a turn cell (a group, not a control): its turn number, the turn's decision in one line, and the world's measures as name and value; under each value the other arm's value in the quiet tone
- States:
  - empty: a build with no recording shows the figure's frame with the two arm names and "The recorded run is not in this build." and the text above stands on its own
  - loading: the figure is written by the server from a file in the package; it paints with the page
  - error: a recording that fails its schema check is treated as absent, with the empty state's words
  - offline: a page already open keeps the figure
  - at a limit: at the most turns a run takes over HTTP, 6, the desktop row holds six cells of about 155 px and the phone list holds six rows; at 1 turn one cell stands under each arm name; the figure draws the recording's own count and no more
  - signed out: the site has no sign-in; every visitor gets the same figure
- Integration: none at view time; the recording is two RunArtifacts of the worked example, the arm with the intervention and the control, made in CI with the package's own `DigitalTwin` and trimmed to the turns' decisions and measures
- Words: "One run, two arms" / "A twin run takes one subject and one change, which the API calls an intervention. Run it, then run the control arm: the same subject, the same leader and the same seed, with no change. The kernel is seeded, so both arms start alike." / "With the change" / "Control" / "Turn 1" / "Over HTTP and in the demo's tab, a run is the arm with the change. The control arm runs from TypeScript with twin.simulate()." / "The recorded run is not in this build."
- Layouts: phone the text, then the arm switch on one row, then the chosen arm's turns as a list, one turn a row, each value with the other arm's value under it; tablet the same with the switch, the list two measures wide; desktop the two arms as two rows of turn cells, With the change over Control, the turns in columns so a turn of one arm stands over the same turn of the other, and the shared start drawn once at the left; the turns share the figure's width, and a turn's measures stand in columns of at least 140 px, so at 2 turns both arms are read together; wide the same
- Accessibility:
  - contrast: heading and text light #1a1208 on #f0e6d2 14.95:1, dark #f5f0e4 on #0a0806 17.58:1; arm names and turn labels in the ink at the same ratios; values in the mono face light #1a1208 on #f3eada 15.51:1, dark #f5f0e4 on #14110e 16.54:1; the other arm's value light #4a3e2c on #f3eada 8.72:1, dark #d8ccb0 on #14110e 11.81:1; cell edge light #6a5c44 on #f3eada 5.45:1, dark edge #a89878 on #14110e 6.65:1
  - focus: the switch is one stop, moved inside by the arrow keys; the cells are not stops; the ring around the chosen segment
  - target size: each segment 44 px tall and at least 120 px wide at the phone width
  - reflow: at 320 px the switch stays one row of two segments and the turns are a list one measure wide; no sideways scroll
  - text spacing: at 200 per cent text each turn's decision line wraps inside its row; values stay on their own lines
  - motion: none (the figure is drawn whole; switching arms swaps the list with no movement)
  - names and roles: the figure has the name "The worked example, turn by turn, with the change and as the control"; the switch is a radio group named "Arm" with two radios; each turn is a group named "Turn 1" and so on; the arms are told apart by their names in words
  - media: the figure's text equivalent is a list in the page: one sentence a turn giving both arms' decisions and measures
  - errors: "The recorded run is not in this build." in text inside the figure's frame; the paragraph above it explains the two arms without the figure
- QA:
  1. Read the section -> the heading "One run, two arms" and the sentence "Over HTTP and in the demo's tab, a run is the arm with the change. The control arm runs from TypeScript with twin.simulate().", 1440 px, light, any visitor
  2. Compare the figure with the recording file -> every decision line and every value in the figure is in the file, and both arms carry the same seed and subject id, 1440 px, light, any visitor
  3. Look at the two arms -> With the change stands over Control with each turn in a shared column, and the two are named in words, 1440 px, dark, any visitor
  4. Press Control -> the list shows the control arm's turns and each value carries the other arm's value under it, 390 px, light, any visitor
  5. Move with the arrow keys inside the switch -> the choice moves and is announced as a radio, 390 px, dark, keyboard and screen reader
  6. Load the page with a 1-turn recording, then a 6-turn recording -> one cell an arm, then six cells an arm in one row at 1440 px and six rows at 390 px, with no sideways scroll, both looks, any visitor
  7. Load the page with no recording -> the frame, the two arm names and "The recorded run is not in this build.", 1440 px, light, any visitor
  8. Read the figure's measure names -> none is a clinical measure, 1440 px, light, any visitor
- Competitors: neuroflash: one score and a rationale for a question, with nothing to compare it with https://neuroflash.com/digital-twins-api/ | Artificial Societies: lists "Multiverse experiments" as a method, with no figure of one on the page read https://societies.io/ | Roundtable, when it simulated surveys: one answer distribution, of which a reader wrote "people need real data to evaluate the response" https://news.ycombinator.com/item?id=36872093

## 5. The call: the request and the response over HTTP, and the TypeScript example
- Exists on master: no (the page is absent; the words exist in docs/HTTP_API.md, the section `POST /api/quickstart/simulate-intervention`, and in README.md, "Digital twins: subjects and interventions"; the code pane and its Copy exist in assets/landing.css and assets/landing-sections.js)
- Does: Shows the request and the 200 response of POST /api/quickstart/simulate-intervention side by side, then the TypeScript example that runs both arms, each in the site's code pane with a Copy key that is visible at rest.
- Wanted by: the developer: "three things i'd want first-class: 1. **objectives, not scripts.** [...] 3. **interaction traces.** every action, every page state, every decision the agent made and why." https://www.reddit.com/r/LLMDevs/comments/1seq3ky/using_llm_agents_to_simulate_user_behavior_before/of3i3m7/ | the developer: "if you can't control everything (incl the sys prompt) then you basically control nothing for these LLMs" https://www.reddit.com/r/AI_Agents/comments/1sj4ogh/most_synthetic_user_ai_tools_are_just_chatgpt/ofqs0sg/ | SIMULATED: Tomás Rey, Noor Haddad, Kofi Mensah (S2)
- Controls:
  - Copy, on each of the three panes (the request, the response, the TypeScript example): rest "Copy", visible without hover; copied, "Copied" with a tick for two seconds; refused, the pane's status line says why; without script the key is absent and the code can be selected
  - each pane's code (a region that scrolls inside itself and takes focus): rest; focus, the ring inside the pane; the arrow keys scroll it
  - Every field and status code (a link to the HTTP API docs' section for the route): rest, hover, focus, visited
- States:
  - empty: the three panes are written by the server from the same strings the docs' check reads; there is no state without them
  - loading: the code is in the document; Copy appears when the page's script has run
  - error: a refused copy shows "The browser did not copy the code. Select it and copy it." in the pane's status line
  - offline: the panes and Copy work on a page already open
  - at a limit: a pane taller than 480 px scrolls inside itself; the page states the route's own bounds in one line and leaves the rest to the docs
  - signed out: the site has no sign-in; the samples hold no key of any visitor, and a sample that names a key writes YOUR_API_KEY
- Integration: none on the page; the route it documents runs a twin through the package's `DigitalTwin`, which runs on AgentOS (@framers/agentos, the version the package's lockfile holds)
- Words: "The call" / "Over HTTP" / "POST /api/quickstart/simulate-intervention" / "200 response" / "Send it to a server you run with npx paracosm dashboard, at http://localhost:3456. A run takes 1 to 6 turns, 2 unless you ask." / "artifact is the run's whole RunArtifact, with the subject and the intervention recorded." / "Every field and status code" / "In TypeScript, with the control arm" / "Install with npm install paracosm. It needs Node.js 22 or newer and an OpenAI or Anthropic API key." / "Copy" / "Copied" / "The code was copied." / "The browser did not copy the code. Select it and copy it."; the request body, the response and the TypeScript example are the docs' own, character for character: docs/HTTP_API.md lines 802 to 818 and line 833, README.md lines 58 to 87
- Layouts: phone the request pane, then the response pane, then the TypeScript pane, each the full column width, each scrolling sideways inside itself for a long line; tablet the same stack; desktop the request and the response side by side, 7 to 5, under "Over HTTP", then the TypeScript pane at the column's width, at most 96 characters a line; wide the same, the panes at most 1200 px together
- Accessibility:
  - contrast: the panes are dark in both looks: code #f5f0e4 on #0a0806 17.58:1 in both; captions and comments #d8ccb0 on #0a0806 12.55:1; keywords #4ca8a8 on #0a0806 7.12:1; strings #e8b44a on #0a0806 10.53:1; numbers #6aad48 on #0a0806 7.32:1; the Copy key's words #f5f0e4 on #0a0806 17.58:1 and its edge #a89878 on #0a0806 7.07:1; the pane against the light page, its fill as the edge #0a0806 on #f0e6d2 16.14:1; headings and sentences in the ink, light #1a1208 on #f0e6d2 14.95:1, dark #f5f0e4 on #0a0806 17.58:1
  - focus: in order: the request's code, its Copy, the response's code, its Copy, the docs link, the TypeScript code, its Copy; the ring inside each pane #e8b44a on #0a0806 10.53:1 as a ring
  - target size: each Copy 44 px tall and at least 88 px wide at every width
  - reflow: at 320 px each pane is the column's width and a long line scrolls inside the pane, which is a named region reachable by keyboard; the page itself does not scroll sideways
  - text spacing: at 200 per cent text the code keeps its lines and scrolls inside its pane; captions wrap
  - motion: the copied tick appears with no movement; reduced motion changes nothing
  - names and roles: regions named "The request", "The 200 response" and "The TypeScript example"; buttons named "Copy the request", "Copy the response" and "Copy the TypeScript example"; "The code was copied." and the refused sentence are announced politely from each pane's status line
  - media: none (code is text; no picture stands in for it)
  - errors: the refused copy is named in the pane's status line with the way forward, select and copy
- QA:
  1. Read the request pane -> its body equals the request body in docs/HTTP_API.md character for character, with the subject id "persona-dana", 1440 px, light, any visitor
  2. Read the response pane -> it equals the docs' 200 response, 1440 px, light, any visitor
  3. Press Copy on the request -> the key reads "Copied" for two seconds and the clipboard holds the whole request, 1440 px, dark, any visitor
  4. Press Copy on the TypeScript example with the clipboard blocked -> "The browser did not copy the code. Select it and copy it." in that pane's status line, 390 px, light, any visitor
  5. Look at each pane without pointing at it -> its Copy key is visible, 390 and 1440 px, both looks, any visitor
  6. Press Every field and status code -> the HTTP API docs open at the section for POST /api/quickstart/simulate-intervention, 1440 px, light, any visitor
  7. Run the repository's doc-example check -> the page's TypeScript example type-checks against the package, in CI
  8. Measure the panes -> the request and the response side by side at 1440 px, stacked at 390 and 768 px, no sideways scroll of the page at 320 px, both looks, any visitor
  9. Search the three samples for a provider key -> none; a sample that names one writes YOUR_API_KEY, 1440 px, light, any visitor
- Competitors: neuroflash: one curl request and its JSON answer on the first screen https://neuroflash.com/digital-twins-api/ | Azure: tables of SDKs and limits, with no request on the page read https://learn.microsoft.com/en-us/azure/digital-twins/concepts-apis-sdks | Synthetic Users, Artificial Societies: no code on the pages read https://www.syntheticusers.com/ https://societies.io/

## 6. What a twin run tells you, and the demo's limits
- Exists on master: no (the page is absent; the demo's limits are stated in the FAQ's answers, src/dashboard/landing.html section#faq and src/server/site-pages.ts `projectQuestions`)
- Does: Says in three short paragraphs what a twin run is good for and what it is not, what the seed fixes and what a model writes, and what the hosted demo allows on the host's keys; then one sentence with the ways on.
- Wanted by: the product person: "Cool idea as long as it's framed as "pre-research" rather than a straight replacement for real humans." https://www.reddit.com/r/UXResearch/comments/1i0xi5e/ab_testing_and_uxr_is_too_slow_what_if_ai_agents/nq2thzg/ | the product person: "LLMs always sound confident about their answers, whether right or wrong." https://www.reddit.com/r/Marketresearch/comments/1n3sp9t/reconciling_academic_data_on_synthetic_users_with/nbgyli1/ | SIMULATED: Helen Moreau, Samira Qureshi, Marta Weiss (S6)
- Controls:
  - the links in the closing sentence (the Digital twin tab, the FAQ, the HTTP API docs, GitHub, npm): rest, hover, focus with the ring, visited
- States:
  - empty: the paragraphs are written by the server; there is no state without them
  - loading: the text paints with the page
  - error: a server fault answers the site's own error page
  - offline: a page already open keeps the text
  - at a limit: this is where the limits are said: the demo's turn count and the daily limit on the host's keys, each read from the server's own settings when the page is written, with the way forward, the visitor's own key in Settings
  - signed out: the site has no sign-in; on a server that is not the hosted demo the third paragraph reads "Runs on this server use its own API keys."
- Integration: none
- Words: "What a twin run tells you" / "A twin run is a simulation. Its people are written by a language model from the profile you give, and no real person is asked anything. Use it before research, to find the objections and edge cases worth testing with real people." / "The kernel and the seed are fixed, so both arms start alike. A language model writes each turn, so read a difference between the arms as a lead to check. A second pair of runs with another seed is a fair test of it." / "In the hosted demo, a twin run on the host's keys is 2 turns and counts against the day's free runs for your address. Your own OpenAI or Anthropic key, entered in Settings, lifts both." / "Runs on this server use its own API keys." / "Run one in the demo's Digital twin tab, or read more in the FAQ and the HTTP API docs. The source is on GitHub and the package on npm."
- Layouts: phone one column, the three paragraphs and the closing sentence, at most 40 characters a line; tablet one column at most 72 characters a line; desktop one column at most 72 characters a line, left-aligned in the 1200 px column as About's bands are; wide the same
- Accessibility:
  - contrast: heading and paragraphs light #1a1208 on #f0e6d2 14.95:1, dark #f5f0e4 on #0a0806 17.58:1; links in the ink with an underline, the same ratios
  - focus: the closing sentence's links in reading order with the ring, light ring #6b4700 on #f0e6d2 6.71:1, dark ring #e8b44a on #0a0806 10.53:1
  - target size: links in running text on lines 28 px tall; no key in this section
  - reflow: at 320 px one column, no sideways scroll
  - text spacing: at 200 per cent text the paragraphs wrap and nothing is cut
  - motion: none (the section does not move)
  - names and roles: an h2 and paragraphs; each link is named by its own words, "the demo's Digital twin tab", "the FAQ", "the HTTP API docs", "GitHub", "npm"
  - media: none (the section holds no image, sound or video)
  - errors: none (the section raises no error)
- QA:
  1. Read the section -> the heading "What a twin run tells you" and the sentence "Use it before research, to find the objections and edge cases worth testing with real people.", 1440 px, light, any visitor
  2. Compare the turn count in the third paragraph with the server's setting -> they are the same number, on the hosted demo, 1440 px, light, any visitor
  3. Open the page on a server that is not the hosted demo -> the third paragraph reads "Runs on this server use its own API keys.", 1440 px, light, any visitor
  4. Search the page for a per cent sign beside the words accuracy, parity or predict -> none, 1440 px, light, any visitor
  5. Press each link of the closing sentence -> the Digital twin tab, /faq, the HTTP API docs' section, the repository and the package page, 390 px, dark, any visitor
  6. Measure the paragraphs -> 18 px at 1.55 line height and at most 72 characters a line at 1440 px, both looks, any visitor
- Competitors: Synthetic Users: "designed as a discovery co-pilot, not a replacement for real research" https://www.syntheticusers.com/ | neuroflash: "85-95% prediction parity" https://neuroflash.com/digital-twins-api/ | Artificial Societies: "89.6% top-line accuracy" https://societies.io/

## 7. The ways in and back: the header, the foot and the pages that link here
- Exists on master: no (no row for the page in the header's More menu, assets/site-header.js lines 107 to 146; none in the foot, src/server/site-footer-links.ts lines 37 to 45; no link in src/dashboard/landing.html, README.md, docs/HTTP_API.md or src/dashboard/public/llms.txt)
- Does: Puts the page one press from every page of the site and from the documents a developer reads, so a visitor can come back to it and a crawler can find it.
- Wanted by: the researcher: "I'm a stats nerd, so I'm just here for the data." https://news.ycombinator.com/item?id=44766808 | SIMULATED: Ingrid Solheim, who found the sentence she needed two clicks from where she landed, and Kofi Mensah, who read the repository and never the site | none: for the header and foot rows, which the spec asks for so the page has a place in the site
- Controls:
  - Digital twin API, a row in More's menu, in its Paracosm group above FAQ, with the line "One subject, one change, and a control run.": rest, hover, focus, and the page's mark while /digital-twin is open, when More carries the mark too
  - Digital twin API, a link in the foot after Docs: rest, hover, focus
  - the words "digital twin API" in the home page's lead, as a link: rest, hover, focus
  - the links from the FAQ's digital twin answer, the README's Digital twins section and the HTTP API docs' section: plain links
- States:
  - empty: none: the rows and links are written into each page
  - loading: the header's menu is built by its script; before it runs, the foot's link is the way in
  - error: a link to the page on a build without it would answer the site's "This page is not here" page; the page and its links ship in one change so that state is never live
  - offline: a link pressed offline shows the browser's own offline page
  - at a limit: at 320 px More's menu scrolls inside itself with the new row in it; the header row stays one row
  - signed out: the site has no sign-in; every visitor gets the same links
- Integration: none
- Words: "Digital twin API" / "One subject, one change, and a control run." / in the FAQ's answer: "The digital twin API page shows a run, the request and the control arm." / in README.md and docs/HTTP_API.md: "The digital twin API page shows a run, its request and response, and the control arm." / in llms.txt: "Digital twin API: one subject, one intervention and a control arm with the same seed, with the request and response of POST /api/quickstart/simulate-intervention"
- Layouts: phone the row is in the menu behind the header's Menu key, and the foot's links wrap as they do today; tablet the same, the key reads More; desktop the row is in More's menu and the foot is one line; wide the same
- Accessibility:
  - contrast: the menu row's name light #1a1208 on #f3eada 15.51:1, dark #f5f0e4 on #14110e 16.54:1; its line light #4a3e2c on #f3eada 8.72:1, dark #d8ccb0 on #14110e 11.81:1; the foot's link light #1a1208 on #f0e6d2 14.95:1, dark #f5f0e4 on #0a0806 17.58:1
  - focus: the menu's own order, the new row before FAQ; Escape closes the menu and returns focus to More; the foot's link after Docs
  - target size: the menu row 48 px tall; the foot's link 44 px tall at the phone width
  - reflow: at 320 px the header stays one row and the menu fills its width and scrolls up and down only
  - text spacing: at 200 per cent text the row's line wraps under its name inside the menu
  - motion: the menu opens as it does today; reduced motion shows it with no movement
  - names and roles: a menu item named "Digital twin API", with the page's mark announced as the current page while it is open; the foot's link named "Digital twin API"
  - media: none (links hold no image, sound or video)
  - errors: none (a link raises no error of its own)
- QA:
  1. Open More on the home page -> a row "Digital twin API" with "One subject, one change, and a control run." above FAQ, 1440 px, light, any visitor
  2. Open /digital-twin and look at the header -> More carries the page's mark and its row is marked as the current page, 390 and 1440 px, both looks, any visitor
  3. Read the foot of /about -> a link "Digital twin API" after Docs, 1440 px, light, any visitor
  4. Press "digital twin API" in the home page's lead -> /digital-twin opens, 390 px, dark, any visitor
  5. Read /faq's digital twin answer -> it holds a link to /digital-twin, 1440 px, light, any visitor
  6. Read README.md's Digital twins section and docs/HTTP_API.md's section for the route -> each holds https://paracosm.agentos.sh/digital-twin, in the repository at the change's commit
  7. Read /llms.txt and /llms-full.txt -> each lists the page with its line, any client
  8. Measure the header at 320, 360, 390, 430, 480 and 768 px on /digital-twin -> one row, more than one control in it, both looks, any visitor
  9. Open More, then press Escape, then open it and press outside -> the menu closes each time and focus returns to More, 1440 px, light, keyboard
- Competitors: neuroflash: its API page is a row of the site's Integrations menu https://neuroflash.com/digital-twins-api/ | Azure: the page sits in the product's docs tree https://learn.microsoft.com/en-us/azure/digital-twins/concepts-apis-sdks

## 8. What a search engine and a shared link read
- Exists on master: no (no entry for the page in `WORDS` or `SITE_PAGE_PATHS`, src/server/site-pages.ts; no line in the sitemap the server writes)
- Does: Gives the page its title, its description, one canonical address, its share card, its structured data and its place in the sitemap, so the search that brings a visitor shows what the page is.
- Wanted by: the searcher who means machines: "It's a buzzword, so it will be abused to fit any preconceived idea the implementer has." https://www.reddit.com/r/engineering/comments/qlx6bd/this_weeks_annoying_buzzword_digital_twin/hj618xd/ | none: for the structured data and the sitemap, which no person asks for and every page of the site carries
- Controls:
  - none: this feature is the document's head and two machine-read files
- States:
  - empty: none: the frame writes the head for every page it serves
  - loading: the head is the first bytes of the document
  - error: a page whose description is missing or over 160 characters fails the repository's test before it ships
  - offline: none applies to a document's head
  - at a limit: the title is one line of 63 characters and the description 159, under the 160 the spec sets; a longer one fails the test
  - signed out: the site has no sign-in; the head is the same for every visitor and every crawler
- Integration: none; the IndexNow ping and the Search Console sitemap read the server's own /sitemap.xml
- Words: title "Digital twin API in TypeScript, for people and teams | Paracosm" / description "Digital twin API in TypeScript. Describe one person, team or market and one change, then run it with the change and without it from the same seed. Open source." / share card title, the title / share card text, the description
- Layouts: phone none of its own, the head has no layout; tablet none; desktop none; wide none
- Accessibility:
  - contrast: this feature draws nothing on the page; the browser's tab and a search result draw the title in their own colours, and the page under it keeps its ink, light #1a1208 on #f0e6d2 14.95:1, dark #f5f0e4 on #0a0806 17.58:1
  - focus: none (the head holds no stop)
  - target size: none (0 px of the page; the head holds no control)
  - reflow: none at 320 px; the head has no layout
  - text spacing: none at 200 per cent; the head has no layout
  - motion: none (nothing moves)
  - names and roles: the document's title names the page to a screen reader on arrival; the html element carries lang en
  - media: the share card's picture and the structured data's picture carry the caption of feature 3 as their text
  - errors: none (the head raises no error for a visitor)
- QA:
  1. Fetch /digital-twin -> status 200, one title "Digital twin API in TypeScript, for people and teams | Paracosm", any client
  2. Read the description -> it starts "Digital twin API", is 159 characters and equals this list's words, any client
  3. Read the canonical link -> https://paracosm.agentos.sh/digital-twin, once, any client
  4. Read the JSON-LD -> one block of type TechArticle with headline, description, url, dateModified, isPartOf the site, about the software, publisher, and the poster as its image, any client
  5. Fetch /sitemap.xml -> an entry for https://paracosm.agentos.sh/digital-twin with a lastmod date, any client
  6. Read the Open Graph tags -> og:title, og:description, og:url and og:image present, the image the site's share card, any client
  7. Run the repository's sitemap check and the real-path test for the page -> both pass, in CI
- Competitors: neuroflash: title "Digital Twins API - neuroflash", description led by "Test campaigns, concepts, and content with digital audiences before you invest." https://neuroflash.com/digital-twins-api/ | the blog post ranking second for "LLM digital twin": its title tag is the company's name alone https://www.allwyncorp.com/blog/what-are-digital-twins-and-can-they-be-used-with-large-language-models

## Not taken
- A booked call or a contact form on the page: the top competitors' only way on, and the thing the personas' threads resent; the page's ways on are the demo and the install line. Reopens if the team sells a hosted plan.
- An accuracy or parity figure: no study of this product exists, and the personas distrust the figure on every page that shows one (research/competitors.md, lesson 3). Reopens when a comparison with real outcomes is published, with its method beside it.
- A list of industries or use cases: it would fit any competitor's page unchanged; the home page holds the product's.
- The route's status codes and every field: they live in docs/HTTP_API.md, which the page links; a copy here would drift.
- A form on the page that runs a twin in place: the demo's Digital twin tab is that form, one press away; a second one would be a simpler stand-in for the app's own screen.
- The demo's tab opening with the worked example filled in: the tab reads an example from its address only for an example that has a bundled scenario (InterventionDemoCard.tsx lines 247 to 256), and its empty fields show a patient. That is the Run tab's change, named in DECISIONS.md for that screen's round.
- A control arm in the demo's tab and over HTTP: the package runs it from TypeScript alone. The page says so in feature 4; building it is the product's change, named in DECISIONS.md.
- An event for a press on the clip: the site's fixed list of events has none for a clip, and the two figures this page is read by do not need one.
- A table of the two arms: the site's rule for tables (sorting from the headers, a date filter) does not fit four rows of one run; the arms are a figure with a text equivalent.
- A label above each heading, logos and testimonials: the first is against the site's rules, and the product has none of the others to show.

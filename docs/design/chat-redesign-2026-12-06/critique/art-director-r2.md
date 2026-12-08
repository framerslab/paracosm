# Round 2: the art director's read of the picked screens

A reader that had seen nothing else of the round (a language model, Gemini `gemini-4-neon-high`, in a fresh session, 2026-12-06) was given thirteen pictures and nothing else: the four live captures in `../live/` and the nine pictures of the picked direction in `../sets/gemini/r2/` (a first visit and a conversation at 1,440 and 390 px in both looks, and the large-run state). It was told what the screen is for, what the product is and its range, and the faults earlier drawings were sent back for, in general terms. It scored the look as a whole, then each picture, then answered on scale, named five changes and gave one verdict line. It did not measure contrast or size; the floor lines are in `floors-r2.json` and rank nothing.

Its answer, as returned:

**APPEAL: 4/5**  -  Warm obsidian and archival parchment grounds, the ochre tile-and-ring colony map, borderless editorial answers, and orthogonal lines wiring each answer straight back to highlighted turns give the page real poise; held back from 5 by sparse empty-state voids, stark white inputs on light mode, and a few loose wireframe boxes.
**CURRENCY: 4/5**  -  Evidence-linked Q&A, elided timelines, and counterfactual colony comparison feel squarely modern research software rather than chat-bubble clichés; only radio-like starter circles, boxed mobile grids, and crisp white outlined inputs pull backward.
**DISTINCTNESS: 4/5**  -  The square-tile colony grid with concentric person rings and the elbow-wired turn timeline make the screen unmistakably Paracosm rather than a generic chatbot or SaaS template, even where the roster list itself is conventional.
**BEATS LIVE: Yes.** Decided by: (1) an immediate entry into an example run with people, history, and clickable prompts instead of a dead-end empty canvas; (2) the signature tile-and-ring map grounding who you choose; (3) visible provenance wiring every answer directly to the turns it rests on.
**What live does better:** Uniform chrome discipline - live keeps the mobile active-nav underline intact across both themes, avoids mixing stark white bordered fields onto parchment, and keeps the same minimal composer chrome across desktop and phone without extra footer disclosures.
**Dark and light  -  one design?** Mostly yes in layout and editorial tone, but finish drifts: light mode breaks surface harmony with pure-white outlined inputs and question cards, bright circular halos around map rings, brown-tinted plain metadata, and inverted active/inactive tab colours on mobile.
**Phone screens  -  same design or different?** Same visual family, but a different product architecture: mobile drops the run timeline on first visit, wraps the tile grid in a rounded outline box, hides the map behind `< People` during chat, replaces elbow brackets with an inline two-event strip, adds a `Lived under` switcher and rate-limit footer, and drops desktop's AI-model disclosure.

**live-chat-1440-dark.png**  -  1. FIRST GLANCE: Top nav bar, centered `No agents available yet.` notice, then left `Agent Chat` sidebar; nothing pressable on the canvas (composer disabled). Fails its job - no person and no question.
2. THE PRODUCT WORKING: Pre-run blocked empty state before turn 1 completes.
3. FINISH: Vast empty void looks unfinished; top-right GitHub and theme icons sit in heavy outline boxes; `Agent Chat` uses accent gold instead of plain text.
4. SLIPS: None (copy contradicts nav/itself: `"Settings tab"` vs `RUN`, `"colonist"` vs `"agents"`).
5. Yes - boring and generic: a dead-end dark chat stub with zero simulation artifacts.

**live-chat-1440-light.png**  -  1. FIRST GLANCE: Centered `No agents available yet.` text, top nav bar, then left `Agent Chat` copy; nothing actionable to press. Fails its job completely.
2. THE PRODUCT WORKING: Light-mode pre-run blocked empty state.
3. FINISH: Unpopulated parchment expanse looks unfinished; GitHub and theme buttons are heavily outlined; `Agent Chat` is set in accent brown instead of plain text.
4. SLIPS: None (same `"Settings tab"` / `"colonist"` mismatch).
5. Yes - boring and generic: a vacant boilerplate chat page with nothing distinctive to inspect.

**live-chat-390-dark.png**  -  1. FIRST GLANCE: `Agent Chat` heading, `No agents available yet.` notice, then disabled bottom composer; nothing pressable. Fails its job.
2. THE PRODUCT WORKING: Mobile dark pre-run blocked empty state.
3. FINISH: Empty black void and unmoored gold underline below the hamburger look unfinished; top-right icons are boxed; `Agent Chat` uses accent gold instead of plain text.
4. SLIPS: None.
5. Yes - boring and generic: a standard disabled mobile chat stub with no visual identity.

**live-chat-390-light.png**  -  1. FIRST GLANCE: `Agent Chat` heading, centered empty notice, then disabled `Select a colonist first` bar; nothing pressable. Fails its job.
2. THE PRODUCT WORKING: Mobile light pre-run blocked empty state.
3. FINISH: Large blank beige area and floating hamburger underline look unfinished; top-right icons are boxed; `Agent Chat` uses accent brown instead of plain text.
4. SLIPS: None.
5. Yes - boring and generic: an inert placeholder mobile chat shell.

**empty-1440-dark.png**  -  1. FIRST GLANCE: Ochre tile grid on the left, `What happened in this run` timeline, then `Who do you want to ask?` prompts; would press `Erik Lindqvist  -  What happened to you at turn 2?` first. Passes its job - people and starter questions are immediately clear.
2. THE PRODUCT WORKING: First-visit example-run onboarding (`Mars Genesis`), colony tabs, person search, colony map, run timeline, and starter prompts.
3. FINISH: Large empty lower-right void, only three rings for 53 people, and an unexplained hollow circle on `Carlos Fernandez` look unfinished; hollow circles beside starter prompts look outlined like radio inputs; `Aria Chen` tab splits gold name from white headcount.
4. SLIPS: None.
5. No - the warm dark tile map and historical turn timeline give it unmistakable simulation-tool identity, though the ruled prompt list feels slightly dry.

**empty-1440-light.jpg**  -  1. FIRST GLANCE: Deep brown-ochre tile grid, `What happened in this run` timeline, then `Who do you want to ask?` rows; would press Erik Lindqvist's prompt first. Passes its job cleanly.
2. THE PRODUCT WORKING: Light-mode first-visit onboarding with colony tabs, search, map, timeline, and starter questions.
3. FINISH: Empty lower-right void, bright ring halos overlapping tile edges, and the stray circle on `Carlos Fernandez` look unfinished; `Find a person...` is a stark white outlined box clashing with parchment; plain metadata (`Mars Genesis...`, `T1 · 2035`, `Engineer since turn 1`) is overly tinted in accent brown.
4. SLIPS: None.
5. No - editorial parchment and the dark-ochre tile map avoid generic SaaS defaults despite the rough white search field.

**empty-390-dark.png**  -  1. FIRST GLANCE: Ochre tile grid in the middle, `Talk with the people of this run` heading, then `Who do you want to ask?` at the bottom; would press Erik Lindqvist's prompt first. Passes its job, though only two prompts fit and the run timeline disappears.
2. THE PRODUCT WORKING: Mobile dark first-visit onboarding with colony tabs, search, colony map, and starter prompts.
3. FINISH: Missing gold underline beneath the hamburger (present on live and other mobile screens) and unlabelled map rings look unfinished; the tile grid is trapped in a rounded outline box absent on desktop, and starter rows keep radio-like circles; no misused accent text.
4. SLIPS: None.
5. No - the tile-and-ring visual keeps it distinct, though boxing the map in a thin outline makes it feel more wireframe-basic than desktop.

**empty-390-light.png**  -  1. FIRST GLANCE: Boxed brown-ochre tile grid, `Talk with the people of this run` heading, then the two starter prompts below; would press Erik Lindqvist's question first. Passes its job, minus the run timeline and roster.
2. THE PRODUCT WORKING: Mobile light first-visit onboarding with colony tabs, search, map, and starter questions.
3. FINISH: Pale ring halos overlap tile edges; both the map frame and the stark white `Find a person...` box have harsh outlines; inactive `Dietrich Voss / 55 people` and subtitle metadata use accent brown while active `Aria Chen` is black (reversing desktop).
4. SLIPS: None.
5. No - warm parchment and the tile grid preserve clear product character, though the bordered map box and white search field lean slightly dated.

**full-1440-dark.png**  -  1. FIRST GLANCE: `Erik Lindqvist` header and ochre tile map, the two glowing gold timeline nodes wired via orthogonal brackets into the answer, then the answer text; would press `Ask Erik...` or `Ask the same under Dietrich Voss`. Passes its job decisively.
2. THE PRODUCT WORKING: Active character chat with live timeline-to-answer provenance brackets, map selection, roster, counterfactual prompt, and transcript tools.
3. FINISH: `Erik Lindqvist` map label overlaps a tile edge, the question container nearly vanishes into the ground, and `Carlos Fernandez` keeps the unexplained hollow circle; no unwarranted outlines on the answer; utility actions `Copy`, `Download`, `Clear`, and `Copy answer` use accent amber and should be plain text.
4. SLIPS: None.
5. No - the hero screen of the set: orthogonal provenance lines connecting turn nodes straight to an unboxed answer look sharp, original, and unmistakably purpose-built.

**full-1440-light.png**  -  1. FIRST GLANCE: `Erik Lindqvist` header and dark-ochre tile grid, the two ringed turn nodes bracketed into the answer, then the answer paragraph; would press `Ask Erik...` or `Ask the same under Dietrich Voss`. Passes its job clearly.
2. THE PRODUCT WORKING: Light-mode active conversation with provenance brackets, map pin, roster, and export controls.
3. FINISH: Map label cuts across a tile and `Carlos Fernandez` keeps the stray circle; the question card, map pill, and pure-white `Ask Erik...` field carry hard outlines that break the paper calm; utility words `Copy`, `Download`, `Clear`, and `Copy answer` use accent brown and should be plain text.
4. SLIPS: None.
5. No - reads like an editorial research notebook rather than generic chat UI, even with the stiff outlined inputs.

**full-390-dark.png**  -  1. FIRST GLANCE: `Erik Lindqvist` header, the unboxed answer paragraph, then the two gold-ringed inline events (`T2 · 2043`, `T3 · 2051`); would press `Ask Erik...` or `Dietrich Voss` in `Lived under`. Passes its job cleanly.
2. THE PRODUCT WORKING: Mobile dark conversation with inline cited-event timeline, `Lived under` colony toggle, and rate-limit composer.
3. FINISH: Drops desktop's AI disclosure while adding `30 free messages an hour. No key needed.`, `Drew on 2 events` and `Copy answer` look identical, and the bright terracotta `Send` pulls focus; top-bar icons remain heavily outlined; no misused accent text.
4. SLIPS: None.
5. No - editorial unboxed Q&A plus the inline gold-ringed evidence trail keep it distinct and current on a narrow screen.

**full-390-light.png**  -  1. FIRST GLANCE: `Erik Lindqvist` header, the bright white bordered question box, then the answer and inline two-event strip; would press `Ask Erik...` or `Dietrich Voss`. Passes its job.
2. THE PRODUCT WORKING: Mobile light conversation with inline evidence events and `Lived under` colony toggle.
3. FINISH: Stranded text cursor inside `Ask Erik...`, missing AI disclosure, and undifferentiated `Drew on 2 events` / `Copy answer` look unfinished; both the question card and `Ask Erik...` field are stark white outlined boxes that look bolted onto the parchment; `T2 · 2043` / `T3 · 2051` lean slightly accent-brown.
4. SLIPS: None.
5. Yes (dated) - although the inline evidence strip is smart, the two stark pure-white bordered boxes drag this view toward older form-based web UI.

**scale-1440-dark.jpg**  -  1. FIRST GLANCE: Ring-dotted ochre tile map and `Erik Lindqvist` header, compressed timeline (`T1`, `9 turns`, `T11`, `18 turns`, `T30`) wired into the answer, then `Aria Chen's colony, 1 of 24`; would press `All 40 turns` or `Ask Erik...`. Passes its job visually, though the question text contradicts the timeline.
2. THE PRODUCT WORKING: Scaled run layout with colony dropdown, elided multi-turn timeline, `All 40 turns` / `About Erik` triggers, and a 212-person department roster.
3. FINISH: ~25 rings crowd awkwardly into tile gutters without representing 212+ people, `Carlos Fernandez` keeps the stray circle, and `Ask the same under Dietrich Voss` breaks when 24 colonies exist; `All 40 turns` and `About Erik` sit in cramped outlined boxes at the timeline's foot; utility links `Copy`, `Download`, `Clear`, and `Copy answer` stay in accent amber.
4. SLIPS: No typos, but a copy slip - `"What happened to you at turn 2?"` contradicts the linked `T11` and `T30` events.
5. No - the dashed elided spans paired with provenance brackets are genuinely inventive, though the cramped map gutters and bolted-on footer buttons show real stress.

**SCALE:** scale-1440-dark.jpg answers only part of the 100-turn problem and does **not** answer 300 colonies or 2,000 people per colony.
Eliding quiet stretches (`9 turns`, `18 turns`, `7 turns`) scales well for sparse citations, but **what still breaks** is severe: (1) a plain select dropdown (`1 of 24`) and hardcoded `"Ask the same under Dietrich Voss"` fail at 300 colonies; (2) the tile map already crowds at ~25 gutter rings and cannot show 2,000 individuals, while a 4-row-visible list under `Engineering 212` lacks department, role, or alive/dead filters; (3) fixed orthogonal brackets break once a conversation spans multiple scrolled Q&As or cites many dispersed turns, and `All 40 turns` / `About Erik` look tacked on.
**THE FIVE CHANGES:**
1. **Unify light-mode surfaces and strip wireframe outlines:** Replace stark pure-white bordered inputs and question cards on parchment with soft tonal fills, drop the border box around the mobile tile map, replace radio-style starter circles with clean clickable row affordances, and unbox `All 40 turns` / `About Erik`.
2. **Restrict accent colour to active state and cited evidence:** Turn utility actions (`Copy`, `Download`, `Clear`, `Copy answer`) and secondary metadata into neutral ink, and align active vs. inactive colony tab styling across desktop and mobile light mode.
3. **Solve 300 colonies and 2,000 people structurally:** Upgrade the colony dropdown and `"under Dietrich Voss"` link to searchable colony pickers, add department/status filters to the roster, explain or remove the stray circle on `Carlos Fernandez`, and aggregate dense populations on the tile map instead of stuffing rings into tile gutters.
4. **Design multi-turn provenance behavior:** Anchor orthogonal brackets (or inline citations) to the active/hovered answer rather than assuming a single-message alignment against the full timeline.
5. **Bring mobile and desktop to parity:** Restore the missing hamburger underline on dark mobile empty, surface run context on mobile first visit, and align AI-disclosure, `Lived under`, and message-limit chrome across both viewports.
**VERDICT:** **No** - the visual identity and provenance grammar clearly beat live, but scale mechanics (300 colonies, 2,000 people, multi-turn wiring), light-mode surfaces, and mobile parity need one structural finish pass before building.


# FEATURES: Chat (round <N>)

Route: /sim?tab=chat
Repository: framerslab/paracosm
Decided by: <session id>, 2026-12-06, Fable 5.2 at max
Owner's words: "<verbatim, or none>"
Pays for: <one paragraph: the job end to end, the controls a paying person is used to, the free first use with the purchase beside it>
Short today: <feature numbers in build order, or none>
Personas: <persona> (<the tool they use today>), <persona> (<their tool>) | research/personas.md
Reactions: <n> people on <the pictures of today's screen | the finals>, engine <A | A and Paracosm>, <date> | research/reactions.md
Competitors read: top <product>, <product>; weak <product>, <product> | research/competitors.md
Counts: <what the screen lists, counts or compares>: minimum <n>, typical <n>, maximum <n, as 300> (<file and line at origin>) | none: <the screen lists, counts and compares nothing>

## Readability
- ink: light <text hex> on <ground hex> <ratio, 12 or more>:1; dark <text hex> on <ground hex> <ratio, 12 or more>:1
- quiet tone: light <text hex> on <ground hex> <ratio, 7 or more>:1; dark <text hex> on <ground hex> <ratio, 7 or more>:1
- glyphs and edges: light <the weakest glyph, key or field edge, focus ring or inactive word hex> on <ground hex> <ratio, 4.5 or more>:1; dark <hex> on <ground hex> <ratio, 4.5 or more>:1
- accent: light <hex> on <ground hex> <ratio, 4.5 or more>:1; dark <hex> on <ground hex> <ratio, 4.5 or more>:1; uses: <a selection, a focus, a state's glyph; never running text>
- problem colour: light <hex> on <ground hex> <ratio, 7 or more>:1; dark <hex> on <ground hex> <ratio, 7 or more>:1 | none: <the problem words are set in the ink>
- body size: <n, 18 or more> px
- other words: <n, 15 or more> px
- smallest: <n, 14 or more> px
- line height: body <n, 1.5 or more>, other words <n, 1.35 or more>
- line length: body <n> to <n> characters (within 45 to 75)
- faces: <face>, <face>
- weights: <weight>, <weight>
- capitals: none | "<mark>", "<mark>" (each two words at most)
- first screen: controls <n>, text styles <n>, rules and boxes <n>, colours <n>; replaced screen: controls <n>, text styles <n>, rules and boxes <n>, colours <n> | replaced screen: none (<a new screen>)
- primary action: <the one primary key of each view>
- views: <name> (default), <name>: <the switch for each layer> | none: <the screen carries two layers or fewer>
- pictures shown: <what the screen shows as a picture, a drawn chart or a drawn state, or none: why>; drawn states: empty <its drawing>, loading <its drawing>, error <its drawing>

## 1. <feature>
- Exists on master: yes (<the file at origin/master>) | partial (<what is missing>, <the file>) | no (<evidence: the file at origin/master, or its absence>)
- Does: <one or two sentences>
- Wanted by: <persona>: "<their words>" <URL> | SIMULATED: <persona, person> | none: <why it is built anyway>
- Controls:
  - <control>: <its states and what each shows>
- States:
  - empty: <what the screen shows and the way forward>
  - loading: <...>
  - error: <...>
  - offline: <...>
  - at a limit: <which limit, what is left, when it resets, the way forward>
  - signed out: <...>
- Integration: <source, service or action> through <AgentOS module or @framers/agentos-ext-* package at <version>>: <what the screen does with it> | none
- Words: "<heading>" / "<label>" / "<key>" / "<empty sentence>" / "<limit sentence>"
- Layouts: phone <...>; tablet <...>; desktop <...>; wide <...>
- Accessibility:
  - contrast: <each text and control colour pair from the tokens and its ratio in both looks, written <name> <text hex> on <ground hex> <ratio>:1: body text and headings 12:1, other words 7:1, glyphs, edges and the ring 4.5:1 (the Readability section)>
  - focus: <the focus order and the visible focus ring, never wholly hidden under a fixed bar>
  - target size: <each control's size at the phone width: 24 px or more for WCAG, 44 px or more for the owner's rule>
  - reflow: <the layout at 320 px with no sideways scroll, every row of items on one row>
  - text spacing: <what holds at 200 per cent text and with the text spacing overrides>
  - motion: <what reduced motion shows in place of each motion, or none and why>
  - names and roles: <each control's accessible name, role and announced state>
  - media: <captions or the text equivalent for each sound, video and image, or none and why>
  - errors: <each error named in text beside its cause, with the way forward, or none and why>
- QA:
  1. <action on the real route> -> <exact words or state>, <width>, <look>, <account state>
- Competitors: <product>: <what it ships> <URL> | UNVERIFIED: <claim> | none found

## Not taken
- <feature>: <the reason and its source; what would reopen it> | none

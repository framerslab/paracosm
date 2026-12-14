# The small pages, what the live pages hold and where each part is in the build

Read from https://paracosm.agentos.sh on 14 December 2026 (`live/`). Every page keeps the one header (row keys, More, GitHub, the look switch), the skip link and the one foot (Demo, Docs, Digital twin API, GitHub, npm, Blog, About, FAQ, Contact, Privacy, Terms, Analytics choices where the consent bar runs, the line naming Paracosm, Apache-2.0, Frame.dev and AgentOS, and the four social keys). The head of each page (title, description, canonical link, Open Graph and Twitter tags, robots, structured data) is unchanged.

## Contact (`/contact`)
| Live | Build |
|---|---|
| h1 Contact | Same h1 |
| Lead: "Write to the team behind Paracosm, report a bug or contribute." | Same sentence under the h1 |
| team@frame.dev, large, a mail link | Same, the one place the address shows, with a Copy key beside it and a status line that says it was copied |
| Card "Email the team", which reads "Write to team@frame.dev about investment, partnerships, private deployment, custom scenarios and government work. Questions about this site's data go there too." | Row "Email the team": "Write to the team about investment, partnerships, private deployment, custom scenarios and government work. Questions about this site's data go there too." Its link "Write an email" opens a mail to the address shown above |
| Card "Report a bug", with its GitHub issues, issue forms and AgentOS's issues links | Row "Report a bug", the same sentence and the same three links |
| Card "Report a security issue", with its security policy link | Row "Report a security issue", the same sentence and link |
| Card "Contribute", with its github.com/framerslab/paracosm and CONTRIBUTING.md links | Row "Contribute", the same sentences and links |
| Card "Ask a question", with its Discord link | Row "Ask a question", the same sentence and link |
| No form | No form |

## FAQ (`/faq`)
| Live | Build |
|---|---|
| h1 Questions people ask | Same h1 |
| Lead naming what the page answers, with a team@frame.dev link | Same lead and link |
| Five groups, each an h2: Cost and access, The project, What it is, How a run works, Build with it | Same five h2s, in the same order, each also a link in the left column, the group in view marked |
| 26 questions, each an h3 with its id, its answer always open | Same h3s and ids; each h3 is a key that opens its answer in place; the first answer of each group is open; an address with a question's id opens that answer; with scripts off every answer is open; a find in the page opens the answer it finds in |
| No search | A search field over the questions and answers, with a line that says how many match |
| Every paragraph and link of each answer, word for word | Same, under the same h3 |
| What does a typical run cost? (second in its group) | First in its group and open, with the saved run's scenario, leaders, turns, cost, model calls and time |
| How does runtime tool forging work, and is it safe? (fourth in its group) | First in its group and open, with a tool the saved run forged, its name, department, the judge's verdict and confidence, what it takes and what it gives |

Questions and their ids, all kept. Cost and access holds q-free, q-cost, q-models and q-internet. The project holds q-who, q-license, q-keys, q-data, q-contribute and q-team. What it is holds q-what, q-kinds, q-mirofish, q-verticals and q-more. How a run works holds q-turn, q-dice, q-replay, q-forge, q-hexaco and q-traits. Build with it holds q-scenario, q-compile, q-layers, q-twin and q-json. Their links, each kept in its answer, are Apache-2.0, paracosm.agentos.sh/sim; Frame.dev, AgentOS, GitHub, npm; LICENSE; Settings; Privacy; existing issues, issue forms, security policy, CONTRIBUTING.md; team@frame.dev, Discord, Contact; world-model-mapping.md; Dreamer, MuZero, MuJoCo, Isaac Sim, Sora, Genie 3, World Labs Marble and the six papers; MiroFish, OASIS and the two papers; the eight links of q-more; Interactive Narrative; FAQ (twice); Mulberry32, CWSM pattern; QuickJS compiled to WebAssembly; HexacoEncodingBias and the HEXACO paper; Firecrawl, Tavily, Serper, Cohere Rerank v3.5; src and agentos; digital twin API page, arXiv 2505.17801; COOKBOOK.md (twice), cookbook-e2e.ts.

## Docs home (`/docs`, `/docs/modules.html`)
| Live | Build |
|---|---|
| h1 "Digital twins you can fork, replay and run from your code." | Same h1, at the left |
| Lead naming `npm install paracosm`, `twin.intervene()`, `twin.simulate()`, `forkFromArtifact()`, `replay()` and `paracosm dashboard` | Same lead under the h1 |
| "API reference v…" | Beside the Modules heading |
| Search key, which opens the reference's search with its Close key | A search field "Search the API" with its key under the lead; typing or pressing the key opens the same search with the words in it |
| Modules, a folding h2, six links (paracosm, paracosm/compiler, paracosm/core, paracosm/digital-twin, paracosm/schema, paracosm/swarm) with their permalinks | Same h2 and six links, as two columns of rows with an arrow, each a 44 px target |
| Side tree, with paracosm - v… and the module tree | Inner pages keep it; the home's own column holds the same module links |
| No example | At the right, `npm install paracosm` and the README's Quickstart example, each with a Copy key |
| TypeDoc's credit in the foot | Kept |

## About (`/about`)
| Live | Build |
|---|---|
| h1 About Paracosm and its lead | Same, at the left of the first screen |
| No picture | The saved run drawn as the shared start, every person alive, neutral, and the two timelines at their last turn, each leader's name and how many are alive, amber and teal; one line that says what a tile and a ring are |
| What it does, three paragraphs | Same three paragraphs |
| Who builds it, two paragraphs with Frame.dev, AgentOS and team@frame.dev | Same |
| Open source, with Apache-2.0, GitHub, npm and CONTRIBUTING.md | Same |
| Try it, three items for the demo, `npm install paracosm` and `npx paracosm dashboard` | Same three items, with a Run a what-if key to the demo and the install line with its Copy key |
| "More answers are in the FAQ, and every way to reach the team is on the Contact page." | Same |

## Missing page
| Live | Build |
|---|---|
| h1 This page is not here | Same |
| "Check the address or start again from the home page." | Same |
| Go to the home page key | Same, beside a Watch a run key to the demo's Watch tab |
| No picture | The glider's field under the keys |

## Unsubscribe (`/unsubscribe`)
| Live | Build |
|---|---|
| Each state's h1 and words, for Unsubscribe from Paracosm email (its Unsubscribe key), This address is unsubscribed, You are unsubscribed, This link is not valid | Same h1s, words, form and key |
| Loads nothing beyond the page | Same; the glider's field is drawn by the page's own markup and style |
| No analytics choices in its foot | Same |

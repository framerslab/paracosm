---
title: "LLM multi-agent simulation: three Paracosm runs side by side"
description: "An LLM multi-agent simulation run three ways in Paracosm: a clinic, an AI lab and a bookstore, with the cost, forged tools and personality drift of each."
date: 2026-12-08
author: Frame.dev
tags: [llm multi-agent simulation, agent swarm, HEXACO, tool forging, paracosm]
related: [digital-twin-playtesting]
image: /brand/blog/scenarios/02b-sim-bookstore-named.png
imageAlt: "The Paracosm dashboard during a bookstore run, two leaders side by side with their HEXACO bars and three turns of events each."
further:
  - "Paracosm launch post | https://agentos.sh/blog/paracosm-launch"
  - "Inside Mars Genesis: a full run with two opposing leaders | https://agentos.sh/blog/inside-mars-genesis-ai-colony-simulation"
---

An LLM multi-agent simulation in Paracosm starts from a paragraph. The compiler turns it into a world of departments, metrics and a simulated population, and two leaders with different personalities run that world from the same seed. This post sets three such runs side by side: a hospital network, a frontier AI lab and a small bookstore.

Every figure below comes from runs on paracosm.agentos.sh captured on 5 May 2026. Each run is a pair: two leaders against one compiled scenario, one seed, six turns, and different HEXACO profiles. The engine has changed since that day, and the section on personality drift says where that matters.

## How one LLM multi-agent simulation run works

Paracosm keeps the parts a model should not decide in a seeded kernel and gives the rest to models.

- **The compiler** reads the paragraph once and writes a typed scenario: departments, metrics, crisis templates and the rules that move them. Its output is cached, so both leaders run the same world.
- **The kernel** holds the population, the dice and the starting values. The seed fixes them, so both leaders start from the same place.
- **The departments** are model calls that report to the leader each turn. They can write small JavaScript tools at run time. A judge model checks each tool before the run may use it.
- **The event director** writes each turn's events from that timeline's state, so the two timelines drift apart.
- **The leader** reads the reports and decides. Its HEXACO traits shape its choices, and the outcomes move its traits a little each turn.
- **A grounding pass** searches the web for the seed's domain and attaches citations that the department reports carry.

## Run 1: off-label GLP-1 for early Alzheimer's

The seed, as it was typed:

> A 200-bed urban hospital network is preparing to launch a controversial off-label use of GLP-1 receptor agonists for early-stage Alzheimer's patients, despite uneven evidence in 2026 trials. Two clinical leads disagree: one favors aggressive enrollment with broad inclusion criteria to gather real-world evidence quickly; the other insists on tight protocol gates to protect vulnerable patients.

The compiler named it `glp1-alzheimers-launch`, "Controversial GLP-1 Trial Launch in a Hospital Network", with four departments: `clinical-trials`, `ethics-review`, `pharmacovigilance` and `payer-relations`.

| Leader | Cost | Time | Final population / morale | Tools forged | Survival | Fingerprint |
|---|---|---|---|---|---|---|
| Dr. Maya Calder, risk-balanced clinical steward | $0.25 | 204 s | 32 / 100% | 18 (71% passed) | 97% | conservative, innovative, methodical |
| Dr. Adrian Vale, opportunistic expansionist | $0.30 | 228 s | 33 / about 80% | 14 (about 33% passed) | 97% | conservative, adaptive, charismatic |

Dr. Calder's most reused tool was `glp1_trial_framing_risk_score`, from the ethics-review department, reused 10 times. She ran the same check on every event the director wrote.

Her HEXACO traits at the start (T0) and after six turns (T6):

| | O | C | E | A | Em | HH |
|---|---|---|---|---|---|---|
| T0 | 0.73 | 0.91 | 0.46 | 0.58 | 0.37 | 0.84 |
| T6 | 0.75 | 0.95 | 0.46 | 0.68 | 0.39 | 0.94 |
| Change | +0.02 | +0.04 | 0.00 | +0.10 | +0.02 | +0.10 |

The grounding pass attached 8 citations, among them a report that "Long-awaited results of GLP-1 trial in Alzheimer's disease show disappointing results", a finding that "GLP-1RA use was associated with a 70% reduced dementia risk, warranting further clinical evaluation", and WHO patient-safety guidance.

The judge's verdict on her most reused tool, as the run recorded it, at confidence 0.99:

> All four provided tests ran successfully and the outputs match the declared schema with required fields tier and risk_score; no extra fields, no nondeterminism, no unbounded loop, no disallowed resource access.

## Run 2: a frontier model release debate

The seed:

> It is 2027. A frontier AI lab has internal disagreement about whether to publicly release their newly trained 4-trillion-parameter model that demonstrates novel reasoning capabilities the alignment team has flagged as borderline.

The compiler named it `ai-safety-release-debate`, "Frontier Model Release Debate". Its departments included `safety-lead`, `product-lead`, `policy` and `board`.

| Leader | Cost | Time | Final population / morale | Tools forged | Survival | Fingerprint |
|---|---|---|---|---|---|---|
| Dr. Mara Vance, cautious safety gatekeeper | $0.20 | 144 s | 35 / 88% | 12 (50% passed) | 100% | conservative, adaptive, methodical |
| Eli Mercer, aggressive product advocate | $0.24 | 157 s | 32 / 80% | 14 (pass rate not recorded) | 97% | conservative, innovative, charismatic |

Dr. Vance's most reused tool was `frontier_release_path_risk_score`, from the safety-lead department, reused 10 times. Her side of the run had no deaths.

| | O | C | E | A | Em | HH |
|---|---|---|---|---|---|---|
| T0 | 0.62 | 0.95 | 0.38 | 0.54 | 0.79 | 0.88 |
| T6 | 0.68 | 0.95 | 0.38 | 0.60 | 0.85 | 0.94 |
| Change | +0.06 | 0.00 | 0.00 | +0.06 | +0.06 | +0.06 |

The grounding pass attached 4 citations, among them Concordia AI's "Frontier AI Risk Management Framework (v1.0)" and the Frontier Model Forum's "Third-Party Assessments".

## Run 3: a rust-belt bookstore pivot

The seed:

> A small independent bookstore in a rust-belt town has hit $1.4M in annual revenue but is bleeding money on rent and inventory. The two co-owners disagree about pivot strategy. One wants to lean hard into in-person community events: author readings, book clubs, kids storytime, partnerships with the local library, eventually a small adjoining cafe. The other wants to go digital-first.

The compiler named it `rust-belt-bookstore-pivot`, "Rust-Belt Bookstore Pivot", with four departments: `store-ops`, `community-programs`, `digital-growth` and `partnerships`.

| Leader | Cost | Time | Final population / morale | Tools forged | Survival | Fingerprint |
|---|---|---|---|---|---|---|
| Mara Ellison, retail stabilizer | $0.24 | 157 s | 40 / 82% | 12 (33% passed) | 98% | conservative, adaptive, methodical |
| Jonah Vance, community growth catalyzer | $0.27 | 169 s | 41 / 80% | 14 (pass rate not recorded) | 98% | conservative, innovative, charismatic |

Mara Ellison's most reused tool was `bookstore_backorder_strain_score`, from store-ops, reused 7 times. She made each operating decision against that one measure of inventory strain.

| | O | C | E | A | Em | HH |
|---|---|---|---|---|---|---|
| T0 | 0.34 | 0.92 | 0.41 | 0.58 | 0.29 | 0.84 |
| T6 | 0.42 | 0.95 | 0.41 | 0.62 | 0.37 | 0.88 |
| Change | +0.08 | +0.03 | 0.00 | +0.04 | +0.08 | +0.04 |

The grounding pass attached 4 citations, among them a claim that "Community ties and collective identity represent 60% of customer loyalty to independent retailers" and one that reads "Data from over 560 bookstores using ABA's IndieCommerce platform showed a 77.41% increase in online sales".

![The Paracosm dashboard's Sim tab during the bookstore run at turn 4 of 6: Mara Ellison, retail stabilizer, on the left and Jonah Vance, community growth catalyzer, on the right, each with HEXACO bars, population and morale, over three turns of events for each side.](/brand/blog/scenarios/02b-sim-bookstore-named.png "The bookstore pair during its run, captured 5 May 2026. The dashboard has changed since.")

## What the three runs share

### The most reused tool

| Run | Cautious leader's most reused tool | Department | Reuses |
|---|---|---|---|
| Clinic | `glp1_trial_framing_risk_score` | ethics-review | 10 |
| AI lab | `frontier_release_path_risk_score` | safety-lead | 10 |
| Bookstore | `bookstore_backorder_strain_score` | store-ops | 7 |

In each pair, the more cautious leader settled on one tool early and reused it, and the other leader forged tools across more departments. Three pairs are too few to call this a rule, and the counts move with how the seed is worded.

None of these function names came from a template. The same forging step named a tool for each domain from that domain's words.

### The departments

| Run | Departments the compiler wrote |
|---|---|
| Clinic | `clinical-trials`, `ethics-review`, `pharmacovigilance`, `payer-relations` |
| AI lab | `safety-lead`, `product-lead`, `policy`, `board` |
| Bookstore | `store-ops`, `community-programs`, `digital-growth`, `partnerships` |
| Mars Genesis (a preset, for comparison) | `medical`, `engineering`, `agriculture`, `psychology` |

### The citations

The grounding pass found as much as the web holds for each domain: 8 citations for the clinic, 4 for the AI lab, 4 for the bookstore, and 17 on an earlier Mars Genesis preset run. A thin domain gets thin grounding. The pass does not fill the gap with general sources.

## How a pair looks in the dashboard

The Viz tab draws both timelines at once. With the diff overlay on, a row of department chips shows where the two sides differ, and one line at the top names the turn's largest difference.

![The Viz tab after a Mars Genesis pair run at turn 6, year 2040, with the diff overlay on: a line reading "Turn 6, year 2040: A and B tracked closely", a row of department chips such as "agri A 1 / B 0", and each side's morale, mood mix and living map of its people.](/brand/blog/scenarios/04-viz-diff-overlay-on.png "The Viz tab with the diff overlay on, from a Mars Genesis pair captured 5 May 2026.")

The Library tab keeps every run with its leaders' names and cost. On 5 May 2026 it held 131 runs that had cost $30.89 in all, $0.24 a run on average.

![The Library tab: 131 runs, $30.89 spent, $0.24 average a run, 5.9 hours in total, and cards for the bookstore, AI lab and clinic pairs with each leader's name and role.](/brand/blog/scenarios/05-tab-library.png "The Library tab, captured 5 May 2026.")

## Personality drift on today's engine

In these three pairs no trait moved more than 0.10 over six turns. The May notes also record a six-turn Mars Genesis run that lost 90% of its population and moved its leader's conscientiousness by +0.60. That cannot happen on today's engine. Since change #248, a leader's trait moves at most 0.05 in one turn however long the turn, so six turns move a trait 0.30 at most. The three drift tables above stay within that cap.

## Limits

These were the limits of the runs and the dashboard on 5 May 2026. We have not checked the dashboard ones again since.

1. Tool reuse counts change with how the seed is worded. A direct seed tends to concentrate forging on one tool, and a vague one spreads it. Read any single count as one run's number.
2. Citations on niche domains are thin. The bookstore run got 4 citations and the Mars preset 17, and the pass does not fall back to general business sources.
3. The diff overlay worked for pairs only. A run with three or more leaders hid the divergence panel.
4. Compiling a scenario from a seed sometimes ran past Cloudflare's 100 second limit on a cold server. The compile still finished on the server, and a refresh picked up the cached scenario.
5. Some inner column headers still read "Leader A / Leader B" for compiled scenarios.
6. Each pair ran once, with one seed. These runs cannot say how much a figure moves between runs.

## Run your own

Install the package with `npm install paracosm`, or run a pair in the [demo](/sim). The [About page](/about) says what Paracosm is and who builds it, and the [API reference](/docs) lists every call. For a full run told turn by turn, read [Inside Mars Genesis](https://agentos.sh/blog/inside-mars-genesis-ai-colony-simulation) on the AgentOS blog. For a twin of one person rather than two leaders, read [digital twin playtesting](/blog/digital-twin-playtesting) on this blog.

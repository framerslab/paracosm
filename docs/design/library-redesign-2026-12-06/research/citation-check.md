# Citation check: Library round

Checked 2026-12-08, the day the two research files were written.

How it was done, and its limit. No separate cold reader ran for this round: the round was written by one session, on a day when the machine it ran on allowed no second agent. The check is therefore mechanical and says nothing about whether a quote is the fairest one in its thread. Every Reddit quote was given to the public archive reader with its thread id; the reader answers found or not found and prints the comment's link and date. Every quote from a web page was matched as an exact string against the page as scraped that day. A line the method cannot reach is marked below, and a cold read of both files is the first thing the next round on this screen owes.

## Result

| Kind | Lines | Result |
|---|---|---|
| Reddit quotes in `personas.md` (personas 1 and 3, and quotes 5 and 6 of persona 2) | 21 | all FOUND, each at the link and date written beside it |
| Reddit quotes in `competitors.md` not already in `personas.md` | 11 | all FOUND |
| Indie Hackers post and comment (persona 2, quotes 1 to 4) | 4 | all FOUND on the scraped page, dated 19 and 20 October 2026 there |
| Product docs: Weights & Biases project page, MLflow search runs, LangSmith filter traces | 7 strings | all FOUND on the scraped pages |
| News: Neptune's end date | 1 | FOUND ("Neptune plans to sunset its platform on March 4.", an article of 3 December 2025) |
| The MiroFish demo's README line and the archive organisation in its address | 2 | FOUND |
| Carried Hacker News quotes (persona 2, quotes 7 and 8) | 2 | not read again; checked in the Chat round's `citation-check.md` on 2026-12-06 |

No line came back WRONG or UNREACHABLE.

## What stays unverified, and so decides nothing

- Every price (Weights & Biases, LangSmith, Langfuse) and MLflow's licence page: not read.
- What Langfuse's traces table holds: its docs page was not reached; only users' words are quoted.
- The empty, loading, error and limit states of every competitor: no product was run.
- Aim's release history, and any ranking of these tools by use.
- Whether any quoted person would use Paracosm: none of them is writing about it.

## Findings folded back

- Persona 2's quotes 1 to 4 are builders describing their own first-time users, not first-time users speaking. `personas.md` says so beside them and marks the conclusion ASSUMED.
- Persona 1's quotes 10 and 11 are about other sites that kept work in the browser. They support "work kept only in a browser can be lost", not any claim about Paracosm's visitors.
- "What Paracosm does better" had a fourth line (a first visit shows a finished run). Today's capture shows the opposite, so the line was cut and the file says why.

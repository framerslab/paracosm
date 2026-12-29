# The example run

Issue: [#727](https://github.com/framerslab/paracosm/issues/727). Pictures: `before/` is the live site on 29 December 2026, `after/` the same views on the new run.

## Decided

1. **The example is a run whose tools hold their code and tests.** The earlier one was saved before a run kept them, so Code and Tests opened there only to say so, on the run most people open first.
2. **The same leaders, seed, people and turns.** Aria Chen against Dietrich Voss on Mars Genesis, seed 950, 30 people, six turns. What the page says of the scenario stays true.
3. **One run in all four places:** the home page, Chat's example, the saved run the hosted server pins, and Library's list of examples.
4. **The earlier run stays saved.** An address that names it still opens it. It leaves the list of examples (`EARLIER_HOME_RUNS` in `src/server/services/example-runs.ts`).
5. **The leaders' cards show their orders,** since this run recorded them.
6. **Tests keep the earlier run** in `tests/fixtures/example-run/`, so the example can be recorded again without touching what they quote.

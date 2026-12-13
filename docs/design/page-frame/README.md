# One page frame and one spacing scale

Every Paracosm page stands in one frame: the home page, Run, Watch, Studio, Visualization, Library, Reports, Chat, Settings, the API docs, the blog and the site's own pages (#582).

## The tokens

They live in `assets/site-header.css`, the sheet every page reads (the dashboard brings it in through `TopBar.tsx`):

| Token | Value | What it is |
|---|---|---|
| `--page-max` | 1200 px | The column every page's content stands in, centred |
| `--page-gutter` | 16 px under 600 px, 24 px from 600 px | The least space at each side of the column |
| `--page-inset` | `max(--page-gutter, (100vw - --page-max) / 2)` | The side padding that puts the content of a block as wide as the window in the column |
| `--space-section` | 24 px | The space between a page's sections and above its first |
| `--space-card` | 16 px | The padding inside a card or a panel |
| `--space-heading` | 8 px | The space between a heading and its text |

The header's row is `--page-max` plus a gutter at each side, centred, so its home key starts and its last key ends at the column's edges: 120 and 1,320 px at 1,440 px, 16 and 374 px at 390 px. The site's foot uses the same pair. The dashboard's older names, `--frame-column` and `--frame-side-padding` (`src/dashboard/src/theme/tokens.css`), read these two, and the landing page's `--lp-column` and `--lp-pad` do too.

## How a page uses them

- A block as wide as the window, such as a bar, a strip or a tab's scrolling column, keeps its ground and its rules across the window and takes `padding-inline: var(--page-inset)`. Its words and keys then start and end where the header's do.
- A block that stands in the column, such as the Run tab's first screen, takes `max-inline-size: var(--page-max)` and `margin-inline: auto` inside a parent padded by the gutter.
- A block that stands in the column and carries its own padding, such as the empty state of Watch and Reports (`layout/EmptyTab.module.scss`), is sized as the header's row is: `max-inline-size: calc(var(--frame-column) + 2 * var(--frame-side-padding))`, `margin-inline: auto` and the gutter as its padding. Its words then start at the column's edge, not a padding inside it.
- Studio's tab scrolls across the window and takes `padding-inline: var(--page-inset)`. The Author tab's file area reaches its 12 px padding and its 2 px drop edge out into the gutter with a negative inline margin, so its words stand on the column's edges, and the dashed edge, drawn only while a file is held over the area, stands in the gutter.
- Visualization's scrolling area keeps a scrollbar gutter, so its grid does not resize when a scrollbar comes and goes. Its rows give that gutter's width back from their right inset (`--viz-inset-end` in `SwarmViz.module.scss`).
- Watch draws its play bar, the turn on screen, the verdict and its foot bars in the column, so the panels keep their edges whether the run plays or stands at its verdict.
- Chat's people column starts and its conversation ends at the column's edges from 600 px; the conversation keeps no padding of its own at its right there.
- The API docs' container is the column; TypeDoc's content keeps its own padding at its left, beside the menu's rule, and none at its right.
- The Library's tab is never wider than the column, so its "wide" layout (the open run at 60 per cent, from 1,440 px of tab) no longer applies: from 1,100 px the list and the open run stand at 44 and 56 per cent.

## The Library's one run

On a first visit the Library lists the server's example run, and on a phone (or beside the example open at desktop width) the table draws each run as a row of three lines with no column header. The stylesheets load on time, so the cause of the unstyled look was the layout itself:

- the header that carries the table's rule above its rows is not drawn there, so one run stood under the sentence with no rule above it, and only a faint rule below it;
- the "Run tab" link in the sentence was an inline block with 12 px of padding under 600 px, so the line holding it was 44 px tall and the sentence's lines stood unevenly apart.

The three-line table now draws the header's rule above its first row and the same rule under its last, at every count of rows, the link keeps its 44 px target as an inline box (its padding does not enter the line's height), and the outcome words sit on the line's baseline. The look is the design round's (`docs/design/library-redesign-2026-12-06/`): a row of three lines with a hairline above and below it.

## The check

`tests-e2e/specs/page-frame.spec.ts` measures what each page's first screen draws below the header (words, pictures, fields, edges and filled boxes) against the header's edges at 1,440 and 390 px in both looks, Watch at its verdict and while it plays, and the Library's one example run. Reports and Watch with no run, Watch with a replay that is not found and Studio's Author panel are each measured inside their own element, so a framed row beside them cannot stand in for their edges. `tests-e2e/support/page-frame.ts` holds the measure.

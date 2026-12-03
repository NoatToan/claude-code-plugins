# Before/after evidence for a verified fix

> **Applies to**: any change verified end to end — a bug fix, a redesign, a migration — and the evidence posted with
> it, wherever that lands (a ticket, a PR, a review page). Stack-independent: none of this depends on the test runner,
> the language or the tracker.

**Rule (MUST):** the evidence is **one composed image or page per case**, showing the states side by side, titled,
captioned, with the changed area marked. Never a folder of loose screenshots and never a claim with no artifact.

- **Before** = the build people are running today, on the data the reporter used. It must reproduce the thing being
  fixed. **After** = the change, on the same case. **Same automated spec for both runs**, asserting the expected result
  the ticket states: before fails on it, after passes.
- A run that fails for any other reason — a selector, a timeout, missing data — is a **script error**. Fix it; never
  post it as a finding. Distinguish in the report between *failed* and *never reached its assertion*: they look the
  same in a summary and mean opposite things.
- **The image says what it shows.** A reader who never opened the ticket must understand it: the case in a few words,
  the expected result, what each side shows, and the data used. Box the element that changed on both sides, and where
  it was when the fix removes it. When the case starts from an input (a search, a filter, a form field), box the input
  too and caption its value (`Input: "<value>" typed in <where>`): two result lists mean nothing without what produced
  them.
- **Nothing is drawn over a screenshot.** A box is an outline inside the element's own edge; its name goes above the
  column ("Boxed: Input · Suggestions"). A label painted above a box covered the field label and the typed value it
  pointed at. Zoom into every box before posting: labels, typed values and neighbouring rows must read clearly.

## The report page: reviewed in one place, every image inspectable

Composites are reviewed as **one report page per ticket**, not only as loose files on the tracker: a self-contained
folder (`report.html` + `img/`) with the cases (id, title, the `Expected` / `Input` / `Before` / `After` / `Data`
captions, a before and an after verdict), a results table with totals, the defects found and the open questions.

- **Every image opens in a modal viewer** inside the page: previous / next across all images of the report (buttons
  and ← →), a counter ("3 / 12"), Esc, ✕ or a backdrop click closes it. The case's title, verdicts and captions sit
  beside the image (below it on a narrow screen), so the reviewer reads the claim while looking at the proof.
- **Zoom is built in.** A magnifier lens follows the pointer (about 2.5×, wheel or + / − to change), a click toggles a
  zoomed view that pans with the pointer, and touch gets pinch / drag. A composite scaled to a screen's width makes
  a 12 px label unreadable; without zoom a reviewer cannot check the box is on the right element.
- Keyboard and screen-reader usable (focus trapped in the dialog, visible focus, `aria-modal`, labelled buttons), works
  at phone width and in light and dark theme, and needs no network (inline CSS and JS; web fonts optional).
- **Look before posting, post after the go-ahead.** Open every image in the viewer and zoom into each box; post only
  after the person who owns the work has seen the report and confirmed.

The `before-after-testing` skill ships the generator: `skills/before-after-testing/report.mjs <report.json>`.

## Three columns, not two: design → before → after

When the change has a design, the evidence has **three** columns, in that order. The design is not decoration: holding
it beside the two builds is what catches a difference nobody filed — an item the design draws that the build drops, or
one the build adds that the design omits. Both may be deliberate and already settled in code; neither has usually been
put in front of a reviewer.

Export the frame from the design tool itself, not a screenshot of someone's screen, and link the node so a reader can
open it. When no frame covers a case, say so in that column: "no frame draws this" is information, an empty cell is not.

## Capturing it so the image is true

Each of these cost a re-run on a real ticket:

- **Box the container of a small element** (a chip, an input's wrapper), not its text node: the outline is drawn inside
  the box, and inside a small element it covers the very text it points at.
- **A layout defect can pass a DOM-order assertion.** Columns in the right order said "pass" while one column had
  collapsed to 0 px and its text was drawn over the next one. When a case is about layout, assert geometry as well
  (widths, no overlap, the column's bounding box), and prove that assertion fails with the fix reverted.
- **Pick the screenshot for what must be in frame:** full page for a long list, so the totals and summary rows show;
  viewport for a fixed-position drawer or modal, which a full-page capture misplaces or crops.
- **"Before" shows what users reach today.** When the new page does not exist on the before build, a bare NOT FOUND
  proves nothing; screenshot the screen the menu leads to and say so in the `Before:` caption.
- **One saved session per running spec.** Two runs sharing one saved login rotate the refresh token and log each other
  out mid-run; never run two specs in parallel on the same auth file (two parallel runs on one session once produced
  18 false failures). Run them one after the other, or give each its own login.
- **Seeded "live" states expire.** A local seed that makes a record look online or recent goes stale when a cache reads
  it once at start; refresh the seed and restart that service right before the run, and note this in the spec header.
- **Screenshot before you assert.** Take the case's screenshot first, then run the assertions: a failing assertion ends
  the test, and on the before side that failure is the very evidence the image has to show.

## Evidence that is not on screen

An exported file (PDF, spreadsheet, CSV) is compared **cell by cell from the file**, read with a text extractor, *and*
shown as a rendered page. The cells are the proof; the page makes it reviewable. Two traps, each worth a wasted run:

- **Export the artifact that can carry the claim.** Testing "the export keeps the grouping" against a format the spec
  says carries no grouping proves nothing, however green it looks.
- **Parse by column position, not by whitespace.** Layout extractors separate narrow columns with a single space, so
  splitting on runs of spaces merges two cells and the two sides look different when they are not.

## A case the data cannot reach is not a failure

When a threshold, a volume or a date range puts a case out of reach in the environment you are in, the report says
**"not reachable here, and this is what would reach it"** — not "fail", and never a quiet pass. Then reach it elsewhere:
seed the volume locally and record in the evidence that this row was proven on a seed, and why.

## Turn "flaky" into a number

"It sometimes does not work" is not actionable. Write the repetition into the test: exercise the control every way it
can be used, count how often it behaves, put the count in the failure message. A control that misbehaved in three runs
may measure clean once the test stops racing itself — which turns a suspected defect into a fixed test and saves someone
hunting a bug that is not there.

## When a test drives an API, print what it actually got

A poll reporting "it never finished" when the call answered `401`, `404` or an HTML fallback page costs run after run.
Put the real status and the start of the body into the assertion message. Better still, prefer the path a user takes:
the UI needs no knowledge of which endpoint serves what, how an enum serialises, or which header carries the token —
and it is what the requirement is written about.

## Environment parity is where specs die

A spec written against a local host usually fails elsewhere for reasons unrelated to the change: timeouts sized for a
local run expire **before the first assertion**, so the report says nothing; a value formatted per account breaks a
parser that assumed one format and reads as a product bug; accounts and ids hardcoded to one environment's seed; a route
present on one build and not the other. Take the data per target, verify a step took effect instead of assuming a click
landed, and leave the reason in a comment where the next person will hit it.

## Keep the whole document true

When a run adds a results section, re-read every older section in the same document. A page whose new table says
"passed" while an older card still says "not tested yet" is worse than one that says nothing: the reader believes
whichever is nearer. Reconciling the old section is part of posting the new one.

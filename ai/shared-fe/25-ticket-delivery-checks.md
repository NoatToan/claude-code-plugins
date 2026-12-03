# Ticket delivery: answers traced to code, decisions sourced, entry points reachable

> **Applies to**: every ticket an AI or a developer implements, from the Q&A round to "ready for review" —
> coding runs, self-review, review passes, the comments posted on the ticket. Stack-independent.

**Rule (MUST):** before a ticket is pushed for review or reported done, walk the checklist at the end. The
`ticket-checklist.mjs` hook prints its short form before `git push` / the first `git commit` of a branch and at
the end of a turn that left uncommitted source changes.

**Why (the failure it prevents):** on a real ticket (a list screen and its detail drawer rebuilt behind a feature
flag) every item below shipped wrong once and was caught only in a later review round. Each compiled, passed the
tests the run wrote, and looked done: they were gaps between *what was decided* and *what was built*, and the
tests had been written from the build, not from the decisions.

Related: [`20-review-finding-classes.md`](20-review-finding-classes.md) (REQUIREMENT findings),
[`21-before-after-evidence.md`](21-before-after-evidence.md) (e2e evidence),
[`22-client-feedback-rounds.md`](22-client-feedback-rounds.md) (trace every reference before coding).

---

## 1. Every answered Q&A item maps to code and a test

- **Rule:** list every answered Q&A item with the code that implements it and the test that proves it. A task
  marked N/A or out of scope quotes the exact decision text it relies on, and a cited Q&A id must actually say
  that.
- **Why:** an answer that is not traced is not built; a citation nobody re-reads turns a narrow decision into a
  wide excuse.
- **Example:** answered "flag on = new list + new detail", "registration `ABC123, QLD`", "counts are fleet-wide",
  "sort: empty values last". Shipped: no redirect from the old list (task marked "N/A — #202", but #202 only said
  the old grid's search stays unchanged), `ABC123 · QLD`, counts that skipped rows with no model (sum ≠ total), and
  never-reported rows (`DateTime.MinValue`, `""`) sorting **first**.

## 2. A question states its full impact

- **Rule:** a question to the PO/developer says everything the choice changes for a user, not only the case that
  prompted it. Read the code path the answer feeds before asking.
- **Why:** an answer given on half the picture is a decision nobody made.
- **Example:** "does Asleep sort with Offline?" — the sort key used a 5-minute threshold, so a row showing
  **Online** also sorted with Offline; the answer never covered that.

## 3. Every decision has a recorded owner

- **Rule:** classify each decision as **PO/BA**, **developer**, **AI assumption** or **open**. "The PO decided"
  only with the PO/BA's written source (author, date, link). An AI assumption that changes what a customer sees
  is an open question, never silently shipped.
- **Why:** an assumption reported as a decision is never questioned again, and the customer finds it.
- **Example:** an estimated date shown as a real one, a last-known speed ("Moving, 75 mph") on a device offline
  for 84 days, raw coordinates as the location fallback, a state colour/icon with no design.

## 4. Stakeholder comments match the build

- **Rule:** what the ticket thread says was done must still be true at review. When a later decision reverses
  something already announced, post a correction in the same thread.
- **Why:** QA and the PO test against the comment, not the diff.

## 5. Design placeholders are re-fetched before review

- **Rule:** a stand-in for a design asset is recorded as a placeholder (file, node id, what is missing) and
  re-fetched (Figma MCP, else the Figma REST API) before the ticket goes to review. Never "revisit later".
- **Why:** a placeholder with no owner ships, and the reviewer reads it as the design.
- **Example:** a plain colour dot stood in for an icon vector while the Figma MCP was down, and was left in.

## 6. Every entry point reaches a flagged page

- **Rule:** when a new page sits behind a feature flag, check with the flag **on** that every entry point lands on
  it — menu link, Back from the detail page, redirects from the old page, deep links from emails/notifications. A
  page reachable only by typing its URL is not shipped.
- **Why:** the flag is the release; an unreachable page is a release that did nothing.

## 7. Layout: pinned overlays and fixed tables

- **Rule:** a pinned footer/overlay over scrolling content has its own background. `table-layout: fixed` with an
  `auto` column needs the table's `min-width` to grow with every optional column. An e2e case about layout asserts
  geometry (widths, no overlap, bounding boxes), not only DOM order, and is proven red with the fix reverted.
- **Why:** a DOM-order assertion passes while a column is 0 px wide and drawn over its neighbour.

## 8. Culture: format explicitly, test with a comma-decimal culture

- **Rule:** user-visible numbers and coordinates are formatted with an explicit locale/culture; the test runs in a
  comma-decimal one (`vi-VN`, `de-DE`).
- **Why:** the default test culture (`en-US`/invariant) prints `-27.47` either way and hides the bug.

## 9. E2E runs

One saved session per running spec, seeded live states refreshed right before the run, screenshot before
asserting, "before" shows what users reach today: [`21-before-after-evidence.md`](21-before-after-evidence.md).

---

## Checklist (the hook prints this short form)

- [ ] Each answered Q&A item → the code implementing it **and** a test.
- [ ] Each N/A / out-of-scope task quotes the decision text; cited Q&A ids say that.
- [ ] Questions asked stated the full user impact.
- [ ] Each decision labelled PO/BA · developer · AI assumption · open; customer-visible AI assumptions are open
      questions.
- [ ] Ticket comments still true; reversals corrected in the thread.
- [ ] Design placeholders re-fetched; none left for "later".
- [ ] Flag on: menu, Back, redirects and deep links all reach the new page.
- [ ] Layout and culture tests assert geometry / a comma-decimal culture and fail with the fix reverted.
- [ ] E2E runs one after the other, one saved session each.

## Exceptions

- An item the PO/BA decided against stays unticked with a link to that written decision.
- A ticket with no Q&A round, no flag or no UI skips those items; say so in one line.

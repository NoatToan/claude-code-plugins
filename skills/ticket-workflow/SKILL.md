---
name: ticket-workflow
description: Work a ticket end-to-end from any tracker (ClickUp, Jira, Linear, Azure DevOps, GitHub Issues) — fetch it, move it to in-progress, cut a branch, write a plan file, implement, then sync a non-technical summary back and move it to review. Optionally attaches QA evidence (screenshots, self-test videos). TRIGGER when the user gives a ticket id like TLM-1234 / ABC-567, pastes a ticket URL, or says "work on task", "pick up ticket", "start task", "làm task", "nhận task", "xử lý ticket".
---

Take a ticket from "assigned" to "in review" in one guided pass:

**Pre-flight → Fetch → In progress → Branch → Plan (approve) → Implement → Verify & review → Sync back**

Tracker-agnostic: the ticket system, id pattern, statuses and branch conventions all come from this
project's config, so the same flow works on ClickUp, Jira, Linear, Azure DevOps or GitHub Issues.

**Input**: a ticket id (`TLM-1234`), a ticket URL, or nothing (then ask). May also include **media** —
local paths (`~/Downloads/selftest.mp4`, `./shots/*.png`) or `http(s)` URLs to an image/video. Accepted:
`.png .jpg .jpeg .gif .webp .mp4 .mov .webm .m4v`. Media is optional — if none is given, skip that part
silently. Never block asking for it.

---

## PHASE 0 — PRE-FLIGHT

Read `tlm.tickets` from `.claude/settings.local.json` (fall back to `.claude/tlm.local.json`). Key
meanings: `${CLAUDE_PLUGIN_ROOT}/setup/tlm-config.reference.json`.

Needed: `system`, `idPattern`, `statuses.inProgress`, `statuses.inReview`, `urlTemplate`,
`planDir` (default `_docs`), `branchPrefixes`, and `tlm.project.baseBranch`.

Confirm the tracker's MCP is actually reachable (**ToolSearch**, e.g. `mcp__*ClickUp*__clickup_get_task`;
GitHub Issues uses `gh` instead).

**Tickets is an all-or-nothing capability (see `companions` in the reference).** Handle a not-set-up
tracker like this:

- **Missing single config values** (id pattern, a status name) while the tracker itself is reachable →
  ask *inline, right here* in one focused question, persist them, continue. A missing value alone does
  not stop the skill.
- **Tracker MCP/CLI unreachable, or a real ticket won't fetch** → the capability isn't usable. **Stop**
  and give the user two choices: finish setup via `/project-setup`, or set `tlm.tickets.enabled=false`
  to work without a tracker. Do **not** fall back to a degraded local-only (branch + plan only) mode —
  a ticket workflow with no ticket sync isn't this skill's job.

Verify with one real fetch (name **and** status) before continuing.

---

## PHASE 1 — PARSE & FETCH

Accept a bare id matching `idPattern`, or a full URL (extract the id from the path). Fetch the ticket
with description, subtasks, checklists, dependencies, and the **expanded status list**.

Show a short summary: name, id, current status, assignee, priority, due date, description (truncate if
long). If it has subtasks, fetch each — they're part of the scope.

---

## PHASE 2 — MOVE TO IN PROGRESS

If the status isn't already `statuses.inProgress`, set it and confirm. If it already is, note it and
carry on. Ask before changing status — a status change is visible to the whole team.

---

## PHASE 3 — CUT THE BRANCH

Pick the prefix from `branchPrefixes` by ticket kind: title/type contains *bug/fix/hotfix* → `fix`,
*refactor* → `refactor`, otherwise `feat` (defaults in the reference file).

Slug: lowercase kebab-case from the ticket name, ≤5 words, strip tag prefixes like `[Mobile]`.

```bash
git checkout <baseBranch> && git pull origin <baseBranch>
git checkout -b <prefix>/<TICKET>-<slug>
```

Confirm the branch name. If the working tree is dirty, stop and let the user decide — never stash or
discard their work.

---

## PHASE 4 — PLAN, THEN GET APPROVAL

Research the codebase for the files and modules involved before writing the plan — the plan is only
useful if it names real files.

**Q&A trace.** When the ticket has answered questions (a QA round, PO/developer answers), the plan carries one
row per answer: answer → the code that implements it → the test that proves it. A task marked N/A or out of
scope quotes the decision text it relies on, word for word. Each decision is labelled PO/BA, developer, AI
assumption or open; an AI assumption a customer would see goes to the ticket owner as a question
(`ai/shared-fe/25-ticket-delivery-checks.md`).

Write `<planDir>/<TICKET>.md`:

```markdown
# <TICKET>: <Task Name>

**Status:** In Progress
**Branch:** <branch-name>
**Date:** <YYYY-MM-DD>

## Task Summary
<what the task requires>

## Root Cause Analysis
<bug: the actual cause — not the symptom>
<feature: the current gap and why it matters>

## Implementation Plan
1. <step — what, and in which file>
2. …

## Files to Modify
- `path/to/file.ts` — <reason>

## Verification
<per case: expected result (ticket's words), data, before target, after target, design frame or "none">
<or: "no before/after — <why nothing is observable end to end>">

## Notes
<risks, edge cases, dependencies>
```

Concise and actionable. **English** (or `tlm.tickets.commentLanguage`) regardless of chat language.
No emojis, no filler. Subtasks become items within this one plan file.

**Present the plan and wait for approval before implementing.**

---

## PHASE 5 — IMPLEMENT

Follow the plan step by step. Apply the `fe-coding` skill — it detects the stack from
`tlm.project.type` and applies the matching conventions. Update the plan file if the approach changes
mid-way; a stale plan is worse than no plan.

A bug ticket goes through `systematic-debugging` first (cause proven before the fix); logic-heavy work
through `tdd`. A ticket that is a round of client feedback is batched first — every reference traced to
its source, every open point asked as a question before coding (`ai/shared-fe/22-client-feedback-rounds.md`).
Server-side changes follow `ai/shared-be/` (no N+1, complex queries confirmed first, source names kept,
no dead code, UTC by default). If the project has specialist agents (`.claude/agents/`), delegate self-contained parts to
the matching one; if it has none, offer `agent-setup` once.

---

## PHASE 5.5 — VERIFY AND SELF-REVIEW (before anything goes back to the ticket)

1. **Run the project's checks** — typecheck, lint, tests (its own scripts, its own package manager) — and
   fix what they flag. The `verify-gate` Stop hook blocks finishing a turn that edited code without a
   check after the last edit; don't wait for it.
2. **Review the diff in a fresh context** — the project's `code-reviewer` agent if it has one, else the
   plugin's `fe-reviewer`. Findings come classed TECHNICAL / REQUIREMENT / RECORD
   (`ai/shared-fe/20-review-finding-classes.md`): fix the technical ones, put requirement questions to the
   ticket's owner instead of guessing, update the stale record. Fix every Blocker / Must fix, or tell the
   user why one is a justified exception.
3. **Delivery checks** (`ai/shared-fe/25-ticket-delivery-checks.md`; the `ticket-checklist` hook prints them at
   push): every Q&A row traced to code + test; with a feature flag on, every entry point (menu, Back, redirects,
   deep links) reaches the new page; design placeholders re-fetched; earlier ticket comments still true, a
   reversed one corrected in the thread.
4. **Before/after evidence** — a bug fix or visible change runs the plan's Verification cases through the
   `before-after-testing` skill: one composed image per case, attached in PHASE 6. No evidence → the
   ticket comment says why.

A ticket moved to review with a red build or an unreviewed diff costs the reviewer a round-trip.

---

## PHASE 6 — SYNC BACK

Ask for confirmation before posting anything. Then:

**1. Comment the summary.** Post as two comments so it stays readable:
   - Task Summary + Root Cause Analysis
   - Implementation Plan + Files Modified + Notes

**Write comments for a non-technical reader.** What changed and why, from a user/QA perspective — not
file names, not function names, not code. Markdown, no emojis, `commentLanguage`.

**2. Attach media, if any was provided.** Comments are text-only — attach files to the *ticket*, then
reference them in a comment.
   - **Local file** (videos are always this path, regardless of size): request an attachment upload
     slot, then upload via a native HTTP client using the returned URL / method / field name
     (e.g. `curl -F "<field>=@<path>"`).
   - **`http(s)` URL**: attach by URL.
   - **Small image** (< ~200KB): inline base64 + filename is acceptable.

   Verify each upload succeeded. If one fails, report which file and continue with the rest — don't
   abort the sync over one attachment. Then post a final line: `Self-test evidence attached: a.mp4, b.png`.
   The before/after composites from PHASE 5.5 go here too, each with its environment, data, what before
   showed and what after shows.

**3. Move to `statuses.inReview`** — after confirming with the user.

---

## RULES

- **Confirm before every outward action** — status changes and comments are visible to the team.
- Plan files and ticket comments in `commentLanguage` (default English), whatever language the chat is in.
- Comments are non-technical. Plans are technical. Don't mix them up.
- No emojis in plans or comments.
- Never invent a ticket id. If the given id doesn't resolve, say so and ask.
- Media is optional. Attach to the ticket, reference from a comment — never try to embed a file in
  comment text.
- Working on several tickets? Run them as parallel agents only if genuinely independent — shared files
  mean sequential.

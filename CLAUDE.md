# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this repo is

`tony-claude-plugins` is a **Claude Code plugin that is also its own marketplace**. It ships no
application code — its "source" is prose and shell: skill definitions, a knowledge base, enforcement
hooks, and a config contract. Installed once, it makes Claude follow one house style for frontend code
(Next.js App/Page Router, React Native Expo/CLI, Next.js API + Prisma) and drive the surrounding
workflow (tickets, Figma, releases) the same way in every repo.

Both roles live in `.claude-plugin/`: `plugin.json` (the plugin manifest) and `marketplace.json` (the
self-hosted marketplace listing it). `source: "./"` in the marketplace means the repo root **is** the
plugin.

## The four layers — and why a rule lives in more than one

Understanding any change means knowing which layer owns it. A single hard rule (e.g. "navigate, don't
push") is deliberately expressed in up to three places, each with a different job:

> **Rules root.** All four layers are read from `<project>/.claude/tlm-plugin/` when that directory
> exists, else from `${CLAUDE_PLUGIN_ROOT}`. The first is a consuming project's committed, **live** copy
> of this plugin; the second is the installed plugin. `resolveRulesRoot()` in `hooks/lib/hook-io.mjs` is
> the executable form, and the installed hooks re-exec the vendored ones so enforcement follows the same
> order. Paths below are relative to that root.

| Layer | Path | Role | Length discipline |
|-------|------|------|-------------------|
| **Skills** | `skills/*/SKILL.md` | Orchestration prose Claude loads when a skill triggers. The *inline* short form of the most critical rules, so they hold **without a second file read**. | Must stay short — only CRITICAL rules go inline. |
| **Knowledge base** | `ai/**` | Deep reference, read **on demand** when a task needs the depth. Full rule + **why** (the failure it prevents) + ❌/✅ examples + exceptions. | Verbose is fine; this is where depth belongs. |
| **Hooks** | `hooks/*.mjs` | Mechanical enforcement. `lint-fe.mjs` re-checks the subset of hard rules that are pattern-detectable and feeds hits back to Claude; `guard.mjs` blocks irreversible actions before they run; `verify-gate.mjs` refuses "done" without a check; the installed hooks delegate to a project's vendored copies. | Only rules with a low false-positive rate. |
| **Config contract** | `setup/**` | The `tlm` config schema that skills read from a *consuming* project. Documentation, not live config. | — |

`fe-coding/SKILL.md` is the canonical example: STEP 2 is the shared base (every stack), STEP 3 the
per-stack hard rules, each ending in `→ ai/<stack>/…` pointers to the deep layer.

### Consequence for editing rules — keep the layers in sync

When you add or change a hard rule, propagate it across the layers it belongs to (this is what the
`rule-capture` skill formalizes):

1. **Deep rule → `ai/`** — `ai/shared-fe/` if cross-stack, else `ai/<stack>/06-hard-rules.md`. Match the
   neighbours' shape: rule, why, wrong/correct examples, exceptions. **Always include the reason** — the
   failure story is what makes a rule stick.
2. **Inline short form → the matching section of `skills/fe-coding/SKILL.md`** — *only* if it's critical
   enough to need to hold without a second read. Be strict; that file is useful only while it's short.
3. **Mechanical check → `hooks/lint-fe.mjs`** — only if it is reliably pattern-detectable (see the existing
   `scan` calls and their per-file exemptions). In a consuming project this lands in its vendored copy and
   takes effect immediately, because the installed hook delegates there.
4. **Checklist line → `ai/shared-fe/07-ai-workflow-integration.md` §9** if it's checkable.

A **CORRECTION** (feedback that contradicts an existing rule) is the case that gets missed: edit the
contradicting rule too, don't leave both versions standing.

## The skills

`fe-coding` is the **single entry point for all frontend coding** — it detects the stack (config →
auto-detect → ask), applies the shared `_modules/` base, then layers the stack's hard rules. STEP 1.5 is
the cross-repo gate: when the task touches another repo of the system it reads `.claude/ecosystem-map.md`
and opens the real contract there rather than inventing one. The rest
are workflow skills, tracker-agnostic (ClickUp / Jira / Linear / Azure DevOps / GitHub, resolved from
config):

- `project-setup` — scans missing config, one form, writes `.claude/settings.local.json`. Also: applies a
  handed-over **init doc** when there is one (PHASE 0.5, see below), installs
  the project's **live rules copy** (PHASE 1.5, see below), **registers the other repos of the system**
  (PHASE 1.6 → `ecosystem.mjs` → `.claude/ecosystem-map.md`), and scans the project's **own** rules/specs
  (`CLAUDE.md`, `.cursorrules`, `.claude/rules`, `openspec/`, lint/tsconfig), cataloguing them into
  `.claude/codebase-map.md` — the house rules **defer to an explicit project rule where they conflict**,
  never silently override it (persistent overrides go through `rule-capture`).
- `rule-capture` — corrective feedback → classify (NEW / GAP / CORRECTION / ONE-OFF) → ask → persist.
  A house rule is written into the project's **live rules copy** — in effect immediately — then
  **reviewed (`plugin-pr.mjs diff`) and shipped by PR** (see "Where the rules live" below).
- `figma-to-code` — Figma link → screen; **hard-stops** if the Framelink MCP is missing/unauthorized
  (never approximates a design from a frame name or screenshot).
- `ticket-workflow` — ticket → branch → plan → implement → sync.
- `tlm-daily` — team-wide daily ticket check on ClickUp: staging tickets with open subtasks, overdue
  in-progress/pending tickets, to-do parents with no due date. Grouped by assignee, asks the lead per
  ticket (update directly or comment-tag the assignee), previews, then applies in one batch. Few MCP
  calls by design (ClickUp has a daily limit). Config `tlm.daily` (scope + the board's real status
  names), written by its own inline setup on the first run.
- `mobile-release-notes` — commit range → plain-language notes → Slack draft (mobile projects only).
- `deployment-checklist` — release check: tickets, services, migrations.
- `pm-monthly-report` — tracker → monthly **or** per-sprint project report (KPI trend, goal progress,
  highlights, workstreams, bug quality, risks, forecast) → Markdown file + Gmail **draft** (never sent).
  A sprint report can cover a **range** (`report.range: sinceLastReport` — every sprint since the last
  saved report, plus a forecast of the running one); goals are tasks whose progress is their linked
  tickets (`tracker.goals`), with `done` and `devDone` reported as separate tiers. Its config is
  **not** the `tlm` block: profiles live in the project's committed `.claude/tlm-pm-reports.json`, or in
  `~/.claude/tlm-pm-reports.json` so a PM can run it from Claude Desktop with no repo (project store
  wins when present; managed by `skills/pm-monthly-report/profiles.mjs`). It **asks the PM to explain each anomaly** instead of inventing a
  cause, and writes a hidden metrics block into each report that the next run reads for the trend.
  Schema: `pmReports` in `setup/tlm-config.reference.json`. ClickUp is the only tracker adapter so far.
- `pm-report-email` — a saved `pm-monthly-report` report → the PM's short stakeholder e-mail (Overall,
  completed goals, long/short term items, numbered observations) in the layout of
  `skills/pm-report-email/email-template.md`. The PM picks the goals; every number comes from the report
  (no tracker reads), a reason only when the PM gave one. Writes `<report>-email.md` (optional Gmail
  draft, never sent). Reads the profile's `email` block; no config of its own.
- `analyzing-rfp` → `estimating-effort` → `writing-proposal` (+ optional `building-prototype`) — the
  presale suite. Each writes Vietnamese Markdown into `./output/` of a per-deal folder and refuses to
  run without the previous skill's files. `writing-proposal` brands the deck from
  `skills/writing-proposal/reference/design-theme.md` (`<<FILL: …>>` placeholders → asks once);
  `building-prototype` uses the *client's* branding from its own QnA. No `tlm` config.
- `presale-estimation` — scope/sitemap/screen spec/integration map → detailed WBS estimate on the
  chosen estimation template: each BE/FE/FE-responsive cell ≤ 1 MD, AI % per task type.
  Mandatory Q&A first, then integration research → 3 parallel estimate agents → audit agent → fixes.
  No `tlm` config.
- `agent-setup` — generates **specialist subagents** into a consuming project's `.claude/agents/` from
  the stack it actually detects (`skills/agent-setup/agents.mjs detect | plan | generate | new`, templates
  in `skills/agent-setup/templates/`). Writes only when the project has **no** agents (else lists gaps;
  `--fill-gaps` / `--only` to add), never overwrites, and `new <name> --role "…"` scaffolds one specialist
  for an expertise the catalog lacks (Claude then fills it from the repo). Offered by `project-setup`
  PHASE 1.7 and used by `ticket-workflow` for delegation and review.
- `systematic-debugging` / `tdd` — discipline skills (root cause before fix; RED → GREEN → REFACTOR with
  the project's own runner, no coverage threshold). Both end in the verification step the Stop hook enforces.
- `before-after-testing` — end-to-end proof of a fix or visible change, per `ai/shared-fe/21-before-after-evidence.md`:
  one spec run against the current build (must fail on the issue) and the change (must pass), results
  classified (reproduced / does not reproduce / script error / not reachable here), then one composed image
  per case via `skills/before-after-testing/compose.mjs` (Node only: case JSON + `<shot>.box.json` sidecars →
  self-contained HTML, rendered to PNG with the consuming project's own Playwright), then one report page per
  ticket via `skills/before-after-testing/report.mjs` (report JSON → `report.html` + `img/`: results table,
  defects, questions, and a modal viewer with prev/next, captions beside the image and a zoom lens; unit test
  `tests/unit/before-after-report.test.mjs`). Posted only after the user confirms. Pulled in by
  `fe-coding` STEP 1.7, `ticket-workflow` PHASE 5.5, `systematic-debugging`, `tdd`, `fe-reviewer` and the
  generated test-engineer / debugger agents. No `tlm` config.
- `spec-driven` — drives **OpenSpec** (external `npx` CLI, needs Node ≥ 20.19) for spec-first work:
  bootstraps `openspec/` + `/opsx:*` commands, then runs propose → apply → sync → archive, enriching
  `design.md` onto the `_modules/` architecture. **Offered per ticket** (SessionStart hook detects
  `openspec/` and reminds Claude to ask); applied only if the user agrees, else the normal skills run.
  Every OpenSpec CLI command is announced first for transparency. Degrades to `fe-coding`, never a
  hard stop. Config: `tlm.specDriven` in `setup/tlm-config.reference.json`.

## The `tlm` config contract

Skills read per-project config from a **consuming** repo's `.claude/settings.local.json` (gitignored;
fallback `.claude/tlm.local.json`) — never from this repo. The authoritative schema for every key
(meaning, which skill consumes it, whether it's a secret, how to obtain it) is
`setup/tlm-config.reference.json`. **Read that file before touching anything config-related** — the
setup skill, the hooks, and `SETUP-CHECKLIST.md` must all agree with it. `skillRequirements` in that
file is the reverse index: what each skill needs before it can run. The `companions` block is the
authoritative dependency contract and its **enforcement rule**: a **baseline** (context7, `node`, `git`)
is always expected, and each capability's companions are **required-by-capability** — a capability is
**all-or-nothing**, either `enabled:true` with every companion installed *and* verified, or
`enabled:false`. A workflow skill does **not** run a half-configured capability: it stops and points the
user to `/project-setup` to finish setup or turn the capability off — no degraded "local-only" mode.
Coding skills (`fe-coding`, `rule-capture`) have no capability companions and always run, even with zero
config. `figma-to-code` is the hardest stop (no deliverable without the design); `spec-driven` is the
one that still degrades (opt-in per ticket, falls back to `fe-coding`).

## Where the rules live (vendored copy = live source)

The plugin installs read-only under `${CLAUDE_PLUGIN_ROOT}` — a Claude Code **managed clone that
`/plugin marketplace update` overwrites**. Editing a rule there is a dead end: lost on the next update,
never seen by the team. So since **v2.5.0** a consuming project keeps its own copy and runs on it:

1. **Install** — `project-setup` (PHASE 1.5, done by default) copies the plugin's editable subtrees
   (`skills/ ai/ hooks/ setup/`) into the consuming repo at `.claude/tlm-plugin/` (committed) and records
   `tlm.pluginRepo`. Deliberately **not** `.claude/skills/` — that path would double-register skill names
   against the installed plugin.
2. **It is the live source, not staging.** Skills resolve their rules root to it first; the installed
   hooks **delegate** to the hooks there (`delegateToVendored()` in `hooks/lib/hook-io.mjs`, guarded by
   `TLM_HOOK_VENDORED` against recursion). A rule added there — including a new `scan()` in `lint-fe.mjs`
   — is enforced from the next turn, in that repo only.
3. **Edit** — `rule-capture` (house-rule scope) writes into the copy, same layering as always
   (`ai/` deep rule + optional `fe-coding/SKILL.md` short form + checklist line + optional lint rule).
4. **Detect** — the `vendor-watch.mjs` PostToolUse hook notices any edit under `.claude/tlm-plugin/` and
   reminds Claude to commit it *and* offer to ship it.
5. **Review** — `node <rulesRoot>/skills/rule-capture/plugin-pr.mjs diff` mirrors the copy onto a fresh
   checkout of upstream and prints the diff. No writes, no push. This output goes to the user, and their
   go-ahead is required before step 6 — it is the only gate between a stray edit and the whole team.
6. **Ship** — `plugin-pr.mjs open <slug>` clones the upstream (`tlm.pluginRepo`), mirrors the subtrees
   onto `rule/<slug>`, **bumps the version in lockstep** across the three manifest fields, pushes, and
   opens the PR with `gh` (`prMode` default; falls back to printing a compare URL). Upstream and base
   default to `ToanHBL/tlm-claude-plugins` / `develop`. It never touches `${CLAUDE_PLUGIN_ROOT}`.

The config contract is `tlm.pluginRepo` in `setup/tlm-config.reference.json`.

> The default `upstreamRemote` is an **SSH host alias** (`git@github.com-hbl:…`) that only resolves on a
> machine whose `~/.ssh/config` defines it. On any other machine `plugin-pr.mjs preflight` fails at the
> clone — the fix is to store the working URL in that project's `tlm.pluginRepo.upstreamRemote`.

## The init doc (handover into `project-setup`)

Most of what `project-setup` asks is a **team decision made once**: the tracker, its real status
vocabulary, the base branch, the release channel, the sibling repos. Re-asking the next teammate is not
just slow — each re-answer is a chance to answer it differently, and a wrong status name moves tickets
into a status the board doesn't have. So the lead fills one doc and sends it with the init command.

- **Template** — `setup/tlm-init.template.json`. Its shape **is** a `settings.local.json` (`env` + `tlm`)
  plus a `$tlmInit` meta block, deliberately not a second schema: `tlm-config.reference.json` stays the
  only place a key is defined.
- **Script** — `skills/project-setup/init.mjs`: `template [--from-current] [--with-secrets] | detect |
  apply [--dry-run] [--prefer-local] | consume`. `--from-current` is the real authoring path — a working
  project is the answer key. Only `apply` writes, and only to `.claude/settings.local.json` + `.gitignore`.
- **Consumed by** `project-setup` PHASE 0.5 (before any question: its `answered` list kills the PHASE 1
  gating questions, its `still needed` list *is* the PHASE 2 form) and surfaced by `setup-check.mjs` —
  an init doc present is the one case where the SessionStart hook speaks in a repo with **no** config.
- **Trust boundary.** A doc arrives over chat, so: a placeholder (`<<FILL: …>>`) counts as unanswered and
  is never imported; per-user secrets (`env.*`) and per-machine paths (`ecosystem.workspaceRoot`, a
  sibling's `path`, `pluginRepo.upstreamRemote`) keep the value the machine already has; `permissions` /
  `hooks` / `enabledPlugins` are **refused**; `notes` / `howToUse` are text shown to the user, never
  executed. A doc never replaces PHASE 3 verification, PHASE 1.5's rules copy, or the local clones.
- **Single-use.** Gitignored on import, deleted by `consume`, stale the moment the config changes — an
  outdated doc is replaced, not edited. Contract: `initDoc` in `setup/tlm-config.reference.json`.

## The ecosystem registry (other repos of the same system)

Most consuming projects are one piece of a larger system, and the contract they need most often — an
endpoint shape, a shared type, a status vocabulary — is **owned by another repo**. A guessed contract
looks right and fails at runtime, so the rule is: read the real file, never infer the shape.

- **Config** — `tlm.ecosystem` (per project, `configVersion` 2): `enabled`, `workspaceRoot`
  (default `~/tlm-ecosystem`, one shared clone location per machine), `indexFile`, and `repos[]` with
  `{ name, role, path, gitUrl, ref, depth, notes }`. Registered per project so an unrelated repo is
  never pulled into context.
- **Script** — `skills/project-setup/ecosystem.mjs`: `preflight | list | add <path | clone-url |
  browse-url> | sync | index`. `add` writes only the `tlm.ecosystem` block back and **normalizes a pasted
  browse URL** (a GitHub/GitLab `…/tree/<branch>` page, an Azure DevOps `…/_git/<repo>?version=GB<branch>`
  page) into a real clone URL + `ref`, so the URL a user copies from their browser is cloneable as-is;
  `sync` clones what is missing (shallow) and fetches what is there; `index` writes
  `.claude/ecosystem-map.md` — per repo the stack, top-level layout, contract paths worth opening and the
  sibling's own rule files, plus a **"How these repos relate" section** (repos grouped by role + any
  detected shared-package dependency). That map is the cross-project relationship file.
- **Consumed by** `fe-coding` STEP 1.5 and reported on by `setup-check.mjs` (a registered repo that has
  gone missing from disk is flagged, since the map then names a source that cannot be opened).
- **Read-only.** Nothing in this plugin writes to, commits in, or runs anything inside a sibling repo.

## Agents

`agents/*.md` are the plugin's own subagents (registered as `tony-claude-plugins:<name>`). Today:
`fe-reviewer`, which reviews a diff against the house rules + §9 checklist and is the fallback reviewer in
`ticket-workflow` PHASE 5.5 when the project has no `code-reviewer` of its own. Project-tuned specialists
are **generated into the consuming repo** by `agent-setup`, not shipped here — they need that repo's stack,
commands and rules root. Plugin agents ignore `hooks` / `mcpServers` / `permissionMode` frontmatter.

## Hooks

Declared in `hooks/hooks.json`, invoked via `${CLAUDE_PLUGIN_ROOT}`:

- **PreToolUse (Bash|Edit|Write|MultiEdit) → `guard.mjs`** — the only hook that *blocks*. `deny`: a secret
  literal written into a file, `rm -rf` on `/ ~ . .. *`, force-push to a protected branch. `ask`: writing an
  env file, any other force-push, `git reset --hard`, `git clean -f`, `--no-verify`, `prisma migrate reset`,
  DROP/TRUNCATE. High-confidence patterns only. Opt-out per machine: `TLM_GUARD=0`.
- **Stop → `verify-gate.mjs`** — reads the transcript since the last real user prompt; if a code file was
  edited and no typecheck/lint/test/build command ran *after* the last edit, it returns
  `{"decision":"block"}` with the project's own commands. Blocks once per stop (`stop_hook_active` lets the
  retry through). Opt-out: `tlm.quality.verifyGate=false` or `TLM_VERIFY_GATE=0`.
- **PreToolUse (Bash) + Stop → `ticket-checklist.mjs`** — advisory, never blocks: prints the ticket delivery
  checklist (`ai/shared-fe/25-ticket-delivery-checks.md`, ≤ 12 lines) as `additionalContext` on `git push`
  (once per HEAD), on the first `git commit` of a branch per session, and on Stop when the repo has
  uncommitted source files (once per file set). Stamps under `$TMPDIR/tlm-ticket-checklist/` are claimed with
  an exclusive create and shared with tlm-claude-plugins' Telemax twin, which wins (this one waits 250 ms), so
  both plugins together print one checklist. Opt-out: `TLM_TICKET_CHECKLIST=0`.
- **SessionStart → `setup-check.mjs`** — reports incomplete `tlm` config so a workflow skill doesn't fail
  mid-task. **Silent** when there's no config at all (a plain coding repo) or when it's complete; only
  speaks when config exists *and* is incomplete. Also flags the security case where
  `settings.local.json` is not gitignored. The **one** thing that breaks the no-config silence is a
  handed-over **init doc** (`.claude/tlm-init.json`) — it *is* the config, so the hook points at
  `/project-setup` and flags the doc if it isn't gitignored.
- **PreToolUse (Edit|Write|MultiEdit) → `abstract-guard.mjs`** — keeps one project's specifics out of the
  plugin's own files (`skills/ ai/ hooks/ setup/ README.md CLAUDE.md`, here or in a `.claude/tlm-plugin/`).
  Three checks: a **planning gate** that denies the first write of a new skill once per session with the
  abstraction checklist (names, people, tracker ids, hosts, e-mails, real example data, local paths,
  secrets → placeholders); a **denylist** that denies any real value from `setup/project.local.json`
  (`abstract`: real → placeholder, gitignored), the project's `tlm` config and its pm-report profiles;
  and advisory **heuristics** for real-looking ids/URLs/UUIDs/e-mails/home paths. Silent elsewhere.
  `*.local.json` is never mirrored upstream (`plugin-pr.mjs`) nor copied by PHASE 1.5.
- **PostToolUse (Edit|Write|MultiEdit) → `lint-fe.mjs`** — advisory (runs *after* the write, cannot undo
  it). Emits `hookSpecificOutput.additionalContext` so Claude self-corrects the same turn. Silent unless
  it finds a violation.
- **PostToolUse (Edit|Write|MultiEdit) → `vendor-watch.mjs`** — fires only when the edited path is under a
  `.claude/tlm-plugin/` (the project's live rules copy) and reminds Claude to commit it and offer the
  review→PR. Silent everywhere else.

**All of them delegate.** Before doing any work each hook looks for the same hook inside the target
project's `.claude/tlm-plugin/hooks/`, and if it finds one, re-execs it with the identical stdin payload
and exits with its status (`delegateToVendored()`; `TLM_HOOK_VENDORED=1` stops the recursion, and a
vendored copy that fails to start falls through to the installed one). Without this, a rule added to a
project's rules copy would bind the skills but not the linter that enforces it.

All are Node ESM and `hooks.json` invokes them in **exec form** (`"command": "node"`, `"args":
["${CLAUDE_PLUGIN_ROOT}/hooks/<name>.mjs"]`). They need **no companion tool but Node itself** — no `jq`,
no `bash`. That is deliberate: shell-form `.sh` hooks are broken on Windows (Git Bash mangles backslash
paths, `.sh` falls through to the file-association handler, `bash` is often off PATH), while `node` is a
real executable everywhere. Same reason the bundled MCP servers go through `mcp/launch.mjs` instead of
a bare `npx` command, which fails on Windows with `spawn npx ENOENT`.

The deprecated `.sh` originals were removed in v2.9.0; `tests/unit/` is now what proves a hook's behaviour.

## tests/ — fixtures, plus the plugin's own unit suite

`tests/unit/` is the exception: real `node:test` tests for the hooks, `agents.mjs` and the manifests,
run with `node --test "tests/unit/*.test.mjs"` (no install) and by `.github/workflows/ci.yml` on Linux,
macOS and Windows. Add a test there with every hook rule or script change.

Each `tests/<stack>/` is one minimal project generated by applying a skill to a **shared User-CRUD
spec**, proving the rules produce consistent code. They are fixtures: `node_modules/` and build output
are gitignored and not committed, so there is no install/run step here. Each has a `PROJECT-NOTES.md`
with a *file → rule* table and a *RULES FEEDBACK* section (how rule contradictions get surfaced). Read
`tests/README.md` §"Known drift" before trusting the two web fixtures — they predate the
`Text`→`TextPrimary` / `Toast`→`BaseToast` rename and the thin-`page.tsx` decision. Verify a regenerated
fixture with `tsc --noEmit` (and `next build` for the Next.js ones).

## Working on the plugin

There is no root `package.json` or build — content is markdown plus a few Node scripts, tested with
Node's built-in runner (`node --test "tests/unit/*.test.mjs"`).
Everything runs on `node` + `git` alone, on Windows, macOS and Linux alike. The dev loop is:

```bash
# Verify a hook by piping it the payload shape it expects (all read stdin JSON):
echo '{"cwd":"/path/to/some/project"}' | node hooks/setup-check.mjs
echo '{"tool_input":{"file_path":"/abs/path/to/File.tsx"}}' | node hooks/lint-fe.mjs
echo '{"tool_input":{"file_path":"/abs/repo/.claude/tlm-plugin/ai/x.md"}}' | node hooks/vendor-watch.mjs
# ...and with a handed-over init doc in place, setup-check must speak even with zero config:
touch /path/to/project/.claude/tlm-init.json && echo '{"cwd":"/path/to/project"}' | node hooks/setup-check.mjs

echo '{"tool_name":"Bash","tool_input":{"command":"git push --force origin main"}}' | node hooks/guard.mjs
echo '{"cwd":"/path/to/project","transcript_path":"/path/to/session.jsonl"}' | node hooks/verify-gate.mjs
echo '{"hook_event_name":"PreToolUse","session_id":"t","cwd":"'"$PWD"'","tool_name":"Bash","tool_input":{"command":"git push"}}' | node hooks/ticket-checklist.mjs

# The whole unit suite (hooks + scripts + manifest lockstep):
node --test "tests/unit/*.test.mjs"

# The agent generator (TLM_PROJECT_DIR points it at a consuming project):
TLM_PROJECT_DIR=/path/to/project node skills/agent-setup/agents.mjs plan
TLM_PROJECT_DIR=/path/to/project node skills/agent-setup/agents.mjs generate --dry-run

# The abstraction guard (deny JSON on a real value or a new skill's first write, silent otherwise):
echo '{"session_id":"t","tool_name":"Write","tool_input":{"file_path":"'$PWD'/skills/demo/SKILL.md","content":"x"}}' | node hooks/abstract-guard.mjs

# The rules-PR script, without writing anything:
node skills/rule-capture/plugin-pr.mjs preflight
node skills/rule-capture/plugin-pr.mjs diff        # review: what a PR would change upstream

# The init/handover script (TLM_PROJECT_DIR points it at a consuming project):
node skills/project-setup/init.mjs template --out /tmp/tlm-init.json      # blank annotated doc
TLM_PROJECT_DIR=/path/to/project node skills/project-setup/init.mjs template --from-current --out /tmp/h.json
TLM_PROJECT_DIR=/path/to/project node skills/project-setup/init.mjs detect            # no writes
TLM_PROJECT_DIR=/path/to/project node skills/project-setup/init.mjs apply --dry-run   # merge preview
cat /tmp/h.json | TLM_PROJECT_DIR=/path/to/project node skills/project-setup/init.mjs detect --path - --json

# The ecosystem script (TLM_PROJECT_DIR points it at a consuming project):
TLM_PROJECT_DIR=/path/to/project node skills/project-setup/ecosystem.mjs preflight
TLM_PROJECT_DIR=/path/to/project node skills/project-setup/ecosystem.mjs list

# Install / update this repo as a marketplace to test end-to-end:
/plugin marketplace add NoatToan/claude-code-plugins   # or a git URL / local path
/plugin install tony-claude-plugins@tony-claude-plugins
/plugin marketplace update tony-claude-plugins      # after committing changes
```

**Version bumps must stay in lockstep** across all three fields:
`.claude-plugin/plugin.json` `version`, and both `metadata.version` and `plugins[0].version` in
`.claude-plugin/marketplace.json`.

## Conventions enforced on the frontend code this plugin generates

These are the *product* of the plugin, not rules for editing the plugin — but you'll reference them
constantly. The full set is in `skills/fe-coding/SKILL.md`; the load-bearing ones:

- Business logic in `_modules/`; routing files (`pages/`, `app/`) thin (≤5 lines, import a Screen).
- Component hierarchy Basic → Base → Common → Domain → Screen; **never raw HTML** (`Col`/`Row`/
  `TextPrimary`), only `Base*` primitives may render raw/semantic DOM.
- Navigate with `<Link>` (web) / `router.navigate` (RN) — **never** `onClick`+`push`; `push`/`replace`
  are for post-action redirects only.
- No `as any` / `@ts-ignore`; no hardcoded hex (design tokens); i18n via `t()`; null-safe display via
  `safeString` / `joinText` / `joinWith`; Zod + React Hook Form (`register`-first).
- **Team policy: Next.js Page Router is the default.** App Router only for public/SEO pages or when
  SSR/RSC is genuinely needed — not for modernness.

#!/usr/bin/env node
// Ticket delivery checklist — a reminder, never a gate.
//
// Fires at the two moments a ticket is about to be called done:
//   - PreToolUse (Bash) on `git push`, and on the first `git commit` of a branch in a session;
//   - Stop, when the repo has uncommitted changes to source files.
// It prints a short checklist as hookSpecificOutput.additionalContext and exits 0. It never denies a
// tool call and never returns decision:"block".
//
// Why: on a real ticket every defect a later review found was a gap between what was decided (Q&A
// answers, flag behaviour, the design) and what was built, so the run's own tests passed. The full rules
// and their story are ai/shared-fe/25-ticket-delivery-checks.md; this hook only makes sure they are read
// at push time and before "done".
//
// At most once per moment: a stamp per (session, repo, push HEAD | commit branch | stop file set) is
// claimed with an exclusive create, so a retried push, a second commit or a Stop with the same
// uncommitted files stays silent. tlm-claude-plugins ships a Telemax twin of this hook that claims the
// same stamps; this one waits a moment first (TWIN_DELAY_MS), so a machine with both plugins prints one
// checklist, the Telemax one, not two.
//
// Opt out: TLM_TICKET_CHECKLIST=0. Any failure (no git, not a repo, bad payload) exits 0 silently.

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { readStdinPayload, delegateToVendored, emitContext } from './lib/hook-io.mjs'

const RULE = 'ai/shared-fe/25-ticket-delivery-checks.md'
const TWIN_DELAY_MS = 250
const ITEMS = [
  'Each answered Q&A item maps to the code implementing it and a test.',
  'Each N/A or out-of-scope task quotes its decision text; a cited Q&A id really says that.',
  'Flag on: menu link, Back, redirects and deep links all reach the new page.',
  'Design placeholders re-fetched (Figma MCP / REST); none left for "later".',
  'AI assumptions a customer sees are listed as open questions for the PO, not as decisions.',
  'Ticket comments still match the build; reversed announcements corrected in the thread.',
  'Layout / culture tests assert geometry / a comma-decimal culture and fail with the fix reverted.',
  'E2E runs one after the other, one saved session each; seeded states refreshed before the run.',
]
const FOOTER = 'Tick what applies or say why it does not. Reminder only; nothing is blocked.'

// What counts as source for the Stop moment: code and styles, not docs, config or lockfiles.
const SOURCE_EXT = /\.(cs|razor|cshtml|ts|tsx|js|jsx|mjs|cjs|vue|svelte|css|scss|sass|less|html|py|go|java|kt|swift|dart|rb|php|sql)$/i
const SKIP_DIR = /(^|\/)(\.claude|\.github|docs|openspec|node_modules|dist|build|bin|obj|\.next)\//

try {
  main()
} catch {
  // a reminder must never be the reason a turn errors
}
process.exit(0)

function main() {
  if (process.env.TLM_TICKET_CHECKLIST === '0') return
  const { raw, json: input } = readStdinPayload()
  const cwd = input?.cwd || process.env.CLAUDE_PROJECT_DIR || process.cwd()

  delegateToVendored({ selfUrl: import.meta.url, startDirs: [cwd, process.env.CLAUDE_PROJECT_DIR], raw })

  const event = input?.hook_event_name || (input?.tool_name ? 'PreToolUse' : 'Stop')
  const session = String(input?.session_id || 'no-session')

  if (event === 'PreToolUse') {
    if (input?.tool_name && input.tool_name !== 'Bash') return
    const command = String(input?.tool_input?.command || '')
    const hit = gitVerb(command)
    if (!hit) return
    const dir = hit.dir ? path.resolve(cwd, hit.dir) : cwd
    const top = git(dir, 'rev-parse', '--show-toplevel')
    if (!top) return
    const key =
      hit.verb === 'push'
        ? [session, top, 'push', git(top, 'rev-parse', 'HEAD') || '']
        : [session, top, 'commit', git(top, 'rev-parse', '--abbrev-ref', 'HEAD') || '']
    if (!claim(key)) return
    const label = hit.verb === 'push' ? 'Before you push' : 'Before you commit'
    emitContext('PreToolUse', render(`${label}: ticket delivery checks (${RULE}):`))
    return
  }

  if (event === 'Stop') {
    const top = git(cwd, 'rev-parse', '--show-toplevel')
    if (!top) return
    const files = changedSourceFiles(top)
    if (files.length === 0) return
    if (!claim([session, top, 'stop', ...files])) return
    emitContext(
      'Stop',
      render(`Before you report done (${files.length} uncommitted source file(s)): ticket delivery checks (${RULE}):`),
    )
  }
}

function render(header) {
  return [`[ticket-checklist] ${header}`, ...ITEMS.map((i) => `- ${i}`), FOOTER].join('\n')
}

// The first `git push` / `git commit` in a Bash command, with the directory it runs in when the command
// says so (`git -C <dir>` or a leading `cd <dir> &&`). Heredoc bodies are dropped first, so a commit
// message that mentions "git push" does not count as one.
function gitVerb(command) {
  const lines = []
  const src = command.split('\n')
  for (let i = 0; i < src.length; i += 1) {
    lines.push(src[i])
    const h = src[i].match(/<<-?\s*['"]?(\w+)['"]?/)
    if (h) {
      while (i + 1 < src.length && src[i + 1].trim() !== h[1]) i += 1
      i += 1
    }
  }
  let cdDir = null
  for (const part of lines.join('\n').split(/&&|\|\||;|\||\n/)) {
    const seg = part.trim()
    const cd = seg.match(/^cd\s+("[^"]*"|'[^']*'|\S+)$/)
    if (cd) {
      cdDir = cd[1].replace(/^["']|["']$/g, '')
      continue
    }
    const m = seg.match(/^git(?:\s+-C\s+("[^"]*"|'[^']*'|\S+))?(?:\s+-c\s+\S+)*\s+(push|commit)(\s|$)/)
    if (m) {
      const dashC = m[1] ? m[1].replace(/^["']|["']$/g, '') : null
      const dir = dashC ? (cdDir ? path.join(cdDir, dashC) : dashC) : cdDir
      if (dir && /[$`(]/.test(dir)) return { verb: m[2], dir: null }
      return { verb: m[2], dir: dir ? dir.replace(/^~(?=$|\/)/, os.homedir()) : null }
    }
  }
  return null
}

function changedSourceFiles(top) {
  const out = git(top, 'status', '--porcelain', '-z', '--untracked-files=all')
  if (!out) return []
  const entries = out.split('\0')
  const files = []
  for (let i = 0; i < entries.length; i += 1) {
    const e = entries[i]
    if (e.length < 4) continue
    const status = e.slice(0, 2)
    const file = e.slice(3)
    if (status[0] === 'R' || status[0] === 'C') i += 1 // -z puts the rename source in the next entry
    if (SOURCE_EXT.test(file) && !SKIP_DIR.test(`/${file}`)) files.push(file)
  }
  return files.sort()
}

function git(cwd, ...args) {
  try {
    const r = spawnSync('git', args, { cwd, encoding: 'utf8', timeout: 5000, windowsHide: true })
    if (r.status !== 0) return null
    return r.stdout.replace(/\n$/, '')
  } catch {
    return null
  }
}

// Exclusive create: the first caller for a key wins, every later one (a retry, the twin hook from the
// other plugin) sees EEXIST and stays silent. Stamps older than two days are swept.
function claim(parts) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, TWIN_DELAY_MS)
  const dir = process.env.TLM_TICKET_CHECKLIST_STAMPS || path.join(os.tmpdir(), 'tlm-ticket-checklist')
  fs.mkdirSync(dir, { recursive: true })
  try {
    const cutoff = Date.now() - 2 * 24 * 3600 * 1000
    for (const f of fs.readdirSync(dir)) {
      const p = path.join(dir, f)
      if (fs.statSync(p).mtimeMs < cutoff) fs.rmSync(p, { force: true })
    }
  } catch {
    // sweeping is best effort
  }
  const key = crypto.createHash('sha1').update(parts.join('\0')).digest('hex').slice(0, 20)
  try {
    fs.closeSync(fs.openSync(path.join(dir, key), 'wx'))
    return true
  } catch {
    return false
  }
}

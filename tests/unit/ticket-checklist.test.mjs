// The hook reads a JSON payload on stdin and answers on stdout, so every test runs the real file.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { ROOT } from './helpers.mjs'

const HOOK = path.join(ROOT, 'hooks', 'ticket-checklist.mjs')

function repo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tlm-checklist-'))
  const g = (...a) => spawnSync('git', a, { cwd: dir, encoding: 'utf8' })
  g('init', '-q')
  g('config', 'user.email', 't@example.com')
  g('config', 'user.name', 't')
  fs.writeFileSync(path.join(dir, 'README.md'), 'x\n')
  g('add', '.')
  g('commit', '-qm', 'init')
  return dir
}

function run(payload, stamps) {
  const res = spawnSync(process.execPath, [HOOK], {
    input: JSON.stringify(payload),
    encoding: 'utf8',
    env: { ...process.env, TLM_HOOK_VENDORED: '1', CLAUDE_PROJECT_DIR: '', TLM_TICKET_CHECKLIST_STAMPS: stamps, TLM_TICKET_CHECKLIST: '' },
  })
  const out = res.stdout.trim()
  return { status: res.status, stdout: out, json: out ? JSON.parse(out) : null }
}

const stampsDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'tlm-stamps-'))
const bash = (cwd, command, session = 's1') => ({
  hook_event_name: 'PreToolUse', session_id: session, cwd, tool_name: 'Bash', tool_input: { command },
})

function assertChecklist(r, event) {
  assert.equal(r.status, 0)
  const out = r.json?.hookSpecificOutput
  assert.equal(out?.hookEventName, event)
  assert.equal(typeof out.additionalContext, 'string')
  assert.ok(out.additionalContext.split('\n').length <= 12, 'at most 12 lines')
  assert.match(out.additionalContext, /Q&A item/)
  // never blocks: no permission decision, no Stop block
  assert.equal(out.permissionDecision, undefined)
  assert.equal(r.json.decision, undefined)
  assert.equal(r.json.continue, undefined)
}

test('git push prints the checklist once per HEAD', () => {
  const dir = repo()
  const stamps = stampsDir()
  const r = run(bash(dir, 'git push origin feature'), stamps)
  assertChecklist(r, 'PreToolUse')
  assert.match(r.json.hookSpecificOutput.additionalContext, /Before you push/)
  assert.equal(run(bash(dir, 'git push origin feature'), stamps).stdout, '')
})

test('first git commit of a branch prints, the second does not; cd and -C are followed', () => {
  const dir = repo()
  const stamps = stampsDir()
  assertChecklist(run(bash(os.tmpdir(), `cd ${dir} && git add a.ts && git commit -m x`), stamps), 'PreToolUse')
  assert.equal(run(bash(os.tmpdir(), `git -C ${dir} commit -m y`), stamps).stdout, '')
})

test('other Bash commands, a push mentioned in a heredoc, and non-repos stay silent', () => {
  const dir = repo()
  const stamps = stampsDir()
  assert.equal(run(bash(dir, 'git status && ls'), stamps).stdout, '')
  assert.equal(run(bash(dir, "cat > m.txt <<'EOF'\ngit push later\nEOF"), stamps).stdout, '')
  const plain = fs.mkdtempSync(path.join(os.tmpdir(), 'tlm-plain-'))
  assert.equal(run(bash(plain, 'git push'), stamps).stdout, '')
})

test('Stop speaks only with uncommitted source changes, once per file set', () => {
  const dir = repo()
  const stamps = stampsDir()
  const stop = { hook_event_name: 'Stop', session_id: 's1', cwd: dir, stop_hook_active: false }
  assert.equal(run(stop, stamps).stdout, '')
  fs.writeFileSync(path.join(dir, 'notes.md'), 'docs only\n')
  assert.equal(run(stop, stamps).stdout, '', 'docs are not source')
  fs.mkdirSync(path.join(dir, 'src'))
  fs.writeFileSync(path.join(dir, 'src', 'a.tsx'), 'export {}\n')
  const r = run(stop, stamps)
  assertChecklist(r, 'Stop')
  assert.match(r.json.hookSpecificOutput.additionalContext, /Before you report done \(1 uncommitted/)
  assert.equal(run(stop, stamps).stdout, '', 'same file set: silent')
})

test('opt-out and a malformed payload exit 0 silently', () => {
  const dir = repo()
  const res = spawnSync(process.execPath, [HOOK], {
    input: JSON.stringify(bash(dir, 'git push')),
    encoding: 'utf8',
    env: { ...process.env, TLM_HOOK_VENDORED: '1', TLM_TICKET_CHECKLIST: '0', TLM_TICKET_CHECKLIST_STAMPS: stampsDir() },
  })
  assert.equal(res.status, 0)
  assert.equal(res.stdout, '')
  const bad = spawnSync(process.execPath, [HOOK], { input: 'not json', encoding: 'utf8', env: { ...process.env, TLM_HOOK_VENDORED: '1' } })
  assert.equal(bad.status, 0)
})

test('points at the generic rule file', () => {
  const r = run(bash(repo(), 'git push'), stampsDir())
  assert.match(r.json.hookSpecificOutput.additionalContext, /ai\/shared-fe\/25-ticket-delivery-checks\.md/)
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { ROOT } from './helpers.mjs'

const SCRIPT = path.join(ROOT, 'skills/before-after-testing/report.mjs')
const { renderReport, verdictClass, splitCaption, totals, validate } = await import(SCRIPT)

const SPEC = {
  title: 'K-9: list and drawer <revamp>',
  ticket: { id: 'K-9', url: 'https://tracker.example/t/k9' },
  branch: 'feat/k-9',
  commit: 'abc1234',
  environments: [
    { name: 'Before', text: 'staging, current build' },
    { name: 'After', text: 'local branch' },
  ],
  cases: [
    { id: 'TC-01', title: 'Columns match the design', captions: ['Expected: 7 columns', 'Data: company A & B'], verdict: { before: 'not found', after: 'pass' }, image: 'tc-01.png' },
    {
      id: 'TC-02',
      title: 'Plan does not overlap Registration',
      captions: ['Expected: no overlap', 'Input: "%" typed in search'],
      verdict: { before: 'fail', after: 'fail' },
      image: 'tc-02.png',
      extras: [{ src: 'tc-02-zoom.png', caption: 'Zoom: Plan column' }],
    },
  ],
  defects: [{ id: 'D1', title: 'Plan collapses', text: 'table-layout fixed', case: 'TC-02' }],
  questions: ['Should Last location fall back to coordinates?'],
}

test('verdictClass, splitCaption and totals', () => {
  assert.equal(verdictClass('Pass'), 'pass')
  assert.equal(verdictClass('NOT FOUND'), 'fail')
  assert.equal(verdictClass('fail (layout)'), 'fail')
  assert.equal(verdictClass('script error'), 'other')
  assert.deepEqual(splitCaption('Expected: a: b'), ['Expected', 'a: b'])
  assert.deepEqual(splitCaption('plain text'), ['', 'plain text'])
  assert.deepEqual(totals(SPEC.cases), { before: { pass: 0, fail: 2, other: 0 }, after: { pass: 1, fail: 1, other: 0 } })
})

test('renderReport: every case, results with totals, defects, questions — escaped', () => {
  const html = renderReport(SPEC)
  for (const c of SPEC.cases) {
    assert.match(html, new RegExp(`data-case="${c.id}"`))
    assert.match(html, new RegExp(`href="#${c.id.toLowerCase()}"`))
    assert.ok(html.includes(c.title), c.title)
  }
  assert.match(html, /K-9: list and drawer &lt;revamp&gt;/)
  assert.match(html, /Data:<\/b> company A &amp; B/)
  assert.match(html, /<span class="pill fail">not found<\/span>/)
  assert.match(html, /Totals \(2 cases\)/)
  assert.match(html, /1 pass · 1 fail/)
  assert.match(html, /<h2>Defects<\/h2>/)
  assert.match(html, /<h2>Open questions<\/h2>/)
  assert.match(html, /href="https:\/\/tracker\.example\/t\/k9">K-9</)
  assert.doesNotMatch(html, /<script src=/, 'no external script')
})

test('renderReport: modal viewer with navigation, counter, zoom and accessibility', () => {
  const html = renderReport(SPEC)
  assert.match(html, /role="dialog" aria-modal="true" aria-labelledby="viewer-title"/)
  assert.match(html, /id="viewer-prev" aria-label="Previous image/)
  assert.match(html, /id="viewer-next" aria-label="Next image/)
  assert.match(html, /id="viewer-close" aria-label="Close viewer/)
  assert.match(html, /ArrowRight/)
  assert.match(html, /ArrowLeft/)
  assert.match(html, /Escape/)
  assert.match(html, /e\.key==='Tab'/, 'focus trap')
  assert.match(html, /id="viewer-count"[^>]*>1 \/ 3</, 'counter over all three images')
  assert.match(html, /id="viewer-lens"/)
  assert.match(html, /id="viewer-in"/)
  assert.match(html, /id="viewer-out"/)
  assert.match(html, /addEventListener\('wheel'/)
  assert.match(html, /pinch/)
  assert.match(html, /id="viewer-side"/, 'captions panel beside the image')
  assert.equal((html.match(/class="thumb" data-idx=/g) ?? []).length, 3)
  assert.match(html, /prefers-color-scheme:dark/)
  assert.match(html, /@media \(max-width:800px\)/)
})

test('fonts:false drops the Google Fonts link; a non-http ticket url is not linked', () => {
  const html = renderReport({ ...SPEC, fonts: false, ticket: { id: 'K-9', url: 'javascript:alert(1)' } })
  assert.doesNotMatch(html, /fonts\.googleapis/)
  assert.doesNotMatch(html, /javascript:/)
})

test('validate refuses a report without a title, cases, ids or images', () => {
  assert.throws(() => validate({ cases: [{ id: 'a', title: 'b', image: 'x' }] }), /title/)
  assert.throws(() => validate({ title: 't', cases: [] }), /case/)
  assert.throws(() => validate({ title: 't', cases: [{ title: 'b', image: 'x' }] }), /id/)
  assert.throws(() => validate({ title: 't', cases: [{ id: 'a', title: 'b' }] }), /image/)
  assert.throws(() => validate({ title: 't', cases: [{ id: 'a', title: 'b', image: 'x' }, { id: 'a', title: 'c', image: 'y' }] }), /twice/)
})

test('the CLI writes report.html and copies every image into img/', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ba-report-'))
  for (const f of ['tc-01.png', 'tc-02.png', 'tc-02-zoom.png']) fs.writeFileSync(path.join(dir, f), 'png')
  fs.writeFileSync(path.join(dir, 'report.json'), JSON.stringify(SPEC))
  execFileSync(process.execPath, [SCRIPT, 'report.json', '--out', 'out'], { cwd: dir, stdio: 'pipe' })
  const html = fs.readFileSync(path.join(dir, 'out/report.html'), 'utf8')
  const imgs = fs.readdirSync(path.join(dir, 'out/img')).sort()
  assert.equal(imgs.length, 3)
  for (const f of imgs) assert.ok(html.includes(`img/${f}`), f)
  assert.throws(() => execFileSync(process.execPath, [SCRIPT, 'missing.json'], { cwd: dir, stdio: 'pipe' }))
})

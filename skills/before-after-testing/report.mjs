#!/usr/bin/env node
// Builds the before/after REPORT PAGE of one ticket: a self-contained folder (report.html + img/) that lists every
// case with its captions and verdicts, a results table with totals, the defects and the open questions — and opens
// any image in a modal viewer (prev/next, captions beside the image, magnifier lens and click-to-zoom).
// See ai/shared-fe/21-before-after-evidence.md and skills/before-after-testing/SKILL.md (STEP 4/5).
//
//   node report.mjs <report.json> [--out <dir>]        (default out: <report.json dir>/report)
//
// <report.json> (image paths relative to it):
//   {
//     "title": "<KEY>: <what the change does>",
//     "ticket": { "id": "<KEY>", "url": "<tracker link>" },
//     "date": "2026-12-03", "branch": "<branch>", "commit": "<sha>", "spec": "<spec path>",
//     "environments": [ { "name": "Before", "text": "<env, build, data>" }, { "name": "After", "text": "…" } ],
//     "cases": [
//       { "id": "TC-01", "title": "<the case in a few words>",
//         "captions": ["Expected: …", "Input: …", "Before: …", "After: …", "Data: …"],
//         "verdict": { "before": "fail", "after": "pass" },
//         "image": "tc-01.png",
//         "extras": [ { "src": "zoom/tc-01-zoom.png", "caption": "Zoom: the Plan column at 1440 px" } ] }
//     ],
//     "defects": [ { "id": "D1", "title": "…", "text": "…", "case": "TC-04" } ],
//     "questions": [ "…" or { "title": "…", "text": "…", "to": "PO" } ]
//   }
// A verdict is free text; "pass…" renders green, "fail…" / "not found…" red, anything else (script error, not
// reachable here, n/a) amber. Pure Node, no dependencies, no CDN: CSS and JS are inline; Google Fonts is optional
// ("fonts": false drops it) and the page falls back to system fonts offline.

import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const safeUrl = (u) => (/^https?:\/\//i.test(String(u ?? '')) ? esc(u) : '')
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'case'

/** pass | fail | other — the pill colour of a verdict string. */
export function verdictClass(v) {
  const s = String(v ?? '').trim().toLowerCase()
  if (/^pass/.test(s)) return 'pass'
  if (/^(fail|not found|404)/.test(s)) return 'fail'
  return 'other'
}

/** "Expected: x" → ["Expected", "x"]; a caption with no label → ["", text]. */
export function splitCaption(c) {
  const m = /^([A-Za-z][\w /&-]{0,24}):\s+([\s\S]*)$/.exec(String(c ?? ''))
  return m ? [m[1], m[2]] : ['', String(c ?? '')]
}

/** Throws on a report that cannot be rendered; returns the cases. */
export function validate(spec) {
  if (!spec?.title) throw new Error('report.json needs a "title"')
  if (!Array.isArray(spec.cases) || !spec.cases.length) throw new Error('report.json needs at least one case in "cases"')
  const ids = new Set()
  for (const [i, c] of spec.cases.entries()) {
    if (!c.id || !c.title) throw new Error(`case ${i + 1} needs an "id" and a "title"`)
    if (ids.has(c.id)) throw new Error(`case id "${c.id}" is used twice`)
    ids.add(c.id)
    if (!c.image && !(c.extras ?? []).length) throw new Error(`case ${c.id} needs an "image" (its composite) or "extras"`)
  }
  return spec.cases
}

/** Counts per side: { before: { pass, fail, other }, after: { … } }. */
export function totals(cases) {
  const t = { before: { pass: 0, fail: 0, other: 0 }, after: { pass: 0, fail: 0, other: 0 } }
  for (const c of cases) for (const side of ['before', 'after']) t[side][verdictClass(c.verdict?.[side])]++
  return t
}

const pill = (v) => (v ? `<span class="pill ${verdictClass(v)}">${esc(v)}</span>` : '<span class="pill other">—</span>')
const captionList = (caps) =>
  (caps ?? [])
    .map((c) => {
      const [k, v] = splitCaption(c)
      return `<li>${k ? `<b>${esc(k)}:</b> ` : ''}${esc(v)}</li>`
    })
    .join('')

/**
 * The report page. `src(file, caseId, n)` maps an image path in the JSON to the path written into the page (the CLI
 * copies the file into img/ and returns `img/<name>`); injectable for tests.
 */
export function renderReport(spec, src = (f) => f) {
  const cases = validate(spec)
  const gallery = [] // every image, in page order — the modal steps through this list
  const caseHtml = cases
    .map((c) => {
      const imgs = [...(c.image ? [{ src: c.image, caption: 'Composite: design / before / after' }] : []), ...(c.extras ?? [])]
      const figs = imgs
        .map((im, n) => {
          const idx = gallery.length
          const url = src(im.src, c.id, n)
          gallery.push({ src: url, case: c.id, label: im.caption ?? '' })
          return `<figure class="${n ? 'extra' : 'main'}"><button type="button" class="thumb" data-idx="${idx}" aria-label="Open ${esc(c.id)} image ${n + 1} in the viewer"><img src="${esc(url)}" alt="${esc(`${c.id} ${im.caption ?? c.title}`)}" loading="lazy"></button>${im.caption ? `<figcaption>${esc(im.caption)}</figcaption>` : ''}</figure>`
        })
        .join('')
      return `<article class="case" id="${esc(slug(c.id))}" data-case="${esc(c.id)}">
<div class="case-head"><h3><span class="cid">${esc(c.id)}</span> ${esc(c.title)}</h3><div class="verdicts"><span class="vk">Before</span>${pill(c.verdict?.before)}<span class="vk">After</span>${pill(c.verdict?.after)}</div></div>
<ul class="caps">${captionList(c.captions)}</ul>
<div class="figs">${figs}</div>
<template class="panel">${`<p class="cid">${esc(c.id)}</p><h2 class="mtitle">${esc(c.title)}</h2><div class="verdicts"><span class="vk">Before</span>${pill(c.verdict?.before)}<span class="vk">After</span>${pill(c.verdict?.after)}</div><ul class="caps">${captionList(c.captions)}</ul>`}</template>
</article>`
    })
    .join('\n')

  const t = totals(cases)
  const rows = cases
    .map((c) => `<tr><td><a href="#${esc(slug(c.id))}">${esc(c.id)}</a></td><td>${esc(c.title)}</td><td>${pill(c.verdict?.before)}</td><td>${pill(c.verdict?.after)}</td></tr>`)
    .join('')
  const sum = (s) => `${t[s].pass} pass · ${t[s].fail} fail${t[s].other ? ` · ${t[s].other} other` : ''}`
  const item = (d) =>
    typeof d === 'string'
      ? `<li>${esc(d)}</li>`
      : `<li>${d.id ? `<b>${esc(d.id)}</b> ` : ''}${d.title ? `<b>${esc(d.title)}</b>${d.text ? ' — ' : ''}` : ''}${esc(d.text ?? '')}${d.case ? ` <a href="#${esc(slug(d.case))}">(${esc(d.case)})</a>` : ''}${d.to ? ` <span class="to">→ ${esc(d.to)}</span>` : ''}</li>`
  const list = (title, cls, arr) => (arr?.length ? `<section class="callout ${cls}"><h2>${title}</h2><ol>${arr.map(item).join('')}</ol></section>` : '')
  const ticket = spec.ticket?.id ? (safeUrl(spec.ticket.url) ? `<a href="${safeUrl(spec.ticket.url)}">${esc(spec.ticket.id)}</a>` : esc(spec.ticket.id)) : ''
  const meta = [
    ticket && `<span>Ticket ${ticket}</span>`,
    spec.branch && `<span>Branch <b class="mono">${esc(spec.branch)}</b>${spec.commit ? ` @ <b class="mono">${esc(spec.commit)}</b>` : ''}</span>`,
    !spec.branch && spec.commit && `<span>Commit <b class="mono">${esc(spec.commit)}</b></span>`,
    spec.spec && `<span>Spec <b class="mono">${esc(spec.spec)}</b></span>`,
  ]
    .filter(Boolean)
    .join('')
  const envs = (spec.environments ?? []).map((e) => `<div class="env"><span class="k">${esc(e.name)}</span><span>${esc(e.text)}</span></div>`).join('')
  const fonts =
    spec.fonts === false
      ? ''
      : '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Montserrat:wght@600;700&family=IBM+Plex+Sans:wght@400;600&family=IBM+Plex+Mono&display=swap">'

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(spec.title)}</title>${fonts}<style>${CSS}</style></head><body>
<a class="skip" href="#results">Skip to results</a>
<div class="wrap">
<header><span class="eyebrow">Before / after report${spec.date ? ` · ${esc(spec.date)}` : ''}</span><h1>${esc(spec.title)}</h1>${meta ? `<div class="meta">${meta}</div>` : ''}${envs ? `<div class="envs">${envs}</div>` : ''}</header>
<section id="results"><h2>Results</h2><div class="tablewrap"><table><thead><tr><th>Case</th><th>Check</th><th>Before</th><th>After</th></tr></thead><tbody>${rows}</tbody>
<tfoot><tr><td colspan="2">Totals (${cases.length} cases)</td><td>${sum('before')}</td><td>${sum('after')}</td></tr></tfoot></table></div>
<p class="hint">Click any image to open it: ← → step through all ${gallery.length} images, Esc closes, the lens follows the pointer (wheel or + / − sets the zoom), a click zooms in and the image pans with the pointer.</p></section>
${list('Defects', 'd', spec.defects)}${list('Open questions', 'q', spec.questions)}
<section class="cases"><h2>Cases</h2>${caseHtml}</section>
</div>
<div class="modal" id="viewer" role="dialog" aria-modal="true" aria-labelledby="viewer-title" hidden>
<div class="backdrop" data-close></div>
<div class="sheet">
<div class="bar"><span class="count" id="viewer-count" aria-live="polite">1 / ${gallery.length}</span>
<div class="tools" role="toolbar" aria-label="Zoom">
<button type="button" class="tool" id="viewer-mode" aria-pressed="true" title="Magnifier lens on hover (L)">Lens</button>
<button type="button" class="tool" id="viewer-out" aria-label="Zoom out (−)">−</button><span class="zv" id="viewer-zoom" aria-live="polite">2.5×</span><button type="button" class="tool" id="viewer-in" aria-label="Zoom in (+)">+</button>
<a class="tool" id="viewer-orig" target="_blank" rel="noopener">Original</a>
</div>
<div class="nav"><button type="button" class="tool" id="viewer-prev" aria-label="Previous image (←)">← Prev</button><button type="button" class="tool" id="viewer-next" aria-label="Next image (→)">Next →</button><button type="button" class="tool close" id="viewer-close" aria-label="Close viewer (Esc)" data-close>✕</button></div></div>
<div class="body"><div class="stage" id="viewer-stage"><img id="viewer-img" alt="" draggable="false"><div class="lens" id="viewer-lens" aria-hidden="true"></div></div>
<aside class="side" id="viewer-side"><h2 id="viewer-title" class="sr">Image viewer</h2><p class="imglabel" id="viewer-label"></p><div id="viewer-panel"></div></aside></div>
</div></div>
<script>window.__REPORT_GALLERY__=${JSON.stringify(gallery).replace(/</g, '\\u003c')};${JS}</script>
</body></html>`
}

const CSS = `
:root{--bg:#f5f7fa;--surface:#fff;--ink:#16202e;--muted:#5b6778;--line:#dde3eb;--accent:#0672f8;--accent-soft:#e6f0ff;
--pass:#14823c;--pass-soft:#e5f4ea;--fail:#c81e1e;--fail-soft:#fbeaea;--warn:#a15c00;--warn-soft:#fdf1dc;--scrim:rgba(10,14,20,.72);
--display:"Montserrat",system-ui,-apple-system,"Segoe UI",sans-serif;--body:"IBM Plex Sans",system-ui,-apple-system,"Segoe UI",sans-serif;--mono:"IBM Plex Mono",ui-monospace,Menlo,Consolas,monospace}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){color-scheme:dark;--bg:#0f141b;--surface:#161d27;--ink:#e7ecf3;--muted:#9aa6b6;--line:#2a3442;--accent:#5ea2ff;--accent-soft:#16284a;--pass:#4cc27a;--pass-soft:#123222;--fail:#ff7070;--fail-soft:#3a1717;--warn:#f0b35a;--warn-soft:#3a2a10;--scrim:rgba(0,0,0,.8)}}
:root[data-theme="dark"]{color-scheme:dark;--bg:#0f141b;--surface:#161d27;--ink:#e7ecf3;--muted:#9aa6b6;--line:#2a3442;--accent:#5ea2ff;--accent-soft:#16284a;--pass:#4cc27a;--pass-soft:#123222;--fail:#ff7070;--fail-soft:#3a1717;--warn:#f0b35a;--warn-soft:#3a2a10;--scrim:rgba(0,0,0,.8)}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.6 var(--body);padding:32px 16px 64px}
.wrap{max-width:1180px;margin:0 auto;display:grid;gap:36px}
h1,h2,h3{font-family:var(--display);margin:0;line-height:1.25;text-wrap:balance}h1{font-size:28px}h2{font-size:20px}h3{font-size:17px}
a{color:var(--accent)}:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
.mono{font-family:var(--mono);font-size:.88em;overflow-wrap:anywhere}
.skip{position:absolute;left:-999px}.skip:focus{left:16px;top:8px;background:var(--surface);padding:6px 10px;z-index:5}
.eyebrow{font:600 12px/1 var(--body);letter-spacing:.08em;text-transform:uppercase;color:var(--accent)}
header{display:grid;gap:12px}.meta{display:flex;flex-wrap:wrap;gap:6px 20px;color:var(--muted);font-size:14px}.meta b{color:var(--ink)}
.envs{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px}
.env{background:var(--surface);border:1px solid var(--line);border-radius:8px;padding:12px 14px;display:grid;gap:4px}
.env .k,.vk{font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);font-weight:600}
section{display:grid;gap:14px}
.tablewrap{overflow-x:auto;background:var(--surface);border:1px solid var(--line);border-radius:8px}
table{border-collapse:collapse;width:100%;min-width:560px;font-variant-numeric:tabular-nums}
th,td{text-align:left;padding:10px 14px;border-bottom:1px solid var(--line);vertical-align:top}
th{font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}tfoot td{font-weight:600;border-bottom:0}
.pill{display:inline-block;font:600 12px/1 var(--body);padding:5px 9px;border-radius:999px;white-space:nowrap}
.pill.pass{background:var(--pass-soft);color:var(--pass)}.pill.fail{background:var(--fail-soft);color:var(--fail)}.pill.other{background:var(--warn-soft);color:var(--warn)}
.hint{color:var(--muted);font-size:14px;margin:0}
.callout{background:var(--surface);border:1px solid var(--line);border-left:4px solid var(--fail);border-radius:8px;padding:16px 18px}
.callout.q{border-left-color:var(--accent)}.callout ol{margin:0;padding-left:20px;display:grid;gap:8px}.to{color:var(--muted)}
.cases{gap:28px}.case{background:var(--surface);border:1px solid var(--line);border-radius:10px;padding:18px;display:grid;gap:12px;scroll-margin-top:16px}
.case-head{display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px 16px;align-items:baseline}
.cid{font-family:var(--mono);color:var(--accent);font-weight:600}
.verdicts{display:flex;flex-wrap:wrap;gap:6px 8px;align-items:center}
.caps{margin:0;padding-left:18px;display:grid;gap:4px;font-size:14px}.caps b{font-weight:600}
.figs{display:grid;gap:12px}.figs .extra{max-width:520px}
figure{margin:0;display:grid;gap:6px}figcaption{color:var(--muted);font-size:13px}
.thumb{display:block;padding:0;border:1px solid var(--line);border-radius:6px;background:#fff;cursor:zoom-in;width:100%}
.thumb img{display:block;width:100%;height:auto;border-radius:6px}
.modal[hidden]{display:none}.modal{position:fixed;inset:0;z-index:50;display:grid;place-items:center;padding:12px}
.backdrop{position:absolute;inset:0;background:var(--scrim)}
.sheet{position:relative;width:min(1600px,100%);height:min(96vh,100%);background:var(--surface);border-radius:10px;display:grid;grid-template-rows:auto minmax(0,1fr);overflow:hidden}
.bar{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center;justify-content:space-between;padding:8px 12px;border-bottom:1px solid var(--line)}
.count{font:600 14px/1 var(--mono)}.tools,.nav{display:flex;gap:6px;align-items:center}
.tool{font:600 14px/1 var(--body);color:var(--ink);background:var(--bg);border:1px solid var(--line);border-radius:6px;padding:8px 12px;min-height:36px;cursor:pointer;text-decoration:none;display:inline-flex;align-items:center}
.tool[aria-pressed="true"]{background:var(--accent-soft);border-color:var(--accent);color:var(--accent)}.zv{font:600 13px/1 var(--mono);min-width:3.2em;text-align:center}
.body{display:grid;grid-template-columns:minmax(0,1fr) 340px;min-height:0}
.stage{position:relative;overflow:hidden;display:grid;place-items:center;background:var(--bg);touch-action:none;min-height:0}
.stage img{max-width:100%;max-height:100%;object-fit:contain;transform-origin:50% 50%;user-select:none;cursor:zoom-in}
.stage.zoomed img{cursor:zoom-out}
.lens{position:absolute;width:220px;height:220px;border-radius:50%;border:3px solid var(--accent);box-shadow:0 6px 24px rgba(0,0,0,.35);background-repeat:no-repeat;background-color:#fff;pointer-events:none;display:none}
.side{border-left:1px solid var(--line);padding:16px;overflow:auto;display:grid;gap:10px;align-content:start}
.mtitle{font-size:18px}.imglabel{margin:0;color:var(--muted);font-size:13px}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
@media (max-width:800px){body{padding:20px 16px 48px}h1{font-size:22px}.sheet{height:100%;border-radius:0}.modal{padding:0}
.body{grid-template-columns:1fr;grid-template-rows:minmax(0,62%) minmax(0,1fr)}.side{border-left:0;border-top:1px solid var(--line)}
.nav .tool{padding:8px 10px}.lens{width:150px;height:150px}}
`

// The viewer. Plain DOM, no framework: open(idx) fills the stage and the side panel from the case's <template>;
// lens mode follows a fine pointer; a click (or tap) toggles a zoomed view that pans with the pointer; two-finger
// pinch scales it; Tab is trapped inside the dialog and focus returns to the image that opened it.
const JS = `(()=>{
const G=window.__REPORT_GALLERY__,$=(id)=>document.getElementById(id);
const M=$('viewer'),img=$('viewer-img'),stage=$('viewer-stage'),lens=$('viewer-lens'),panel=$('viewer-panel');
let i=0,opener=null,factor=2.5,lensOn=matchMedia('(pointer:fine)').matches,zoomed=false,scale=1,ptrs=new Map(),pinch=null;
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
function showFactor(){$('viewer-zoom').textContent=(+factor.toFixed(2))+'×';if(zoomed){scale=factor;apply()}}
function apply(){img.style.transform=zoomed?'scale('+scale+')':'';stage.classList.toggle('zoomed',zoomed)}
function setOrigin(e){const s=stage.getBoundingClientRect(),w=img.offsetWidth,h=img.offsetHeight;if(!w||!h)return;
  // offset* is the layout box, which a transform does not move, so the origin stays stable while zoomed
  const l=s.left+img.offsetLeft,t=s.top+img.offsetTop;
  img.style.transformOrigin=clamp((e.clientX-l)/w*100,0,100)+'% '+clamp((e.clientY-t)/h*100,0,100)+'%'}
function unzoom(){zoomed=false;scale=1;img.style.transformOrigin='50% 50%';apply()}
function open(idx){i=(idx+G.length)%G.length;const g=G[i];unzoom();hideLens();
  img.src=g.src;img.alt=g.case+' — '+(g.label||'evidence image');$('viewer-orig').href=g.src;
  $('viewer-count').textContent=(i+1)+' / '+G.length;$('viewer-label').textContent=g.label||'';
  const t=document.querySelector('[data-case="'+CSS.escape(g.case)+'"] template.panel');panel.innerHTML=t?t.innerHTML:'';
  $('viewer-title').textContent=g.case+' image '+(i+1)+' of '+G.length;
  if(M.hidden){M.hidden=false;document.body.style.overflow='hidden';$('viewer-close').focus()}}
function close(){M.hidden=true;document.body.style.overflow='';unzoom();hideLens();if(opener)opener.focus()}
function hideLens(){lens.style.display='none'}
function moveLens(e){if(!lensOn||zoomed||e.pointerType==='touch'){hideLens();return}
  const r=img.getBoundingClientRect(),s=stage.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;
  if(x<0||y<0||x>r.width||y>r.height){hideLens();return}
  const lw=lens.offsetWidth||220,lh=lens.offsetHeight||220;
  lens.style.display='block';lens.style.left=(e.clientX-s.left-lw/2)+'px';lens.style.top=(e.clientY-s.top-lh/2)+'px';
  lens.style.backgroundImage='url("'+img.currentSrc.replace(/"/g,'%22')+'")';
  lens.style.backgroundSize=(r.width*factor)+'px '+(r.height*factor)+'px';
  lens.style.backgroundPosition=(-(x*factor-lw/2))+'px '+(-(y*factor-lh/2))+'px'}
document.querySelectorAll('.thumb').forEach((b)=>b.addEventListener('click',()=>{opener=b;open(+b.dataset.idx)}));
M.querySelectorAll('[data-close]').forEach((el)=>el.addEventListener('click',close));
$('viewer-prev').onclick=()=>open(i-1);$('viewer-next').onclick=()=>open(i+1);
$('viewer-in').onclick=()=>{factor=clamp(factor+0.5,1.5,8);showFactor()};$('viewer-out').onclick=()=>{factor=clamp(factor-0.5,1.5,8);showFactor()};
$('viewer-mode').onclick=(e)=>{lensOn=!lensOn;e.currentTarget.setAttribute('aria-pressed',String(lensOn));hideLens()};
$('viewer-mode').setAttribute('aria-pressed',String(lensOn));
img.addEventListener('click',(e)=>{if(pinch)return;zoomed=!zoomed;scale=zoomed?factor:1;if(zoomed)setOrigin(e);else img.style.transformOrigin='50% 50%';hideLens();apply()});
stage.addEventListener('pointerdown',(e)=>{ptrs.set(e.pointerId,e);if(ptrs.size===2){const [a,b]=[...ptrs.values()];pinch={d:Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY),s:zoomed?scale:1}}});
stage.addEventListener('pointermove',(e)=>{if(ptrs.has(e.pointerId))ptrs.set(e.pointerId,e);
  if(pinch&&ptrs.size===2){const [a,b]=[...ptrs.values()],d=Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);
    scale=clamp(pinch.s*d/pinch.d,1,8);zoomed=scale>1.05;setOrigin({clientX:(a.clientX+b.clientX)/2,clientY:(a.clientY+b.clientY)/2});apply();return}
  if(zoomed)setOrigin(e);else moveLens(e)});
const up=(e)=>{ptrs.delete(e.pointerId);if(ptrs.size<2)setTimeout(()=>{pinch=null},0)};
stage.addEventListener('pointerup',up);stage.addEventListener('pointercancel',up);stage.addEventListener('pointerleave',(e)=>{hideLens();up(e)});
stage.addEventListener('wheel',(e)=>{if(!lensOn&&!zoomed)return;e.preventDefault();factor=clamp(factor+(e.deltaY<0?0.25:-0.25),1.5,8);showFactor();moveLens(e)},{passive:false});
document.addEventListener('keydown',(e)=>{if(M.hidden)return;
  if(e.key==='Escape'){e.preventDefault();close()}
  else if(e.key==='ArrowRight'){e.preventDefault();open(i+1)}else if(e.key==='ArrowLeft'){e.preventDefault();open(i-1)}
  else if(e.key==='+'||e.key==='='){$('viewer-in').click()}else if(e.key==='-'||e.key==='_'){$('viewer-out').click()}
  else if(e.key==='l'||e.key==='L'){$('viewer-mode').click()}
  else if(e.key==='Tab'){const f=[...M.querySelectorAll('button,a[href],[tabindex]:not([tabindex="-1"])')].filter((x)=>x.offsetParent!==null);
    if(!f.length)return;const first=f[0],last=f[f.length-1];
    if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}
    else if(!M.contains(document.activeElement)){e.preventDefault();first.focus()}}});
showFactor();
})();`

/** Writes <outDir>/report.html and copies every image into <outDir>/img/. Returns the HTML path. */
export function buildReport(spec, baseDir, outDir) {
  validate(spec)
  const imgDir = path.join(outDir, 'img')
  fs.mkdirSync(imgDir, { recursive: true })
  const used = new Map()
  const src = (file, caseId, n) => {
    const abs = path.resolve(baseDir, file)
    if (!fs.existsSync(abs)) throw new Error(`${caseId}: image not found: ${file}`)
    if (used.has(abs)) return used.get(abs)
    const name = `${slug(caseId)}-${n + 1}-${slug(path.basename(abs, path.extname(abs)))}${path.extname(abs).toLowerCase()}`
    fs.copyFileSync(abs, path.join(imgDir, name))
    used.set(abs, `img/${name}`)
    return `img/${name}`
  }
  const html = renderReport(spec, src)
  const out = path.join(outDir, 'report.html')
  fs.writeFileSync(out, html)
  return out
}

function main(argv) {
  const file = argv.find((a, i) => !a.startsWith('--') && argv[i - 1] !== '--out')
  if (!file) {
    console.error('usage: node report.mjs <report.json> [--out <dir>]')
    return 1
  }
  const abs = path.resolve(file)
  const outDir = path.resolve(argv.includes('--out') ? argv[argv.indexOf('--out') + 1] : path.join(path.dirname(abs), 'report'))
  console.log(buildReport(JSON.parse(fs.readFileSync(abs, 'utf8')), path.dirname(abs), outDir))
  return 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    process.exit(main(process.argv.slice(2)))
  } catch (err) {
    console.error(String(err?.message ?? err))
    process.exit(1)
  }
}

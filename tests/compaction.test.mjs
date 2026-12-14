/**
 * Real-browser guard for the context-compaction indicator.
 *
 * The host paints the collapsed bar as a transparent full-width button; the
 * skin now turns it into an acrylic rounded bar. Assert computed background,
 * backdrop-filter and radius, and assert the expanded summary still keeps the
 * host's sticky header (no skin material).
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { execFileSync } from 'node:child_process'

const ROOT = path.resolve(import.meta.dirname, '..')
const SKIN = fs.readFileSync(path.join(ROOT, 'src/winui3.css'), 'utf8')
const BROWSERS = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
]
const browser = BROWSERS.find((p) => fs.existsSync(p))

function fixture() {
  return `<!doctype html><html><head><meta charset="utf-8">
<style>
  html,body{margin:0;background:#202020;color:#fff}
  .zz_compactionRow{padding:2px 0}
  .zz_compactionButton{width:100%;height:24px;border-radius:4px;color:rgba(255,255,255,.54);font:inherit;text-align:left;background:0 0;border:none;align-items:center;padding:0;display:flex}
  .zz_compactionRow:has(.zz_compactionBody) .zz_compactionButton{background:#202020;border-radius:0;position:sticky;top:0}
</style>
<style>${SKIN}</style>
<style>
  body[data-ds-dark-theme]{background:#202020}
  .zz_compactionLeading{width:16px;height:16px;display:inline-grid;margin-right:6px}
  .zz_compactionTitle{font-size:13px}
</style>
</head><body data-ds-dark-theme>
<div class="zz_compactionRow" id="compact">
  <button class="zz_compactionButton" type="button">
    <span class="zz_compactionLeading"></span><span class="zz_compactionTitle">上下文已压缩</span>
  </button>
</div>
<div class="zz_compactionRow" id="expanded">
  <button class="zz_compactionButton" type="button" aria-expanded="true">
    <span class="zz_compactionLeading"></span><span class="zz_compactionTitle">上下文已压缩</span>
  </button>
  <div class="zz_compactionBody">摘要</div>
</div>
<pre id="probe"></pre>
<script>
  const read = (id) => {
    const el = document.querySelector('#' + id + ' .zz_compactionButton')
    const s = getComputedStyle(el)
    return {
      background: s.backgroundColor,
      backdrop: s.backdropFilter || s.webkitBackdropFilter,
      radius: s.borderRadius,
      color: s.color,
    }
  }
  document.getElementById('probe').textContent = 'PROBE:' + JSON.stringify({
    compact: read('compact'),
    expanded: read('expanded'),
  })
</script></body></html>`
}

test('compaction indicator is acrylic and rounded, expanded header is untouched', { skip: !browser ? 'no Chromium browser available' : false }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'compaction-'))
  try {
    const html = path.join(dir, 'f.html')
    fs.writeFileSync(html, fixture(), 'utf8')
    const out = execFileSync(
      browser,
      ['--headless=new', '--disable-gpu', '--virtual-time-budget=3000', '--dump-dom',
        `file:///${html.replace(/\\/g, '/')}`],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 60_000 },
    )
    const match = /PROBE:(\{.*?\})</.exec(out)
    assert.ok(match, 'browser produced a probe payload')
    const rows = JSON.parse(match[1])

    const alphaMatch = /rgba?\([^)]*?,\s*([0-9.]+)\s*\)/.exec(rows.compact.background)
      ?? /\/\s*([0-9.]+)\s*\)/.exec(rows.compact.background)
    assert.ok(alphaMatch !== null && Number(alphaMatch[1]) > 0.02,
      `collapsed bar has a real frosted fill (${rows.compact.background})`)
    assert.notEqual(rows.compact.backdrop, 'none', 'collapsed bar has a backdrop blur')
    assert.equal(rows.compact.radius, '8px', 'collapsed bar uses the rounded shape')
    assert.equal(rows.expanded.backdrop, 'none', 'expanded summary keeps the host sticky header')
    assert.equal(rows.expanded.radius, '0px', 'expanded summary keeps the host radius')
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

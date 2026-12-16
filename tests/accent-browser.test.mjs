/**
 * Real-browser accent cascade regression.
 *
 * The 2026-11-30 defect passed every unit test while the actual window stayed
 * stock blue: the Host route had never registered, so the Client never received
 * the Windows ladder. This fixture exercises the other half of the same path —
 * the shipped stylesheet plus the shipped accentCss output — and reads
 * getComputedStyle for the two user-visible surfaces:
 *   - the sidebar new-session button
 *   - the selection indicator
 *
 * It first records the stylesheet fallback, then injects the live Windows
 * ladder and requires both computed colours to change without a reload.
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { execFileSync } from 'node:child_process'
import { accentCss } from '../src/accent.js'

const ROOT = path.resolve(import.meta.dirname, '..')
const SKIN = fs.readFileSync(path.join(ROOT, 'src/winui3.css'), 'utf8')
const BROWSERS = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
]
const browser = BROWSERS.find((p) => fs.existsSync(p))

const LIVE = {
  light3: '#cae6ef', light2: '#a8c5da', light1: '#6d8cb4', accent: '#5676a6',
  dark1: '#435c8b', dark2: '#2b3c6a', dark3: '#0f1743',
}

function fixture() {
  return `<!doctype html><html><head><meta charset="utf-8">
<style>${SKIN}</style>
<style>
  /* This fixture measures the CASCADE, so colour transitions must not hand
     back their start value on a synchronous read after the ladder is injected. */
  *{transition:none!important}
  html{background:#202020}
  body{margin:0;padding:24px;background:#202020;color:#fff}
  [data-slot='sidebar']{width:280px}
  [data-slot='sidebar'] button[class*='_newSession']{width:220px;height:40px}
  [data-slot='sidebar.workspaces'] [role='treeitem']{height:32px;border-radius:8px;padding-left:8px}
  .zz_linkButton{color:var(--dsw-alias-label-primary);background:0 0;border:0.5px solid #555;border-radius:6px;padding:6px 12px;text-decoration:none}
  .zz_primary{color:var(--dsw-alias-label-primary-foreground);background:var(--dsw-alias-button-primary-fill);border-color:transparent;font-weight:500}
  .winui3-indicator{position:fixed;left:0;top:120px;width:3px;height:16px}
</style></head>
<body data-ds-dark-theme>
<div data-slot="sidebar"><div><button class="zz_newSession">新会话</button></div></div>
<div data-slot="sidebar.workspaces"><div role="treeitem" class="zz_sessionRow" aria-selected="true">选中会话</div></div>
<div role="dialog" aria-modal="true" style="padding:8px"><a class="zz_linkButton zz_primary" id="recharge" href="#">充值</a></div>
<button type="button" role="switch" class="winui3-toggle" aria-checked="true" aria-label="Mica" id="sw"><span class="winui3-toggle-knob"></span></button>
<div class="winui3-indicator"></div>
<div class="zz_toast" role="alert" id="toast">已复制</div>
<pre id="probe"></pre>
<script>
  const read = () => ({
    button: getComputedStyle(document.querySelector('[class*="_newSession"]')).backgroundColor,
    buttonText: getComputedStyle(document.querySelector('[class*="_newSession"]')).color,
    recharge: getComputedStyle(document.getElementById('recharge')).backgroundColor,
    rechargeText: getComputedStyle(document.getElementById('recharge')).color,
    indicator: getComputedStyle(document.querySelector('.winui3-indicator')).backgroundColor,
    token: getComputedStyle(document.body).getPropertyValue('--winui-accent-fill').trim(),
    selectedBg: getComputedStyle(document.querySelector('[aria-selected="true"]')).backgroundColor,
    selectedFill: getComputedStyle(document.body).getPropertyValue('--winui-nav-selected-fill').trim(),
    hoverFill: getComputedStyle(document.body).getPropertyValue('--dsw-alias-interactive-bg-hover').trim(),
    switchTrack: getComputedStyle(document.getElementById('sw')).backgroundColor,
    switchFill: getComputedStyle(document.getElementById('sw')).getPropertyValue('--winui-accent-fill').trim(),
    switchSize: (() => { const r = document.getElementById('sw').getBoundingClientRect(); return [r.width, r.height] })(),
    switchThumb: (() => { const s = getComputedStyle(document.querySelector('#sw .winui3-toggle-knob')); return [s.width, s.height, s.transform, s.backgroundColor, s.borderRadius] })(),
    switchBrand: getComputedStyle(document.getElementById('sw')).getPropertyValue('--dsw-alias-brand-primary').trim(),
    toastBg: getComputedStyle(document.getElementById('toast')).backgroundColor,
    toastBlur: getComputedStyle(document.getElementById('toast')).backdropFilter,
  })
  const before = read()
  const style = document.createElement('style')
  style.textContent = ${JSON.stringify(accentCss(LIVE))}
  document.head.append(style)
  const after = read()
  document.getElementById('probe').textContent = 'PROBE:' + JSON.stringify({ before, after })
</script></body></html>`
}

test('Windows ladder recolours the button and indicator live in a real browser', { skip: !browser ? 'no Chromium browser available' : false }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'accentfix-'))
  try {
    const html = path.join(dir, 'f.html')
    fs.writeFileSync(html, fixture(), 'utf8')
    const out = execFileSync(
      browser,
      ['--headless=new', '--disable-gpu', '--virtual-time-budget=3000', '--dump-dom',
        `file:///${html.replace(/\\/g, '/')}`],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 60_000 },
    )
    const m = /PROBE:(\{.*?\})</.exec(out)
    assert.ok(m, 'browser produced a probe payload')
    const rows = JSON.parse(m[1])
    assert.equal(rows.before.button, 'rgb(76, 194, 255)', 'dark fallback is the stock Light2 rung')
    assert.equal(rows.before.buttonText, 'rgb(255, 255, 255)', 'dark accent label is TextOnAccent white')
    assert.equal(rows.before.recharge, 'rgb(76, 194, 255)', 'host primary link reads the accent fill')
    assert.equal(rows.before.rechargeText, 'rgb(255, 255, 255)', 'host primary link uses TextOnAccent white')
    assert.equal(rows.before.indicator, 'rgb(76, 194, 255)', 'indicator shares the fallback')
    assert.equal(rows.after.token, '#a8c5da', 'the injected dark token is the Windows Light2 rung')
    assert.equal(rows.after.button, 'rgb(168, 197, 218)', 'button recolours without reload')
    assert.equal(rows.after.buttonText, 'rgb(255, 255, 255)', 'the label stays TextOnAccent white after the live recolour')
    assert.equal(rows.after.recharge, 'rgb(168, 197, 218)', 'host primary link recolours without reload')
    assert.equal(rows.after.rechargeText, 'rgb(255, 255, 255)', 'host primary link stays readable after recolour')
    assert.equal(rows.after.indicator, 'rgb(168, 197, 218)', 'indicator recolours without reload')
    const alphaOf = (color) => {
      // Chromium reports color-mix() output as color(srgb r g b / a).
      const slash = /\/\s*([0-9.]+)\s*\)/.exec(color)
      if (slash !== null) return Number(slash[1])
      const match = /rgba?\([^)]*?([0-9.]+)\s*\)/.exec(color)
      return match === null ? null : Number(match[1])
    }
    const selectedAlpha = alphaOf(rows.after.selectedBg)
    const hoverAlpha = alphaOf(rows.after.hoverFill)
    assert.ok(selectedAlpha !== null && selectedAlpha > 0, `selected row has a visible fill (${rows.after.selectedBg})`)
    assert.ok(hoverAlpha !== null, `hover step is parseable (${rows.after.hoverFill})`)
    assert.ok(selectedAlpha > hoverAlpha,
      `selected fill (${selectedAlpha}) must be stronger than hover (${hoverAlpha}) so the bar's row is unambiguous`)
    // The Mica settings rows are switches, not checkboxes: WinUI geometry and
    // an accent track when on, with the 12px thumb at the on-position.
    assert.deepEqual(rows.after.switchSize, [40, 20], `switch track is 40x20, got ${rows.after.switchSize}`)
    assert.equal(rows.after.switchTrack, rows.after.button, `an on switch paints the accent track (${rows.after.switchTrack} vs ${rows.after.button})`)
    assert.equal(rows.after.switchThumb[0], '12px')
    assert.equal(rows.after.switchThumb[1], '12px')
    assert.notEqual(rows.after.switchThumb[2], 'none', 'the on thumb is translated')
    // Newer DSH popups (toast/notice) must keep a frosted surface, and one with
    // a dark base because their labels are white in both palettes.
    assert.match(rows.after.toastBlur, /blur\(/, `the toast keeps its frost, got ${rows.after.toastBlur}`)
    assert.ok(!/^rgb\(/.test(rows.after.toastBg) && alphaOf(rows.after.toastBg) > 0.1 && alphaOf(rows.after.toastBg) < 1,
      `the toast tint is translucent, got ${rows.after.toastBg}`)
    // The 2026-12-12 defect: the knob was a square because the radius lived in
    // the host's own thumb class, which the skin's markup never had.
    assert.match(rows.after.switchThumb[4], /^(999px|50%)$/, `the knob is round, got ${rows.after.switchThumb[4]}`)
    // The host's own switch rule reads the brand token; it must resolve to the
    // same live accent, so the track is accent whichever rule wins.
    assert.equal(rows.after.switchBrand, rows.after.token, `switch brand token follows the accent (${rows.after.switchBrand} vs ${rows.after.token})`)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

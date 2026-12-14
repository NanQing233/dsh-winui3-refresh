/**
 * Guards for the optional real-Mica base (extra feature).
 *
 * The contract: default OFF, attribute absent, plugin renders identically with
 * or without the shell patch. These tests pin read/write/apply behaviour and the
 * CSS scoping that guarantees independence.
 *
 * Run: node --test tests/
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { buildBody, installGlobals } from './mini-dom.mjs'

const mica = await import('../src/mica.js')
const here = dirname(fileURLToPath(import.meta.url))
const css = await readFile(join(here, '..', 'src', 'winui3.css'), 'utf8')

const BROWSERS = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
]
const browser = BROWSERS.find(p => existsSync(p))

/**
 * Render in a real browser and read the computed paints. The fixture mirrors
 * what src/mica.js injects (content/position + the tint variable) so the
 * assertion exercises the real cascade, not a string match.
 * @param dark - whether the dark palette applies.
 * @param dwm - whether the DWM attribute is present.
 * @returns `{ micaLayer, sidebarTint, sidebarBlur }` computed values.
 */
function probeDwm(dark, dwm) {
  const dir = mkdtempSync(join(tmpdir(), 'micaveil-'))
  try {
    const html = join(dir, 'f.html')
    writeFileSync(html, `<!doctype html><html data-winui3-mica${dwm ? ' data-winui3-dwm-mica' : ''}><head><meta charset="utf-8">
<style>${css}</style>
<style>
  html::before { content: ''; position: fixed; inset: 0; z-index: -1;
                 background: var(--winui-mica-tint-light, transparent); }
  html:has(body[data-ds-dark-theme])::before { background: var(--winui-mica-tint-dark, transparent); }
  /* The conversation root paints a solid base (ConversationRoot.module.css .root). */
  .q_root_abc { background: rgb(18, 52, 86); }
  .w_root_def { background: rgb(86, 52, 18); }
</style></head>
<body${dark ? ' data-ds-dark-theme' : ''}>
<div class="hba4ya_sidebarCol" data-slot="sidebar"><div class="row">session</div></div>
<div data-slot="main"><div class="frameX"><div class="q_root_abc"><div class="headerWrap"><div data-slot="conversation.header">header</div></div><div class="inner">body</div></div></div></div>
<div class="w_root_def"><div class="inner" data-conversation-scroll><div>messages</div></div></div>
<pre id="probe"></pre>
<script>
  // The opacity sliders publish INLINE custom properties on <body>; a saved
  // value must not keep the DWM fallback translucent.
  document.body.style.setProperty('--winui-alpha-sidebar', '56%')
  const sidebar = getComputedStyle(document.querySelector('.hba4ya_sidebarCol'), '::before')
  document.getElementById('probe').textContent = 'PROBE:' + JSON.stringify({
    micaLayer: getComputedStyle(document.documentElement, '::before').backgroundColor,
    sidebarTint: sidebar.backgroundColor,
    sidebarBlur: sidebar.backdropFilter,
    alphaSidebar: getComputedStyle(document.body).getPropertyValue('--winui-alpha-sidebar').trim(),
    conversationRoot: getComputedStyle(document.querySelector('.q_root_abc')).backgroundColor,
    scrollShell: getComputedStyle(document.querySelector('.w_root_def')).backgroundColor,
  })
</script></body></html>`, 'utf8')
    const out = execFileSync(
      browser,
      ['--headless=new', '--disable-gpu', '--virtual-time-budget=3000', '--dump-dom',
        `file:///${html.replace(/\\/g, '/')}`],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 60_000 },
    )
    const m = /PROBE:(\{.*?\})</.exec(out)
    assert.ok(m, 'browser produced the DWM probe')
    return JSON.parse(m[1])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/** Alpha of a computed colour (`rgba(…)`, `color(srgb … / a)` or `rgb(…)`). */
function alphaOf(value) {
  if (/^rgb\(/.test(value)) return 1
  const slash = /\/\s*([\d.]+)\s*\)/.exec(value)
  if (slash) return Number(slash[1])
  const rgba = /rgba\([^)]*,\s*([\d.]+)\s*\)/.exec(value)
  return rgba ? Number(rgba[1]) : 0
}

function withStorage(initial) {
  const store = new Map(Object.entries(initial ?? {}))
  const prev = globalThis.localStorage
  globalThis.localStorage = {
    getItem: k => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
  }
  return () => { globalThis.localStorage = prev }
}

test('real Mica defaults to off and round-trips the opt-in', () => {
  const restore = withStorage({})
  try {
    assert.equal(mica.readMica(), false, 'absent storage means off')
    mica.writeMica(true)
    assert.equal(mica.readMica(), true)
    mica.writeMica(false)
    assert.equal(mica.readMica(), false)
  } finally { restore() }
})

test('a corrupt or foreign storage value is treated as off', () => {
  const restore = withStorage({ [mica.MICA_KEY]: 'yes' })
  try {
    assert.equal(mica.readMica(), false, 'only an explicit "1" opts in')
  } finally { restore() }
})

test('applyMica sets the attribute only when on, and clears it when off', () => {
  const doc = buildBody([])
  const restore = installGlobals(doc)
  try {
    mica.applyMica(false)
    assert.equal(doc.documentElement.getAttribute('data-winui3-mica'), null, 'default absent')
    mica.applyMica(true)
    assert.equal(doc.documentElement.getAttribute('data-winui3-mica'), '')
    mica.applyMica(false)
    assert.equal(doc.documentElement.getAttribute('data-winui3-mica'), null, 'off removes it')
  } finally { restore() }
})

test('real Mica clears the column chain but keeps Fluent control Acrylic', () => {
  const start = css.indexOf('html[data-winui3-mica] [class*=\'_frame\']')
  assert.ok(start >= 0, 'real-Mica frame override exists')
  const block = css.slice(start, css.indexOf('/* Mica belongs to the window backdrop', start))
  for (const selector of ["_centerCol", "_bottomRow", "_conversationRoot", '_scrollBody', '_viewArea', '_composerSeat']) {
    assert.ok(block.includes(selector), `real-Mica clears ${selector}`)
  }
  assert.ok(block.includes('background-image: none !important'), 'all column backgrounds and gradients are removed')

  const header = /html\[data-winui3-mica\] \[data-slot='conversation\.header'\] > \* \{([^}]*)\}/.exec(css)
  assert.ok(header, 'real-Mica header override exists')
  assert.ok(header[1].includes('color-mix(in srgb, var(--winui-acrylic-base) var(--winui-alpha-menu), transparent)'), 'header keeps Fluent tint')
  assert.ok(header[1].includes('backdrop-filter: var(--winui-blur-menu)'), 'header retains blur')

  const card = /html\[data-winui3-mica\] \[class\*='_card'\]:has\(textarea\)::before,[\s\S]*?\{([^}]*)\}/.exec(css)
  assert.ok(card, 'real-Mica composer frost override exists')
  assert.ok(card[1].includes('color-mix(in srgb, var(--winui-acrylic-base) var(--winui-alpha-dialog), transparent)'), 'composer keeps Fluent tint')
  assert.ok(card[1].includes('backdrop-filter: var(--winui-blur-dialog)'), 'composer retains blur')
})

test('renderer Mica root is the spec neutral canvas, mode aware', () => {
  const root = /html\[data-winui3-mica\] \{([^}]*)\}/.exec(css)
  assert.ok(root, 'renderer-Mica root rule exists')
  assert.match(root[1], /background:\s*#f3f3f3\s*!important/, 'light root is SolidBackgroundFillColorBase')
  const dark = /html\[data-winui3-mica\]:has\(body\[data-ds-dark-theme\]\) \{([^}]*)\}/.exec(css)
  assert.ok(dark, 'dark root rule exists')
  assert.match(dark[1], /background:\s*#202020\s*!important/, 'dark root is SolidBackgroundFillColorBase')
  const body = /html\[data-winui3-mica\] body \{([^}]*)\}/.exec(css)
  assert.ok(body, 'renderer-Mica body rule exists')
  assert.match(body[1], /background:\s*transparent\s*!important/, 'body cannot cover the Mica wash')
  assert.match(css, /html\[data-winui3-mica\] body \{\s*--winui-mica-surface:\s*transparent;/, 'column surface token remains clear')
})

test('the wallpaper wash dies on every OS-equivalent degradation path', () => {
  assert.match(css, /html\[data-winui3-opaque\]\[data-winui3-mica\]::before[^{]*\{\s*content:\s*none\s*!important/, 'transparency-off kills the wash')
  assert.match(css, /@media \(prefers-reduced-transparency: reduce\) \{\s*html\[data-winui3-mica\]::before \{ content: none !important; \}/, 'reduced transparency kills the wash')
  assert.match(css, /@media \(forced-colors: active\) \{\s*html\[data-winui3-mica\]::before \{ content: none !important; \}/, 'forced colours kill the wash')
})

test('mixTint calibration lands inside Windows Settings measured dark range', () => {
  // Settings dark Mica base patches measured 2026-11-27: (27.6,33.1,43.6) and
  // (26.9,32.7,42.9). The stock ladder's dark2 rung (#003e92) at 11% over
  // #202020 must land within ~2.5 units of them; light accent 4% stays a whisper.
  assert.equal(mica.mixTint('#202020', '#003e92', 0.11), '#1c232d', 'dark2 tint matches Settings dark pixels')
  assert.equal(mica.mixTint('#f3f3f3', '#0078d4', 0.04), '#e9eef2', 'light tint stays near default white')
  assert.equal(mica.mixTint('#000000', '#ffffff', 0.5), '#808080', 'mid blend rounds half-up')
})

test('Mica base is a uniform ladder tint when focused, neutral when not', () => {
  const doc = buildBody([])
  const restore = installGlobals(doc)
  try {
    const ladder = { accent: '#4664aa', dark2: '#102030' }
    mica.applyMica(true)
    mica.applyMicaBase(null, true)
    // null ladder falls back to the stock Windows 11 blue, so the material
    // survives a Host route race after a DSH restart.
    const fallback = doc.head.querySelector(`[data-plugin-css="${mica.MICA_WALLPAPER_STYLE_ID}"]`)
    assert.ok(fallback, 'null ladder still inserts the stock-blue fallback tint')
    assert.match(fallback.textContent, /var\(--winui-mica-tint-light, transparent\)/, 'fallback light uses the CSS variable')
    assert.match(fallback.textContent, /transition: background 0\.35s/, 'focus fade is a CSS transition, not a style swap')
    assert.equal(doc.documentElement.style.getPropertyValue('--winui-mica-tint-light'), '#e9eef2', 'fallback light tint = stock blue 4%')
    assert.equal(doc.documentElement.style.getPropertyValue('--winui-mica-tint-dark'), '#1c232d', 'fallback dark tint = stock dark2 11%')
    mica.applyMicaBase(ladder, false)
    assert.equal(doc.documentElement.style.getPropertyValue('--winui-mica-tint-light'), 'transparent', 'inactive: light tint fades to clear')
    assert.equal(doc.documentElement.style.getPropertyValue('--winui-mica-tint-dark'), 'transparent', 'inactive: dark tint fades to clear')
    mica.applyMicaBase(ladder, true)
    assert.equal(doc.documentElement.style.getPropertyValue('--winui-mica-tint-light'), '#ecedf0', 'light tint = accent 4%')
    assert.equal(doc.documentElement.style.getPropertyValue('--winui-mica-tint-dark'), '#1e2022', 'dark tint = dark2 11%')
    assert.doesNotMatch(doc.head.querySelector(`[data-plugin-css="${mica.MICA_WALLPAPER_STYLE_ID}"]`).textContent, /url\(/, 'no wallpaper image is painted')
    mica.applyMicaBase({ accent: '#4664aa' }, true)
    assert.equal(doc.documentElement.style.getPropertyValue('--winui-mica-tint-dark'), '#1c232d', 'missing dark2 falls back to stock')
    mica.applyMicaBase(ladder, true)
    mica.applyMica(false)
    assert.equal(doc.head.querySelector(`[data-plugin-css="${mica.MICA_WALLPAPER_STYLE_ID}"]`), null, 'dispose removes the style')
    assert.equal(doc.documentElement.style.getPropertyValue('--winui-mica-tint-light'), '', 'dispose removes the light variable')
    assert.equal(doc.documentElement.style.getPropertyValue('--winui-mica-tint-dark'), '', 'dispose removes the dark variable')
  } finally { restore() }
})

test('the DWM opt-in reveals the backdrop: both attributes, no tint', () => {
  // 2026-12-12: the single Mica toggle only painted the system-colour tint, so
  // even with the shell patched the user saw "系统色 mica, 不是壁纸 mica" — the
  // opaque root and tint hid the DWM wallpaper. The DWM opt-in must make the
  // page transparent and suppress the tint.
  const restoreStorage = withStorage({})
  const doc = buildBody([])
  const restore = installGlobals(doc)
  try {
    assert.equal(mica.readDwmMica(), false, 'absent storage means off')

    mica.applyDwmMica(true)
    assert.equal(doc.documentElement.getAttribute('data-winui3-dwm-mica'), '')
    assert.equal(doc.documentElement.getAttribute('data-winui3-mica'), '', 'implies the transparency attribute')

    mica.applyMicaBase({ accent: '#4664aa', dark2: '#102030' }, true)
    assert.equal(doc.documentElement.style.getPropertyValue('--winui-mica-tint-dark'), 'transparent',
      'no tint is painted over the wallpaper')
    assert.equal(doc.documentElement.style.getPropertyValue('--winui-mica-tint-light'), 'transparent')

    mica.writeMica(true)
    mica.applyDwmMica(false)
    assert.equal(doc.documentElement.getAttribute('data-winui3-dwm-mica'), null)
    assert.equal(doc.documentElement.getAttribute('data-winui3-mica'), '',
      'the other toggle still owns the transparency attribute')

    mica.writeMica(false)
    mica.applyDwmMica(true)
    mica.applyDwmMica(false)
    assert.equal(doc.documentElement.getAttribute('data-winui3-mica'), null,
      'with both off nothing remains')
  } finally {
    restore()
    restoreStorage()
  }
})

test('the DWM rule clears the neutral canvas it would otherwise sit on', () => {
  const canvas = css.indexOf('html[data-winui3-mica] {')
  const dwm = css.indexOf('html[data-winui3-dwm-mica],')
  assert.ok(canvas >= 0 && dwm > canvas, 'the DWM rule comes after the neutral canvas')
  const block = css.slice(dwm, css.indexOf('}', dwm))
  assert.match(block, /background:\s*transparent\s*!important/, 'the root paints nothing over the wallpaper')
})

test('DWM Mica falls back to the native opaque surfaces in a real browser', { skip: !browser ? 'no Chromium browser available' : false }, () => {
  // 2026-12-12: with a fully transparent page, backdrop-filter had nothing to
  // sample and every frosted surface collapsed into a faint wash. Under DWM
  // Mica the UI must therefore fall back to opaque surfaces (no blur), while
  // the ordinary Acrylic path stays translucent and blurred.
  const dwm = probeDwm(true, true)
  assert.equal(alphaOf(dwm.sidebarTint), 1, `DWM sidebar surface is opaque, got ${dwm.sidebarTint}`)
  assert.equal(dwm.sidebarBlur, 'none', `DWM surfaces drop the blur, got ${dwm.sidebarBlur}`)
  assert.equal(dwm.alphaSidebar, '100%', `DWM forces the Acrylic alpha opaque, got ${dwm.alphaSidebar}`)

  const normal = probeDwm(true, false)
  assert.ok(alphaOf(normal.sidebarTint) > 0 && alphaOf(normal.sidebarTint) < 1,
    `ordinary Acrylic stays translucent, got ${normal.sidebarTint}`)
  assert.match(normal.sidebarBlur, /blur\(/, 'ordinary Acrylic keeps its blur')

  const light = probeDwm(false, true)
  assert.equal(alphaOf(light.sidebarTint), 1, `light DWM surface is opaque too, got ${light.sidebarTint}`)

  // The conversation root paints a solid base; with Mica on it must be cleared
  // or the wallpaper shows only until the skeleton unmounts (2026-12-13).
  assert.equal(alphaOf(dwm.conversationRoot), 0,
    `the conversation root must not paint over Mica, got ${dwm.conversationRoot}`)
  // No header class to key on at all: only the structural rule can clear this.
  assert.equal(alphaOf(dwm.scrollShell), 0,
    `every shell above the scroll container must not paint over Mica, got ${dwm.scrollShell}`)
})

test('the two Mica modes are exclusive: enabling one disables the other', () => {
  // 2026-12-12: the settings rows are switches, and turning one on must turn
  // the other off (both storage keys and both attributes), or the UI shows two
  // contradictory states.
  const restoreStorage = withStorage({})
  const doc = buildBody([])
  const restore = installGlobals(doc)
  try {
    assert.deepEqual(mica.micaModes('dwm'), { system: false, dwm: true })
    assert.deepEqual(mica.micaModes('system'), { system: true, dwm: false })
    assert.deepEqual(mica.micaModes(null), { system: false, dwm: false })

    let state = mica.applyMicaMode('system')
    assert.deepEqual(state, { system: true, dwm: false })
    assert.equal(doc.documentElement.getAttribute('data-winui3-mica'), '')
    assert.equal(doc.documentElement.getAttribute('data-winui3-dwm-mica'), null)

    state = mica.applyMicaMode('dwm')
    assert.deepEqual(state, { system: false, dwm: true })
    assert.equal(mica.readMica(), false, 'the system tint is switched off')
    assert.equal(mica.readDwmMica(), true)
    assert.equal(doc.documentElement.getAttribute('data-winui3-dwm-mica'), '')
    assert.equal(doc.documentElement.getAttribute('data-winui3-mica'), '', 'DWM implies transparency')

    state = mica.applyMicaMode('system')
    assert.deepEqual(state, { system: true, dwm: false })
    assert.equal(mica.readDwmMica(), false, 'the DWM mode is switched off')
    assert.equal(doc.documentElement.getAttribute('data-winui3-dwm-mica'), null)

    mica.applyMicaMode(null)
    assert.equal(doc.documentElement.getAttribute('data-winui3-mica'), null, 'both off clears the attribute')
  } finally {
    restore()
    restoreStorage()
  }
})

test('the transparent-base rules are scoped to the opt-in attribute only', () => {
  // Independence guard: every transparent-background rule must be keyed on
  // html[data-winui3-mica]; an unscoped transparent body would change the
  // default render and make the skin depend on the patch being absent.
  assert.ok(css.includes('html[data-winui3-mica]'), 'the opt-in hook exists')
  const unscoped = /(^|\n)\s*(html|body)\s*(,\s*body\s*)?\{[^}]*background:\s*transparent/g
  assert.equal(unscoped.test(css), false, 'no unscoped transparent html/body rule')
  // The fallback Mica surface must still be declared for the default theme.
  assert.ok(css.includes('--winui-mica-surface:'), 'fallback Mica surface still declared')
})
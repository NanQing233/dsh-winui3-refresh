/**
 * The workspace hovercard (primitives/HoverCard) must render as Acrylic.
 *
 * This test exists because a previous attempt used two selectors that were
 * plausible on paper and matched NOTHING in the shipped component:
 *   - `[data-hovercard-bridge] + div`  — the bridge span only renders for
 *     `variant === 'preview'`; the compact workspace card positions with
 *     `setPos({left: r.right + 8, top})` and never sets `bridge`.
 *   - `[class*='_media'][style*='position: fixed']` — `position: fixed` comes
 *     from the `.card` class rule, not from the style attribute.
 * A CSS-text assertion cannot see that, so this test drives a real browser:
 * it loads a fixture built from the host's own HoverCard.module.css and reads
 * getComputedStyle off the real DOM shape, for both variants plus a control.
 *
 * Requires a Chromium binary (Edge or Chrome). If none is present the test is
 * skipped rather than silently passing.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { execFileSync } from 'node:child_process'

const ROOT = path.resolve(import.meta.dirname, '..')
const SKIN = fs.readFileSync(path.join(ROOT, 'src/winui3.css'), 'utf8')
const HOST_CSS_PATH = path.join(ROOT, 'docs/fixtures/hovercard-host.css')

const BROWSERS = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
]
const browser = BROWSERS.find((p) => fs.existsSync(p))

/**
 * The DOM the host actually renders for a hovercard:
 *   portal span (display:contents)
 *     ├─ [bridge span]  ← only when variant === 'preview'
 *     └─ card div       ← ALWAYS, carries inline --dsh-hover-preview-fade
 */
const CARDS = {
  compact: `<span class="zz9Kq2_portal" style="display:contents">
  <div class="zz9Kq2_card zz9Kq2_copyable" id="card-compact"
       style="left:0;top:0;width:244px;--dsh-hover-preview-fade:100ms">
    <div class="zz9Kq2_hoverContent">
      <div class="zz9Kq2_hoverTitle">Rimlight 视频制作</div>
      <div class="zz9Kq2_hoverPath">E:\\project\\rimlight</div>
    </div>
  </div>
</span>`,
  preview: `<span class="zz9Kq2_portal" style="display:contents">
  <span class="zz9Kq2_bridge" data-hovercard-bridge aria-hidden="true"
        style="left:0;top:0;width:244px;height:8px"></span>
  <div class="zz9Kq2_card zz9Kq2_preview" id="card-preview"
       style="left:0;top:40px;width:244px;--dsh-hover-preview-fade:100ms">
    <div class="zz9Kq2_previewBody">preview variant</div>
  </div>
</span>`,
  // Negative control: the same host .card class with NO fade custom property.
  // If the skin keys on the class instead of the attribute, this gets frosted
  // and the test fails.
  control: `<div class="zz9Kq2_card" id="not-a-card" style="left:0;top:80px;width:244px">not a hovercard</div>`,
}

function buildFixture(skinCss, dark = true) {
  const hostCss = fs.readFileSync(HOST_CSS_PATH, 'utf8')
  // ORDER MATTERS and must mirror the real app: the host module injects its
  // CSS at module-load time, the plugin appends its skin tag at activation —
  // the skin comes LAST. With equal specificity the later sheet wins, which is
  // exactly how a bare `position: relative` in the skin un-fixed the card in
  // the real app (2026-11-28 regression) while a fixture with the sheets
  // swapped the other way silently masked it.
  const pageBg = dark ? '#1c232d' : '#f3f3f3'
  return `<!doctype html><html lang="zh" data-winui3-mica><head><meta charset="utf-8">
<style>${hostCss}</style>
<style>${skinCss}</style>
<style>
  html{background:${dark ? '#202020' : '#f3f3f3'}!important}
  body{margin:0;padding:24px 40px;background:${pageBg};color:${dark ? '#fff' : '#000'};
       font-family:'Segoe UI Variable Text',system-ui,sans-serif}
</style></head>
<body${dark ? ' data-ds-dark-theme' : ''}>
${CARDS.compact}
${CARDS.preview}
${CARDS.control}
<pre id="probe"></pre>
<script>
  const parse = (c) => {
    const m = /color\\(srgb\\s+([\\d.]+)\\s+([\\d.]+)\\s+([\\d.]+)\\s*(?:\\/\\s*([\\d.]+))?/.exec(c)
    if (m) return { r: Number(m[1]) * 255, g: Number(m[2]) * 255, b: Number(m[3]) * 255, a: m[4] === undefined ? 1 : Number(m[4]) }
    const n = /rgba?\\(([^)]+)\\)/.exec(c)
    if (n) {
      const p = n[1].split(/[,\\s/]+/).filter(Boolean).map(Number)
      return { r: p[0], g: p[1], b: p[2], a: p[3] === undefined ? 1 : p[3] }
    }
    return null
  }
  const lum = (c) => {
    const f = (v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4) }
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b)
  }
  const contrast = (a, b) => {
    const l1 = lum(a), l2 = lum(b)
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
  }
  const blend = (fg, bg) => ({
    r: fg.r * fg.a + bg.r * (1 - fg.a),
    g: fg.g * fg.a + bg.g * (1 - fg.a),
    b: fg.b * fg.a + bg.b * (1 - fg.a),
    a: 1,
  })
  const page = parse(getComputedStyle(document.body).backgroundColor)
  const rows = {}
  const read = (key, id, textSelector) => {
    const el = document.getElementById(id)
    if (!el) { rows[key] = null; return }
    const cs = getComputedStyle(el)
    const ps = getComputedStyle(el, '::before')
    const frost = parse(ps.backgroundColor)
    const textEl = textSelector === null ? el : el.querySelector(textSelector)
    const text = parse(getComputedStyle(textEl).color)
    const effective = frost === null ? page : blend(frost, page)
    rows[key] = {
      bg: cs.backgroundColor,
      isolation: cs.isolation,
      position: cs.position,
      beforeContent: ps.content,
      beforeBg: ps.backgroundColor,
      beforeBackdrop: ps.backdropFilter,
      textColor: getComputedStyle(textEl).color,
      contrast: text === null || frost === null ? null : contrast(text, effective),
    }
  }
  read('compact', 'card-compact', '.zz9Kq2_hoverTitle')
  read('preview', 'card-preview', null)
  read('control', 'not-a-card', null)
  const cs = getComputedStyle(document.body)
  rows.vars = {
    menu: cs.getPropertyValue('--winui-alpha-menu').trim(),
    select: cs.getPropertyValue('--winui-alpha-select').trim(),
    dialog: cs.getPropertyValue('--winui-alpha-dialog').trim(),
    base: cs.getPropertyValue('--winui-acrylic-base').trim(),
    hovercardBase: cs.getPropertyValue('--winui-hovercard-base').trim(),
  }
  document.getElementById('probe').textContent = 'PROBE:' + JSON.stringify(rows)
</script></body></html>`
}

/** Render the fixture headlessly and return the parsed probe object. */
function probe(skinCss, tag, dark = true) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hovfix-'))
  const html = path.join(dir, 'f.html')
  fs.writeFileSync(html, buildFixture(skinCss, dark), 'utf8')
  const out = execFileSync(
    browser,
    ['--headless=new', '--disable-gpu', '--virtual-time-budget=4000', '--dump-dom',
      `file:///${html.replace(/\\/g, '/')}`],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 60_000 },
  )
  const m = /PROBE:(\{.*?\})</.exec(out)
  fs.rmSync(dir, { recursive: true, force: true })
  assert.ok(m, `browser produced a probe payload (${tag})`)
  return JSON.parse(m[1])
}

test('the workspace hovercard is Acrylic in BOTH variants, and only those', { skip: !browser ? 'no Chromium browser available' : false }, () => {
  assert.ok(fs.existsSync(HOST_CSS_PATH), 'the host HoverCard css fixture exists')
  const rows = probe(SKIN, 'after')

  // The compact variant is the one the user hovers in the sidebar. It has NO
  // bridge span — this is exactly the case the old selector missed.
  let painted = null
  for (const variant of ['compact', 'preview']) {
    const r = rows[variant]
    assert.ok(r, `${variant} card rendered`)
    // The card must stay FIXED — the host positions it with inline left/top.
    // A skin rule that sets `position: relative` here un-fixes the card and it
    // disappears off-screen (real regression, 2026-11-28).
    assert.equal(r.position, 'fixed', `${variant}: card stays fixed-positioned`)
    assert.equal(r.beforeContent, '""', `${variant}: ::before exists`)
    assert.match(r.beforeBackdrop, /blur\(/, `${variant}: ::before carries the blur`)
    assert.equal(r.isolation, 'isolate', `${variant}: card isolates the frost layer`)
    // The host's solid fill must be gone, or the frost sits on top of a slab.
    assert.match(r.bg, /rgba\(0, 0, 0, 0\)|transparent/, `${variant}: host solid fill cleared`)
    painted = r
  }

  // The frost must be the MENU family, not merely "some blur": swapping the
  // opacity family silently changed the tint and a `blur(/` assertion missed it.
  // The tint resolves to color-mix(acrylic-base <menu-alpha>, transparent), so
  // its alpha must equal --winui-alpha-menu and differ from the other families.
  const alphaOf = (bg) => {
    const m = /\/\s*([0-9.]+)\s*\)|\/\s*([0-9.]+)%/.exec(bg)
    return m ? Number(m[1] ?? m[2]) / (bg.includes('%') ? 100 : 1) : null
  }
  const cardAlpha = alphaOf(painted.beforeBg)
  const menuAlpha = Number(rows.vars.menu.replace('%', '')) / 100
  const selectAlpha = Number(rows.vars.select.replace('%', '')) / 100
  assert.ok(cardAlpha !== null, `frost tint carries an alpha (${painted.beforeBg})`)
  assert.ok(
    Math.abs(cardAlpha - menuAlpha) < 0.005,
    `frost uses --winui-alpha-menu (${menuAlpha}), got ${cardAlpha}`,
  )
  if (Math.abs(menuAlpha - selectAlpha) > 0.005) {
    assert.ok(
      Math.abs(cardAlpha - selectAlpha) > 0.005,
      'frost must not read the select family',
    )
  }

  // Control: same host class, no fade custom property → must stay the solid slab.
  assert.equal(rows.control.bg, 'rgb(44, 44, 44)', 'control keeps the host solid fill')
  assert.equal(rows.control.beforeContent, 'none', 'control gets no ::before')
})

test('control experiment: without the skin rules the card IS the solid slab', { skip: !browser ? 'no Chromium browser available' : false }, () => {
  // Remove only the hovercard block; everything else unchanged.
  const start = SKIN.indexOf('/* Hover preview card — the workspace-row hovercard')
  const end = SKIN.indexOf('/* Menus — 8px OverlayCornerRadius')
  assert.ok(start > 0 && end > start, 'hovercard block located in the skin')
  const without = SKIN.slice(0, start) + SKIN.slice(end)

  const rows = probe(without, 'before')
  assert.equal(rows.compact.bg, 'rgb(44, 44, 44)', 'before: compact card is the solid host slab')
  assert.equal(rows.compact.beforeContent, 'none', 'before: compact card has no frost layer')
})

test('the hovercard text stays readable in BOTH palettes', { skip: !browser ? 'no Chromium browser available' : false }, () => {
  // 2026-12-04 defect: the compact card's labels are white in BOTH palettes
  // (host: "dark surface in both themes"), but its frost followed
  // --winui-acrylic-base. In light mode that composited white text over a light
  // acrylic sheet — the reported white-on-white popup. Contrast is computed
  // against the frost blended over the page, which is what the eye sees.
  for (const dark of [true, false]) {
    const rows = probe(SKIN, dark ? 'dark' : 'light', dark)
    const theme = dark ? 'dark' : 'light'
    assert.ok(rows.compact.contrast !== null, `${theme}: compact contrast measured`)
    assert.ok(
      rows.compact.contrast >= 4.5,
      `${theme}: compact hovercard title contrast ${rows.compact.contrast.toFixed(2)} (text ${rows.compact.textColor}, frost ${rows.compact.beforeBg})`,
    )
    assert.ok(rows.preview.contrast !== null, `${theme}: preview contrast measured`)
    assert.ok(
      rows.preview.contrast >= 4.5,
      `${theme}: preview hovercard text contrast ${rows.preview.contrast.toFixed(2)} (text ${rows.preview.textColor}, frost ${rows.preview.beforeBg})`,
    )
  }
})

test('control: a theme-following compact frost fails the light-mode contrast', { skip: !browser ? 'no Chromium browser available' : false }, () => {
  // Mutation: drop only the compact override, so the compact card falls back to
  // the theme acrylic base. Light mode must then measure as unreadable.
  const marker = "[style*='--dsh-hover-preview-fade']:not([class*='_preview'])::before {"
  const start = SKIN.indexOf(marker)
  assert.ok(start > 0, 'compact override located in the skin')
  const end = SKIN.indexOf('}', start) + 1
  const without = SKIN.slice(0, start) + SKIN.slice(end)

  const light = probe(without, 'light-broken', false)
  assert.ok(
    light.compact.contrast < 4.5,
    `broken light compact contrast must be unreadable, got ${light.compact.contrast.toFixed(2)}`,
  )
})
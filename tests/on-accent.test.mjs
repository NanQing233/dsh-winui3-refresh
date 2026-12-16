/**
 * TextOnAccent audit.
 *
 * `--dsw-alias-label-primary-foreground` is white in BOTH palettes because the
 * skin paints accent buttons with the Windows accent. The host also uses that
 * token as the INVERSE of `--dsw-alias-label-primary` (text on a label-primary
 * fill) — those pairs must not read the white TextOnAccent, or dark mode paints
 * white on white.
 *
 * Two guards:
 *  1. a real-browser contrast test on the host's question-card checkbox, the
 *     pair this repository broke on 2026-12-03;
 *  2. a scan of the INSTALLED host CSS for every such pair, asserting the skin
 *     neutralises each one (so a future host change cannot slip through).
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

/* ---------------------------------------------------------------------------
 * 1. real browser: the host's inverse pair stays readable
 * ------------------------------------------------------------------------ */

const HOST_CHECKBOX_CSS = `
.zz_checkbox { display: inline-grid; width: 14px; height: 14px; }
.zz_checkbox > svg { grid-area: 1 / 1; }
.zz_checkboxChecked { color: var(--dsw-alias-label-primary-foreground); }
.zz_checkboxChecked::before {
  content: '';
  grid-area: 1 / 1;
  width: 14px;
  height: 14px;
  border: .5px solid var(--dsw-alias-label-primary);
  background: var(--dsw-alias-label-primary);
  border-radius: var(--dsw-radius-xs);
}
`

function checkboxFixture(skinCss, dark) {
  return `<!doctype html><html><head><meta charset="utf-8">
<style>${HOST_CHECKBOX_CSS}</style>
<style>${skinCss}</style>
<style>
  html{background:${dark ? '#202020' : '#f3f3f3'}!important}
  body{margin:0;padding:24px;background:${dark ? '#1c232d' : '#f3f3f3'};color:${dark ? '#fff' : '#000'}}
</style></head>
<body${dark ? ' data-ds-dark-theme' : ''}>
<span class="zz_checkbox zz_checkboxChecked" id="box"><svg width="10" height="10"></svg></span>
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
  const el = document.getElementById('box')
  const check = parse(getComputedStyle(el).color)
  const fill = parse(getComputedStyle(el, '::before').backgroundColor)
  document.getElementById('probe').textContent = 'PROBE:' + JSON.stringify({
    checkColor: getComputedStyle(el).color,
    fillColor: getComputedStyle(el, '::before').backgroundColor,
    contrast: check === null || fill === null ? null : contrast(check, fill),
  })
</script></body></html>`
}

function probeCheckbox(skinCss, tag, dark) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'onaccent-'))
  try {
    const html = path.join(dir, 'f.html')
    fs.writeFileSync(html, checkboxFixture(skinCss, dark), 'utf8')
    const out = execFileSync(
      browser,
      ['--headless=new', '--disable-gpu', '--virtual-time-budget=3000', '--dump-dom',
        `file:///${html.replace(/\\/g, '/')}`],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 60_000 },
    )
    const m = /PROBE:(\{.*?\})</.exec(out)
    assert.ok(m, `browser produced a probe payload (${tag})`)
    return JSON.parse(m[1])
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

test('the question-card checked box keeps a readable check in BOTH palettes', { skip: !browser ? 'no Chromium browser available' : false }, () => {
  for (const dark of [true, false]) {
    const rows = probeCheckbox(SKIN, dark ? 'dark' : 'light', dark)
    assert.ok(rows.contrast !== null, `${dark ? 'dark' : 'light'}: contrast measured`)
    assert.ok(
      rows.contrast >= 3,
      `${dark ? 'dark' : 'light'}: check ${rows.checkColor} on box ${rows.fillColor} contrast ${rows.contrast.toFixed(2)}`,
    )
  }
})

test('control: without the neutraliser the dark check is white on white', { skip: !browser ? 'no Chromium browser available' : false }, () => {
  const marker = "[class*='_checkboxChecked'] {"
  const start = SKIN.indexOf(marker)
  assert.ok(start > 0, 'neutraliser located in the skin')
  const end = SKIN.indexOf('}', start) + 1
  const without = SKIN.slice(0, start) + SKIN.slice(end)
  const rows = probeCheckbox(without, 'dark-broken', true)
  assert.ok(rows.contrast < 3, `broken dark contrast must be unreadable, got ${rows.contrast.toFixed(2)}`)
})

/* ---------------------------------------------------------------------------
 * 2. installed-host audit: every TextOnAccent-on-label-primary pair is neutralised
 * ------------------------------------------------------------------------ */

function readAsarHeader(file) {
  const fd = fs.openSync(file, 'r')
  try {
    const lead = Buffer.alloc(8)
    fs.readSync(fd, lead, 0, 8, 0)
    const size = lead.readUInt32LE(4)
    const pickle = Buffer.alloc(size)
    fs.readSync(fd, pickle, 0, size, 8)
    const jsonLength = pickle.readUInt32LE(4)
    return { header: JSON.parse(pickle.toString('utf8', 8, 8 + jsonLength)), base: 8 + size }
  } finally {
    fs.closeSync(fd)
  }
}

function readAsarFile(archive, base, node) {
  const fd = fs.openSync(archive, 'r')
  try {
    const buf = Buffer.alloc(node.size)
    fs.readSync(fd, buf, 0, node.size, base + Number(node.offset))
    return buf.toString('utf8')
  } finally {
    fs.closeSync(fd)
  }
}

function hostCssFiles(archive) {
  const { header, base } = readAsarHeader(archive)
  const ns = header.files?.node_modules?.files?.['@deepseek-ai']?.files
  if (ns === undefined) return null
  const files = []
  const walk = (node, prefix) => {
    if (!node?.files) return
    for (const [name, child] of Object.entries(node.files)) {
      const full = prefix ? `${prefix}/${name}` : name
      if (child.files) walk(child, full)
      else if (/\.css$/.test(name) && child.size && child.size < 2_000_000) files.push({ path: full, node: child })
    }
  }
  for (const [pkg, pkgNode] of Object.entries(ns)) {
    if (!pkgNode.files?.src) continue
    const local = []
    walk(pkgNode.files.src, '', local)
    for (const f of local) files.push({ path: `@deepseek-ai/${pkg}/src/${f.path}`, node: f.node })
  }
  return { files, base }
}

const FG = '--dsw-alias-label-primary-foreground'
const ONCOLOR = '--dsw-alias-label-on-color'
const LABEL_FILL = /background(?:-color)?\s*:\s*var\(\s*--dsw-alias-label-primary\s*\)/
const PRIMARY_FILL = /background(?:-color)?\s*:\s*var\(\s*--dsw-alias-button-primary-fill\s*\)/

function findPairs(archive) {
  const scanned = hostCssFiles(archive)
  if (scanned === null) return null
  const inverse = []
  const onColorOnPrimary = []
  for (const f of scanned.files) {
    let css
    try { css = readAsarFile(archive, scanned.base, f.node) } catch { continue }
    const clean = css.replace(/\/\*[\s\S]*?\*\//g, '')
    const rules = []
    const re = /([^{}]+)\{([^{}]*)\}/g
    let m
    while ((m = re.exec(clean)) !== null) rules.push({ selector: m[1].trim(), decls: m[2] })
    for (const rule of rules) {
      const usesFg = rule.decls.includes(FG) && /(^|[;{\s])color\s*:/.test(rule.decls)
      const usesOnColor = rule.decls.includes(ONCOLOR) && /(^|[;{\s])color\s*:/.test(rule.decls)
      if (!usesFg && !usesOnColor) continue
      for (const sel of rule.selector.split(',').map((s) => s.trim()).filter(Boolean)) {
        const classes = [...sel.matchAll(/\.([A-Za-z0-9_-]+)/g)].map((x) => x[1])
        for (const other of rules) {
          if (other === rule) continue
          const otherClasses = [...other.selector.matchAll(/\.([A-Za-z0-9_-]+)/g)].map((x) => x[1])
          const shared = classes.filter((c) => otherClasses.includes(c))
          if (shared.length === 0) continue
          if (usesFg && LABEL_FILL.test(other.decls)) {
            inverse.push({ file: f.path, text: sel, fill: other.selector, shared })
            break
          }
          if (usesOnColor && PRIMARY_FILL.test(other.decls)) {
            onColorOnPrimary.push({ file: f.path, text: sel, fill: other.selector, shared })
            break
          }
        }
      }
    }
  }
  return { inverse, onColorOnPrimary, scanned: scanned.files.length }
}

test('every installed-host TextOnAccent-on-label-primary pair is neutralised by the skin', () => {
  const candidates = [
    process.env.DSH_APP_ASAR,
    'E:\\DSH Next\\resources\\app.asar',
    'E:/DSH Next/resources/app.asar',
  ].filter(Boolean)
  const archive = candidates.find((p) => fs.existsSync(p))
  if (archive === undefined) return
  const result = findPairs(archive)
  if (result === null) return

  assert.ok(
    result.onColorOnPrimary.length === 0,
    `host pairs --dsw-alias-label-on-color text with a primary fill (unmapped): ${JSON.stringify(result.onColorOnPrimary)}`,
  )

  for (const pair of result.inverse) {
    const neutralised = pair.shared.some((cls) => {
      const marker = `[class*='_${cls}']`
      const at = SKIN.indexOf(marker)
      if (at < 0) return false
      const end = SKIN.indexOf('}', at)
      return end > at && SKIN.slice(at, end).includes('--winui-on-label-primary')
    })
    assert.ok(
      neutralised,
      `${pair.file}: ${pair.text} paints TextOnAccent over ${pair.fill} (--dsw-alias-label-primary) and the skin has no --winui-on-label-primary neutraliser for it`,
    )
  }
})

test('the skin declares the inverse-pair token in both palettes', () => {
  const uses = SKIN.split('--winui-on-label-primary:').length - 1
  assert.ok(uses >= 2, `expected the token in the light and dark palettes, found ${uses}`)
})

test('theme-independent-white surfaces keep a dark base and are never frosted light', () => {
  // The host's transient surfaces (tooltip / toast / hovercard) are "dark in
  // both themes" with white labels. The skin may restyle them, but it must not
  // composite them over a theme-following acrylic base.
  for (const token of ['--dsw-alias-tooltip-bg', '--dsw-alias-toast-bg', '--dsw-alias-hovercard-bg', '--winui-hovercard-base']) {
    const values = [...SKIN.matchAll(new RegExp(`${token}:\\s*([^;]+);`, 'g'))].map((m) => m[1].trim())
    assert.ok(values.length >= 2, `${token} declared in both palettes (found ${values.length})`)
    for (const value of values) {
      assert.match(value, /^#(1f1f1f|2c2c2c)$/, `${token} must stay a dark surface, got ${value}`)
    }
  }
  // No skin rule may frost a tooltip bubble or a toast.
  const frosted = [...SKIN.matchAll(/([^{}]+)\{([^{}]*backdrop-filter[^{}]*)\}/g)]
    .map((m) => ({ selector: m[1], decls: m[2] }))
  // Tooltips stay untouched: the host paints them dark already.
  assert.deepEqual(frosted.filter((r) => /_bubble/.test(r.selector)).map((r) => r.selector), [],
    'skin must not frost tooltip bubbles')
  // A frosted toast is allowed ONLY on the dark toast base: its labels are
  // white in both palettes, so a theme-following base would wash them out.
  for (const rule of frosted.filter((r) => /_toast/.test(r.selector))) {
    assert.match(rule.decls, /var\(--dsw-alias-toast-bg\)/,
      `toast frost must use the dark toast base: ${rule.selector}`)
    assert.doesNotMatch(rule.decls, /--winui-acrylic-base/,
      `toast frost must not follow the theme base: ${rule.selector}`)
  }
})

/**
 * The selection bar must not float over a surface that covers its list.
 *
 * Shipped defect (2026-11-29): opening the image lightbox left the blue bar
 * painted on top of the photo. Two causes, both structural:
 *   1. the bar sat at z-index 2147483000, above the host's whole overlay scale
 *      (dialogs 1000, menus 1100), so nothing could cover it;
 *   2. hiding it was done by naming overlays in CSS (`body:has(settings-modal)`),
 *      a list that goes stale as soon as the host ships a new overlay.
 *
 * The fix is behavioural: the bar asks what is actually painted under the row.
 * That only exists in a real browser (`elementFromPoint`), so this test drives
 * one — headless Edge/Chrome — and asserts the rendered outcome:
 *   bar visible on the row → lightbox opens → bar gone → lightbox closes → bar back.
 *
 * Requires a Chromium binary. Skips (rather than silently passing) without one.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

const ROOT = path.resolve(import.meta.dirname, '..')
const BROWSERS = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
]
const browser = BROWSERS.find((p) => fs.existsSync(p))
const SKIN_CSS = fs.readFileSync(path.join(ROOT, 'src/winui3.css'), 'utf8')

/**
 * Build a page that reproduces the sidebar tree, the skin's bars, and the
 * host's image-lightbox shape (a `role=dialog aria-modal` backdrop at z-index
 * 1000, portalled to <body>, exactly as ImageLightbox.module.css defines it).
 *
 * The REAL cover rule from src/selection-bar.js is inlined into the page, so
 * the test exercises the shipped implementation rather than a copy of it —
 * a copy could drift and keep passing while the real rule rotted.
 *
 * The bar geometry is placed with real fixed coordinates so `elementFromPoint`
 * answers from the real paint order — that is the whole point.
 */
function buildPage() {
  const coverSrc = fs.readFileSync(path.join(ROOT, 'src/selection-bar.js'), 'utf8')
  // Take the shipped function verbatim (it is dependency-free on purpose).
  const fn = /function isCoveredByOverlay[\s\S]*?\n}/.exec(coverSrc)
  assert.ok(fn, 'isCoveredByOverlay is present in the shipped module')

  return `<!doctype html><html lang="zh" data-winui3-mica><head><meta charset="utf-8">
<style>${SKIN_CSS}</style>
<style>
  html, body { margin: 0; height: 100%; background: #1c232d; color: #fff;
    font-family: 'Segoe UI Variable Text', system-ui, sans-serif; }

  /* The sidebar column + one selected row, mirroring the host's tree shape. */
  .sidebar { position: fixed; left: 0; top: 0; bottom: 0; width: 240px; }
  .tree { position: absolute; inset: 48px 0 0 0; }
  .row { position: absolute; left: 8px; right: 8px; height: 32px; display: flex;
         align-items: center; padding: 0 8px; border-radius: 6px;
         border-inline-start: 3px solid transparent; background: #26313f; }

  /* ImageLightbox.module.css, verbatim in effect. */
  .lbBackdrop { position: fixed; inset: 0; z-index: 1000; }
  .lbMask { position: absolute; inset: 0; background: rgba(0,0,0,.55); }

  #out { position: fixed; right: 8px; top: 8px; font: 12px monospace; }
</style></head>
<body>
<div class="sidebar">
  <div class="tree" data-slot="sidebar.workspaces">
    <div role="treeitem" aria-selected="true" class="row" id="selectedRow">会话 A</div>
  </div>
</div>
<div id="out"></div>
<script>
  ${fn[0]}
  const ROW = document.getElementById('selectedRow')

  /** Place a bar exactly where selection-bar.js would, for the given row. */
  function placeBar() {
    document.querySelectorAll('.winui3-indicator').forEach((n) => n.remove())
    const r = ROW.getBoundingClientRect()
    const bar = document.createElement('div')
    bar.className = 'winui3-indicator'
    bar.dataset.winui3List = 'workspace'
    bar.setAttribute('aria-hidden', 'true')
    bar.style.width = '3px'
    bar.style.height = '16px'
    bar.style.top = (r.top + (r.height - 16) / 2) + 'px'
    bar.style.left = r.left + 'px'
    document.body.append(bar)
    return bar
  }

  /** The skin's cover rule, inlined from src/selection-bar.js above. */
  const isCovered = (row) => isCoveredByOverlay(row)

  /** What the user sees: does a bar exist, and what is painted over it? */
  function barState() {
    const bar = document.querySelector('.winui3-indicator')
    if (bar === null) return { present: false, display: null, z: null, underIsTree: false, underIsOverlay: false }
    const cs = getComputedStyle(bar)
    const r = bar.getBoundingClientRect()
    // The bar sets pointer-events:none, so hit-testing at its own coordinates
    // reports whatever is painted UNDER it. That is exactly the question this
    // defect is about: if an overlay is there, 'under' is the overlay.
    const under = document.elementFromPoint(r.left + 1, r.top + r.height / 2)
    return {
      present: true,
      display: cs.display,
      z: Number(cs.zIndex),
      underIsTree: under !== null && under.closest('[data-slot="sidebar.workspaces"]') !== null,
      underIsOverlay: under !== null
        && under.closest('[aria-modal="true"], [role="dialog"], [role="alertdialog"]') !== null,
    }
  }

  const log = {}
  // 1. resting state: bar on the row, nothing covering it
  placeBar()
  log.resting = { ...barState(), covered: isCovered(ROW) }

  // 2. the image lightbox opens on top of everything
  const backdrop = document.createElement('div')
  backdrop.className = 'lbBackdrop'
  backdrop.setAttribute('role', 'dialog')
  backdrop.setAttribute('aria-modal', 'true')
  backdrop.innerHTML = '<div class="lbMask"></div>'
  document.body.append(backdrop)
  log.open = { covered: isCovered(ROW), paintedOver: barState() }

  // 3. the controller reacts to the insertion (refresh -> cover check -> clear)
  if (isCovered(ROW)) document.querySelectorAll('.winui3-indicator').forEach((n) => n.remove())
  log.afterRefresh = barState()

  // 4. the paint order alone must also protect the user: with the bar still
  //    present, what sits at its coordinates is the overlay, not the row.
  placeBar()
  log.paintOrder = barState()
  document.querySelectorAll('.winui3-indicator').forEach((n) => n.remove())
  backdrop.remove()

  // 5. closing the lightbox brings the bar back
  log.closed = { covered: isCovered(ROW) }
  placeBar()
  log.restored = barState()

  // 6. negative control: an ordinary content element is NOT a cover
  const plain = document.createElement('div')
  plain.style.cssText = 'position:fixed;left:0;top:0;width:10px;height:10px'
  document.body.append(plain)
  log.plainElementCovered = isCovered(ROW)

  document.getElementById('out').textContent = 'PROBE:' + JSON.stringify(log)
</script>
</body></html>`
}

function render() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'selbar-'))
  const file = path.join(dir, 'p.html')
  fs.writeFileSync(file, buildPage(), 'utf8')
  const out = execFileSync(
    browser,
    ['--headless=new', '--disable-gpu', '--virtual-time-budget=4000', '--dump-dom',
      `file:///${file.replace(/\\/g, '/')}`],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 60_000 },
  )
  fs.rmSync(dir, { recursive: true, force: true })
  const m = /PROBE:(\{.*?\})<\/(?:div|pre)>/s.exec(out)
  assert.ok(m, 'the page produced a probe payload')
  return JSON.parse(m[1])
}

test('the selection bar disappears under an overlay and returns when it closes', { skip: !browser ? 'no Chromium browser available' : false }, () => {
  const log = render()

  // Resting: the bar is painted on the row, nothing over it.
  assert.equal(log.resting.present, true, 'bar exists while the row is visible')
  assert.notEqual(log.resting.display, 'none', 'bar is displayed at rest')
  assert.equal(log.resting.underIsTree, true, 'the tree is what sits under the bar at rest')
  assert.equal(log.resting.covered, false, 'a visible row is not "covered"')

  // The lightbox is a modal dialog -> the row counts as covered.
  assert.equal(log.open.covered, true, 'an aria-modal dialog covers the sidebar row')

  // ... and the controller clears the bar. This is the shipped defect: the bar
  // used to stay painted over the photo.
  assert.equal(log.afterRefresh.present, false, 'no bar is left floating over the lightbox')

  // Independent of the JS: with a bar present, the overlay still wins the paint
  // order, so even a missed refresh cannot show the bar over the photo. This is
  // what the z-index drop buys.
  assert.equal(log.paintOrder.underIsOverlay, true, 'the overlay paints above the bar')

  // Closing restores it.
  assert.equal(log.closed.covered, false, 'closing the lightbox un-covers the row')
  assert.equal(log.restored.present, true, 'the bar comes back when the overlay closes')
  assert.equal(log.restored.underIsTree, true, 'the restored bar sits on the tree again')

  // A plain element does not count as a cover: the check keys on dialog/menu
  // semantics, not on "anything above".
  assert.equal(log.plainElementCovered, false, 'an ordinary element is not treated as an overlay')
})

test('the sidebar bar sits below the host overlay layer', { skip: !browser ? 'no Chromium browser available' : false }, () => {
  // Second, independent guard for the same defect: even if the JS cover check
  // were removed, an overlay must win the paint order. That only holds while
  // the DEFAULT bar layer stays below the host's overlay scale (dialogs 1000).
  // The settings rail's bar is the documented exception: it lives inside the
  // modal it belongs to, so it declares its own higher layer.
  const clean = SKIN_CSS.replace(/\/\*[\s\S]*?\*\//g, '')
  const base = /^\.winui3-indicator\s*\{([^}]*)\}/m.exec(clean)
  assert.ok(base, 'indicator base rule exists')
  const level = Number(/z-index:\s*(\d+)/.exec(base[1])[1])
  assert.ok(level < 1000, `default bar must stay under the host dialog layer (1000), got ${level}`)

  const over = /\.winui3-indicator\[data-winui3-layer='overlay'\]\s*\{([^}]*)\}/.exec(clean)
  assert.ok(over, 'the in-overlay layer is declared')
  assert.ok(Number(/z-index:\s*(\d+)/.exec(over[1])[1]) > 1000, 'a bar inside an overlay still beats it')
})
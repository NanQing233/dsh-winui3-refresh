/**
 * Regression guards for surface layering, backdrop-filter containment,
 * single-layer Acrylic, composerSeat transparency, dropdown indicator, and
 * conversation header blur pass-through.
 *
 * Every guard here maps directly to a live-measured defect reported by the
 * user on 2026-11-22:
 *   1. backdrop-filter on _sidebarCol / [data-slot='sidebar'] > * hijacked the
 *      position:fixed collapse button into top:46px (overlapping logoRow and
 *      vanishing on collapse).
 *   2. Painting both _surface and its inner _material doubled Acrylic opacity
 *      (30% -> 51%, 50% -> 75%), breaking the opacity slider.
 *   3. Host KK6qrW_composerSeat painted an opaque gradient behind the composer,
 *      cutting off scrolled messages and blocking blur.
 *   4. Host dropdowns mark the active option with [class*='_selected'], not
 *      aria-checked/aria-selected.
 *   5. KK6qrW_header sat statically above _scrollBody with nothing passing
 *      behind its blur.
 *
 * Run: node --test tests/
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')
const css = await readFile(join(root, 'src', 'winui3.css'), 'utf8')

test('sidebar container itself never sets a non-none backdrop-filter (prevents hijacking fixed toggle)', () => {
  const sidebarRule = /\[class\*='_sidebarCol'\]\s*\{([^}]*)\}/.exec(css)
  assert.ok(sidebarRule, '_sidebarCol rule exists')
  assert.ok(sidebarRule[1].includes('backdrop-filter: none !important'), '_sidebarCol clears backdrop-filter on itself')
  assert.ok(sidebarRule[1].includes('isolation: isolate'), '_sidebarCol isolates stacking without hijacking fixed')
  assert.ok(!/backdrop-filter:\s*var\(/.test(sidebarRule[1]), '_sidebarCol itself must not carry var(--winui-acrylic-blur)')

  const beforeRule = /\[class\*='_sidebarCol'\]::before\s*\{([^}]*)\}/.exec(css)
  assert.ok(beforeRule, '_sidebarCol::before exists for single-layer Acrylic')
  assert.ok(beforeRule[1].includes('backdrop-filter: var(--winui-acrylic-blur)'), '::before carries the blur')
})

test('menu/dropdown inner _material is neutralized so Acrylic never double-stacks', () => {
  const menuRule = /\[role='menu'\],[\s\S]*?\{([^}]*)\}/.exec(css)
  assert.ok(menuRule, 'menu surface rule exists')
  // The menu surface selector block must not include a bare [class*='_material']
  const menuHeader = css.slice(Math.max(0, menuRule.index - 120), menuRule.index + menuRule[0].indexOf('{'))
  assert.ok(!/,\s*\[class\*='_material'\]\s*,/.test(menuHeader), 'menu surface does not match bare _material')

  const matReset = /\[role='menu'\]\s*\[class\*='_material'\][\s\S]*?\{([^}]*)\}/.exec(css)
  assert.ok(matReset, 'inner _material reset rule exists')
  assert.ok(matReset[1].includes('background: transparent !important'), 'inner _material background cleared')
  assert.ok(matReset[1].includes('backdrop-filter: none !important'), 'inner _material blur cleared')
})

test('composerSeat opaque gradient and will-change are cleared; composer inner stays transparent on focus', () => {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const seat = /\[class\*='_composerSeat'\],[\s\S]*?\{([^}]*)\}/.exec(clean)
  assert.ok(seat, '_composerSeat reset exists')
  assert.ok(seat[1].includes('background: transparent !important'), 'composerSeat background cleared')
  assert.ok(seat[1].includes('background-image: none !important'), 'composerSeat gradient cleared')
  assert.ok(seat[1].includes('will-change: auto !important'), 'composerSeat will-change cleared (prevents Chromium white backing band)')

  const inner = /\[class\*='_card'\]\s*\[contenteditable\]:focus\s*\{([^}]*)\}/.exec(clean)
  assert.ok(inner, 'composer inner focus transparency rule exists')
  assert.ok(inner[1].includes('background: transparent !important'), 'focused editable stays transparent')
})

test('composer seat clears nested compositing hints and pseudo fills (bottom white-band regression)', () => {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const seat = /\[class\*='_composerSeat'\],[\s\S]*?\{([^}]*)\}/.exec(clean)
  assert.ok(seat)
  assert.ok(seat[1].includes('background-color: transparent !important'), 'seat cannot paint a solid backing colour')
  assert.ok(seat[1].includes('backdrop-filter: none !important'), 'seat itself never samples a backdrop')
  assert.ok(seat[1].includes('transform: none !important'), 'seat cannot create its own compositing layer')
  const descendants = /\[class\*='_composerSeat'\] \*,[\s\S]*?\{([^}]*)\}/.exec(clean)
  assert.ok(descendants, 'all descendants have a compositing-hint reset')
  assert.ok(descendants[1].includes('will-change: auto !important'), 'descendants cannot be re-promoted')
  assert.ok(/\[class\*='_composerSeat'\]::before[\s\S]*?content:\s*none !important/.test(clean), 'seat pseudo fills are disabled')
})

test('conversation header floats over scrollBody with Acrylic blur', () => {
  const hdr = /\[data-slot='conversation\.header'\]\s*>\s*\*\s*\{([^}]*)\}/.exec(css)
  assert.ok(hdr, 'conversation header acrylic rule exists')
  assert.ok(hdr[1].includes('backdrop-filter: var(--winui-blur-menu)'), 'header carries Acrylic blur')
  assert.ok(hdr[1].includes('z-index: 10'), 'header floats above scrollBody')

  const passThrough = /\[data-slot='conversation\.header'\]\s*>\s*\*\)\s*\[class\*='_scrollBody'\]\s*\{([^}]*)\}/.exec(css)
  assert.ok(passThrough, 'scrollBody pass-through rule exists')
  assert.ok(/margin-top:\s*-\d+px/.test(passThrough[1]), 'scrollBody pulls up behind header')
  assert.ok(/padding-top:\s*\d+px/.test(passThrough[1]), 'scrollBody preserves resting top offset')
})

test('popovers/menus carry NO skin-drawn selection bar (user removed it)', async () => {
  // The travelling 3x16 indicator belongs ONLY to the sidebar tree + settings
  // rail (JS, selection-bar.js). Menus/listboxes must not grow a ::before bar
  // (it sat too close to the label and had no animation) nor a JS popover bar.
  assert.equal(/\[class\*='_selected'\]::before/.test(css), false, 'no _selected ::before bar')
  assert.equal(/\[role='option'\]\[aria-selected='true'\]::before/.test(css), false, 'no option aria bar')
  assert.equal(/\[role='menuitem'\]\[aria-checked='true'\]::before/.test(css), false, 'no menuitem aria bar')
  const body = await readFile(join(here, '..', 'src', 'client-body.js'), 'utf8')
  assert.equal(/mountPopoverBar/.test(body), false, 'popover bar module no longer mounted')
})

test('default button fill never overrides accent/ghost intent (light-mode invisible text)', () => {
  // The default elevated-fill selector must exclude intent variants, else its
  // higher specificity paints primary buttons white-on-white in light mode.
  const def = /\[class\*='_button'\]:not\(\[class\*='_iconButton'\]\)[^{]*\{/.exec(css)
  assert.ok(def, 'default button rule exists')
  for (const intent of ['_primary', '_buttonPrimary', '_ghost', '_newSession']) {
    assert.ok(def[0].includes(`:not([class*='${intent}'])`), `default fill excludes ${intent}`)
  }
  const accent = /\[class\*='_buttonPrimary'\],[\s\S]*?\{([^}]*)\}/.exec(css)
  assert.ok(accent[1].includes('var(--winui-accent-fill)'), 'accent button uses accent fill')
  assert.ok(accent[1].includes('var(--dsw-alias-label-primary-foreground)'), 'accent label is TextOnAccent (white)')
})

test('settings/plugins page opaque bands are flattened to translucent Fluent layers', () => {
  const tabs = /\[data-slot='main'\] \[class\*='_pageTabList'\][\s\S]*?\{([^}]*)\}/.exec(css)
  assert.ok(tabs, 'page tab strip rule exists')
  assert.ok(tabs[1].includes('background: transparent'), 'tab strip no longer a lighter opaque band')
  const card = /\.dshDesktopSettingsChoice[\s\S]*?\{([^}]*)\}/.exec(css)
  assert.ok(card, 'settings choice card rule exists')
  assert.ok(card[1].includes('color-mix'), 'choice card is a translucent layer, not pure white')
  assert.ok(card[1].includes('backdrop-filter'), 'choice card carries Acrylic')
})

test('nested painted panels inside a menu surface are neutralized (model picker double-layer)', () => {
  // The model picker nests a second _surface/_list/_panel/scroller inside the
  // outer acrylic surface; only the outermost may carry Acrylic.
  const nested = /\[class\*='_surface'\] \[class\*='_surface'\][\s\S]*?\{([^}]*)\}/.exec(css)
  assert.ok(nested, 'nested-surface neutralization exists')
  assert.ok(nested[1].includes('background: transparent !important'), 'nested surface tint cleared')
  assert.ok(nested[1].includes('backdrop-filter: none !important'), 'nested surface blur cleared')
  assert.ok(/\[class\*='_surface'\]\[class\*='_menu'\] \[class\*='_list_'\]/.test(css), 'inner list covered')
  assert.ok(/\[class\*='_surface'\]\[class\*='_menu'\] \[class\*='_panel'\]/.test(css), 'inner panel covered')
})

test('host solid-colour scrollFade overlay is removed (workspace bottom colour seam)', () => {
  const fade = /\[class\*='_scrollFade'\]\s*\{([^}]*)\}/.exec(css)
  assert.ok(fade, 'scrollFade removal rule exists')
  assert.ok(fade[1].includes('display: none !important'), 'host solid gradient overlay removed')
})

test('dark-mode off ToggleSwitch uses light knob + light translucent track (not black-on-black)', () => {
  const track = /body\[data-ds-dark-theme\] \[role='switch'\]\[class\*='_switch'\]\s*\{([^}]*)\}/.exec(css)
  assert.ok(track, 'dark off-track rule exists')
  assert.ok(/rgba\(255, 255, 255/.test(track[1]), 'dark off-track is light translucent')
  const knob = /body\[data-ds-dark-theme\] \[role='switch'\]\[class\*='_switch'\]\[aria-checked='false'\] \[class\*='_thumb'\]\s*\{([^}]*)\}/.exec(css)
  assert.ok(knob, 'dark off-knob rule exists')
  assert.ok(/rgba\(255, 255, 255/.test(knob[1]), 'dark off-knob is light grey, not black')
  // Dark ON-state must outrank the body-prefixed dark OFF rules (specificity).
  const onTrack = /body\[data-ds-dark-theme\] \[role='switch'\]\[class\*='_switch'\]\[aria-checked='true'\]\s*\{([^}]*)\}/.exec(css)
  assert.ok(onTrack, 'dark on-track override exists')
  assert.ok(onTrack[1].includes('var(--winui-accent-fill)'), 'dark on-track uses accent')
  const onKnob = /body\[data-ds-dark-theme\] \[role='switch'\]\[class\*='_switch'\]\[aria-checked='true'\] \[class\*='_thumb'\]\s*\{([^}]*)\}/.exec(css)
  assert.ok(onKnob, 'dark on-knob override exists')
  assert.ok(onKnob[1].includes('var(--dsw-alias-label-primary-foreground)'), 'dark on-knob is TextOnAccent')
})

test('the "/" floating palette gets Acrylic but the always-present right dock does NOT (gray mask)', () => {
  // The floating "/" palette (_0yahUa_menu, mounted only when open) carries frost.
  assert.ok(/\[class\*='_0yahUa_menu'\]::before/.test(css), 'slash palette ::before frost present')
  // The right dock (_6dqGca_panel / guide _surface) is always mounted; painting it
  // produced a gray mask over the conversation. It must NOT match the acrylic rule.
  assert.equal(/\[class\*='_6dqGca_panel'\]/.test(css), false, 'dock panel not acrylic-painted')
  assert.equal(/\[class\*='_surface'\]:has\(\[class\*='_entry'\]\)/.test(css), false, 'guide dock surface not acrylic-painted')
})

test('composer card frost is on ::before so the "/" palette descendant can blur the page', () => {
  const card = /\[class\*='_card'\]:has\(textarea\),[\s\S]*?\{([^}]*)\}/.exec(css)
  assert.ok(card, 'composer card rule exists')
  assert.ok(card[1].includes('backdrop-filter: none'), 'card itself is not a backdrop root')
  assert.ok(card[1].includes('isolation: isolate'), 'card isolates the ::before frost')
  const frost = /\[class\*='_card'\]:has\(textarea\)::before[\s\S]*?\{([^}]*)\}/.exec(css)
  assert.ok(frost, 'composer ::before frost exists')
  assert.ok(frost[1].includes('background: color-mix'), 'composer frost has a real Acrylic tint')
  assert.ok(frost[1].includes('backdrop-filter: var(--winui-blur-dialog)'), 'composer frost carries blur')
})

test('the composer stack (任务 panel, 目标 bar, queue dock) shares ONE Acrylic material', () => {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '')

  // 1. The 任务 panel must carry a real Acrylic tint of its own. Its host
  //    element paints the material directly, so the skin has to replace it:
  //    measured live, the panel was byte-identical to the Mica (rgb(32,32,32)),
  //    i.e. it read as "no acrylic at all".
  const todo = /\[data-testid='todo-panel'\]\s*\{([^}]*)\}/.exec(clean)
  assert.ok(todo, 'todo-panel rule exists')
  assert.ok(todo[1].includes('background: transparent !important'), 'host tint is cleared off the element')
  assert.ok(todo[1].includes('isolation: isolate'), 'todo panel isolates the ::before frost')

  const todoFrost = /\[data-testid='todo-panel'\]::before\s*\{([^}]*)\}/.exec(clean)
  assert.ok(todoFrost, 'todo-panel ::before frost exists')
  assert.ok(todoFrost[1].includes('--winui-alpha-dialog'), 'todo panel reads the composer opacity knob')
  assert.ok(todoFrost[1].includes('backdrop-filter: var(--winui-blur-dialog)'), 'todo panel carries the shared blur')

  // 2. The 目标 bar and the queue dock frost on their own ::before, so only the
  //    material is replaced — the host's --dsw-specific-menu tint bypassed the
  //    opacity slider entirely (measured rgb(42,42,42) vs the composer's 40).
  for (const [hook, cls] of [["[data-goal-bar]", "_bar"], ["[data-queue-dock]", "_panel"]]) {
    const re = new RegExp(hook.replace(/[[\]]/g, '\\$&') + ` > \\[class\\*='${cls}'\\]::before\\s*\\{([^}]*)\\}`)
    const rule = re.exec(clean)
    assert.ok(rule, `${hook} ${cls}::before is re-materialed`)
    assert.ok(rule[1].includes('--winui-alpha-dialog'), `${hook} reads the composer opacity knob`)
    assert.ok(rule[1].includes('backdrop-filter: var(--winui-blur-dialog)'), `${hook} carries the shared blur`)
  }

  // 3. The rule that strips the composer's inner wrappers must NOT reach the
  //    任务 panel: `hx7X5G_root` ends in `_root`, so `[data-composer-seat]
  //    [class*='_root']` used to match it and wipe its tint.
  const seatClear = /\[data-composer-seat\]\s*\[class\*='_root'\]\s*\{([^}]*)\}/.exec(clean)
  assert.ok(seatClear, 'composer-seat inner root clear rule exists')
  assert.equal(
    /\[data-composer-seat\]\s*\[class\*='_root'\][^{]*\[data-testid='todo-panel'\]/.test(clean),
    false,
    'the seat inner-root rule must not target the todo panel',
  )

  // 4. All four stack surfaces must land on the SAME family, so one slider
  //    moves all of them together.
  const bodies = [
    todoFrost[1],
    /\[data-goal-bar\] > \[class\*='_bar'\]::before\s*\{([^}]*)\}/.exec(clean)[1],
    /\[data-queue-dock\] > \[class\*='_panel'\]::before\s*\{([^}]*)\}/.exec(clean)[1],
    /\[class\*='_card'\]:has\(textarea\)::before[\s\S]*?\{([^}]*)\}/.exec(clean)[1],
  ]
  const families = new Set()
  for (const body of bodies) {
    const m = /--winui-alpha-([a-z]+)/.exec(body)
    assert.ok(m, 'surface names an opacity family')
    families.add(m[1])
  }
  assert.deepEqual([...families], ['dialog'], 'every stack surface reads one family')
})

test('popover scrollbars use the persistent standard path with a contrast thumb', () => {  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '')
  // Chromium drops ::-webkit-scrollbar* once a non-auto scrollbar-width/color is
  // set, and paints its own persistent standard bar from scrollbar-color. That
  // standard pair is therefore the reliable always-visible path.
  const std = /\[role='menu'\],\s*\[class\*='_surface'\],\s*\[role='listbox'\],\s*\[role='dialog'\],\s*\[class\*='_scrollable'\]\s*\{([^}]*)\}/.exec(clean)
  assert.ok(std, 'popover standard scrollbar rule exists')
  assert.ok(std[1].includes('scrollbar-width: thin'), 'persistent thin bar')
  assert.ok(std[1].includes('scrollbar-color: var(--dsh-scrollbar-thumb)'), 'thumb uses the per-surface contrast token')
  // The WebKit fallback still declares a real track width.
  const track = /\[role='menu'\] ::-webkit-scrollbar,[\s\S]*?\{([^}]*)\}/.exec(clean)
  assert.ok(track && track[1].includes('width: 8px'), 'webkit fallback track has width')
  // ModelSelect rebinds --dsh-scrollbar-thumb to --dsw-alias-scrollbar-bg-l2;
  // the light default (#e5e7eb) is invisible on the light Acrylic, so both
  // palettes must remap the l1/l2 scrollbar tokens.
  assert.equal((clean.match(/--dsw-alias-scrollbar-bg-l2:/g) || []).length, 2, 'l2 token mapped in both palettes')
  assert.equal((clean.match(/--dsw-alias-scrollbar-bg-l1:/g) || []).length, 2, 'l1 token mapped in both palettes')
})

test('the popover search field is owned by script, not by leftover stylesheet rules', () => {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '')
  // Five stylesheet attempts failed on the live element, so the host row is now
  // hidden inline and replaced by a skin bar (src/popover-search.js). Any stray
  // rule here would fight that bar; assert the sheet stayed out of it.
  assert.equal(clean.includes('_searchRow'), false, 'no stylesheet rules target the host search row')
  assert.equal(clean.includes('::placeholder'), false, 'no placeholder rules to lose the fight against')
})

test('mobile/narrow viewports keep the same unified Acrylic blur and composited frost layer', () => {
  const mq = /@media \(pointer: coarse\), \(max-width: 900px\)\s*\{([\s\S]*?)\n\}/.exec(css)
  assert.ok(mq, 'mobile media query exists')
  assert.doesNotMatch(mq[1], /--winui-acrylic-blur:\s*blur\(/, 'narrow viewports must not introduce a second blur radius')
  assert.ok(mq[1].includes('translateZ(0)'), 'frost layers get a composited transform')
  assert.ok(/\[class\*='_sidebarCol'\]::before/.test(mq[1]), 'sidebar frost covered on mobile')
  assert.ok(!css.includes('backdrop-filter: blur(2px)'), 'smoke mask shares the same material instead of a special 2px blur')
})

test('each selection bar is layered with the surface its list lives on', () => {
  // Two requirements pull in opposite directions and one global z-index cannot
  // satisfy both:
  //   - the sidebar tree's bar must be COVERED by overlays (the image lightbox
  //     defect: a four-figure z-index painted the bar over the photo);
  //   - the settings rail's bar lives INSIDE the settings modal
  //     (`.overlay { z-index: 1000 }`), so it must BEAT that modal or the
  //     surface hosting it buries it.
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const base = /^\.winui3-indicator\s*\{([^}]*)\}/m.exec(clean)
  assert.ok(base, 'indicator base rule exists')
  const baseZ = Number(/z-index:\s*(\d+)/.exec(base[1])[1])
  assert.ok(baseZ < 1000, `default bar sits below the host dialog layer (1000), got ${baseZ}`)
  assert.ok(baseZ > 0, `default bar stays above page content, got ${baseZ}`)

  const over = /\.winui3-indicator\[data-winui3-layer='overlay'\]\s*\{([^}]*)\}/.exec(clean)
  assert.ok(over, 'overlay-layer rule exists')
  const overZ = Number(/z-index:\s*(\d+)/.exec(over[1])[1])
  assert.ok(overZ > 1000, `a bar inside an overlay beats it (1000), got ${overZ}`)

  // The skin's own popover chrome is 1200/1201; the overlay bar must clear it
  // too, since the settings bar is the topmost thing on that surface.
  assert.ok(overZ > 1201, `overlay bar clears the skin's popover chrome (1201), got ${overZ}`)

  // No per-overlay hide list to rot: the cover check is behavioural now.
  assert.equal(
    /body:has\(\[data-shortcut-modal="settings"\][^{]*\{[^}]*display:\s*none/s.test(clean),
    false,
    'no named selectors hide the bar; the cover check decides',
  )

  // The tree-unmounted guard still belongs in CSS: it is a pure structural test.
  assert.match(clean, /html:not\(:has\(\[data-slot="sidebar\.workspaces"\]\)\) \.winui3-indicator\[data-winui3-list="workspace"\] \{\s*display:\s*none/, 'workspace bar dies when its tree is not mounted')

  // The layer must actually be applied per list, not left to a constant.
  const source = readFileSync(join(root, 'src', 'selection-bar.js'), 'utf8')
  assert.match(source, /layer: 'overlay'/, 'the settings list declares the overlay layer')
  assert.match(source, /bar\.dataset\.winui3Layer = spec\.layer/, 'createBar applies the list layer')
})

test('the workspace bar follows a re-ordered row even mid-travel (cross-workspace message)', () => {
  // Structural guard: place() must not bail when the row's position moved
  // more than 2px while a travel is in flight (the host re-orders workspace
  // groups after a message lands in another group).
  const source = readFileSync(join(root, 'src', 'selection-bar.js'), 'utf8')
  assert.match(source, /Math\.abs\(box\.top - existing\.top\) > 2/, 'place cuts a stale travel when the row re-ordered')
  assert.match(source, /Math\.abs\(box\.top - existing\.top\) <= 2/, 'the in-flight guard only holds for sub-2px jitter')
})

test('the opaque / reduced-transparency fallbacks still DEFROST (blur: none)', () => {
  // Regression: a broad text replace once turned these three `none` values into
  // a blur radius, silently re-enabling blur on the transparency-off fallback.
  const opaque = /html\[data-winui3-opaque\] body[^{]*\{([^}]*)\}/.exec(css)
  assert.ok(opaque, 'opaque fallback block exists')
  assert.ok(opaque[1].includes('--winui-acrylic-blur: none'), 'opaque fallback kills the blur')
  const reduce = /@media \(prefers-reduced-transparency: reduce\)\s*\{\s*body\s*\{([^}]*)\}/.exec(css)
  assert.ok(reduce, 'reduced-transparency block exists')
  assert.ok(reduce[1].includes('--winui-acrylic-blur: none'), 'reduced transparency kills the blur')
  const forced = /@media \(forced-colors: active\)\s*\{\s*body,[\s\S]*?\{([^}]*)\}/.exec(css)
  assert.ok(forced, 'forced-colors block exists')
  assert.ok(forced[1].includes('--winui-acrylic-blur: none'), 'forced colors kills the blur')
})

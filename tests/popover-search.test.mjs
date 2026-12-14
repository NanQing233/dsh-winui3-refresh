/**
 * Guards for the skin's fixed-overlay popover search field.
 *
 * Three layers of history sit behind these assertions:
 *  - the host's own field is invisible by its own stylesheet, and every attempt
 *    to restyle it failed, so the skin draws its own `position: fixed` overlay
 *    (the same technique as the self-drawn scrollbar, the only one measured to
 *    paint on this machine);
 *  - the overlay sits outside the host menu, so it must swallow pointer events or
 *    the menu's "click outside" handler closes it;
 *  - a mirrored text node shows no caret and no selection, so the bar owns a REAL
 *    `<input>` and writes typing back into the host field.
 *
 * The appearance follows WinUI 3's `Common_themeresources_any.xaml`.
 *
 * Run: node --test tests/
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  searchPalette,
  isDarkTheme,
  hostRowStyles,
  barBox,
  layerStyles,
  barStyles,
  labelStyles,
  inputStyles,
  iconStyles,
  clearStyles,
  showsClear,
  TEXTBOX_HEIGHT,
  HOSTLAYER_ATTR,
  BAR_ATTR,
  INPUT_ATTR,
  LABEL_ATTR,
  CLEAR_ATTR,
  HOST_ATTR,
} from '../src/popover-search.js'

const asMap = (pairs) => Object.fromEntries(pairs)
/** Inline literals only, EXCEPT the accent token: a bare `var(--x)` that fails to
 *  resolve voids the declaration, but `var(--x, literal)` paints the fallback —
 *  that is exactly what the accent wants (theme colour now, stock blue if the
 *  Host never answered). */
const litmus = (map) => {
  for (const [property, value] of Object.entries(map)) {
    const text = String(value)
    const varAt = text.indexOf('var(')
    if (varAt === -1) continue
    assert.ok(text.slice(varAt).includes(','), `${property} var() must carry a fallback literal`)
  }
}

test('the host row is made transparent but stays focusable and keeps its slot', () => {
  const map = asMap(hostRowStyles())
  litmus(map)
  // The menu closed once because focusing a `display: none` input does nothing.
  assert.equal(map.display, undefined, 'never display:none — the host focuses this field')
  assert.equal(map.position, undefined, 'the row keeps its layout slot (the overlay parks on it)')
  assert.equal(map.opacity, '0', 'invisible')
  assert.equal(map['pointer-events'], 'none', 'the overlay above owns the clicks')
})

test('the overlay is fixed and pointer-transparent so the app stays usable', () => {
  const map = asMap(layerStyles())
  litmus(map)
  assert.equal(map.position, 'fixed', 'immune to React reconciliation and menu clipping')
  assert.equal(map['pointer-events'], 'none', 'never blocks the app')
  assert.ok(Number(map['z-index']) > 1100, 'above the menu surface (z-index 1100)')
})

test('the bar is parked on the row rectangle and never degenerates', () => {
  const box = barBox({ left: 631, top: 770, width: 294, height: 41 })
  assert.deepEqual(box, { left: 631, top: 770, width: 294, height: TEXTBOX_HEIGHT })
  assert.equal(barBox({ left: 0, top: 0, width: 10, height: 41 }), null, 'too narrow to be the field')
  assert.equal(barBox({ left: 0, top: 0, width: 294, height: 0 }), null, 'collapsed row cannot be parked on')
  assert.equal(barBox(null), null, 'no rect yet')
  assert.equal(barBox({ width: Number.NaN, height: 41 }), null, 'unmeasurable')
  assert.equal(TEXTBOX_HEIGHT, 32, 'WinUI TextBox control height')
})

test('the chrome follows WinUI TextBox tokens in both themes', () => {
  const light = asMap(barStyles(false))
  const dark = asMap(barStyles(true))
  litmus(light)
  litmus(dark)
  assert.equal(light['border-radius'], '4px', 'ControlCornerRadius')
  assert.ok(light.border.startsWith('1px solid rgba('), 'literal 1px stroke')
  assert.equal(light.height, `${TEXTBOX_HEIGHT}px`)
  assert.equal(light['background-color'], 'rgba(255, 255, 255, 0.70)', 'ControlFillColorDefault (light)')
  assert.equal(dark['background-color'], 'rgba(255, 255, 255, 0.0605)', 'ControlFillColorDefault (dark)')
})

test('hover and focus use the WinUI states, not ad-hoc colours', () => {
  const restLight = asMap(barStyles(false, 'rest'))
  const hoverLight = asMap(barStyles(false, 'hover'))
  const focusLight = asMap(barStyles(false, 'focus'))
  assert.equal(hoverLight['background-color'], 'rgba(249, 249, 249, 0.50)', 'ControlFillColorSecondary')
  assert.notEqual(hoverLight['background-color'], restLight['background-color'])
  assert.equal(restLight['box-shadow'], 'none', 'no ring at rest')
  // WinUI focus: accent underline on the bottom edge, inside the stroke.
  // The accent is the painted THEME colour — read the token, never a literal.
  assert.ok(focusLight['box-shadow'].includes('inset 0 -1px 0 0'), 'bottom underline')
  assert.ok(focusLight['box-shadow'].includes('var(--winui-accent-fill'), 'light accent follows the token')
  assert.ok(asMap(barStyles(true, 'focus'))['box-shadow'].includes('var(--winui-accent-fill'), 'dark accent follows the token')
})

test('the real input carries the caret, the selection and Fluent text colour', () => {
  const map = asMap(inputStyles(true))
  litmus(map)
  assert.ok(String(map['caret-color']).startsWith('var(--winui-accent-fill'), 'caret uses the accent token, so it is visible')
  assert.equal(map.color, '#ffffff', 'TextFillColorPrimary (dark)')
  assert.equal(map.background, 'transparent', 'fill belongs to the bar')
  assert.equal(map.border, '0')
  assert.equal(map.outline, 'none')
  assert.equal(map['font-size'], '14px')
  assert.equal(map['line-height'], '20px')
})

test('the placeholder is a label behind the input, in TextFillColorSecondary', () => {
  const map = asMap(labelStyles(false))
  litmus(map)
  assert.equal(map.color, 'rgba(0, 0, 0, 0.6180)')
  assert.equal(map.position, 'absolute', 'does not push the input around')
  assert.equal(map['pointer-events'], 'none', 'clicks reach the input')
  assert.equal(asMap(labelStyles(true)).color, 'rgba(255, 255, 255, 0.7725)')
})

test('the magnifier is 16px and the clear button only exists with text', () => {
  const icon = asMap(iconStyles(false))
  litmus(icon)
  assert.equal(icon.width, '16px', 'AutoSuggestBox 16px glyph')
  const clearRest = asMap(clearStyles(false, false))
  assert.equal(clearRest.width, '20px', 'AutoSuggestBox clear hit area')
  assert.equal(clearRest.background, 'transparent', 'no chrome until hovered')
  assert.notEqual(asMap(clearStyles(false, true)).background, clearRest.background, 'hover raises it')
  assert.equal(showsClear(''), false, 'empty field hides the clear button')
  assert.equal(showsClear('q'), true, 'any text shows it')
  assert.equal(showsClear(undefined), false, 'unreadable value hides it')
})

test('theme detection follows the app attribute, then the OS preference', () => {
  const withAttr = { hasAttribute: (name) => name === 'data-ds-dark-theme' }
  const without = { hasAttribute: () => false }
  assert.equal(isDarkTheme(withAttr, false), true, 'app dark theme wins over the OS light preference')
  assert.equal(isDarkTheme(without, true), true, 'OS dark preference applies when the app has no override')
  assert.equal(isDarkTheme(without, false), false)
})

test('the overlay lives inside the popover so focus never leaves the menu', async () => {
  const { buildBody, installGlobals } = await import('./mini-dom.mjs')
  const document = buildBody([{
    tag: 'div',
    attrs: { class: '_surface_1w4el_1 AIbcXa_menu' },
    children: [{
      tag: 'div',
      attrs: {
        class: 'AIbcXa_searchRow',
        'data-test-left': '631',
        'data-test-top': '770',
        'data-test-width': '294',
        'data-test-height': '41',
      },
      children: [{
        tag: 'span',
        attrs: { class: '_wrap_14sgc_1 AIbcXa_search' },
        children: [{
          tag: 'input',
          attrs: { role: 'searchbox', class: '_input_14sgc_25', placeholder: '搜索模型…' },
        }],
      }],
    }],
  }])
  const restore = installGlobals(document)
  try {
    const { decoratePopoverSearch } = await import('../src/popover-search.js')
    const dispose = decoratePopoverSearch()

    const menu = document.querySelector('[class*="_surface"]')
    const layer = document.querySelector(`[${HOSTLAYER_ATTR}]`)
    assert.ok(layer !== null, 'overlay layer is mounted')
    // Focus inside the popover keeps the host's focus-out handler quiet; on
    // <body> every click blurred the menu and it closed itself.
    assert.equal(layer.parentElement, menu, 'mounted inside the popover, not on body')
    assert.equal(layer.style.getPropertyValue('position'), 'fixed', 'still paints above the menu')
    assert.ok(Number(layer.style.getPropertyValue('z-index')) > 0, 'layer keeps a local stacking order')

    const bar = layer.querySelector(`[${BAR_ATTR}]`)
    assert.equal(bar.style.getPropertyValue('width'), '294px', 'bar spans the host row')
    assert.equal(bar.style.getPropertyValue('height'), '32px', 'WinUI control height')

    const field = bar.querySelector(`[${INPUT_ATTR}]`)
    assert.ok(field !== null, 'the bar owns a real input (a mirror span has no caret)')
    assert.equal(field.style.getPropertyValue('caret-color'), 'var(--winui-accent-fill, rgb(0, 103, 192))', 'caret colour follows the theme token')

    const label = bar.querySelector(`[${LABEL_ATTR}]`)
    assert.equal(label.textContent, '搜索模型…', 'placeholder label carries the host text')
    assert.equal(label.style.getPropertyValue('display'), 'block', 'shown while empty')

    const clear = bar.querySelector(`[${CLEAR_ATTR}]`)
    assert.equal(clear.style.getPropertyValue('display'), 'none', 'hidden while the field is empty')

    const hostInput = document.querySelector('[role="searchbox"]')
    const row = hostInput.closest('[class*="_searchRow"]')
    assert.equal(row.style.getPropertyValue('opacity'), '0', 'host row is transparent, not display:none')

    // The host focuses its own invisible field when drilling in; that focus is
    // redirected to the skin field so the caret is somewhere visible.
    let fieldFocused = 0
    field.focus = () => { fieldFocused += 1 }
    hostInput.focus()
    assert.equal(fieldFocused, 1, 'host focus() is redirected to the skin field')

    // Typing in the skin input must reach the host so its own filtering runs.
    field.value = 'qwen'
    field.dispatch('input')
    assert.equal(hostInput.value, 'qwen', 'typing is written through to the host field')
    assert.equal(label.style.getPropertyValue('display'), 'none', 'placeholder hides once text exists')
    assert.equal(clear.style.getPropertyValue('display'), 'grid', 'clear button appears with text')

    // Focus must be visible: WinUI draws the accent underline.
    field.dispatch('focus')
    assert.ok(bar.style.getPropertyValue('box-shadow').includes('inset 0 -1px 0 0'), 'focus underline is painted')

    // The layer is inside the menu, but its clicks still must not be mistaken for
    // an outside click by any ancestor listener.
    let stopped = 0
    let prevented = 0
    bar.dispatch('mousedown', {
      preventDefault() { prevented += 1 },
      stopPropagation() { stopped += 1 },
      stopImmediatePropagation() {},
    })
    assert.equal(stopped > 0, true, 'stopPropagation must run or the menu closes itself')
    assert.equal(prevented > 0, true, 'the browser default focus move is suppressed')

    dispose()
    assert.equal(document.querySelector(`[${HOSTLAYER_ATTR}]`), null, 'overlay is removed')
    assert.equal(row.style.getPropertyValue('opacity'), '', 'host row is restored')
    // The redirection must be undone: the host keeps whatever focus method it had.
    assert.equal('__winui3Focus' in hostInput, false, 'host focus patch is removed')
  } finally {
    restore()
  }
})

test('markers are stable so a reload can sweep stale nodes', () => {
  assert.equal(HOSTLAYER_ATTR, 'data-winui3-searchbarhost')
  assert.equal(BAR_ATTR, 'data-winui3-searchbar')
  assert.equal(INPUT_ATTR, 'data-winui3-searchinput')
  assert.equal(LABEL_ATTR, 'data-winui3-searchlabel')
  assert.equal(CLEAR_ATTR, 'data-winui3-searchclear')
  assert.equal(HOST_ATTR, 'data-winui3-host-searchrow')
})

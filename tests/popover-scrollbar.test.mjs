/**
 * Guards for the self-drawn popover scroll indicator.
 *
 * Why this module exists at all: this desktop build runs Chromium 152 on
 * Windows 11, where overlay (fluent) scrollbars are the default and ignore
 * every scrollbar-authoring feature. Three CSS attempts (`::-webkit-scrollbar`
 * track, standard `scrollbar-color`, `scrollbar-width: thin`) each left the
 * model list with an invisible bar, so the skin paints its own.
 *
 * The geometry is pinned here because "the bar is too short / does not track"
 * is exactly the class of defect a screenshot cannot prove.
 *
 * Run: node --test tests/
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildBody } from './mini-dom.mjs'
import {
  thumbMetrics,
  isScrollable,
  isPointerOver,
  isSettingsSurface,
  hasLayoutScrollbar,
  pillWidth,
  SB_MIN_HEIGHT,
  SB_WIDTH,
  SB_HOVER_WIDTH,
  SB_HOVER_GUTTER,
  SB_INSET,
} from '../src/popover-scrollbar.js'

test('a non-overflowing container gets no pill at all', () => {
  assert.equal(thumbMetrics(322, 322, 0), null, 'exact fit')
  assert.equal(thumbMetrics(322, 300, 0), null, 'content shorter than the box')
  assert.equal(thumbMetrics(0, 500, 0), null, 'unmeasurable box')
  assert.equal(thumbMetrics(322, 0, 0), null, 'unmeasurable content')
})

test('pill height is the visible fraction, floored so a long list stays visible', () => {
  // 322px viewport over 644px of content: exactly half the list is visible.
  assert.equal(thumbMetrics(322, 644, 0).height, 161)
  // The live model list measured 322 over 10135 — proportionally ~10px, which
  // would be invisible, so the floor takes over.
  assert.equal(thumbMetrics(322, 10135, 0).height, SB_MIN_HEIGHT)
  assert.ok(SB_MIN_HEIGHT >= 24, 'floor is a grabbable-looking 24px')
})

test('pill travel maps scroll progress onto the remaining distance', () => {
  // height 161 in a 322 box leaves 161px of travel.
  assert.equal(thumbMetrics(322, 644, 0).top, 0, 'at the top of the list')
  assert.equal(thumbMetrics(322, 644, 161).top, 81, 'halfway scrolled')
  assert.equal(thumbMetrics(322, 644, 322).top, 161, 'parked at the bottom')
  assert.equal(thumbMetrics(322, 644, 9999).top, 161, 'over-scroll clamps')
  assert.equal(thumbMetrics(322, 644, -50).top, 0, 'under-scroll clamps')
})

test('only real scroll containers with overflow qualify', () => {
  assert.equal(isScrollable({ overflowY: 'auto' }, 322, 10135), true)
  assert.equal(isScrollable({ overflowY: 'scroll' }, 322, 10135), true)
  assert.equal(isScrollable({ overflowY: 'hidden' }, 322, 10135), false, 'clipped, not scrollable')
  assert.equal(isScrollable({ overflowY: 'visible' }, 322, 10135), false)
  assert.equal(isScrollable({ overflowY: 'auto' }, 322, 322), false, 'fits exactly')
  assert.equal(isScrollable(undefined, 322, 10135), false, 'no style resolved')
})

test('pill dimensions match the WinUI scroll pill', () => {
  assert.equal(SB_WIDTH, 3, '3px wide')
  assert.equal(SB_INSET, 4, '4px in from the scroller edge')
})

test('hover only reacts in the bar\u2019s gutter, never while roaming the list', () => {
  // Reported defect: thickening on ANY pointer movement inside the list read as
  // flicker, so the hover region is the right-hand gutter alone.
  const rect = { left: 680, right: 1046, top: 40, bottom: 1199 }
  assert.equal(isPointerOver(rect, 1040, 500), true, 'right on the bar')
  assert.equal(isPointerOver(rect, 1046 - SB_HOVER_GUTTER, 500), true, 'gutter edge is inclusive')
  assert.equal(isPointerOver(rect, 1046 - SB_HOVER_GUTTER - 1, 500), false, 'one pixel inside the list is NOT hover')
  assert.equal(isPointerOver(rect, 700, 500), false, 'middle of the list never thickens')
  assert.equal(isPointerOver(rect, 80, 500), false, 'far left')
  assert.equal(isPointerOver(rect, 1040, 1300), false, 'below the list')
  assert.equal(isPointerOver(rect, 1040, 10), false, 'above the list')
  assert.equal(isPointerOver(null, 1040, 500), false, 'no scroller measured yet')
  assert.equal(isPointerOver(rect, Number.NaN, 500), false, 'unmeasurable pointer')

  assert.equal(pillWidth(false), SB_WIDTH)
  assert.equal(pillWidth(true), SB_HOVER_WIDTH)
  assert.ok(SB_HOVER_WIDTH > SB_WIDTH, 'hover state is visibly thicker')
})

test('the skin pill is skipped when the native bar already takes layout space', () => {
  // 2026-12-16: the model picker showed the native bar AND our pill. Classic
  // scrollbars shrink clientWidth; overlay bars (the only case the pill
  // exists for) take no layout space.
  assert.equal(hasLayoutScrollbar(300, 300), false, 'overlay bar: nothing to replace')
  assert.equal(hasLayoutScrollbar(300, 283), true, 'classic 17px bar is already visible')
  assert.equal(hasLayoutScrollbar(302, 300), false, 'a 2px border is not a scrollbar')
  assert.equal(hasLayoutScrollbar(undefined, 300), false, 'unmeasured stays eligible')
  assert.equal(hasLayoutScrollbar(Number.NaN, 300), false)

  // Wiring: the mount loop must consult it (a full mount needs a layout stand-in).
  const source = readFileSync(new URL('../src/popover-scrollbar.js', import.meta.url), 'utf8')
  assert.match(source, /if \(hasLayoutScrollbar\(el\.offsetWidth, el\.clientWidth\)\) continue/)
})

test('the settings surface is excluded: its native bar is already visible', () => {
  // 2026-12-13: two bars stacked on the settings page. The settings dialog is a
  // normal scroll box, so the skin must not draw its overlay pill there.
  const document = buildBody([{
    tag: 'div',
    attrs: { 'data-shortcut-modal': 'settings', role: 'dialog' },
    children: [{
      tag: 'div',
      attrs: { class: 'x_scrollable' },
      children: [{ tag: 'div', attrs: { class: 'y_surface' }, children: ['row'] }],
    }],
  }, {
    tag: 'div',
    attrs: { role: 'menu' },
    children: [{ tag: 'div', attrs: { class: 'z_list' }, children: ['item'] }],
  }])
  const [inside, nested, menu] = [
    document.querySelector('[data-shortcut-modal="settings"]'),
    document.querySelector('.y_surface'),
    document.querySelector('[role="menu"]'),
  ]
  assert.equal(isSettingsSurface(inside), true, 'the modal itself')
  assert.equal(isSettingsSurface(nested), true, 'anything inside it')
  assert.equal(isSettingsSurface(menu), false, 'a popup menu keeps its pill')
  assert.equal(isSettingsSurface(null), false)

  // Wiring: the mount loop must actually consult the predicate. Driving it
  // through mountPopoverScrollbar needs a full layout stand-in, so the call
  // site is pinned in the source instead (same approach as the selection
  // bar's refresh wiring).
  const source = readFileSync(new URL('../src/popover-scrollbar.js', import.meta.url), 'utf8')
  assert.match(source, /if \(isSettingsSurface\(root\)\) continue/,
    'findScroller skips settings surfaces')
})

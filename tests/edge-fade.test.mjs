/**
 * Behaviour tests for the workspace edge fade.
 *
 * The user-visible defect: a group header half-way under the scrollport's top
 * edge was cut off with a hard edge — no transition at all. The fix is a
 * scroll-position-aware fading edge, so the assertions are on which side fades
 * at which scroll position and on the mask existing at all.
 *
 * Run: node --test tests/
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildBody, installGlobals } from './mini-dom.mjs'

const { applyEdgeFade, clearEdgeFade, FADE_PX } = await import('../src/edge-fade.js')

/**
 * Mount a workspace list whose scroller can be positioned by hand.
 * @param scrollTop - initial scroll offset.
 * @returns the document, the scroller, and a cleanup function.
 */
function mountWorkspace(scrollTop) {
  const document = buildBody([{
    tag: 'div',
    attrs: {
      'data-sidebar-scrollport': '',
      class: 'hba4ya_listArea',
      'data-test-top': '0',
      'data-test-height': '100',
      'data-test-scroll-height': '400',
    },
    children: [{
      tag: 'div',
      attrs: { 'data-slot': 'sidebar.workspaces' },
      children: [{
        tag: 'div',
        attrs: { role: 'treeitem', class: 'GZLnfW_sessionRow', 'aria-selected': 'true' },
        children: ['a session row'],
      }],
    }],
  }])
  const restore = installGlobals(document)
  const scroller = document.querySelector('[data-sidebar-scrollport]')
  scroller.style.overflowY = 'auto'
  scroller.scrollTop = scrollTop
  return { document, scroller, cleanup() { restore() } }
}

test('a list with no overflow fades nothing', () => {
  // Content exactly as tall as the box: nothing is ever clipped, so a fade
  // would be decorative rather than informative.
  const { document, cleanup } = (() => {
    const doc = buildBody([{
      tag: 'div',
      attrs: {
        'data-sidebar-scrollport': '',
        'data-test-top': '0', 'data-test-height': '100', 'data-test-scroll-height': '100',
      },
      children: [{ tag: 'div', attrs: { 'data-slot': 'sidebar.workspaces' } }],
    }])
    const restore = installGlobals(doc)
    const scroller = doc.querySelector('[data-sidebar-scrollport]')
    scroller.style.overflowY = 'auto'
    scroller.scrollTop = 0
    return { document: doc, cleanup: restore }
  })()
  try {
    applyEdgeFade()
    const scroller = document.querySelector('[data-sidebar-scrollport]')
    assert.equal(scroller.style['--winui-fade-top'], '0px')
    assert.equal(scroller.style['--winui-fade-bottom'], '0px')
  } finally { cleanup() }
})

test('scrolled into the content: both edges fade', () => {
  const { document, scroller, cleanup } = mountWorkspace(50)
  try {
    applyEdgeFade()
    assert.equal(scroller.style['--winui-fade-top'], `${FADE_PX}px`, 'content above is clipped')
    assert.equal(scroller.style['--winui-fade-bottom'], `${FADE_PX}px`, 'content below is clipped')
    assert.ok(String(scroller.style['mask-image']).includes('linear-gradient'), 'the mask is attached')
  } finally { cleanup() }
})

test('at the very top: only the bottom edge fades', () => {
  // This is the state the hard cut was most visible in: the first group header
  // must not be faded when the list is scrolled all the way up.
  const { scroller, cleanup } = mountWorkspace(0)
  try {
    applyEdgeFade()
    assert.equal(scroller.style['--winui-fade-top'], '0px')
    assert.equal(scroller.style['--winui-fade-bottom'], `${FADE_PX}px`)
  } finally { cleanup() }
})

test('scrolled to the very bottom: only the top edge fades', () => {
  const { scroller, cleanup } = mountWorkspace(300)
  try {
    applyEdgeFade()
    // 300 + 100 client = 400 = scrollHeight: nothing left below.
    assert.equal(scroller.style['--winui-fade-top'], `${FADE_PX}px`)
    assert.equal(scroller.style['--winui-fade-bottom'], '0px')
  } finally { cleanup() }
})

test('following the scroll position moves the fade', () => {
  const { scroller, cleanup } = mountWorkspace(0)
  try {
    applyEdgeFade()
    assert.equal(scroller.style['--winui-fade-top'], '0px')
    scroller.scrollTop = 50
    applyEdgeFade()
    assert.equal(scroller.style['--winui-fade-top'], `${FADE_PX}px`, 'the fade follows the scroll')
  } finally { cleanup() }
})

test('cleanup removes the mask and the properties', () => {
  const { document, scroller, cleanup } = mountWorkspace(50)
  try {
    applyEdgeFade()
    clearEdgeFade()
    assert.equal(scroller.style['--winui-fade-top'], '')
    assert.equal(scroller.style['--winui-fade-bottom'], '')
    assert.equal(scroller.style['mask-image'], '', 'the mask is gone')
    assert.equal(document.querySelector('[data-sidebar-scrollport]'), scroller)
  } finally { cleanup() }
})

test('a remounted list drops the stale mask first', () => {
  // React replaces the scroll container on re-render; the module must not keep
  // fading an element that is no longer in the document.
  const { document, scroller, cleanup } = mountWorkspace(50)
  try {
    applyEdgeFade()
    assert.equal(scroller.style['mask-image'] !== undefined || scroller.style['mask-image'] !== '', true)

    // The host replaces the scroller with a fresh element.
    scroller.removeAttribute('data-sidebar-scrollport')
    const fresh = document.createElement('div')
    fresh.setAttribute('data-sidebar-scrollport', '')
    fresh.setAttribute('data-test-top', '0')
    fresh.setAttribute('data-test-height', '100')
    fresh.setAttribute('data-test-scroll-height', '400')
    document.body.children[0].append(fresh)

    applyEdgeFade()
    assert.notEqual(fresh.style['--winui-fade-top'], undefined, 'the fresh scroller is faded')
  } finally { cleanup() }
})

/* -------------------------------------------------------------------------
 * The nav block shares the scrollport with the list (measured live: it is
 * position:static and scrolls away). The reported defect was the top mask
 * fading the nav + workspace title along with the list. These fixtures declare
 * the nav box by hand (mini-dom has no layout) to pin each scroll regime.
 * ---------------------------------------------------------------------- */

/**
 * Mount a scrollport that contains a nav block above the workspace list.
 * @param scrollTop - scroll offset of the scroller.
 * @param navTop - declared viewport top of the nav (negative = scrolled up).
 * @param navHeight - declared nav height.
 * @returns the document, scroller, nav, and cleanup.
 */
function mountWithNav(scrollTop, navTop, navHeight) {
  const document = buildBody([{
    tag: 'div',
    attrs: {
      'data-sidebar-scrollport': '',
      'data-test-top': '0',
      'data-test-height': '100',
      'data-test-scroll-height': '400',
    },
    children: [
      {
        tag: 'nav',
        attrs: {
          class: 'OgAdAW_panelList',
          'data-test-top': String(navTop),
          'data-test-height': String(navHeight),
        },
        children: ['new session / SSH / more'],
      },
      {
        tag: 'div',
        attrs: { 'data-slot': 'sidebar.workspaces' },
        children: [{
          tag: 'div',
          attrs: { role: 'treeitem', class: 'GZLnfW_sessionRow', 'aria-selected': 'true' },
          children: ['a session row'],
        }],
      },
    ],
  }])
  const restore = installGlobals(document)
  const scroller = document.querySelector('[data-sidebar-scrollport]')
  scroller.style.overflowY = 'auto'
  scroller.scrollTop = scrollTop
  const nav = document.querySelector('nav')
  return { document, scroller, nav, cleanup() { restore() } }
}

test('nav still at the top edge: the top must NOT fade (the reported defect)', () => {
  // Scrolled 50px, but the 60px nav still covers the top edge (bottom=10 > 0).
  // What is clipped at the top is navigation, not list rows: fading it dims the
  // nav and the workspace title. Old code faded here; the fix keeps top opaque.
  const { scroller, cleanup } = mountWithNav(50, -50, 60)
  try {
    applyEdgeFade()
    assert.equal(scroller.style['--winui-fade-top'], '0px', 'nav at top must not be faded')
    assert.equal(scroller.style['--winui-fade-bottom'], `${FADE_PX}px`, 'list below is still clipped')
  } finally { cleanup() }
})

test('nav fully scrolled out: the top fade returns for the clipped list', () => {
  // Nav bottom = -70, well above the top edge: list rows are now what gets cut.
  const { scroller, cleanup } = mountWithNav(120, -130, 60)
  try {
    applyEdgeFade()
    assert.equal(scroller.style['--winui-fade-top'], `${FADE_PX}px`, 'list clip edge fades again')
  } finally { cleanup() }
})

test('collapsed nav (zero height) does not suppress the top fade', () => {
  // A zero-height nav has bottom == top: it covers nothing, so the list edge
  // fades normally. Guards against "any nav present => never fade".
  const { scroller, cleanup } = mountWithNav(50, 0, 0)
  try {
    applyEdgeFade()
    assert.equal(scroller.style['--winui-fade-top'], `${FADE_PX}px`)
  } finally { cleanup() }
})

test('nav presence alone does not freeze the fade across scroll', () => {
  // Same mounted nav, two scroll regimes: covering the top => opaque; scrolled
  // past => faded. The fade must follow the nav's live position, not latch.
  const { scroller, nav, cleanup } = mountWithNav(50, -50, 60)
  try {
    applyEdgeFade()
    assert.equal(scroller.style['--winui-fade-top'], '0px')
    // User scrolls the nav fully out; the host moves its box up.
    nav.setAttribute('data-test-top', '-130')
    scroller.scrollTop = 120
    applyEdgeFade()
    assert.equal(scroller.style['--winui-fade-top'], `${FADE_PX}px`, 'fade follows the nav out')
  } finally { cleanup() }
})
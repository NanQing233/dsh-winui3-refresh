/**
 * Edge fade for the workspace list.
 *
 * The scrollport clips rows with a hard cut: a group header half-way under the
 * top edge just stops, which reads as a rendering fault rather than as
 * scrolling. Windows 11's own lists solve this with a *scroll-position-aware*
 * fading edge — a short gradient appears on a side only while content is
 * actually cut off there, and disappears once the list is scrolled to that end.
 * A static gradient would fade the first row even at scroll-top, so the mask
 * has to follow the scroll position.
 *
 * The mask lives on the scroll container as inline styles and two custom
 * properties, so the stylesheet needs no new selectors and cleanup is a
 * property removal. Extracted from `client-body.js` for the same reason as the
 * other modules here: `tests/` imports it directly and `build.mjs` inlines it.
 */

/** How far the fade runs, in pixels. */
const FADE_PX = 24

/**
 * The gradient. Both stops are driven by the custom properties, so with a side
 * at 0px the transition has zero length and that edge stays fully opaque.
 */
const FADE_MASK = [
  'linear-gradient(to bottom,',
  'transparent 0,',
  '#000 var(--winui-fade-top, 0px),',
  '#000 calc(100% - var(--winui-fade-bottom, 0px)),',
  'transparent 100%)',
].join(' ')

/** The element currently carrying the mask, so cleanup can find it again. */
let attached = null

/**
 * Find the element that scrolls the workspace list.
 * @returns the scroller, or undefined when the list is not mounted.
 */
function findScroller() {
  if (typeof document === 'undefined' || document === null) return undefined
  const explicit = document.querySelector('[data-sidebar-scrollport]')
  if (explicit !== null) return explicit
  const anchor = document.querySelector('[data-slot="sidebar.workspaces"]')
  if (anchor === null) return undefined
  for (let node = anchor.parentElement; node !== null; node = node.parentElement) {
    const overflow = typeof getComputedStyle === 'function'
      ? getComputedStyle(node).overflowY
      : 'visible'
    if (overflow === 'auto' || overflow === 'scroll') return node
  }
  return undefined
}

/**
 * The navigation block that shares the scrollport with the workspace list.
 *
 * Measured live (2026-11): `NAV.…_panelList` is `position: static` and scrolls
 * away with the content — it is NOT a fixed header. It holds the new-session /
 * SSH / more controls, and the workspace list (`…_regionArea`) follows it. So
 * while any of the nav is still at the top edge, what the scrollport clips
 * there is navigation, not list rows.
 * @param scroller - the scrolling element.
 * @returns the nav element, or null when the host mounts none.
 */
function findNav(scroller) {
  return scroller.querySelector('nav') ?? scroller.querySelector("[class*='_panelList']")
}

/**
 * Decide the two fade heights for a scroll position.
 * @param scroller - the scrolling element.
 * @returns `{ top, bottom }` in pixels; both 0 when nothing is clipped.
 */
function fadeFor(scroller) {
  const nav = findNav(scroller)
  // The reported defect: the top mask faded the nav block and the workspace
  // title along with the list. The fading edge belongs to the *list's* clip
  // edge only. While the nav still covers the top edge, the clipped content is
  // navigation, so the top stays opaque; once the nav has scrolled fully out
  // and list rows are what gets cut, the top fade returns.
  const navAtTop = nav !== null
    && nav.getBoundingClientRect().bottom > scroller.getBoundingClientRect().top + 1
  const top = !navAtTop && scroller.scrollTop > 2 ? FADE_PX : 0
  const bottom = scroller.scrollTop + scroller.clientHeight < scroller.scrollHeight - 2
    ? FADE_PX
    : 0
  return { top, bottom }
}

/**
 * Re-measure and publish the fade. Cheap enough to run on every scroll frame:
 * two property writes against an element that is already changing.
 */
function applyEdgeFade() {
  const scroller = findScroller()
  if (scroller === undefined) {
    clearEdgeFade()
    return
  }
  if (attached !== null && attached !== scroller) {
    // The list was remounted: drop the stale mask before re-attaching.
    clearEdgeFade()
  }
  const { top, bottom } = fadeFor(scroller)
  scroller.style.setProperty('--winui-fade-top', `${top}px`)
  scroller.style.setProperty('--winui-fade-bottom', `${bottom}px`)
  // Inline, so no stylesheet selector has to survive a class-name change. Both
  // spellings go through setProperty so cleanup removes exactly what it wrote.
  scroller.style.setProperty('-webkit-mask-image', FADE_MASK)
  scroller.style.setProperty('mask-image', FADE_MASK)
  attached = scroller
}

/**
 * Remove the mask and the two properties from the attached scroller.
 */
function clearEdgeFade() {
  if (attached === null) return
  attached.style.removeProperty('--winui-fade-top')
  attached.style.removeProperty('--winui-fade-bottom')
  attached.style.removeProperty('-webkit-mask-image')
  attached.style.removeProperty('mask-image')
  attached = null
}

/** The fade height, for tests and for future tuning from the settings page. */
export { FADE_PX, applyEdgeFade, clearEdgeFade }


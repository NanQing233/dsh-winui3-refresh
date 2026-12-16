/**
 * Persistent scroll indicator for popover scrollers.
 *
 * Why the plugin draws this itself instead of styling the native bar: this
 * desktop build runs Chromium 152 on Windows 11, where **overlay (fluent)
 * scrollbars are the default and ignore every scrollbar-authoring feature** —
 * `::-webkit-scrollbar*` rules are dropped, and `scrollbar-width` /
 * `scrollbar-color` are not honoured either. Measured consequence: three
 * successive CSS attempts (custom webkit track, standard `scrollbar-color`,
 * `scrollbar-width: thin`) all left the model list with an invisible bar,
 * because the engine only paints it while the pointer is moving over it.
 *
 * So the skin paints a WinUI pill of its own, positioned from the scroller's
 * live geometry (the same `position: fixed` overlay pattern the selection bar
 * already uses). It is display-only: not draggable, never intercepts pointer
 * events, and disappears the moment the popover closes.
 */

/** WinUI NavigationView-adjacent scroll pill: 3px wide, 4px end inset. */
const SB_WIDTH = 3
/** Hovering the list widens the pill, exactly like the native overlay bar. */
const SB_HOVER_WIDTH = 6
/** Only the bar's own gutter triggers the hover state, not the whole list. */
const SB_HOVER_GUTTER = 14
const SB_MIN_HEIGHT = 24
const SB_INSET = 4

/** Attribute marking the bar this module owns. */
const SB_ATTR = 'data-winui3-popover-scrollbar'

/**
 * Pure geometry for the pill.
 *
 * Height is proportional to the visible fraction and floored so a very long
 * list still shows a grabbable-looking pill; `top` is the scroll progress
 * mapped onto the remaining travel.
 * @param clientHeight - visible height of the scroller.
 * @param scrollHeight - full content height.
 * @param scrollTop - current scroll offset.
 * @returns `{ height, top }` in pixels relative to the scroller's top, or null
 *   when the content does not overflow (nothing to indicate).
 */
function thumbMetrics(clientHeight, scrollHeight, scrollTop) {
  if (!(clientHeight > 0) || !(scrollHeight > 0)) return null
  if (scrollHeight <= clientHeight + 1) return null
  const height = Math.max(SB_MIN_HEIGHT, Math.round((clientHeight / scrollHeight) * clientHeight))
  const travel = Math.max(0, clientHeight - height)
  const maxScroll = Math.max(1, scrollHeight - clientHeight)
  const progress = Math.min(1, Math.max(0, scrollTop / maxScroll))
  return { height, top: Math.round(travel * progress) }
}

/**
 * Pure predicate: is this element a scroller that should carry the pill?
 * @param style - a computed style object (`overflowY` is read).
 * @param clientHeight - visible height.
 * @param scrollHeight - content height.
 * @returns whether the element overflows vertically with a scroll container.
 */
function isScrollable(style, clientHeight, scrollHeight) {
  if (style === undefined || style === null) return false
  if (style.overflowY !== 'auto' && style.overflowY !== 'scroll') return false
  return scrollHeight > clientHeight + 4
}

/**
 * Pure predicate: does the native scrollbar already occupy layout space?
 *
 * Classic (non-overlay) scrollbars shrink `clientWidth` relative to
 * `offsetWidth`; overlay bars take none. When the native bar is laid out it is
 * already visible, so the skin's pill would be a second bar beside it
 * (2026-12-16: the model picker showed both). Only overlay bars need the pill.
 * @param offsetWidth - the element's border-box width (undefined when unmeasured).
 * @param clientWidth - its content width, excluding the scrollbar.
 * @returns whether a layout scrollbar is present.
 */
function hasLayoutScrollbar(offsetWidth, clientWidth) {
  if (!Number.isFinite(offsetWidth) || !Number.isFinite(clientWidth)) return false
  return offsetWidth - clientWidth > 2
}

/**
 * Pure predicate: is the pointer over the bar's own gutter?
 *
 * The native overlay bar does NOT thicken while the pointer roams the list —
 * only when it reaches the bar. Measured complaint: thickening on any in-list
 * pointer movement reads as the bar flickering, so the hover region is the
 * right-hand gutter, not the whole rect.
 * @param rect - the scroller's viewport rect.
 * @param x - pointer client x.
 * @param y - pointer client y.
 * @param gutter - gutter width from the right edge (default 14px).
 * @returns whether the pointer is in the gutter.
 */
function isPointerOver(rect, x, y, gutter = SB_HOVER_GUTTER) {
  if (rect === undefined || rect === null) return false
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false
  if (y < rect.top || y > rect.bottom) return false
  return x <= rect.right && x >= rect.right - gutter
}

/**
 * Pure: the pill's width for a hover state.
 * @param hovering - whether the pointer is over the list.
 * @returns the width in px.
 */
function pillWidth(hovering) {
  return hovering ? SB_HOVER_WIDTH : SB_WIDTH
}

/**
 * The outermost popover scrollers the pill may attach to.
 * Hashed class names make a stable list impossible, so the ARIA/role hooks
 * plus the `scrollable` convention the host uses are matched instead.
 */
const POPOVER_QUERY = [
  '[role="menu"]',
  '[role="listbox"]',
  '[role="dialog"]',
  '[class*="_surface"]',
  '[class*="_scrollable"]',
].join(',')

/**
 * Whether a popover root belongs to the settings surface.
 *
 * The settings dialog is a normal scroll box whose native bar is already
 * visible, so the skin's overlay pill would stack a second bar beside it
 * (2026-12-13 user report). Named by the host attribute the rest of the skin
 * already keys on, not by a hashed class.
 * @param element - a popover root.
 * @returns whether it sits inside the settings modal.
 */
function isSettingsSurface(element) {
  if (element === undefined || element === null) return false
  if (typeof element.closest !== 'function') return false
  return element.closest('[data-shortcut-modal="settings"]') !== null
}

/**
 * Mount the indicator. Returns its dispose function.
 * @returns cleanup callback.
 */
function mountPopoverScrollbar() {
  if (typeof document === 'undefined' || document.body === null) return () => {}

  let host = null
  let pill = null
  let raf = 0
  let hovering = false
  let lastRect = null

  const ensure = () => {
    if (host !== null) return
    host = document.createElement('div')
    host.setAttribute(SB_ATTR, '')
    host.style.cssText = [
      'position: fixed',
      'left: 0',
      'top: 0',
      'width: 0',
      'height: 0',
      'pointer-events: none',
      'z-index: 1200',
      'opacity: 0',
      'transition: opacity 120ms ease',
    ].join(';')
    pill = document.createElement('div')
    pill.style.cssText = [
      'position: absolute',
      `width: ${SB_WIDTH}px`,
      'border-radius: 999px',
      'background: var(--dsh-scrollbar-thumb)',
      'transition: width 100ms ease, background-color 100ms ease',
    ].join(';')
    host.appendChild(pill)
    document.body.appendChild(host)
  }

  /** The last visible overflowing scroller inside a popover, if any. */
  const findScroller = () => {
    const roots = document.querySelectorAll(POPOVER_QUERY)
    let found = null
    for (const root of roots) {
      // The settings dialog already shows the native bar; drawing ours there
      // stacks two bars (2026-12-13).
      if (isSettingsSurface(root)) continue
      const style = getComputedStyle(root)
      if (style.display === 'none' || style.visibility === 'hidden') continue
      for (const el of [root, ...root.querySelectorAll('*')]) {
        const own = el.getBoundingClientRect()
        if (own.width < 40 || own.height < 30) continue
        // A laid-out native bar is already visible: drawing ours beside it
        // gives two bars (the model picker overlap).
        if (hasLayoutScrollbar(el.offsetWidth, el.clientWidth)) continue
        if (isScrollable(getComputedStyle(el), el.clientHeight, el.scrollHeight)) found = { el, rect: own }
      }
    }
    return found
  }

  const place = () => {
    ensure()
    const target = findScroller()
    lastRect = target === null ? null : target.rect
    if (target === null || pill === null) {
      host.style.opacity = '0'
      return
    }
    const metrics = thumbMetrics(target.el.clientHeight, target.el.scrollHeight, target.el.scrollTop)
    if (metrics === null) {
      host.style.opacity = '0'
      return
    }
    const width = pillWidth(hovering)
    host.style.opacity = '1'
    host.style.transform = `translate(${Math.round(target.rect.right - SB_INSET - width)}px, ${Math.round(target.rect.top + metrics.top)}px)`
    pill.style.width = `${width}px`
    pill.style.height = `${metrics.height}px`
    pill.style.background = hovering
      ? 'var(--dsh-scrollbar-thumb-hover)'
      : 'var(--dsh-scrollbar-thumb)'
  }

  const schedule = () => {
    if (raf !== 0) return
    raf = requestAnimationFrame(() => {
      raf = 0
      place()
    })
  }

  const observer = new MutationObserver(schedule)

  // Native overlay bars thicken while the pointer is anywhere over the list,
  // so hover state is read from the scroller's rect, not from the pill (which
  // stays pointer-transparent).
  const onPointerMove = (event) => {
    const next = isPointerOver(lastRect, event.clientX, event.clientY)
    if (next === hovering) return
    hovering = next
    schedule()
  }

  observer.observe(document.body, { childList: true, subtree: true })
  document.addEventListener('scroll', schedule, { capture: true, passive: true })
  document.addEventListener('pointermove', onPointerMove, { capture: true, passive: true })
  window.addEventListener('resize', schedule)
  schedule()

  return () => {
    observer.disconnect()
    document.removeEventListener('scroll', schedule, { capture: true })
    document.removeEventListener('pointermove', onPointerMove, { capture: true })
    window.removeEventListener('resize', schedule)
    if (raf !== 0) cancelAnimationFrame(raf)
    if (host !== null) host.remove()
    host = null
    pill = null
    lastRect = null
  }
}

/** Remove bars left behind by a previous module instance (plugin reloads). */
function sweepPopoverScrollbars() {
  if (typeof document === 'undefined' || document.body === null) return
  for (const stale of document.querySelectorAll(`[${SB_ATTR}]`)) stale.remove()
}

export {
  SB_WIDTH,
  SB_HOVER_WIDTH,
  SB_HOVER_GUTTER,
  SB_MIN_HEIGHT,
  SB_INSET,
  thumbMetrics,
  isScrollable,
  isPointerOver,
  isSettingsSurface,
  hasLayoutScrollbar,
  pillWidth,
  mountPopoverScrollbar,
  sweepPopoverScrollbars,
}

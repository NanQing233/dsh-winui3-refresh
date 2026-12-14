/* -------------------------------------------------------------------------
 * Selection bar
 *
 * The native presenter keeps exactly ONE bar per NavigationView and, on
 * selection change, plays four animations over 600 ms:
 *   Offset.Y   steps from the old item to the new one at exactly 1/3 (200 ms),
 *              holding the old value until then (`StepEasingFunction` with
 *              `IsFinalStepSingleFrame`),
 *   Scale.Y    eases 1 -> |Δ|/16 + 1 on curve1 for the first 200 ms, then back
 *              to 1 on curve2 for the remaining 400 ms,
 *   CenterPoint.Y moves to 16, so the stretch grows downward from the old top,
 *   Opacity    1 -> 1 -> 0 on the outgoing bar.
 * The net effect is: stretch, then step, then contract — the bar's *bottom*
 * edge is numerically constant from 200 ms to 600 ms. A spring cannot do that,
 * which is why there is no spring here either.
 *
 * ONE BAR PER LIST is the invariant this module has to hold. The workspace
 * tree nests its selection inside three overlapping containers (the
 * `sidebar.workspaces` slot anchor, the `_listArea` scroller, and one
 * `_groupSection` per workspace), so a "put a bar in the active row's nearest
 * container" design draws the same bar once per nesting level — that is the
 * defect this shape removes. Instead each *list* is resolved to a single
 * bar host, owned by a Map keyed by the list, and the bar itself is
 * `position: fixed`, placed in viewport coordinates. No host element is
 * injected into and no containing block has to be found, so nesting depth
 * cannot multiply the bar.
 * ---------------------------------------------------------------------- */

/** The two curves, verbatim from NavigationView.cpp's AnimateSelectionChanged:
 *  c_frame1point1/2 = (0.9,0.1)/(1.0,0.2) and c_frame2point1/2 = (0.1,0.9)/(0.2,1.0).
 *  These are Fluent's curveAccelerateMax / curveDecelerateMax. */
const CURVE_1 = 'cubic-bezier(0.9, 0.1, 1, 0.2)'
const CURVE_2 = 'cubic-bezier(0.1, 0.9, 0.2, 1)'

/** Full travel duration, and the fraction at which the position steps. */
const TRAVEL_MS = 600
const STEP_FRACTION = 1 / 3

/** WinUI's NavigationViewSelectionIndicatorHeight / -Width / -Radius. */
const BAR_HEIGHT = 16
const BAR_WIDTH = 3

/** How long a cleared bar's last painted geometry stays eligible for a
 *  reappearance travel. New-session creation can briefly unmount the selected
 *  row while the host reorders a reused blank session; without this grace the
 *  rebuilt bar takes the "first appearance" branch and flashes into place. */
const REAPPEAR_MS = 600

/**
 * Whether a portalled overlay is currently painted over the given row.
 *
 * This is the single place the question is answered, so the shipped rule and
 * the tests cannot drift apart. It asks the browser what is actually under the
 * row's leading edge — where the bar is drawn — instead of matching a list of
 * known overlay selectors. A new host surface (the image lightbox was the one
 * that shipped without an entry) is covered automatically as long as it marks
 * itself as a dialog or a menu.
 *
 * Only `elementFromPoint` can answer this, so a DOM double that lacks it
 * reports "not covered": the fallback keeps unit tests running, and the
 * browser test is what actually exercises the real path.
 * @param row - the selected row.
 * @returns whether a modal/menu overlay covers the row.
 */
function isCoveredByOverlay(row) {
  if (typeof document === 'undefined' || document === null) return false
  if (typeof document.elementFromPoint !== 'function') return false
  const own = row.getBoundingClientRect()
  if (own.width === 0 || own.height === 0) return false
  // The bar sits at the row's leading edge; probe just inside the row.
  const x = own.left + 2
  const y = own.top + own.height / 2
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false
  const top = document.elementFromPoint(x, y)
  if (top === null || top === undefined) return false
  // The bar itself is pointer-events:none, so anything returned here is painted
  // either on the row or on an overlay above it.
  if (typeof top.closest !== 'function') return false
  return top.closest('[aria-modal="true"], [role="dialog"], [role="alertdialog"]') !== null
    || top.closest('[role="menu"]') !== null
}

/**
 * The two lists this skin draws a bar in. Each entry is one *logical* list
 * with a way to find its selected row; the row itself carries the geometry,
 * so no container math (and no nesting) is involved.
 */
const LISTS = [
  {
    key: 'workspace',
    // One selected session row in the sidebar tree. `aria-selected` also
    // appears on the conversation's view tabs, which are not a list selection,
    // so the row is anchored on the tree viewport and on the selected class.
    active: () => document.querySelector(
      '[data-slot="sidebar.workspaces"] [role="treeitem"][aria-selected="true"]',
    ),
    /**
     * Whether the sidebar tree is being covered by something the bar must not
     * float above — a portalled dialog/modal (the image lightbox, the settings
     * modal, a confirmation sheet), or a menu overlay.
     *
     * This replaces the old "list every modal by selector" approach. That list
     * is why the bar kept surviving new surfaces: the image lightbox shipped
     * with `role="dialog" aria-modal="true"` and nobody added it, so the bar
     * painted over the photo. Anything portalled to the body and marked
     * modal-ish now counts automatically — new dialogs need no CSS edit.
     *
     * The probe point is the leading edge of the tree, which is where the bar
     * lives; the sidebar's own Acrylic layer (`_sidebarCol::before`) is
     * `pointer-events: none`, so it can never register as a cover.
     * @param row - the selected row.
     * @returns whether a modal overlay currently covers the sidebar.
     */
    covered: (row) => isCoveredByOverlay(row),
  },
  {
    key: 'settings',
    // The settings rail's current cell. The host writes `aria-current="true"`
    // on it (SettingsRoot.tsx), which is the only stable hook: the class names
    // are CSS-module hashes.
    active: () => document.querySelector('[data-shortcut-modal="settings"] nav button[aria-current="true"]'),
    // This list lives INSIDE the settings modal (`.overlay { z-index: 1000 }`),
    // so its bar has to beat that overlay — otherwise the modal the rail
    // belongs to would bury its own indicator. The stylesheet maps this to a
    // higher layer than the sidebar bar, which must stay under overlays.
    layer: 'overlay',
  },
]

/**
 * One bar per list, keyed by the list key.
 *
 * A `Map` (not a `WeakMap`) because the module iterates it to clear lists that
 * lost their selection; entries are dropped as soon as that happens.
 * @type {Map<string, { bar: HTMLElement, top: number, left: number, animation?: Animation }>}
 */
const bars = new Map()

/**
 * Last painted geometry of bars that were cleared because the selected row was
 * transiently missing. Keyed like `bars`; consumed by `place()` when the same
 * list reappears within {@link REAPPEAR_MS}.
 * @type {Map<string, { top: number, height: number, left: number, at: number }>}
 */
const pending = new Map()

/**
 * The row's viewport box, which is the bar's coordinate space.
 * @param row - the selected row.
 * @returns `{ top, left }` in viewport pixels, or undefined when unmeasurable.
 */
function boxOf(row) {
  const own = row.getBoundingClientRect()
  if (own.height === 0 || own.width === 0) return undefined
  const style = typeof getComputedStyle === 'function' ? getComputedStyle(row) : undefined
  // WinUI insets the bar 4px from the pane's leading edge. A row that paints a
  // transparent leading border already reserves that inset, so start inside it.
  const border = style === undefined ? 0 : Number.parseFloat(style.borderInlineStartWidth) || 0
  return {
    top: own.top + (own.height - BAR_HEIGHT) / 2,
    left: own.left + border,
  }
}

/**
 * Whether the row is inside its scrollport, so the bar is not painted over
 * unrelated content when the list scrolls the selected row out of view.
 * @param row - the selected row.
 * @returns the row's visible geometry, or undefined when it is fully clipped.
 */
function visibleBoxOf(row) {
  const box = boxOf(row)
  if (box === undefined) return undefined
  let scroller
  for (let parent = row.parentElement; parent !== null; parent = parent.parentElement) {
    const overflow = typeof getComputedStyle === 'function'
      ? getComputedStyle(parent).overflowY
      : 'visible'
    if (overflow === 'auto' || overflow === 'scroll') {
      scroller = parent
      break
    }
  }
  if (scroller === undefined) return box
  const outer = scroller.getBoundingClientRect()
  const own = row.getBoundingClientRect()
  // Fully scrolled out: nothing to mark.
  if (own.bottom < outer.top || own.top > outer.bottom) return undefined
  const top = Math.max(own.top, outer.top)
  const bottom = Math.min(own.bottom, outer.bottom)
  return {
    top: top + (bottom - top - BAR_HEIGHT) / 2,
    left: box.left,
  }
}

/**
 * Drop one list's bar.
 *
 * A transient clear (the selected row is briefly unmounted while the host
 * reorders/replaces it) keeps the last painted geometry for one short grace
 * period. `place()` then rebuilds the bar at that old geometry and lets it
 * travel to the new row instead of taking the no-animation first-appearance
 * branch and flashing into the destination. A real clear (overlay coverage,
 * list teardown, plugin disposal) forgets it immediately.
 * @param key - the list key.
 * @param options - `keepGeometry` preserves the last painted box.
 */
function clear(key, { keepGeometry = false } = {}) {
  const record = bars.get(key)
  if (!keepGeometry) pending.delete(key)
  else if (record !== undefined) {
    const painted = paintedBoxOf(record.bar, record.top)
    pending.set(key, {
      top: painted.top,
      height: painted.height,
      left: record.left,
      at: Date.now(),
    })
  }
  if (record === undefined) return
  record.animation?.cancel()
  record.bar.remove()
  bars.delete(key)
}

/**
 * Create the single bar for a list.
 * @param key - the list key.
 * @returns the bar element.
 */
function createBar(key) {
  const bar = document.createElement('div')
  bar.className = 'winui3-indicator'
  bar.setAttribute('aria-hidden', 'true')
  bar.dataset.winui3List = key
  // The bar inherits its list's stacking level: a list inside a host overlay
  // needs a bar that beats that overlay, a list in the page chrome needs one
  // that overlays can cover. See the stylesheet's layer note.
  const spec = LISTS.find((entry) => entry.key === key)
  if (spec?.layer !== undefined) bar.dataset.winui3Layer = spec.layer
  bar.style.width = `${BAR_WIDTH}px`
  bar.style.height = `${BAR_HEIGHT}px`
  document.body.append(bar)
  return bar
}

/**
 * Place one list's bar, travelling when its destination actually changed.
 *
 * `target` records the destination of the current (or last) travel. A refresh
 * that arrives while an animation is in flight — selection re-renders fire
 * several mutations — must not restart it, or the bar would restart from the
 * destination it is already heading to and the travel would never be seen.
 * @param key - the list key.
 * @param row - the selected row.
 * @param animate - whether a move may play the native travel animation.
 */
/**
 * Build the three keyframes for one travel.
 *
 * Pure so the interruption contract is testable: the first keyframe must be
 * *exactly* where the bar currently is (`from`/`startHeight`), and from the
 * 1/3 step onward the leading edge stays welded to the destination's leading
 * edge — that is what makes an interrupted travel read as one continuous
 * motion instead of a teleport followed by a fresh slide.
 * @param from - the bar's current top.
 * @param startHeight - the bar's current height.
 * @param to - the destination top.
 * @returns the keyframes, in order.
 */
function travelFrames(from, startHeight, to) {
  if (to >= from) {
    // Moving down: the bottom edge leads. `stretch` puts that bottom edge on
    // the destination's bottom edge already at the step point.
    const stretch = Math.max(BAR_HEIGHT, to + BAR_HEIGHT - from)
    return [
      { top: `${from}px`, height: `${startHeight}px`, offset: 0, easing: CURVE_1 },
      { top: `${from}px`, height: `${stretch}px`, offset: STEP_FRACTION, easing: CURVE_2 },
      { top: `${to}px`, height: `${BAR_HEIGHT}px`, offset: 1 },
    ]
  }
  // Moving up: the top edge leads instead.
  const stretch = Math.max(BAR_HEIGHT, from + startHeight - to)
  return [
    { top: `${from}px`, height: `${startHeight}px`, offset: 0, easing: CURVE_1 },
    { top: `${to}px`, height: `${stretch}px`, offset: STEP_FRACTION, easing: CURVE_2 },
    { top: `${to}px`, height: `${BAR_HEIGHT}px`, offset: 1 },
  ]
}

/**
 * The bar's painted geometry right now.
 *
 * A travel in flight is already mid-stretch, so the *rendered* box — not the
 * destination it was heading to — is what the next travel has to start from.
 * The stylesheet keeps the bar `position: fixed`, so its rect is the viewport
 * coordinate space the keyframes speak. When the box cannot be measured
 * (detached, or a test double that reports nothing) fall back to the recorded
 * destination and the resting height.
 * @param bar - the bar element.
 * @param fallbackTop - the recorded destination top.
 * @returns `{ top, height }`.
 */
function paintedBoxOf(bar, fallbackTop) {
  if (typeof bar.getBoundingClientRect === 'function') {
    const rect = bar.getBoundingClientRect()
    if (Number.isFinite(rect.top) && rect.height > 0) return { top: rect.top, height: rect.height }
  }
  return { top: fallbackTop, height: BAR_HEIGHT }
}

/**
 * Start one travel from the currently painted box to `toTop`.
 *
 * All callers share this so the "interruption replaces, never snaps" contract
 * is implemented once: cancel the stale animation, animate from the exact
 * painted geometry, and commit the destination only when this animation is
 * still the current one.
 * @param existing - the bar record.
 * @param fromTop - painted top.
 * @param fromHeight - painted height.
 * @param toTop - destination top.
 */
function startTravel(existing, fromTop, fromHeight, toTop) {
  const { bar } = existing
  existing.animation?.cancel()
  existing.animation = undefined
  existing.target = toTop
  const animation = bar.animate(
    travelFrames(fromTop, fromHeight, toTop),
    { duration: TRAVEL_MS, fill: 'forwards' },
  )
  existing.animation = animation
  existing.top = toTop
  const settle = () => {
    if (existing.animation !== animation) return
    existing.animation = undefined
    bar.style.top = `${toTop}px`
    bar.style.height = `${BAR_HEIGHT}px`
    animation.cancel()
  }
  if (typeof animation.finished?.then === 'function') {
    animation.finished.then(settle, () => {})
  } else {
    animation.onfinish = settle
  }
}

/**
 * Place one list's bar, travelling when the selected row actually changed.
 *
 * Why the row identity is tracked and not just the geometry: the host is a
 * React tree, so by the time a MutationObserver callback runs, the newly
 * selected row is already in the DOM and already laid out. Two consecutive
 * refreshes therefore measure the SAME box (`delta` is always 0), and a design
 * that decides "did it move?" by comparing measured boxes never animates — the
 * travel branch becomes dead code. The move has to be driven by *which row is
 * selected*, with the previous geometry kept aside as the animation's origin.
 * @param key - the list key.
 * @param row - the selected row.
 * @param animate - whether a move may play the native travel animation.
 */
function place(key, row, animate) {
  const box = visibleBoxOf(row)
  const existing = bars.get(key)
  const rowChanged = existing !== undefined && existing.row !== row
  const reduced = typeof matchMedia === 'function'
    && matchMedia('(prefers-reduced-motion: reduce)').matches

  const ghostCandidate = existing === undefined ? pending.get(key) : undefined
  if (existing !== undefined) pending.delete(key)
  const ghost = ghostCandidate !== undefined && Date.now() - ghostCandidate.at <= REAPPEAR_MS
    ? ghostCandidate
    : undefined
  if (ghostCandidate !== undefined && ghost === undefined) pending.delete(key)

  // A travel is in flight, the destination row has not changed, and the row's
  // position has not moved more than 2px (sub-pixel jitter from a re-render):
  // leave the animation alone — a scroll or a re-render must not cut it short.
  if (existing !== undefined && existing.animation !== undefined && !rowChanged && box !== undefined && Math.abs(box.top - existing.top) <= 2) return

  if (box === undefined) {
    // The row can be briefly unmeasurable while the host replaces/reorders it
    // (new-session creation reuses a blank row). Keep the last painted geometry
    // so the reappearance travels instead of flashing.
    clear(key, { keepGeometry: true })
    return
  }

  if (existing === undefined) {
    if (ghost !== undefined) {
      // Reappearance after a transient clear: rebuild at the old painted
      // geometry and continue the motion to the new row. This is the
      // new-session defect: the reused blank row is briefly unmounted, and the
      // rebuilt bar used to take the no-animation first-appearance branch.
      pending.delete(key)
      const bar = createBar(key)
      bar.style.top = `${ghost.top}px`
      bar.style.left = `${ghost.left}px`
      bar.style.height = `${ghost.height}px`
      const record = { bar, row, top: ghost.top, target: box.top, left: ghost.left }
      bars.set(key, record)
      if (ghost.left !== box.left) {
        bar.style.left = `${box.left}px`
        record.left = box.left
      }
      if (!reduced && typeof bar.animate === 'function' && Math.abs(box.top - ghost.top) > 1) {
        startTravel(record, ghost.top, ghost.height, box.top)
      } else {
        bar.style.top = `${box.top}px`
        bar.style.height = `${BAR_HEIGHT}px`
        record.top = box.top
      }
      return
    }
    // First appearance: no travel, exactly as the native presenter does when
    // it has no previous indicator.
    const bar = createBar(key)
    bar.style.top = `${box.top}px`
    bar.style.left = `${box.left}px`
    bars.set(key, { bar, row, top: box.top, target: box.top, left: box.left })
    return
  }

  const { bar } = existing
  if (existing.left !== box.left) {
    bar.style.left = `${box.left}px`
    existing.left = box.left
  }

  // The row did not change, but its position did (the host scrolled the list,
  // resized the window, re-ordered workspace groups, or PINNED a session to the
  // top of its group). When an observer-driven refresh (animate=true) sees
  // this, the bar must TRAVEL from wherever it is painted to the new position
  // — never snap, because a snap reads as the animation being lost.
  //
  // The travel must NOT require an animation to already be in flight. The
  // pin-to-top defect: the bar was RESTING (no in-flight travel), the row
  // jumped > 2px, and a gate on `existing.animation !== undefined` fell
  // straight through to the snap branch — the bar teleported and the move read
  // as unanimated. Resting or in flight, the move plays as one continuous
  // travel from the painted position: cancel whatever is running (it was
  // heading somewhere stale) and start a travel from where the bar is drawn.
  // Scroll-driven refreshes pass animate=false and follow instantly, exactly
  // like the native presenter.
  if (!rowChanged) {
    const moved = Math.abs(box.top - existing.top) > 2
    const traveling = existing.animation !== undefined
    const canTravel = typeof bar.animate === 'function' && !reduced
    // While the user is actively scrolling, the row is moving under the bar.
    // Restarting a 600ms travel on every scroll tick keeps the bar forever in
    // its stretch phase — it visibly trails the selected row and only arrives
    // after scrolling stops (2026-12-11). Stick to the row instead; the
    // travel resumes normally once scrolling stops. A single scroll event
    // with no follow-up (the host scrolling a target into view) does not get
    // here: `noteScroll` is only called from the scroll handler, and the
    // retarget below still covers refreshes that arrive outside the window.
    if (moved && Date.now() - lastScrollAt < SCROLL_GLUE_MS) {
      existing.animation?.cancel()
      existing.animation = undefined
      bar.style.top = `${box.top}px`
      bar.style.height = `${BAR_HEIGHT}px`
      existing.top = box.top
      existing.target = box.top
      return
    }
    // A scroll may position instantly while the bar is at rest, but it must
    // never cancel a live travel: replace it with a travel that starts from the
    // painted box and heads to the scrolled destination. `animate=false` only
    // means "no new travel from rest"; an in-flight travel is already visible.
    if (moved && canTravel && (animate || traveling)) {
      const painted = paintedBoxOf(bar, existing.top)
      startTravel(existing, painted.top, painted.height, box.top)
      return
    }
    if (existing.animation !== undefined && moved) {
      // Reduced motion or no WAAPI: cut the stale travel and follow.
      existing.animation.cancel()
      existing.animation = undefined
    }
    if (existing.animation === undefined) {
      bar.style.top = `${box.top}px`
      bar.style.height = `${BAR_HEIGHT}px`
      existing.top = box.top
    }
    return
  }

  // Interrupting an in-flight travel must continue from where the bar is drawn,
  // not from the destination the cancelled animation was heading to — otherwise
  // a quick second switch makes the bar jump, and the motion reads as lost.
  const painted = existing.animation === undefined
    ? { top: existing.top, height: BAR_HEIGHT }
    : paintedBoxOf(bar, existing.top)
  const delta = box.top - existing.top

  existing.animation?.cancel()
  existing.animation = undefined
  existing.row = row

  // A row change is always an animated event. `animate=false` is only the
  // first placement or the scroll-follow path; when the id of the selected row
  // actually changed, a synchronous scroll refresh can win the race against the
  // MutationObserver's rAF. Letting that refresh take the non-animated branch
  // consumed the selection change and the later observer refresh had nothing
  // left to animate — the intermittent "no animation" the user saw. Reduced
  // motion and a missing WAAPI still fall back to a snap.
  if (reduced || Math.abs(delta) < 1 || typeof bar.animate !== 'function') {
    bar.style.top = `${box.top}px`
    bar.style.height = `${BAR_HEIGHT}px`
    existing.top = box.top
    return
  }

  // One animation, two segments, no timer: the position and the height are
  // keyframed together so the step and the stretch cannot drift apart.
  // The bar grows from the old position until its far edge reaches the
  // destination's far edge, arrives at 1/3, then contracts into place — so the
  // far edge is numerically constant from 200–600 ms, which is what makes the
  // motion read as WinUI's rather than as a slide. `fill: 'forwards'` keeps the
  // animation winning in the cascade, so `startTravel` commits the final
  // geometry and drops the animation when it settles.
  startTravel(existing, painted.top, painted.height, box.top)
}

/**
 * Refresh every list; `animate` is false for the first placement.
 * @param animate - whether moves may play the travel animation.
 */
function refresh(animate) {
  for (const list of LISTS) {
    const row = list.active()
    if (row === null) {
      clear(list.key, { keepGeometry: true })
      continue
    }
    // A surface opened on top of the list means the bar would float over it
    // (that is the image-lightbox defect). The cover check is behavioural, so
    // any future modal is handled without touching this list.
    if (typeof list.covered === 'function' && list.covered(row)) {
      clear(list.key)
      continue
    }
    place(list.key, row, animate)
  }
}

/**
 * Remove every bar this module placed.
 */
function disposeBars() {
  stopGlideFollow()
  lastScrollAt = 0
  for (const key of [...bars.keys()]) clear(key)
}

/**
 * Host `AnimatedRows` glides a reordered row with WAAPI (`ROW_GLIDE_MS` = 200).
 * The transform is not a DOM mutation: the childList record fires once, at the
 * commit, while the row is still painted at its old position. One refresh then
 * sees no movement and the bar stays put until some later mutation (a hover
 * card from moving the pointer over the workspace) measures the settled row.
 * Sample the visual box for a little longer than that glide and stick the bar
 * to it. A real jump with no glide still travels — this loop only runs while
 * a workspace animation is actually playing, and it never interrupts one.
 */
const GLIDE_FOLLOW_MS = 280
let glideFrame
let glideUntil = 0

/** Active-scroll window: while scrolling, the bar glues to the row instead of
 *  restarting its travel on every tick. Set by the scroll handler. */
const SCROLL_GLUE_MS = 150
let lastScrollAt = 0

/** Called by the scroll handler so `place` knows the list is under the wheel. */
function noteScroll() {
  lastScrollAt = Date.now()
}

/** Whether `node` is `root` or a descendant of it. Walks parents so a mini-dom
 *  without `Node.contains` can answer the same question. */
function nodeInside(root, node) {
  let current = node
  if (current != null && current.nodeType === 3) current = current.parentElement
  while (current != null) {
    if (current === root) return true
    current = current.parentElement ?? null
  }
  return false
}

/** A workspace row is mid-glide (host FLIP), not merely re-rendered. */
function workspaceGlideRunning() {
  const root = document.querySelector('[data-slot="sidebar.workspaces"]')
  if (root == null || typeof document.getAnimations !== 'function') return false
  let animations
  try { animations = document.getAnimations() } catch { return false }
  if (!Array.isArray(animations)) return false
  return animations.some((animation) => {
    if (animation == null || animation.playState !== 'running') return false
    const target = animation.effect?.target ?? animation.target
    return target != null && nodeInside(root, target)
  })
}

/**
 * Stick the resting workspace bar to the selected row's visual box.
 * A travel already in flight is left alone: this only covers the glide, where
 * the bar was resting and the row's own animation is the motion.
 */
function glueWorkspaceBar() {
  const existing = bars.get('workspace')
  if (existing === undefined || existing.animation !== undefined) return
  const spec = LISTS.find((entry) => entry.key === 'workspace')
  const row = spec?.active()
  if (row == null || existing.row !== row) return
  const box = visibleBoxOf(row)
  if (box === undefined) return
  if (Math.abs(box.top - existing.top) < 0.5 && Math.abs(box.left - existing.left) < 0.5) return
  existing.bar.style.top = `${box.top}px`
  existing.bar.style.left = `${box.left}px`
  existing.bar.style.height = `${BAR_HEIGHT}px`
  existing.top = box.top
  existing.target = box.top
  existing.left = box.left
}

function stopGlideFollow() {
  if (glideFrame !== undefined && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(glideFrame)
  }
  glideFrame = undefined
  glideUntil = 0
}

/** Keep sampling while the host glide is running, and once more as it settles. */
function followWorkspaceGlide() {
  if (typeof requestAnimationFrame !== 'function') return
  if (!workspaceGlideRunning()) return
  glideUntil = Date.now() + GLIDE_FOLLOW_MS
  if (glideFrame !== undefined) return
  const step = () => {
    glideFrame = undefined
    const running = workspaceGlideRunning()
    glueWorkspaceBar()
    if (running && Date.now() < glideUntil) glideFrame = requestAnimationFrame(step)
  }
  glideFrame = requestAnimationFrame(step)
}

/**
 * Observer hook. Workspace reorders are the only mutations that can hide a
 * glide; everything else (chat tokens, hover cards) keeps the normal refresh.
 * @param records - MutationObserver records.
 */
function noteDomMutations(records) {
  if (!Array.isArray(records)) return
  const root = document.querySelector('[data-slot="sidebar.workspaces"]')
  if (root == null) return
  const touches = records.some((record) => {
    if (nodeInside(root, record?.target)) return true
    const added = record?.addedNodes ?? []
    const removed = record?.removedNodes ?? []
    return [...added, ...removed].some((node) => nodeInside(root, node))
  })
  if (touches) followWorkspaceGlide()
}

/**
 * Remove bars left behind by a previous instance.
 *
 * A plugin reload replaces the module but not the DOM, so the outgoing
 * instance's nodes can survive if its effect cleanup did not run — and every
 * reload then adds one more. This is a real source of the "several blue bars"
 * symptom, so activation sweeps them before placing its own.
 */
function sweepOrphans() {
  if (typeof document === 'undefined' || document === null) return
  for (const stale of document.querySelectorAll('.winui3-indicator')) {
    stale.remove()
  }
}

/** Exported control surface: the tests drive these, client-body.js uses them. */
export { refresh, disposeBars as dispose, sweepOrphans, travelFrames, isCoveredByOverlay, noteDomMutations, noteScroll }









/**
 * Behaviour tests for the selection-bar controller.
 *
 * These are exactly the tests the two shipped defects would have failed:
 *
 *  1. "multiple blue bars" — the workspace tree nests the selected row inside
 *     three overlapping containers, so a bar-per-container design drew one bar
 *     per nesting level. The invariant: ONE bar per list, ever.
 *  2. "the animation is wrong" — the travel must be a single 600 ms animation in
 *     which the position steps at 200 ms while the height stretches then
 *     contracts, and a refresh arriving mid-flight must not restart it.
 *
 * Assertions are on rendered geometry (top/left/height) and on the recorded
 * animation keyframes — the behaviour a user sees — not on internal
 * bookkeeping, so a rewrite that keeps the behaviour still passes.
 *
 * Run: node --test tests/
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildBody, installGlobals } from './mini-dom.mjs'

const { refresh, dispose, sweepOrphans, travelFrames, noteDomMutations, noteScroll } = await import('../src/selection-bar.js')

/* -------------------------------------------------------------------------
 * Fixtures, shaped from the structure measured in the live application.
 * ---------------------------------------------------------------------- */

/**
 * Mount child specs into a document body and install it as the ambient globals.
 * @param children - element specs for the body.
 * @returns the document, its animation log, and a cleanup function.
 */
function mount(...children) {
  const document = buildBody(children)
  const restore = installGlobals(document)
  return {
    document,
    animations: document.animations,
    cleanup() { dispose(); restore() },
  }
}

/** One workspace group section holding three session rows. */
function groupSection(selectedIndex) {
  const rows = ['session A', 'session B', 'session C']
  return {
    tag: 'div',
    attrs: { class: 'hba4ya_groupSection' },
    children: rows.map((text, index) => ({
      tag: 'div',
      attrs: {
        role: 'treeitem',
        class: `GZLnfW_sessionRow${index === selectedIndex ? ' GZLnfW_selected' : ''}`,
        'aria-selected': index === selectedIndex ? 'true' : 'false',
        'data-test-top': String(100 + index * 40),
        'data-test-left': '8',
        'data-test-width': '200',
        'data-test-height': '32',
      },
      children: [text],
    })),
  }
}

/**
 * The workspace tree exactly as the live app nests it: the slot anchor
 * (`display:contents`), the list scroller, and a group section per workspace.
 * @param selectedIndex - which row carries the selection.
 */
function workspaceTree(selectedIndex) {
  return {
    tag: 'div',
    attrs: { class: 'OgAdAW_root' },
    children: [{
      tag: 'div',
      attrs: { 'data-slot': 'sidebar.workspaces' },
      children: [{
        tag: 'div',
        attrs: { class: 'hba4ya_listArea' },
        children: [groupSection(selectedIndex), { tag: 'div', attrs: { class: 'hba4ya_groupSection' } }],
      }],
    }],
  }
}

/**
 * The settings rail, portalled beside #root.
 * @param selectedIndex - which nav cell is current.
 */
function settingsRail(selectedIndex) {
  const cells = ['Account', 'General', 'Models']
  return {
    tag: 'div',
    attrs: { 'data-shortcut-modal': 'settings', role: 'dialog' },
    children: [{
      tag: 'nav',
      attrs: { class: 'utoszW_nav' },
      children: [{
        tag: 'div',
        attrs: { class: 'utoszW_navList' },
        children: cells.map((label, index) => ({
          tag: 'button',
          attrs: {
            type: 'button',
            class: `utoszW_navCell${index === selectedIndex ? ' utoszW_active' : ''}`,
            ...(index === selectedIndex ? { 'aria-current': 'true' } : {}),
            'data-test-top': String(240 + index * 44),
            'data-test-left': '220',
            'data-test-width': '160',
            'data-test-height': '40',
          },
          children: [label],
        })),
      }],
    }],
  }
}

/** Find the session rows of the mounted tree. */
function trees(document) {
  return document.querySelectorAll('[role="treeitem"]')
}

/** Move the selection to one row index. */
function select(document, index) {
  const rows = trees(document)
  rows.forEach((row, at) => {
    const on = at === index
    row.setAttribute('aria-selected', on ? 'true' : 'false')
    if (on) row.classList.add('GZLnfW_selected')
    else row.classList.remove('GZLnfW_selected')
  })
}

/** Move a row's geometry (host re-ordered the workspace group). */
function moveSelectedRow(document, index, top) {
  const rows = trees(document)
  rows[index].setAttribute('data-test-top', String(top))
}

/* -------------------------------------------------------------------------
 * Tests
 * ---------------------------------------------------------------------- */

test('one bar per list even when the row is nested in three containers', () => {
  // The shipped defect. The row is inside the slot anchor, the list scroller
  // AND a group section; a bar-per-container design drew three.
  const { document, cleanup } = mount(workspaceTree(0))
  try {
    refresh(false)
    refresh(false)
    const bars = document.querySelectorAll('.winui3-indicator')
    assert.equal(bars.length, 1, `expected exactly one bar, got ${bars.length}`)
  } finally { cleanup() }
})

test('repeated refreshes never accumulate bars', () => {
  // MutationObserver fires on every render; each pass used to add another.
  const { document, cleanup } = mount(workspaceTree(1))
  try {
    for (let pass = 0; pass < 8; pass += 1) refresh(false)
    assert.equal(document.querySelectorAll('.winui3-indicator').length, 1)
  } finally { cleanup() }
})

test('each list gets its own bar, one per list', () => {
  const { document, cleanup } = mount(workspaceTree(1), settingsRail(1))
  try {
    refresh(false)
    const bars = document.querySelectorAll('.winui3-indicator')
    assert.equal(bars.length, 2, `expected one bar per list, got ${bars.length}`)
    assert.deepEqual(bars.map(bar => bar.dataset.winui3List).sort(), ['settings', 'workspace'])
  } finally { cleanup() }
})

test('the bar sits on the selected row, vertically centred', () => {
  const { document, cleanup } = mount(workspaceTree(2))
  try {
    refresh(false)
    const bar = document.querySelector('.winui3-indicator')
    // Row C: top 180, height 32 -> a 16px bar centres at 180 + 8 = 188.
    assert.equal(bar.style.top, '188px')
    assert.equal(bar.style.left, '8px', 'bar follows the row, not the window')
    assert.equal(bar.style.height, '16px')
    assert.equal(bar.style.width, '3px', 'indicator width is WinUI 3px')
  } finally { cleanup() }
})

test('the bar is appended to the body, not into a list container', () => {
  // Injecting into a container is what multiplied the bar across nesting.
  const { document, cleanup } = mount(workspaceTree(0))
  try {
    refresh(false)
    const bar = document.querySelector('.winui3-indicator')
    assert.equal(bar.parentElement, document.body)
  } finally { cleanup() }
})

test('a conversation view tab is not treated as a list selection', () => {
  // `aria-selected` also appears on the conversation tabs, which drew a stray bar.
  const tab = {
    tag: 'div',
    attrs: { class: 'KK6qrW_header' },
    children: [{
      tag: 'button',
      attrs: {
        role: 'tab', class: 'KK6qrW_tab KK6qrW_tabActive', 'aria-selected': 'true',
        'data-test-top': '600', 'data-test-left': '400', 'data-test-width': '80', 'data-test-height': '24',
      },
      children: ['Tab'],
    }],
  }
  const { document, cleanup } = mount(workspaceTree(0), tab)
  try {
    refresh(false)
    const bars = document.querySelectorAll('.winui3-indicator')
    assert.equal(bars.length, 1, 'only the workspace list, not the tab')
    assert.equal(bars[0].dataset.winui3List, 'workspace')
  } finally { cleanup() }
})

test('selecting another row travels with ONE two-segment animation', () => {
  const { document, cleanup, animations } = mount(workspaceTree(0))
  try {
    refresh(false)
    const before = animations.length

    select(document, 2)   // A (centre 188) → C (centre 288)
    refresh(true)

    const fresh = animations.slice(before)
    assert.equal(fresh.length, 1, 'a selection change starts exactly one animation')

    const { keyframes, options } = fresh[0]
    assert.equal(options.duration, 600, 'WinUI travels for 600 ms')
    assert.equal(keyframes.length, 3, 'two segments need three keyframes')

    const [first, middle, last] = keyframes
    assert.equal(middle.offset, 1 / 3, 'the step is at one third of the timeline')
    assert.equal(first.top, '108px', 'holds the old position through the first third')
    assert.equal(middle.top, '108px', 'still holding at the step point')
    assert.equal(last.top, '188px', 'arrives at the destination')

    // Height stretches by the travel distance, then contracts back.
    assert.equal(parseFloat(first.height), 16)
    assert.equal(parseFloat(middle.height), 96, '16px + the 80px distance')
    assert.equal(parseFloat(last.height), 16)

    // The two segments use the two documented curves.
    assert.match(first.easing, /0\.9, 0\.1, 1, 0\.2/u)
    assert.match(middle.easing, /0\.1, 0\.9, 0\.2, 1/u)
  } finally { cleanup() }
})

test('a refresh mid-flight does not restart or cancel the travel', () => {
  // Several mutations fire per selection change. Restarting would reset the bar
  // to the position it is already leaving; cancelling would snap it to the
  // destination and the travel would never be seen. Both failure modes are
  // asserted here, because only checking the animation *count* misses the
  // cancel-and-snap version entirely.
  const { document, cleanup, animations } = mount(workspaceTree(0))
  try {
    refresh(false)
    const before = animations.length

    select(document, 2)
    refresh(true)
    const started = animations.slice(before)
    assert.equal(started.length, 1)

    refresh(true)
    refresh(true)

    assert.equal(animations.slice(before).length, 1, 'no restart, no duplicate animation')
    assert.equal(started[0].cancelled, false, 'the travel must not be cancelled')
  } finally { cleanup() }
})

test('moving up leads with the top edge instead of the bottom', () => {
  const { document, cleanup, animations } = mount(workspaceTree(2))
  try {
    refresh(false)
    const before = animations.length

    select(document, 0)
    refresh(true)

    const { keyframes } = animations.slice(before)[0]
    assert.equal(keyframes[0].top, '188px', 'starts at the old row')
    assert.equal(keyframes[1].top, '108px', 'top edge has arrived by the step point')
    assert.equal(parseFloat(keyframes[1].height), 96, 'the stretch is carried by height')
    assert.equal(keyframes[2].top, '108px')
  } finally { cleanup() }
})

test('a covered row clears the bar, and the check runs on every refresh', () => {
  // The cover check exists because overlays are portalled in and out of <body>
  // without touching aria-selected: the image lightbox shipped with no CSS hook
  // and the bar stayed painted over the photo. The rule itself is exercised by
  // tests/selection-bar-overlay.test.mjs in a real browser; this test guards
  // the *wiring* — that refresh() consults it at all. Without this, deleting
  // the call from refresh() leaves the browser test green, because that
  // fixture drives the rule directly.
  const { document, cleanup } = mount(workspaceTree(0))
  try {
    // A DOM double has no elementFromPoint, so the rule reports "not covered"
    // and the bar is placed normally. Install a stub to simulate an overlay.
    let covered = false
    document.elementFromPoint = () => (covered ? { closest: () => ({}) } : null)

    refresh(false)
    assert.equal(document.querySelectorAll('.winui3-indicator').length, 1, 'bar placed when nothing covers the row')

    covered = true
    refresh(false)
    assert.equal(document.querySelectorAll('.winui3-indicator').length, 0, 'refresh consults the cover check and clears the bar')

    covered = false
    refresh(false)
    assert.equal(document.querySelectorAll('.winui3-indicator').length, 1, 'the bar returns once the overlay is gone')
  } finally { cleanup() }
})

test('no selection clears the bar', () => {
  const { document, cleanup } = mount(workspaceTree(0))
  try {
    refresh(false)
    assert.equal(document.querySelectorAll('.winui3-indicator').length, 1)
    select(document, -1)
    refresh(false)
    assert.equal(document.querySelectorAll('.winui3-indicator').length, 0)
  } finally { cleanup() }
})

test('a row scrolled out of its scrollport leaves no bar behind', () => {
  const spec = {
    tag: 'div',
    attrs: { 'data-slot': 'sidebar.workspaces' },
    children: [{
      tag: 'div',
      attrs: {
        class: 'hba4ya_listArea', id: 'scroller',
        'data-test-top': '0', 'data-test-height': '100',
      },
      children: [{
        tag: 'div',
        attrs: { class: 'hba4ya_groupSection' },
        children: [{
          tag: 'div',
          attrs: {
            role: 'treeitem', class: 'GZLnfW_sessionRow GZLnfW_selected', 'aria-selected': 'true',
            'data-test-top': '900', 'data-test-height': '32', 'data-test-left': '8', 'data-test-width': '200',
          },
          children: ['offscreen'],
        }],
      }],
    }],
  }
  const { document, cleanup } = mount(spec)
  try {
    document.querySelector('#scroller').style.overflowY = 'auto'
    refresh(false)
    assert.equal(document.querySelectorAll('.winui3-indicator').length, 0)
  } finally { cleanup() }
})

test('activation sweeps bars left by a previous instance', () => {
  // Measured live: after a reload the outgoing module's node survived, and the
  // next activation added its own — two bars, one of them an orphan. This is a
  // real source of the "several blue bars" report.
  const { document, cleanup } = mount(workspaceTree(0))
  try {
    // A leftover from the previous module instance, with no list key.
    const orphan = document.createElement('div')
    orphan.className = 'winui3-indicator'
    orphan.style.top = '41.9913px'
    document.body.append(orphan)
    assert.equal(document.querySelectorAll('.winui3-indicator').length, 1)

    sweepOrphans()
    refresh(false)

    const bars = document.querySelectorAll('.winui3-indicator')
    assert.equal(bars.length, 1, 'the stale bar is gone, only the live one remains')
    assert.equal(bars[0].dataset.winui3List, 'workspace', 'the survivor is the tracked bar')
  } finally { cleanup() }
})

test('a workspace-group re-order mid-flight travels to the new position, never snaps', () => {
  // The cross-workspace defect: a message lands in another group, the host
  // re-orders the groups, the same selected row's position moves > 2px, and an
  // observer-driven refresh (animate=true) arrives. The bar must TRAVEL from
  // its painted position to the new target — cancelling + snapping reads as
  // the animation being lost, which is exactly what the user reported.
  const { document, cleanup, animations } = mount(workspaceTree(0))
  try {
    refresh(false)
    const before = animations.length

    // A travel is in flight (selection change to row 2).
    select(document, 2)
    refresh(true)
    assert.equal(animations.slice(before).length, 1, 'selection change animates')

    // The host re-orders: the same selected row moves from 188 to 340.
    moveSelectedRow(document, 2, 340)
    refresh(true)

    // The re-order must have started a NEW travel from the painted position,
    // not cancelled + snapped.
    const reOrdered = animations.slice(before)
    assert.equal(reOrdered.length, 2, 'the re-order starts a replacement travel')
    // In mini-DOM, the painted box falls back to the recorded destination
    // (188), so the replacement starts from there — not from the FIRST travel's
    // origin, and not snapped to the new target.
    assert.equal(reOrdered[1].keyframes[0].top, '188px',
      'the replacement starts from the painted position (the in-flight destination in this mock)')
    assert.equal(reOrdered[1].keyframes[2].top, '348px',
      'the replacement heads to the NEW target (row 340 + centre offset)')
  } finally { cleanup() }
})

test('a scroll refresh does not cut a running travel short', () => {
  // Observed live: selecting a session scrolls the list, the scroll handler
  // called refresh(false), and the non-animated branch cancelled the travel —
  // the bar snapped to its destination and the animation was never seen.
  const { document, cleanup, animations } = mount(workspaceTree(0))
  try {
    refresh(false)
    const before = animations.length

    select(document, 2)
    refresh(true)
    const started = animations.slice(before)
    assert.equal(started.length, 1)

    // The scroll fires mid-flight, and it asks for no animation.
    refresh(false)

    assert.equal(started[0].cancelled, false, 'a scroll must not cancel the travel')
    assert.equal(animations.slice(before).length, 1, 'and must not start another')
  } finally { cleanup() }
})

test('a scroll after a selection change travels instead of snapping', () => {
  // The live defect. React updates the DOM before the plugin observes it, so a
  // refresh always measures the new row: comparing two measured boxes yields
  // delta 0 and the travel branch never runs. Tracking the selected row's
  // identity instead is what makes the animation exist at all.
  const { document, cleanup, animations } = mount(workspaceTree(0))
  try {
    refresh(false)
    const before = animations.length

    select(document, 2)
    refresh(true)

    const fresh = animations.slice(before)
    assert.equal(fresh.length, 1, 'the selection change must animate')
    // It starts from where the bar was (row A at 108), not from the new row.
    assert.equal(fresh[0].keyframes[0].top, '108px')
    assert.equal(fresh[0].keyframes[2].top, '188px')
  } finally { cleanup() }
})

test('a scroll that arrives before the observer does not consume the selection travel', () => {
  // The intermittent live defect: selecting a row that also scrolls the list
  // fires the scroll handler synchronously, before the MutationObserver's rAF.
  // That refresh(false) saw the row identity change and took the non-animated
  // branch — snapping the bar — so the later observer refresh had nothing left
  // to animate. A row change is always an animated event, even when a scroll
  // asks for instant positioning.
  const { document, cleanup, animations } = mount(workspaceTree(0))
  try {
    refresh(false)
    const before = animations.length

    select(document, 2)
    refresh(false) // the scroll handler wins the race

    const started = animations.slice(before)
    assert.equal(started.length, 1, 'the scroll must not consume the selection change')
    assert.equal(started[0].keyframes[0].top, '108px', 'travel starts from the old row')
    assert.equal(started[0].keyframes[2].top, '188px', 'and heads to the new row')
  } finally { cleanup() }
})

test('a scroll during a travel retargets it instead of cancelling to a snap', () => {
  // The other intermittent defect: the host scrolls the target row while the
  // travel is in flight. The scroll refresh saw moved > 2px and cancelled the
  // animation without starting another one — the bar teleported the remaining
  // distance. A scroll may follow instantly when nothing is animating, but it
  // must never cancel a live travel: replace it with a travel that continues
  // from the painted box.
  const { document, cleanup, animations } = mount(workspaceTree(0))
  try {
    refresh(false)
    const before = animations.length

    select(document, 2)
    refresh(true)
    const first = animations.slice(before)
    assert.equal(first.length, 1)

    // The list scrolls, so the selected row moved from 188 to 220.
    moveSelectedRow(document, 2, 220)
    refresh(false)

    const afterScroll = animations.slice(before)
    assert.equal(afterScroll.length, 2, 'the scroll starts a replacement travel')
    assert.equal(first[0].cancelled, true, 'the stale travel is replaced')
    assert.equal(afterScroll[1].keyframes[0].top, '188px',
      'the replacement starts from the painted position, not a snap')
    assert.equal(afterScroll[1].keyframes[2].top, '228px',
      'and continues to the scrolled destination')
  } finally { cleanup() }
})

test('while scrolling, the bar glues to the selected row instead of trailing it', () => {
  // 2026-12-11: "滑动左侧工作区竖条会跟不上会话选项". A travel restarted on
  // every scroll tick stays in its stretch phase forever, so the bar trails
  // the row and only arrives after scrolling stops. During an active scroll
  // (noteScroll from the scroll handler) the bar must snap to the row's
  // current box on each tick. Outside that window the retarget above still
  // applies, so a lone host scroll into view keeps its animation.
  const { document, cleanup, animations } = mount(workspaceTree(0))
  try {
    refresh(false)
    const before = animations.length
    const bar = document.querySelector('.winui3-indicator')

    // A selection travel is in flight when the user grabs the wheel.
    select(document, 2)
    refresh(true)
    const started = animations.slice(before)
    assert.equal(started.length, 1, 'selection starts a travel')

    // Scroll ticks: the row keeps moving, the bar must keep up instantly.
    moveSelectedRow(document, 2, 220)
    noteScroll()
    refresh(false)
    assert.equal(bar.style.top, '228px', 'first scroll tick: bar glued to the row')
    assert.equal(started[0].cancelled, true, 'the stale travel is dropped')
    assert.equal(animations.slice(before).length, 1, 'no new travel is started per tick')

    moveSelectedRow(document, 2, 180)
    noteScroll()
    refresh(false)
    assert.equal(bar.style.top, '188px', 'second scroll tick: bar still glued')
    assert.equal(animations.slice(before).length, 1, 'still no travel while scrolling')
  } finally { cleanup() }
})

test('a transient missing selected row reappears with a travel, not a flash', () => {
  // New-session creation reuses a blank session; the selected row can be
  // briefly unmounted while the host reorders it. An immediate clear + rebuild
  // took the "first appearance" branch and flashed the bar into its final
  // place. The last painted geometry is kept for a short grace period, so the
  // reappearance travels from where the bar was instead.
  const { document, cleanup, animations } = mount(workspaceTree(0))
  try {
    refresh(false)
    const before = animations.length

    select(document, -1)
    refresh(false)
    assert.equal(document.querySelectorAll('.winui3-indicator').length, 0, 'the bar clears while the row is missing')

    select(document, 2)
    refresh(false) // the scroll refresh can rediscover the row first
    const fresh = animations.slice(before)
    assert.equal(fresh.length, 1, 'the reappearance must animate even on a scroll refresh')
    assert.equal(fresh[0].keyframes[0].top, '108px', 'it starts from the last painted position')
    assert.equal(fresh[0].keyframes[2].top, '188px', 'and heads to the new row')
  } finally { cleanup() }
})

test('a resting bar whose row is pinned to the top still travels, never snaps', () => {
  // The pin-to-top defect (2026-11-29, user: "跟随会话置顶还是缺少动画"). Pinning
  // a session moves its row > 2px WITHOUT changing which row is selected and
  // WITHOUT any travel being in flight — the bar was resting. The old gate
  // `existing.animation !== undefined` fell straight through to the snap
  // branch: the bar teleported and the move read as unanimated.
  const { document, cleanup, animations } = mount(workspaceTree(0))
  try {
    // First placement, then let any settle settle: the bar is at rest on row 0.
    refresh(false)
    const before = animations.length

    // The host pins the session: same selected row, new geometry (108 -> 60).
    moveSelectedRow(document, 0, 60)
    refresh(true)

    const started = animations.slice(before)
    assert.equal(started.length, 1, 'a resting bar must still travel when its row moves')
    assert.equal(started[0].keyframes[0].top, '108px',
      'the travel starts from where the bar was painted')
    assert.equal(started[0].keyframes[2].top, '68px',
      'and heads to the pinned position (row 60 + centre offset)')
    assert.equal(started[0].cancelled, false, 'nothing interrupts it')
  } finally { cleanup() }
})

test('re-selecting the same row again does nothing', () => {
  const { document, cleanup, animations } = mount(workspaceTree(1))
  try {
    refresh(false)
    const before = animations.length
    refresh(true)
    refresh(true)
    assert.equal(animations.slice(before).length, 0, 'no selection change, no travel')
  } finally { cleanup() }
})

test('after a travel finishes the bar still follows the list', async () => {
  // The shipped defect: `fill: 'forwards'` keeps the animation winning in the
  // cascade after it ends, so every later inline `style.top` was ignored — the
  // bar froze at the travelled position and stopped following scroll, resize
  // and collapse, and the next travel started from a stale origin.
  const { document, cleanup, animations } = mount(workspaceTree(0))
  try {
    refresh(false)
    select(document, 2)
    refresh(true)
    const travel = animations[animations.length - 1]

    // Let the travel complete, as the browser would.
    travel.api.finish()
    await Promise.resolve()
    await Promise.resolve()

    const bar = document.querySelector('.winui3-indicator')
    assert.equal(travel.cancelled, true, 'the animation is dropped once settled')
    assert.equal(bar.style.top, '188px', 'the destination is committed to inline style')

    // Now scroll the list: row C is 60px higher than before.
    const rows = document.querySelectorAll('[role="treeitem"]')
    rows[2].setAttribute('data-test-top', '120')
    refresh(false)

    assert.equal(bar.style.top, '128px', 'the bar follows the scrolled row')
  } finally { cleanup() }
})

test('a travel that was interrupted does not settle over the newer one', async () => {
  // Two quick selection changes: the first animation's completion must not
  // resurrect its own destination.
  const { document, cleanup, animations } = mount(workspaceTree(0))
  try {
    refresh(false)
    select(document, 2)
    refresh(true)
    const first = animations[animations.length - 1]

    select(document, 1)
    refresh(true)
    const second = animations[animations.length - 1]
    assert.notEqual(first, second, 'a newer travel started')

    first.api.finish()   // stale completion arrives late

    await Promise.resolve()

    await Promise.resolve()

    const bar = document.querySelector('.winui3-indicator')
    // The first placement left 108px there; what must NOT happen is the stale
    // settle writing its own destination (188px) over the live travel.
    assert.equal(bar.style.top, '108px', 'the stale finish did not commit its destination')
    assert.equal(second.cancelled, false, 'the live travel was not cancelled by it')
  } finally { cleanup() }
})

test('travelFrames starts on the current box and welds the leading edge to the destination', () => {
  // Down: the bottom edge must land on the destination's bottom edge at the step.
  const down = travelFrames(120, 40, 200)
  assert.equal(down[0].top, '120px', 'frame 0 is the current top')
  assert.equal(parseFloat(down[0].height), 40, 'frame 0 is the current height')
  assert.equal(parseFloat(down[1].height), 200 + 16 - 120, 'stretch welds the bottom edge')
  assert.equal(down[2].top, '200px')
  assert.equal(parseFloat(down[2].height), 16)
  // Up: the top edge takes that role instead.
  const up = travelFrames(200, 48, 100)
  assert.equal(up[0].top, '200px')
  assert.equal(parseFloat(up[0].height), 48)
  assert.equal(up[1].top, '100px', 'top edge has arrived by the step point')
  assert.equal(parseFloat(up[1].height), 200 + 48 - 100, 'stretch keeps the trailing edge fixed')
  assert.equal(up[2].top, '100px')
})

test('an interrupt mid-flight continues from the painted bar, not the cancelled destination', () => {
  // The reported symptom: switching twice quickly made the bar jump and the
  // travel read as lost, because the second travel started from the first
  // travel's destination instead of where the bar was actually drawn.
  const { document, cleanup, animations } = mount(workspaceTree(0))
  try {
    refresh(false)              // bar rests on row A at 108
    select(document, 2)         // travel towards row C (188)
    refresh(true)
    const first = animations[animations.length - 1]

    // Mid-flight: stretched, partway there. The double reports the painted box
    // through data-test-* attributes.
    const bar = document.querySelector('.winui3-indicator')
    bar.setAttribute('data-test-top', '150')
    bar.setAttribute('data-test-height', '60')

    select(document, 1)         // switch again, before the first travel finished
    refresh(true)
    const second = animations[animations.length - 1]

    assert.equal(first.cancelled, true, 'the superseded travel was cancelled')
    assert.notEqual(first, second, 'a newer travel started')
    assert.equal(second.keyframes[0].top, '150px', 'continues from the painted position')
    assert.equal(parseFloat(second.keyframes[0].height), 60, 'continues from the painted height')
    assert.notEqual(second.keyframes[0].top, '188px', 'no teleport to the cancelled destination')
    assert.equal(second.keyframes[1].top, '148px', 'leading edge welds to the destination')
    assert.equal(parseFloat(second.keyframes[1].height), 150 + 60 - 148, 'trailing edge stays put')
    assert.equal(second.keyframes[2].top, '148px')
    assert.equal(parseFloat(second.keyframes[2].height), 16, 'lands at the resting height')
  } finally { cleanup() }
})

test('dispose removes every bar', () => {
  const { document, cleanup } = mount(workspaceTree(0), settingsRail(0))
  try {
    refresh(false)
    assert.equal(document.querySelectorAll('.winui3-indicator').length, 2)
    dispose()
    assert.equal(document.querySelectorAll('.winui3-indicator').length, 0)
  } finally { cleanup() }
})

/**
 * Queue `requestAnimationFrame` callbacks so a test can advance the glide
 * one frame at a time. Restores the previous globals.
 * @returns `{ flush, restore }`.
 */
function scriptedFrames() {
  const queue = []
  let nextId = 1
  const previous = {
    raf: globalThis.requestAnimationFrame,
    caf: globalThis.cancelAnimationFrame,
  }
  globalThis.requestAnimationFrame = (fn) => {
    const id = nextId
    nextId += 1
    queue.push({ id, fn })
    return id
  }
  globalThis.cancelAnimationFrame = (id) => {
    const at = queue.findIndex((entry) => entry.id === id)
    if (at >= 0) queue.splice(at, 1)
  }
  return {
    flush() {
      const entry = queue.shift()
      entry?.fn()
      return queue.length
    },
    restore() {
      globalThis.requestAnimationFrame = previous.raf
      globalThis.cancelAnimationFrame = previous.caf
    },
  }
}

test('a gliding workspace row carries the resting bar with it, without a travel', () => {
  // 2026-12-05: sending a message pins the session to the top of its folder.
  // The host glides that row with WAAPI for 200ms. The only DOM mutation is
  // the reorder, delivered while the row is still painted at the old position,
  // so one refresh sees nothing and the bar waits for the next mutation — a
  // hover card from moving the pointer over the workspace. While the glide is
  // running the bar must stick to the row's visual box, and it must not start
  // its own 600ms travel (that would finish long after the row arrived).
  const { document, cleanup, animations } = mount(workspaceTree(0))
  const frames = scriptedFrames()
  let gliding = true
  document.getAnimations = () => (gliding
    ? [{ playState: 'running', effect: { target: trees(document)[0] } }]
    : [])
  try {
    refresh(false)
    const bar = document.querySelector('.winui3-indicator')
    assert.equal(bar.style.top, '108px', 'fixture: the bar rests on row 0')
    const before = animations.length
    const slot = document.querySelector('[data-slot="sidebar.workspaces"]')

    // Mid-glide: the row has visually moved, but no new mutation will fire.
    moveSelectedRow(document, 0, 80)
    noteDomMutations([{ target: slot }])
    frames.flush()
    assert.equal(bar.style.top, '88px', 'the bar sticks to the row mid-glide')
    assert.equal(animations.length, before, 'the glide is the motion; the bar does not travel')

    moveSelectedRow(document, 0, 60)
    frames.flush()
    assert.equal(bar.style.top, '68px', 'the bar keeps riding the row to the top')

    // Settled. A later geometry change with no glide must NOT be sampled —
    // that path is the instant pin, which travels from refresh(true).
    gliding = false
    frames.flush()
    moveSelectedRow(document, 0, 40)
    noteDomMutations([{ target: slot }])
    assert.equal(frames.flush(), 0, 'no glide, no follow frames')
    assert.equal(bar.style.top, '68px', 'the bar stays until a real refresh')
  } finally {
    frames.restore()
    cleanup()
  }
})

test('a settings cell change travels in the settings list', () => {
  const { document, cleanup, animations } = mount(settingsRail(0))
  try {
    refresh(false)
    const before = animations.length

    // Move `aria-current` from the first cell to the third.
    const cells = document.querySelectorAll('[data-shortcut-modal="settings"] nav button')
    assert.equal(cells.length, 3, 'fixture sanity: three nav cells')
    cells[0].removeAttribute('aria-current')
    cells[2].setAttribute('aria-current', 'true')
    refresh(true)

    const fresh = animations.slice(before)
    assert.equal(fresh.length, 1)
    // Cell centres: 240+20-8 = 252 for the first, 328+20-8 = 340 for the third.
    assert.equal(fresh[0].keyframes[0].top, '252px')
    assert.equal(fresh[0].keyframes[2].top, '340px')
    assert.equal(parseFloat(fresh[0].keyframes[1].height), 16 + 88, 'stretches by the 88px gap')
  } finally { cleanup() }
})





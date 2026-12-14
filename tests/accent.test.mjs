/**
 * Behaviour tests for the accent watch.
 *
 * The shipped defect (2026-11-30, user: "小蓝条和各种控件的颜色不会实时同步
 * 主题色来变化"): the accent was fetched ONCE at activation, so after the user
 * changed the Windows accent colour, every accent-painted control — the
 * navigation indicator, switches, sliders, focus underlines — kept the old
 * colour until the page was reloaded.
 *
 * These tests drive the real `startAccentWatch` with injected timers and
 * reads: a changed answer must be re-applied, an unchanged one must not, and
 * the timer + focus listener must be torn down on stop.
 *
 * Run: node --test tests/
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { accentCss, sameSystem, startAccentWatch } from '../src/accent.js'

/* A fake timer that only advances when the test says so. */
function fakeTimer() {
  /** @type {Array<() => void>} */
  const ticks = []
  return {
    setInterval: (fn) => { ticks.push(fn); return ticks.length - 1 },
    clearInterval: () => {},
    /** Run every registered tick once, as the interval firing would. */
    fire: () => { for (const fn of [...ticks]) fn() },
  }
}

/** A window double that records added listeners. */
function fakeWindow() {
  /** @type {Record<string, () => void>} */
  const listeners = {}
  return {
    addEventListener: (name, fn) => { listeners[name] = fn },
    removeEventListener: (name) => { delete listeners[name] },
    /** Trigger the focus listener, as a real focus event would. */
    focus: () => { listeners.focus?.() },
    get added() { return Object.keys(listeners) },
  }
}

/** One registry answer, with overridable facts. */
const system = (over = {}) => ({
  accent: { light3: '#99ebff', light2: '#4cc2ff', light1: '#0091f8', accent: '#0078d4', dark1: '#0067c0', dark2: '#003e92', dark3: '#001a68' },
  source: 'AccentPalette',
  transparency: true,
  appsLight: true,
  available: true,
  ...over,
})

test('a changed accent is re-applied without a reload', async () => {
  const answers = [system(), system({ accent: { light3: '#efe6ca', light2: '#dac5a8', light1: '#b48c6d', accent: '#a67656', dark1: '#8b5c43', dark2: '#6a3c2b', dark3: '#43170f' } })]
  let calls = 0
  const applied = []
  const timer = fakeTimer()
  const win = fakeWindow()
  const stop = startAccentWatch({
    read: async () => answers[Math.min(calls, answers.length - 1)],
    apply: (next) => { applied.push(next.accent.dark1) },
    every: 5000,
    timer,
    windowLike: win,
  })
  // First tick runs at start: the activation read.
  await new Promise(resolve => { setImmediate(resolve) })
  await new Promise(resolve => { setImmediate(resolve) })
  assert.equal(applied.length, 1, 'activation read applies once')
  assert.equal(applied[0], '#0067c0')

  // The user changes the accent; the interval fires; the poll reads answer 2.
  calls = 1
  timer.fire()
  await new Promise(resolve => { setImmediate(resolve) })
  await new Promise(resolve => { setImmediate(resolve) })
  assert.equal(applied.length, 2, 'the interval read applies the change')
  assert.equal(applied[1], '#8b5c43', 'it applies the NEW accent')

  // Window focus re-reads too — the common "changed it in Settings, came back
  // to the app" path, WITHOUT waiting for the interval. The read now returns a
  // third, differently-changed answer, so the focus tick has news to apply.
  answers.push(system({ accent: { light3: '#efe6ca', light2: '#dac5a8', light1: '#b48c6d', accent: '#a67656', dark1: '#7a4a2c', dark2: '#5a2e1a', dark3: '#331005' } }))
  calls = 2
  win.focus()
  await new Promise(resolve => { setImmediate(resolve) })
  await new Promise(resolve => { setImmediate(resolve) })
  assert.equal(applied.length, 3, 'focus re-reads the accent')
  assert.equal(applied[2], '#7a4a2c', 'focus applies the newest answer')

  // A focus tick with nothing new applies nothing: the watch is quiet when the
  // accent has not moved.
  win.focus()
  await new Promise(resolve => { setImmediate(resolve) })
  await new Promise(resolve => { setImmediate(resolve) })
  assert.equal(applied.length, 3, 'an unchanged focus tick is a no-op')

  stop()
})

test('an unchanged answer never re-applies', async () => {
  const answer = system()
  const applied = []
  const timer = fakeTimer()
  const stop = startAccentWatch({
    read: async () => answer,
    apply: (next) => { applied.push(next) },
    timer,
  })
  await Promise.resolve()
  await Promise.resolve()
  assert.equal(applied.length, 1, 'activation applies')
  timer.fire()
  timer.fire()
  await Promise.resolve()
  await Promise.resolve()
  assert.equal(applied.length, 1, 'identical answers are not re-applied')
  stop()
})

test('a failed read keeps the last good accent', async () => {
  let fail = false
  const applied = []
  const timer = fakeTimer()
  const stop = startAccentWatch({
    read: async () => { if (fail) throw new Error('route down'); return system() },
    apply: (next) => { applied.push(next.accent.dark1) },
    timer,
  })
  await Promise.resolve()
  await Promise.resolve()
  assert.equal(applied.length, 1)

  fail = true
  timer.fire()
  await Promise.resolve()
  await Promise.resolve()
  assert.equal(applied.length, 1, 'a rejected read applies nothing')
  assert.equal(applied[0], '#0067c0', 'the last good answer stays')

  fail = false
  timer.fire()
  await Promise.resolve()
  await Promise.resolve()
  assert.equal(applied.length, 1, 'the recovered identical answer is also skipped')
  stop()
})

test('stop tears the timer and the focus listener down', () => {
  const timer = fakeTimer()
  const win = fakeWindow()
  const stop = startAccentWatch({ read: async () => system(), apply: () => {}, timer, windowLike: win })
  assert.deepEqual(win.added, ['focus'])
  stop()
  assert.deepEqual(win.added, [], 'the focus listener is removed')
})

test('sameSystem compares only the painted facts', () => {
  const a = system()
  assert.equal(sameSystem(a, system()), true, 'equal facts are the same')
  assert.equal(sameSystem(a, system({ source: 'fallback' })), true, 'diagnostics are ignored')
  assert.equal(sameSystem(a, system({ transparency: false })), false, 'a flipped toggle repaints')
  assert.equal(
    sameSystem(a, system({ accent: { ...a.accent, dark1: '#8b5c43' } })),
    false,
    'a changed ladder repaints',
  )
  assert.equal(sameSystem(null, null), true)
  assert.equal(sameSystem(null, a), false)
})

test('accentCss emits both scheme blocks from the live ladder', () => {
  const css = accentCss({ light3: '#efe6ca', light2: '#dac5a8', light1: '#b48c6d', accent: '#a67656', dark1: '#8b5c43', dark2: '#6a3c2b', dark3: '#43170f' })
  assert.match(css, /body \{\s*--winui-accent-fill: #8b5c43;/, 'light fill = Dark1 rung')
  assert.match(css, /--winui-nav-indicator: #8b5c43;/, 'the indicator shares the rung')
  assert.match(css, /rgba\(139, 92, 67, 0\.9\)/, 'hover = 90% alpha of the rung')
  assert.match(css, /body\[data-ds-dark-theme\] \{\s*--winui-accent-fill: #dac5a8;/, 'dark fill = Light2 rung')
  assert.match(css, /--winui-accent-text: #efe6ca;/, 'dark text = Light3 rung')
})

test('the popover search accent follows the token, not a literal stock blue', async () => {
  // The second half of the defect: the search bar hard-coded the stock blue
  // (`rgb(0,103,192)` / `rgb(76,194,255)`), so its caret and focus underline
  // ignored a changed accent even after a reload. It must emit the token.
  const { searchPalette } = await import('../src/popover-search.js')
  for (const dark of [true, false]) {
    const palette = searchPalette(dark)
    assert.ok(
      palette.accent.startsWith('var(--winui-accent-fill'),
      `${dark ? 'dark' : 'light'} accent reads the token`,
    )
  }
  // No literal accent SURVIVES as the value: only as the var() fallback, which
  // paints exactly when no ladder ever arrived — the documented stock default.
  const source = await import('node:fs').then(fs => fs.readFileSync(new URL('../src/popover-search.js', import.meta.url), 'utf8'))
  assert.equal(/accent:\s*'rgb\(/.test(source), false, 'no literal accent as the value')
  assert.match(source, /accent: 'var\(--winui-accent-fill, rgb\(76, 194, 255\)\)'/, 'dark keeps the stock fallback')
  assert.match(source, /accent: 'var\(--winui-accent-fill, rgb\(0, 103, 192\)\)'/, 'light keeps the stock fallback')
})

test('the watch is wired in client-body (poll + focus, not one fetch)', async () => {
  const fs = await import('node:fs')
  const source = fs.readFileSync(new URL('../src/client-body.js', import.meta.url), 'utf8')
  assert.match(source, /startAccentWatch\(/, 'the effect uses the watch')
  assert.match(source, /ACCENT_POLL_MS/, 'the interval is named and configured')
  assert.doesNotMatch(source, /void load\(\)/, 'the one-shot fetch is gone')
})

test('the colour helpers duplicated in client-body stay byte-identical to accent.js', async () => {
  // The loader concatenates sources in one scope, so channelsOf/withAlpha/
  // accentCss exist twice. If the copies drift, one of them ships untested.
  const fs = await import('node:fs')
  const body = fs.readFileSync(new URL('../src/client-body.js', import.meta.url), 'utf8')
  const accent = fs.readFileSync(new URL('../src/accent.js', import.meta.url), 'utf8')
  const extract = (src, name) => {
    const m = new RegExp(`function ${name}\\([\\s\\S]*?\\n\\}`).exec(src)
    return m === null ? null : m[0]
  }
  for (const name of ['channelsOf', 'withAlpha', 'accentCss']) {
    assert.notEqual(extract(body, name), null, `client-body declares ${name}`)
    assert.equal(extract(body, name), extract(accent, name), `${name} in client-body is byte-identical`)
  }
})
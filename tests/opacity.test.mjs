/**
 * Behaviour tests for the Acrylic opacity preference.
 *
 * What a user can feel here is narrow but real: open the settings page, move a
 * slider, and the surfaces change — and the choice survives a restart. These
 * tests pin the two halves of that:
 *
 *   1. a saved value is what the slide shows and what gets published;
 *   2. a family nobody touched keeps following the theme instead of being
 *      frozen at whatever the first read happened to see.
 *
 * Assertions are on the published custom property and the number the page
 * would display, not on internal bookkeeping.
 *
 * Run: node --test tests/
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildBody, installGlobals } from './mini-dom.mjs'

const opacity = await import('../src/opacity.js')
const {
  OPACITY_KEY,
  OPACITY_FAMILIES,
  readOpacity,
  writeOpacity,
  publishOpacity,
  effectiveOpacity,
  applySavedOpacity,
  unpublishOpacity,
  resetOpacity,
} = opacity

/**
 * Install a fake localStorage for one test.
 * @param initial - entries to seed, or undefined for an empty store.
 * @returns the store and a cleanup function.
 */
function installStorage(initial) {
  const previous = globalThis.localStorage
  const store = new Map(Object.entries(initial ?? {}))
  globalThis.localStorage = {
    getItem: key => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => { store.set(key, String(value)) },
    removeItem: key => { store.delete(key) },
  }
  return {
    store,
    cleanup() {
      if (previous === undefined) delete globalThis.localStorage
      else globalThis.localStorage = previous
    },
  }
}

/**
 * Mount an element tree and install it as the ambient document.
 * @param customProps - stylesheet-declared custom property values.
 * @returns the document and a cleanup function.
 */
function mountDocument(customProps) {
  const document = buildBody([])
  const restore = installGlobals(document, { customProps })
  return {
    document,
    cleanup() { restore() },
  }
}

/** The three family keys, for readable assertions. */
const KEYS = OPACITY_FAMILIES.map(family => family.key)

test('the three families are menu, select and dialog', () => {
  // The settings page and the CSS both key off this table.
  assert.deepEqual(KEYS, ['menu', 'select', 'dialog'])
  for (const family of OPACITY_FAMILIES) {
    assert.match(family.cssVar, /^--winui-alpha-/u, `${family.key} publishes a custom property`)
    assert.ok(family.label.length > 0, `${family.key} has a label`)
  }
})

test('nothing is saved on a fresh install', () => {
  const storage = installStorage()
  const doc = mountDocument()
  try {
    assert.deepEqual(readOpacity(), {}, 'no preference yet')
  } finally { doc.cleanup(); storage.cleanup() }
})

test('a saved value round-trips', () => {
  const storage = installStorage()
  const doc = mountDocument()
  try {
    writeOpacity({ menu: 40 })
    assert.deepEqual(readOpacity(), { menu: 40 })
    assert.ok(storage.store.has(OPACITY_KEY), 'stored under the plugin key')
  } finally { doc.cleanup(); storage.cleanup() }
})

test('corrupt or non-object storage is ignored instead of thrown', () => {
  const doc = mountDocument()
  for (const raw of ['not json', '[1,2,3]', 'null', '"text"']) {
    const storage = installStorage({ [OPACITY_KEY]: raw })
    try {
      assert.deepEqual(readOpacity(), {}, `ignores ${raw}`)
    } finally { storage.cleanup() }
  }
  doc.cleanup()
})

test('a storage failure does not throw', () => {
  const doc = mountDocument()
  const previous = globalThis.localStorage
  globalThis.localStorage = {
    getItem() { throw new Error('denied') },
    setItem() { throw new Error('denied') },
  }
  try {
    assert.deepEqual(readOpacity(), {})
    assert.doesNotThrow(() => writeOpacity({ menu: 10 }))
  } finally {
    globalThis.localStorage = previous
    doc.cleanup()
  }
})

test('publishing writes the custom property on body', () => {
  // On body, not :root: the palette blocks declare these properties there, so
  // an inline declaration on body is what actually outranks them.
  const doc = mountDocument()
  try {
    publishOpacity('--winui-alpha-menu', 55)
    assert.equal(doc.document.body.style['--winui-alpha-menu'], '55%')
  } finally { doc.cleanup() }
})

test('a saved value wins over the stylesheet', () => {
  const storage = installStorage()
  const doc = mountDocument({ '--winui-alpha-menu': '86%' })
  try {
    const family = OPACITY_FAMILIES.find(entry => entry.key === 'menu')
    assert.equal(effectiveOpacity(family, {}), 86, 'untouched family follows the theme')
    assert.equal(effectiveOpacity(family, { menu: 30 }), 30, 'saved value wins')
  } finally { doc.cleanup(); storage.cleanup() }
})

test('an unsaved family follows the theme after a theme flip', () => {
  // This is the bug the fallback prevents: freezing every family at the first
  // read would make the light default stick in dark mode.
  const doc = mountDocument({ '--winui-alpha-dialog': '92%' })
  try {
    const family = OPACITY_FAMILIES.find(entry => entry.key === 'dialog')
    assert.equal(effectiveOpacity(family, {}), 92)
  } finally { doc.cleanup() }

  const dark = mountDocument({ '--winui-alpha-dialog': '86%' })
  try {
    const family = OPACITY_FAMILIES.find(entry => entry.key === 'dialog')
    assert.equal(effectiveOpacity(family, {}), 86, 'same family, other palette')
  } finally { dark.cleanup() }
})

test('out-of-range saved values are clamped, not trusted', () => {
  const doc = mountDocument({ '--winui-alpha-menu': '86%' })
  try {
    const family = OPACITY_FAMILIES.find(entry => entry.key === 'menu')
    assert.equal(effectiveOpacity(family, { menu: 480 }), 100)
    assert.equal(effectiveOpacity(family, { menu: -20 }), 0)
    assert.equal(effectiveOpacity(family, { menu: 41.6 }), 42, 'rounded to a whole percent')
  } finally { doc.cleanup() }
})

test('a non-numeric saved value falls back instead of rendering NaN%', () => {
  const doc = mountDocument({ '--winui-alpha-menu': '86%' })
  try {
    const family = OPACITY_FAMILIES.find(entry => entry.key === 'menu')
    assert.equal(effectiveOpacity(family, { menu: 'half' }), 86)
    assert.equal(effectiveOpacity(family, { menu: Number.NaN }), 86)
  } finally { doc.cleanup() }
})

test('activation publishes the saved families and nothing else', () => {
  const storage = installStorage({ [OPACITY_KEY]: JSON.stringify({ select: 25 }) })
  const doc = mountDocument({ '--winui-alpha-menu': '86%', '--winui-alpha-dialog': '92%' })
  try {
    applySavedOpacity()
    assert.equal(doc.document.body.style['--winui-alpha-select'], '25%', 'saved family published')
    assert.equal(doc.document.body.style['--winui-alpha-menu'], '', 'untouched family left to CSS')
    assert.equal(doc.document.body.style['--winui-alpha-dialog'], '', 'untouched family left to CSS')
  } finally { doc.cleanup(); storage.cleanup() }
})

test('a full round trip: save, publish, read back', () => {
  const storage = installStorage()
  const doc = mountDocument()
  try {
    // What the settings page does when a slider moves.
    const family = OPACITY_FAMILIES.find(entry => entry.key === 'dialog')
    publishOpacity(family.cssVar, 64)
    const saved = { ...readOpacity(), dialog: 64 }
    writeOpacity(saved)

    assert.equal(doc.document.body.style['--winui-alpha-dialog'], '64%', 'live surface moved')
    assert.equal(readOpacity().dialog, 64, 'and it survives a reload')
  } finally { doc.cleanup(); storage.cleanup() }
})

test('an unresolvable value is reported as unknown, not as zero', async () => {
  // 0% is a real choice (fully transparent), so "could not read" must not look
  // identical to it — that would show a number that does not match the render.
  const doc = mountDocument({})
  try {
    const family = OPACITY_FAMILIES.find(entry => entry.key === 'menu')
    assert.equal(effectiveOpacity(family, {}), undefined)

    const { effectiveOpacity: fn } = await import('../src/opacity.js')
    assert.equal(fn(family, { menu: 0 }), 0, 'a real zero still reports as zero')
  } finally { doc.cleanup() }
})

test('every family cssVar is actually declared by the stylesheet', async () => {
  // The family table repeats the property names by hand. Without this guard a
  // rename in winui3.css leaves the slider reading nothing, silently.
  const { readFile } = await import('node:fs/promises')
  const { fileURLToPath } = await import('node:url')
  const { dirname, join } = await import('node:path')
  const here = dirname(fileURLToPath(import.meta.url))
  const css = await readFile(join(here, '..', 'src', 'winui3.css'), 'utf8')

  for (const family of OPACITY_FAMILIES) {
    const declared = css.includes(`${family.cssVar}:`)
    assert.ok(declared, `${family.cssVar} (${family.key}) is declared in winui3.css`)
  }
  // Both palettes must define them, or one theme falls back to nothing.
  for (const family of OPACITY_FAMILIES) {
    const occurrences = css.split(`${family.cssVar}:`).length - 1
    assert.ok(occurrences >= 2, `${family.cssVar} is declared for both palettes (found ${occurrences})`)
  }
})

test('dispose removes the inline properties it published', () => {
  // Disabling the plugin must restore the per-theme defaults, which is what
  // DETAIL.md promises.
  const storage = installStorage({ [OPACITY_KEY]: JSON.stringify({ menu: 40, dialog: 70 }) })
  const doc = mountDocument()
  try {
    applySavedOpacity()
    assert.equal(doc.document.body.style['--winui-alpha-menu'], '40%')

    unpublishOpacity()
    assert.equal(doc.document.body.style['--winui-alpha-menu'], '', 'menu released')
    assert.equal(doc.document.body.style['--winui-alpha-dialog'], '', 'dialog released')
  } finally { doc.cleanup(); storage.cleanup() }
})

test('reset returns every family to its theme default', () => {
  const storage = installStorage({ [OPACITY_KEY]: JSON.stringify({ menu: 20, select: 30 }) })
  const doc = mountDocument({ '--winui-alpha-menu': '86%', '--winui-alpha-select': '90%' })
  try {
    applySavedOpacity()
    const remaining = resetOpacity()

    assert.deepEqual(remaining, {}, 'nothing saved afterwards')
    assert.equal(doc.document.body.style['--winui-alpha-menu'], '', 'inline released')
    const menu = OPACITY_FAMILIES.find(entry => entry.key === 'menu')
    assert.equal(effectiveOpacity(menu, readOpacity()), 86, 'back to the stylesheet value')
  } finally { doc.cleanup(); storage.cleanup() }
})

test('opacity is true alpha; blur is dropped at 0 and 100, kept in between', () => {
  const doc = mountDocument({})
  try {
    const fam = OPACITY_FAMILIES[0]
    publishOpacity(fam.cssVar, 0, fam.blurVar)
    assert.equal(doc.document.body.style[fam.cssVar], '0%', '0 = fully transparent')
    assert.equal(doc.document.body.style[fam.blurVar], 'none', '0% drops the Gaussian blur')
    publishOpacity(fam.cssVar, 100, fam.blurVar)
    assert.equal(doc.document.body.style[fam.cssVar], '100%', '100 = fully opaque')
    assert.equal(doc.document.body.style[fam.blurVar], 'none', '100% drops the Gaussian blur')
    publishOpacity(fam.cssVar, 50, fam.blurVar)
    assert.equal(doc.document.body.style[fam.cssVar], '50%')
    assert.notEqual(doc.document.body.style[fam.blurVar], 'none', 'mid-range keeps blur')
    unpublishOpacity()
    assert.equal(doc.document.body.style[fam.cssVar], '', 'alpha released')
    assert.equal(doc.document.body.style[fam.blurVar], '', 'blur gate released')
  } finally { doc.cleanup() }
})

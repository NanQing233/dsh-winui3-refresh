/**
 * Guards for the control-coverage CSS (CheckBox / RadioButton / Slider /
 * NumberBox / DatePicker) and the selected-fill token.
 *
 * These controls are pure stylesheet chrome — there is no JS controller to
 * drive in mini-dom — so the assertions read `src/winui3.css` directly, exactly
 * as opacity.test.mjs guards the `--winui-alpha-*` names. The invariants worth
 * guarding are the cross-file ones that fail silently:
 *   - every control follows the *system accent* (`--winui-accent-fill`), not a
 *     hardcoded colour, so changing the Windows accent recolours them;
 *   - every `--winui-control-*` token is declared in BOTH palettes, or one theme
 *     falls back to nothing;
 *   - the selected-fill token is declared (not just referenced via fallback) and
 *     actually consumed by the selected rules.
 *
 * Run: node --test tests/
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const css = await readFile(join(here, '..', 'src', 'winui3.css'), 'utf8')

/** Split the sheet into the light (body) and dark (body[data-ds-dark-theme]) palette blocks. */
function paletteBlocks() {
  const light = /body\s*\{([\s\S]*?)\n\}/.exec(css)
  const dark = /body\[data-ds-dark-theme\]\s*\{([\s\S]*?)\n\}/.exec(css)
  return { light: light ? light[1] : '', dark: dark ? dark[1] : '' }
}

const CONTROL_TOKENS = [
  '--winui-control-strong-fill',
  '--winui-control-solid-fill',
  '--winui-control-alt-fill',
  '--winui-control-stroke',
]

test('every control token is declared in both palettes', () => {
  const { light, dark } = paletteBlocks()
  for (const token of CONTROL_TOKENS) {
    assert.ok(light.includes(`${token}:`), `${token} declared in the light palette`)
    assert.ok(dark.includes(`${token}:`), `${token} declared in the dark palette`)
  }
})

test('native checkbox and radio follow the system accent', () => {
  // The accent token is shared with the Host ladder; a hardcoded colour here
  // would silently stop following the Windows accent.
  const block = /input\[type='checkbox'\],\s*input\[type='radio'\]\s*\{([\s\S]*?)\}/.exec(css)
  assert.ok(block, 'the native checkbox/radio rule exists')
  assert.ok(block[1].includes('accent-color: var(--winui-accent-fill)'), 'accent-color uses the accent token')
})

test('slider thumb carries the accent inner dot in both engine prefixes', () => {
  for (const prefix of ['::-webkit-slider-thumb', '::-moz-range-thumb']) {
    const re = new RegExp(`input\\[type='range'\\]${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([\\s\\S]*?)\\}`)
    const block = re.exec(css)
    assert.ok(block, `${prefix} rule exists`)
    assert.ok(block[1].includes('var(--winui-accent-fill)'), `${prefix} uses the accent token`)
    assert.ok(block[1].includes('var(--winui-control-solid-fill)'), `${prefix} uses the solid disc token`)
  }
})

test('slider track is the Fluent 4dp strong-fill rail', () => {
  const block = /input\[type='range'\]::-webkit-slider-runnable-track\s*\{([\s\S]*?)\}/.exec(css)
  assert.ok(block, 'the webkit track rule exists')
  assert.ok(block[1].includes('height: 4px'), 'track height is SliderTrackThemeHeight (4dp)')
  assert.ok(block[1].includes('var(--winui-control-strong-fill)'), 'rail uses the strong-fill token')
})

test('role-based option containers are never force-sized (question-card regression)', () => {
  // The host puts role=radio/checkbox on FULL-SIZE option rows (question card,
  // pickers), not 20×20 glyphs. Forcing width/height on the bare role collapsed
  // those rows and wrapped their labels vertically (2026-11-22 regression).
  // Guard: no bare [role=radio]/[role=checkbox] rule may set width/height.
  const bare = /\[role='(?:radio|checkbox)'\](?:\[aria-checked='[^']*'\])?\s*\{([^}]*)\}/g
  for (const m of css.matchAll(bare)) {
    assert.ok(!/\bwidth\s*:/.test(m[1]), `no forced width on bare role rule: ${m[0].slice(0, 40)}`)
    assert.ok(!/\bheight\s*:/.test(m[1]), `no forced height on bare role rule: ${m[0].slice(0, 40)}`)
  }
})

test('number and date inputs are covered', () => {
  assert.ok(/input\[type='number'\]\s*\{/.test(css), 'number input rule exists')
  assert.ok(css.includes("input[type='number']::-webkit-inner-spin-button"), 'number spinner is styled')
  assert.ok(/input\[type='date'\]/.test(css), 'date input rule exists')
  assert.ok(css.includes('::-webkit-calendar-picker-indicator'), 'calendar indicator is styled')
})

test('the selected-fill token is declared in both palettes and consumed', () => {
  // F1: the token used to be referenced only via a fallback, so selected fill
  // silently equalled hover. It must now be a real declaration in both themes.
  const { light, dark } = paletteBlocks()
  assert.ok(light.includes('--dsw-alias-interactive-bg-selected:'), 'selected token declared (light)')
  assert.ok(dark.includes('--dsw-alias-interactive-bg-selected:'), 'selected token declared (dark)')
  const uses = css.split('var(--dsw-alias-interactive-bg-selected').length - 1
  assert.ok(uses >= 3, `selected rules consume the token (found ${uses})`)
})
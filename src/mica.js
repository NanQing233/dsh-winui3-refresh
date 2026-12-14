/**
 * Optional renderer-level Mica base (extra feature, NOT required by the skin).
 *
 * The skin ships a documented Mica *fallback* (opaque SolidBackgroundFillColorBase
 * + wash). When the user opts in, the plugin paints the runtime-fetched Windows
 * wallpaper as an opaque page base and lets the shared Acrylic filter blur that
 * backdrop. Wallpaper is read fresh on every page load, so changing the desktop
 * wallpaper requires no rebuild — just reload. This avoids Chromium's
 * transparent-window text readback defect and does not require the optional
 * Electron shell patch.
 *
 * Default is OFF and the attribute is absent, so the plugin renders exactly as
 * before with or without the shell patch — it never depends on the patch.
 */

/** Storage key. Literal so this module needs nothing from the caller. */
const MICA_KEY = 'dsh-winui3/real-mica'

/** Stock Windows 11 blue ladder — used until (or in place of) the Host answer. */
const FALLBACK_LADDER = Object.freeze({
  accent: '#0078d4',
  dark2: '#003e92',
})

/**
 * Read the opt-in. Anything but an explicit "1" is off.
 * @returns true only when the user opted in.
 */
function readMica() {
  try {
    return globalThis.localStorage?.getItem(MICA_KEY) === '1'
  } catch {
    return false
  }
}

/**
 * Persist the opt-in. A storage failure must not break the page.
 * @param on - whether real Mica base is enabled.
 */
function writeMica(on) {
  try {
    globalThis.localStorage?.setItem(MICA_KEY, on ? '1' : '0')
  } catch {
    // Private mode / quota: the live attribute still applies this session.
  }
}

/**
 * Set or clear the root attribute the stylesheet keys on. Scoped so that with
 * the attribute absent (default) no rule matches and the fallback is untouched.
 * @param on - whether to enable the renderer-level wallpaper base.
 */
function applyMica(on) {
  if (typeof document === 'undefined' || document.documentElement === null) return
  const root = document.documentElement
  if (on) root.setAttribute('data-winui3-mica', '')
  else {
    root.removeAttribute('data-winui3-mica')
    root.style.removeProperty('--winui-mica-tint-light')
    root.style.removeProperty('--winui-mica-tint-dark')
    // Also remove any wallpaper style so a full disable leaves no residue.
    if (typeof document.querySelectorAll === 'function') {
      document.querySelectorAll(`style[data-plugin-css=${JSON.stringify(MICA_WALLPAPER_STYLE_ID)}]`).forEach(style => style.remove())
    }
  }
}

const MICA_WALLPAPER_STYLE_ID = 'dsh-winui3-refresh/mica-wallpaper'

/**
 * Storage key of the DWM opt-in. Separate from {@link MICA_KEY}: the first
 * toggle paints the in-page system-colour tint, this one reveals the window's
 * own DWM backdrop (which samples the desktop wallpaper) by making the page
 * fully transparent and suppressing that tint.
 */
const DWM_MICA_KEY = 'dsh-winui3/dwm-mica'

/**
 * Read the DWM opt-in. Anything but an explicit "1" is off.
 * @returns true only when the user opted in.
 */
function readDwmMica() {
  try {
    return globalThis.localStorage?.getItem(DWM_MICA_KEY) === '1'
  } catch {
    return false
  }
}

/**
 * Persist the DWM opt-in. A storage failure must not break the page.
 * @param on - whether the DWM backdrop is revealed.
 */
function writeDwmMica(on) {
  try {
    globalThis.localStorage?.setItem(DWM_MICA_KEY, on ? '1' : '0')
  } catch {
    // Private mode / quota: the live attribute still applies this session.
  }
}

/**
 * Set or clear the DWM attribute. Revealing the backdrop implies the
 * transparency attribute the stylesheet already clears the column chain on,
 * so both are kept in sync rather than duplicating twenty selectors.
 * @param on - whether the DWM backdrop is revealed.
 */
function applyDwmMica(on) {
  if (typeof document === 'undefined' || document.documentElement === null) return
  const root = document.documentElement
  if (on) {
    root.setAttribute('data-winui3-mica', '')
    root.setAttribute('data-winui3-dwm-mica', '')
    return
  }
  root.removeAttribute('data-winui3-dwm-mica')
  // The other toggle owns whether the transparency attribute survives.
  if (!readMica()) root.removeAttribute('data-winui3-mica')
}

/**
 * @param r - 0..255
 * @param g - 0..255
 * @param b - 0..255
 * @returns the `#rrggbb` form.
 */
function rgbHex(r, g, b) {
  const h = v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')
  return `#${h(r)}${h(g)}${h(b)}`
}

/**
 * Linear blend of two hex colours; pure so the maths is unit-testable.
 * @param baseHex - the theme base (`SolidBackgroundFillColorBase`).
 * @param sampleHex - the Windows system accent colour.
 * @param ratio - how much of the sample survives (0..1).
 * @returns the blended `#rrggbb`.
 */
function mixTint(baseHex, sampleHex, ratio) {
  const parse = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))
  const [br, bg, bb] = parse(baseHex)
  const [sr, sg, sb] = parse(sampleHex)
  return rgbHex(br + (sr - br) * ratio, bg + (sg - bg) * ratio, bb + (sb - bb) * ratio)
}

/**
 * Paint the Mica base layer tinted from the **Windows accent ladder** the Host
 * already returns. The tint is set as a CSS variable on <html> so the focus
 * transition (active tint ↔ inactive neutral) is a native CSS transition,
 * exactly like Windows' own gradual Mica focus fade — not a style swap.
 *
 * Light mode blends the `accent` rung at 4% into `SolidBackgroundFillColorBase`
 * light; dark mode blends the `dark2` rung at 11% into the dark base — the
 * dark2 rung is WinUI's own dark backdrop rung and lands within ~2.5 units of
 * Windows Settings' measured dark Mica pixels (2026-11-27 pixel-parity session).
 *
 * @param {{ accent?: string, dark2?: string } | null} ladder - the accent ladder.
 * @param {boolean} focused - whether the window is focused (default true).
 * @returns {() => void} disposer for the base-layer stylesheet.
 */
function applyMicaBase(ladder, focused = true) {
  if (typeof document === 'undefined') return () => {}
  const root = document.documentElement
  const id = JSON.stringify(MICA_WALLPAPER_STYLE_ID)
  // Remove any stale style from a previous instance / reload.
  document.querySelectorAll(`style[data-plugin-css=${id}]`).forEach(style => style.remove())
  if (!root.hasAttribute('data-winui3-mica')) {
    root.style.removeProperty('--winui-mica-tint-light')
    root.style.removeProperty('--winui-mica-tint-dark')
    return () => {}
  }
  // The Host accent fetch can fail (route race after a DSH restart, no web
  // server, etc.); the stock Windows 11 blue keeps the material alive until
  // the ladder arrives, exactly like the Host's own accent fallback.
  const source = (ladder !== null && typeof ladder === 'object') ? ladder : FALLBACK_LADDER
  const lightHex = typeof source.accent === 'string' ? source.accent : FALLBACK_LADDER.accent
  const darkHex = typeof source.dark2 === 'string' ? source.dark2 : FALLBACK_LADDER.dark2
  const lightTint = mixTint('#f3f3f3', lightHex, 0.04)
  const darkTint = mixTint('#202020', darkHex, 0.11)
  // The CSS variable pair drives both the light and dark ::before backgrounds.
  // Inactive = transparent, so CSS `background: var(--t, transparent)` fades
  // from the tinted colour to clear through the stylesheet's transition.
  // While the DWM backdrop is revealed there must be NO tint at all: the
  // window already samples the wallpaper, and an opaque tint was exactly what
  // hid it.
  const dwm = root.hasAttribute('data-winui3-dwm-mica')
  root.style.setProperty('--winui-mica-tint-light', dwm ? 'transparent' : focused ? lightTint : 'transparent')
  root.style.setProperty('--winui-mica-tint-dark', dwm ? 'transparent' : focused ? darkTint : 'transparent')
  // Insert the structural style once (the variables above carry the colour).
  // The transition lives in the main stylesheet, not here, so every state
  // change — focus, blur, theme flip, ladder arrival — animates for free.
  if (document.querySelector(`style[data-plugin-css=${id}]`) === null) {
    const style = document.createElement('style')
    style.dataset.pluginCss = MICA_WALLPAPER_STYLE_ID
    style.textContent = [
      `html[data-winui3-mica]::before {`,
      `  content: ''; position: fixed; inset: 0; z-index: -1; pointer-events: none;`,
      `  background: var(--winui-mica-tint-light, transparent);`,
      `  transition: background 0.35s cubic-bezier(0.1, 0.9, 0.2, 1);`,
      `}`,
      `html[data-winui3-mica]:has(body[data-ds-dark-theme])::before {`,
      `  background: var(--winui-mica-tint-dark, transparent);`,
      `}`,
    ].join('\n')
    document.head.append(style)
  }
  return () => {
    document.querySelectorAll(`style[data-plugin-css=${id}]`).forEach(s => s.remove())
    root.style.removeProperty('--winui-mica-tint-light')
    root.style.removeProperty('--winui-mica-tint-dark')
  }
}

/**
 * The two Mica modes are exclusive: turning one on turns the other off.
 * @param mode - the mode just chosen: 'system' (page tint), 'dwm' (window
 *   wallpaper) or null (both off).
 * @returns the two flags to persist and apply.
 */
function micaModes(mode) {
  return { system: mode === 'system', dwm: mode === 'dwm' }
}

/**
 * Persist and apply one exclusive Mica mode in a single step, so the two
 * storage keys and the two attributes can never disagree.
 * @param mode - 'system' | 'dwm' | null.
 * @param ladder - the accent ladder for the tint (optional).
 * @returns the two applied flags.
 */
function applyMicaMode(mode, ladder = null) {
  const { system, dwm } = micaModes(mode)
  writeMica(system)
  writeDwmMica(dwm)
  applyMica(system)
  applyDwmMica(dwm)
  const focused = typeof document !== 'undefined' && typeof document.hasFocus === 'function'
    ? document.hasFocus()
    : true
  applyMicaBase(ladder, (system || dwm) && focused)
  return { system, dwm }
}

export {
  MICA_KEY, DWM_MICA_KEY, readMica, writeMica, applyMica, readDwmMica, writeDwmMica,
  applyDwmMica, micaModes, applyMicaMode, applyMicaBase, mixTint, MICA_WALLPAPER_STYLE_ID,
}
/**
 * Acrylic opacity preference.
 *
 * Extracted from `client-body.js` so the behaviour tests in `tests/` can import
 * it directly, exactly as `selection-bar.js` is. `build.mjs` concatenates the
 * module back into the one factory body, so at runtime it is the same code.
 *
 * Three surface families get their own knob: Microsoft ships no single number
 * for all of them, and they are read at different distances — a menu is small
 * and transient, a dialog carries long-form text and must stay legible.
 *
 * The preference is a *percentage of the documented tint*. The hue itself stays
 * in the stylesheet, so this can only move opacity, never break the palette.
 * Nothing is pinned until the user moves a slider: with no saved value each
 * family keeps its per-theme default from CSS.
 */

/** Storage key. Kept literal so this module needs nothing from the caller. */
const OPACITY_KEY = 'dsh-winui3/acrylic-opacity'

/**
 * The exposed families, in the order the settings page lists them.
 *
 * Both languages are carried inline rather than through a locale bundle: this
 * page is the only text the plugin owns, and the harness may render either
 * language depending on the user's setting.
 * @type {Array<{ key: string, cssVar: string, label: string, labelEn: string, hint: string, hintEn: string }>}
 */
const OPACITY_FAMILIES = [
  {
    key: 'menu',
    cssVar: '--winui-alpha-menu',
    blurVar: '--winui-blur-menu',
    label: '菜单',
    labelEn: 'Menus',
    hint: '弹出菜单、模型选择器与设置面板等浮层',
    hintEn: 'Menus, the model picker, and the settings panel',
  },
  {
    key: 'select',
    cssVar: '--winui-alpha-select',
    blurVar: '--winui-blur-select',
    label: '选单',
    labelEn: 'Dropdowns',
    hint: '各处组合框下拉的弹出列表',
    hintEn: 'Combobox select popovers and option lists',
  },
  {
    key: 'dialog',
    cssVar: '--winui-alpha-dialog',
    blurVar: '--winui-blur-dialog',
    label: '发送框',
    labelEn: 'Composer',
    hint: '会话区下方的消息输入框',
    hintEn: 'The message composer under the conversation',
  },
]

/**
 * Whether the page is rendering in Chinese.
 * @returns true for a zh-* document language.
 */
function prefersChinese() {
  try {
    const lang = document?.documentElement?.lang ?? navigator?.language ?? ''
    return String(lang).toLowerCase().startsWith('zh')
  } catch {
    return true
  }
}

/**
 * Read the saved preference.
 * @returns a partial map of family key to percentage; empty when never saved.
 */
function readOpacity() {
  try {
    const raw = globalThis.localStorage?.getItem(OPACITY_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

/**
 * Persist the preference. A storage failure must not break the page.
 * @param value - the full map.
 */
function writeOpacity(value) {
  try {
    globalThis.localStorage?.setItem(OPACITY_KEY, JSON.stringify(value))
  } catch {
    // Private mode or a quota error: the live value still applies this session.
  }
}

/**
 * Publish one family's opacity as a custom property on `<body>`.
 *
 * On `body`, not `:root`: the palette blocks declare these same properties on
 * `body`, so an inline declaration is the only thing that outranks them. It is
 * also what lets one number cover both themes.
 * @param cssVar - the custom property name.
 * @param percent - value in 0–100 (true opacity: 0 transparent, 100 opaque).
 * @param blurVar - optional per-family blur gate property.
 */
function publishOpacity(cssVar, percent, blurVar) {
  if (typeof document === 'undefined' || document.body === null) return
  document.body.style.setProperty(cssVar, `${percent}%`)
  // At 0% (fully transparent) or 100% (fully opaque) the Gaussian blur adds
  // nothing, so drop it to save the backdrop-filter cost; in between, restore
  // the family's shared blur by removing the inline gate.
  if (blurVar) {
    if (percent <= 0 || percent >= 100) document.body.style.setProperty(blurVar, 'none')
    else document.body.style.removeProperty(blurVar)
  }
}

/**
 * The value a family currently shows: the saved override, else whatever CSS
 * resolved for this theme.
 *
 * The CSS fallback matters on a cold start: `--winui-alpha-*` differs between
 * the light and dark palettes, so a family the user never touched has to keep
 * following the theme instead of being frozen at whatever the first read saw.
 *
 * Returns `undefined` when nothing could be resolved. That is deliberately not
 * `0`: 0% is a legitimate user choice (fully transparent), so reporting an
 * unreadable property as 0 would show a value that does not match the render.
 * @param family - one entry of `OPACITY_FAMILIES`.
 * @param saved - the saved map.
 * @returns the effective percentage, or undefined when unknown.
 */
function effectiveOpacity(family, saved) {
  const override = saved[family.key]
  if (typeof override === 'number' && Number.isFinite(override)) {
    return Math.min(100, Math.max(0, Math.round(override)))
  }
  if (typeof getComputedStyle !== 'function' || typeof document === 'undefined' || document.body === null) {
    return undefined
  }
  const resolved = getComputedStyle(document.body).getPropertyValue(family.cssVar)
  const parsed = Number.parseFloat(resolved)
  return Number.isFinite(parsed) ? Math.round(parsed) : undefined
}

/**
 * Apply every saved override.
 * @param families - the family table; defaults to `OPACITY_FAMILIES`.
 * @returns the map that was applied.
 */
function applySavedOpacity(families = OPACITY_FAMILIES) {
  const saved = readOpacity()
  for (const family of families) {
    if (typeof saved[family.key] === 'number') publishOpacity(family.cssVar, saved[family.key], family.blurVar)
  }
  return saved
}

/**
 * Undo everything `publishOpacity` wrote, so disabling the plugin restores the
 * per-theme defaults the stylesheet declares.
 * @param families - the family table; defaults to `OPACITY_FAMILIES`.
 */
function unpublishOpacity(families = OPACITY_FAMILIES) {
  if (typeof document === 'undefined' || document.body === null) return
  for (const family of families) {
    document.body.style.removeProperty(family.cssVar)
    if (family.blurVar) document.body.style.removeProperty(family.blurVar)
  }
}

/**
 * Forget every saved value, returning all families to their theme defaults.
 * @param families - the family table; defaults to `OPACITY_FAMILIES`.
 * @returns the emptied map.
 */
function resetOpacity(families = OPACITY_FAMILIES) {
  const remaining = { ...readOpacity() }
  for (const family of families) delete remaining[family.key]
  writeOpacity(remaining)
  unpublishOpacity(families)
  return remaining
}

/** Exported control surface for the settings page and the tests. */
export {
  OPACITY_KEY,
  OPACITY_FAMILIES,
  prefersChinese,
  readOpacity,
  writeOpacity,
  publishOpacity,
  effectiveOpacity,
  applySavedOpacity,
  unpublishOpacity,
  resetOpacity,
}
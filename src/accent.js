/**
 * Live follow of the Windows accent (and the two appearance toggles).
 *
 * The accent is runtime data: the Host half reads it from
 * `HKCU\…\Accent\AccentPalette` on every request to `/dsh-winui3-refresh/system`,
 * and this module is what turns "one fetch at activation" into "still the same
 * accent after the user changes it in Windows Settings".
 *
 * The watch re-reads on a slow loopback poll and whenever the window regains
 * focus — the two moments a changed accent becomes observable — and only
 * re-applies when the answer actually differs, so an unchanged poll costs one
 * cheap fetch and never touches a style tag.
 *
 * Kept dependency-free and pure-input/pure-output so the behaviour is testable:
 * `read`, `apply` and the timer are injectable.
 */

/**
 * Split `#rrggbb` into channels.
 * @param {string} hex - a six-digit hex colour.
 * @returns {[number, number, number] | undefined} the three channels, or undefined when the input is not one.
 */
function channelsOf(hex) {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(hex || ''))
  if (match === null) return undefined
  return [parseInt(match[1], 16), parseInt(match[2], 16), parseInt(match[3], 16)]
}

/**
 * Re-emit a colour at an alpha, as WinUI's Secondary/Tertiary accent brushes do.
 * @param {string} hex - a six-digit hex colour.
 * @param {number} alpha - 0..1.
 * @returns {string} the `rgba()` colour, or the input when it cannot be parsed.
 */
function withAlpha(hex, alpha) {
  const rgb = channelsOf(hex)
  return rgb === undefined ? hex : `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`
}

/**
 * Build the per-scheme accent token rules.
 *
 * WinUI derives every accent token from SystemAccentColor's Light/Dark ladder
 * (Common_themeresources_any.xaml):
 *   AccentFillColorDefault   = dark ? Light2 : Dark1
 *   AccentFillColorSecondary = that rung at 90% alpha   (hover)
 *   AccentFillColorTertiary  = that rung at 80% alpha   (pressed)
 *   AccentTextFillColorPrimary = dark ? Light3 : Dark2
 * The nav indicator shares the fill rung.
 *
 * @param {object} accent - the ladder read from the registry.
 * @returns {string} the CSS text of the two rules.
 */
function accentCss(accent) {
  const light = {
    fill: accent.dark1,
    text: accent.dark2,
    indicator: accent.dark1,
  }
  const dark = {
    fill: accent.light2,
    text: accent.light3,
    indicator: accent.light2,
  }
  const block = (values) => [
    `--winui-accent-fill: ${values.fill};`,
    `--winui-accent-hover: ${withAlpha(values.fill, 0.9)};`,
    `--winui-accent-pressed: ${withAlpha(values.fill, 0.8)};`,
    `--winui-accent-text: ${values.text};`,
    `--winui-nav-indicator: ${values.indicator};`,
  ].join('\n  ')
  return `body {\n  ${block(light)}\n}\nbody[data-ds-dark-theme] {\n  ${block(dark)}\n}`
}

/**
 * Whether two Host answers carry the same visible facts.
 *
 * `source` and `available` are diagnostics, not appearance; comparing only the
 * ladder and the two toggles keeps a diagnostic-only change from re-writing the
 * accent style (which would churn a repaint for nothing).
 *
 * @param {object | null} a - one Host answer (or null before the first).
 * @param {object | null} b - the other Host answer.
 * @returns {boolean} whether they paint identically.
 */
function sameSystem(a, b) {
  if (a === b) return true
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false
  const facts = (s) => JSON.stringify([s.accent, s.transparency, s.appsLight])
  return facts(a) === facts(b)
}

/**
 * Start watching the system appearance.
 *
 * Ticks once immediately (that is the activation read), then on the interval
 * and on window focus. A tick whose answer paints identically to the last one
 * does nothing; a changed answer is handed to `apply`.
 *
 * @param {object} options
 * @param {() => (object | null | undefined)} options.read - fetch the answer; null/undefined keeps the last one.
 * @param {(system: object) => void} options.apply - publish a changed answer.
 * @param {number} [options.every=5000] - the poll interval in ms.
 * @param {{ setInterval: (fn: () => void, ms: number) => unknown, clearInterval: (id: unknown) => void }} [options.timer]
 *        the timer source; defaults to the global one.
 * @param {object | null} [options.windowLike] - something with focus add/removeEventListener; optional.
 * @returns {() => void} a stop function (clears the timer, removes the listener).
 */
function startAccentWatch({ read, apply, every = 5000, timer = globalThis, windowLike = null }) {
  let last = null
  const tick = async () => {
    try {
      const next = await read()
      if (next === null || next === undefined) return
      if (sameSystem(last, next)) return
      last = next
      apply(next)
    } catch {
      // A failed read keeps the last good answer; the next tick retries.
    }
  }
  void tick()
  const id = timer.setInterval(tick, every)
  const onFocus = () => { void tick() }
  if (windowLike !== null && windowLike !== undefined && typeof windowLike.addEventListener === 'function') {
    windowLike.addEventListener('focus', onFocus)
  }
  return () => {
    timer.clearInterval(id)
    if (windowLike !== null && windowLike !== undefined && typeof windowLike.removeEventListener === 'function') {
      windowLike.removeEventListener('focus', onFocus)
    }
  }
}

export { channelsOf, withAlpha, accentCss, sameSystem, startAccentWatch }
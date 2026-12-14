/**
 * Body of the `dsh-winui3-refresh` client module.
 *
 * `build.mjs` prepends the stylesheet as the `WINUI3_CSS` const and wraps the
 * result in the module-loader envelope. This file refers to that const and
 * must otherwise stay dependency-free: it is plain JavaScript, not a module
 * the loader can resolve imports for.
 *
 * Three jobs, in order of how much of the look they own:
 *   1. Publish the stylesheet (all of the palette, materials and controls).
 *   2. Take the Windows accent ladder from the Host and publish it as tokens,
 *      so the accent beats whichever base theme the user has selected.
 *   3. Drive the NavigationView selection bar, which cannot be a CSS
 *      transition: WinUI steps the bar's position at 200 ms of a 600 ms
 *      animation while its height eases continuously on two different curves.
 */

const NS = 'dsh-winui3-refresh'
const STYLE_ID = `${NS}/winui3.css`
const SYSTEM_URL = '/dsh-winui3-refresh/system'
/** How often the accent is re-read, in ms. Slow on purpose: loopback, tiny
 *  payload, and a changed accent is not frame-rate work. The focus listener
 *  catches the common case (user changed the accent, comes back to the app)
 *  within one tick of landing. */
const ACCENT_POLL_MS = 5000
/** Windows accent ladder from the Host; Mica tints the base from its rungs. */
let runtimeMicaSample = null

/** Re-paint the Mica base for the current accent + focus state. */
function refreshMicaBase() {
  applyMicaBase(runtimeMicaSample, typeof document !== 'undefined' && document.hasFocus())
}

/* -------------------------------------------------------------------------
 * Accent
 *
 * WinUI derives every accent token from SystemAccentColor's Light/Dark ladder
 * (Common_themeresources_any.xaml):
 *   AccentFillColorDefault   = dark ? Light2 : Dark1
 *   AccentFillColorSecondary = that rung at 90% alpha   (hover)
 *   AccentFillColorTertiary  = that rung at 80% alpha   (pressed)
 *   AccentTextFillColorPrimary = dark ? Light3 : Dark2
 * ---------------------------------------------------------------------- */

/**
 * Split `#rrggbb` into channels.
 * (Implementation lives in src/accent.js — duplicated here only because the
 * loader concatenates, not resolves; kept byte-identical with that file.)
 * @param hex - a six-digit hex colour.
 * @returns the three channels, or undefined when the input is not one.
 */
function channelsOf(hex) {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(hex || ''))
  if (match === null) return undefined
  return [parseInt(match[1], 16), parseInt(match[2], 16), parseInt(match[3], 16)]
}

/**
 * Re-emit a colour at an alpha, as WinUI's Secondary/Tertiary accent brushes do.
 * (Duplicated from src/accent.js; see the note above.)
 * @param hex - a six-digit hex colour.
 * @param alpha - 0..1.
 * @returns the `rgba()` colour, or the input when it cannot be parsed.
 */
function withAlpha(hex, alpha) {
  const rgb = channelsOf(hex)
  return rgb === undefined ? hex : `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`
}

/**
 * Build the per-scheme accent token rules.
 * (Duplicated from src/accent.js; see the note above.)
 * @param accent - the ladder read from the registry.
 * @returns the CSS text of the two rules.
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

/* The selection bar lives in ./selection-bar.js so it can be driven by the
   behaviour tests in tests/; build.mjs inlines that module below. */

/* The accent follow (watch) lives in ./accent.js, same inlining. The three
   colour helpers below (channelsOf, withAlpha, accentCss) are that module's;
   they stay duplicated in scope only because the loader has no module
   resolution — build.mjs strips the export and concatenates, so the copies
   must stay byte-identical. Any behaviour change belongs in src/accent.js,
   where the tests can import it. */

/* -------------------------------------------------------------------------
 * Acrylic opacity preference
 *
 * Three surface families get their own knob, because they are read at different
 * distances and Microsoft ships no single number for all of them: a menu is
 * small and transient, a dialog carries long-form text and must stay legible.
 *
 * The preference is a *percentage of the documented tint* — the hue itself
 * stays in the stylesheet, so this can only move opacity, never break the
 * palette. Nothing is pinned until the user moves a slider: with no saved
 * value each family keeps its per-theme default from CSS.
 * ---------------------------------------------------------------------- */

/* The opacity preference lives in ./opacity.js so the tests can import it;
   build.mjs inlines that module below. */

/**
 * The settings page: one slider per surface family.
 *
 * Written against theme tokens only, so it follows the palette without
 * importing any Harness Client package.
 * @returns the rendered section.
 */
/**
 * Settings-navigation glyph for this plugin's section.
 *
 * Monochrome on purpose: it sits in a row of host glyphs that all paint with
 * `currentColor`, so the icon inherits the nav's text colour in both themes.
 * A window with a title rule, the selection bar, and the content pane.
 * @param props - the shell's icon presentation (`size` in px, `active`).
 */
function SettingsNavIcon({ size = 16 } = {}) {
  const React = require('react')
  const stroke = {
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.1,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
  }
  return React.createElement('svg', {
    width: size,
    height: size,
    viewBox: '0 0 16 16',
    'aria-hidden': true,
    focusable: false,
    style: { display: 'block' },
  },
  React.createElement('rect', { x: 2, y: 3, width: 12, height: 10, rx: 1.8, ...stroke }),
  React.createElement('path', { d: 'M2 6h12', ...stroke }),
  React.createElement('rect', { x: 4.2, y: 8, width: 1.2, height: 3.6, rx: 0.6, fill: 'currentColor' }),
  React.createElement('rect', { x: 7.2, y: 7.8, width: 4.6, height: 3.4, rx: 0.8, fill: 'currentColor', fillOpacity: 0.3 }))
}

function AcrylicSettings() {
  const React = require('react')
  const h = React.createElement
  const zh = prefersChinese()
  const text = (cn, en) => (zh ? cn : en)
  const [saved, setSaved] = React.useState(() => readOpacity())
  // `theme` only exists so a palette flip re-reads the families the user never
  // touched; an unsaved family follows the theme, so its number has to move
  // with it or the slider would report the other palette's value.
  const [theme, setTheme] = React.useState(0)
  // The two Mica modes are exclusive; `applyMicaMode` persists and applies
  // both flags at once so the switches can never both read on.
  const [mica, setMica] = React.useState(() => readMica() && !readDwmMica())
  const [dwmMica, setDwmMica] = React.useState(() => readDwmMica())
  const chooseMica = (mode) => {
    const next = applyMicaMode(mode, runtimeMicaSample)
    setMica(next.system)
    setDwmMica(next.dwm)
  }

  const readAll = (current) => {
    /** @type {Record<string, number | undefined>} */
    const next = {}
    for (const family of OPACITY_FAMILIES) next[family.key] = effectiveOpacity(family, current)
    return next
  }

  const [values, setValues] = React.useState(() => readAll(saved))

  React.useEffect(() => { setValues(readAll(saved)) }, [saved, theme])

  // Follow the palette while this page is open. Watching the attribute is
  // better than a service call here: the theme service is optional for this
  // plugin, and the attribute is what the stylesheet actually keys on.
  React.useEffect(() => {
    if (typeof document === 'undefined') return undefined
    const observer = new MutationObserver(() => setTheme(n => n + 1))
    observer.observe(document.body, { attributes: true, attributeFilter: ['data-ds-dark-theme'] })
    return () => observer.disconnect()
  }, [])

  const onChange = (family, percent) => {
    publishOpacity(family.cssVar, percent, family.blurVar)
    setValues(current => ({ ...current, [family.key]: percent }))
    const next = { ...saved, [family.key]: percent }
    setSaved(next)
    writeOpacity(next)
  }

  const onReset = () => {
    const next = resetOpacity()
    setSaved(next)
    setValues(readAll(next))
  }

  // WinUI ToggleSwitch row for the Mica modes. The switch reuses the skin's own
  // `[role='switch'][class*='_switch']` styling (40×20 track, 12px thumb), so it
  // matches the switches elsewhere in the app instead of a bare checkbox.
  const switchRow = ({ label, hint, checked, ariaLabel, onChange, top }) => h('div', {
    style: {
      display: 'grid',
      gridTemplateColumns: 'minmax(0,1fr) auto',
      alignItems: 'center',
      columnGap: '16px',
      padding: '10px 0',
      borderTop: '1px solid var(--dsw-alias-border-l2)',
      ...(top ? { marginTop: '6px' } : {}),
    },
  },
  h('div', { style: { minWidth: 0 } },
    h('div', {
      style: { fontSize: '14px', lineHeight: '20px', color: 'var(--dsw-alias-label-primary)' },
    }, label),
    h('div', {
      style: { fontSize: '12px', lineHeight: '16px', color: 'var(--dsw-alias-label-tertiary)' },
    }, hint)),
  h('button', {
    type: 'button',
    role: 'switch',
    'aria-checked': checked ? 'true' : 'false',
    'aria-label': ariaLabel,
    class: 'winui3-toggle',
    onClick: () => onChange(!checked),
  }, h('span', { class: 'winui3-toggle-knob' })))

  const row = (family) => h('div', {
    key: family.key,
    style: {
      display: 'grid',
      gridTemplateColumns: 'minmax(0,1fr) auto',
      alignItems: 'center',
      columnGap: '16px',
      padding: '10px 0',
    },
  },
  h('div', { style: { minWidth: 0 } },
    h('div', {
      style: {
        fontSize: '14px',
        lineHeight: '20px',
        color: 'var(--dsw-alias-label-primary)',
        fontFamily: 'var(--dsh-font-family-text-default, inherit)',
      },
    }, text(family.label, family.labelEn)),
    h('div', {
      style: {
        fontSize: '12px',
        lineHeight: '16px',
        color: 'var(--dsw-alias-label-tertiary)',
        fontFamily: 'var(--dsh-font-family-text-default, inherit)',
      },
    }, text(family.hint, family.hintEn))),
  h('div', { style: { display: 'flex', alignItems: 'center', gap: '10px' } },
    h('input', {
      type: 'range',
      min: 0,
      max: 100,
      step: 1,
      value: values[family.key] ?? 0,
      'aria-label': text(family.label, family.labelEn),
      onChange: event => onChange(family, Number(event.target.value)),
      style: {
        width: '132px',
        accentColor: 'var(--winui-accent-fill)',
        // Chromium's native range fill is lost once the track/thumb are custom
        // (appearance:none); paint the accent progress ourselves from the value.
        '--winui-slider-val': `${values[family.key] ?? 0}%`,
      },
    }),
    h('span', {
      style: {
        width: '38px',
        textAlign: 'right',
        fontVariantNumeric: 'tabular-nums',
        fontSize: '12px',
        lineHeight: '16px',
        color: 'var(--dsw-alias-label-secondary)',
      },
      // An unresolved value renders as "—", never as 0%: 0 is a real choice and
      // must not be confused with "could not read".
    }, values[family.key] === undefined ? '—' : `${values[family.key]}%`)))

  return h('section', {
    style: {
      display: 'block',
      maxWidth: '560px',
      fontFamily: 'var(--dsh-font-family-text-default, inherit)',
    },
  },
  h('h2', {
    style: {
      margin: '0 0 2px',
      fontSize: '20px',
      lineHeight: '28px',
      fontWeight: 600,
      color: 'var(--dsw-alias-label-primary)',
    },
  }, text('毛玻璃不透明度', 'Acrylic opacity')),
  h('p', {
    style: {
      margin: '0 0 12px',
      fontSize: '12px',
      lineHeight: '16px',
      color: 'var(--dsw-alias-label-tertiary)',
    },
  }, text(
    '控制各类浮层的毛玻璃底色浓度。数值越低，透过背景的内容越清晰；100% 为完全不透明。',
    'How opaque the acrylic tint is on each kind of floating surface. Lower values show more of the background; 100% is fully opaque.',
  )),
  OPACITY_FAMILIES.map(row),
  // Mica rows: WinUI ToggleSwitch (the skin's own switch styling), in the
  // user's order (Mica effect first). The two modes are exclusive.
  switchRow({
    label: text('Mica 效果（需壳层补丁）', 'Mica effect (needs the shell patch)'),
    hint: text(
      '让窗口直接采样桌面壁纸。需要安装可选的壳层补丁，没有补丁时开启只会让窗口变透明、不显示壁纸。开启后不再叠加系统色 tint。',
      'Samples the desktop wallpaper directly. Requires the optional shell patch; without it, enabling this only makes the window transparent. The system-colour tint is not layered on top.',
    ),
    checked: dwmMica,
    ariaLabel: text('Mica 效果', 'Mica effect'),
    onChange: on => { chooseMica(on ? 'dwm' : null) },
    top: true,
  }),
  switchRow({
    label: text('主题色背景', 'Theme-colour background'),
    hint: text(
      '可选额外功能。以 Windows 系统强调色为不透明基底淡着色，所有半透明层统一高斯模糊；无需修改 DSH。默认关闭，不影响普通 Acrylic 皮肤。',
      'Optional extra. Tints an opaque base with the Windows system accent colour and applies one shared Gaussian blur to every translucent surface; no DSH patch required. Off by default and independent of the ordinary Acrylic skin.',
    ),
    checked: mica,
    ariaLabel: text('主题色背景', 'Theme-colour background'),
    onChange: on => { chooseMica(on ? 'system' : null) },
    top: false,
  }),
  h('div', {
    style: { display: 'flex', alignItems: 'center', gap: '12px', margin: '12px 0 0' },
  },
  h('button', {
    type: 'button',
    onClick: onReset,
    style: {
      appearance: 'none',
      border: '1px solid var(--dsw-alias-border-l3)',
      borderRadius: '4px',
      padding: '5px 11px 6px',
      font: 'inherit',
      fontSize: '14px',
      lineHeight: '20px',
      color: 'var(--dsw-alias-label-primary)',
      background: 'var(--dsw-alias-button-elevated-fill)',
      cursor: 'pointer',
    },
  }, text('恢复默认', 'Restore defaults')),
  h('p', {
    style: {
      margin: 0,
      fontSize: '12px',
      lineHeight: '16px',
      color: 'var(--dsw-alias-label-tertiary)',
    },
  }, text('侧栏使用固定浓度，不在此调节。', 'The sidebar uses a fixed value and is not adjustable here.'))))
}

/* -------------------------------------------------------------------------
 * Module
 * ---------------------------------------------------------------------- */

/**
 * Insert the skin stylesheet once, with a dedup key so an HMR reload does not
 * stack copies.
 * @param css - the stylesheet text.
 * @returns a disposer that removes it.
 */
function injectStyle(css) {
  if (typeof document === 'undefined') return () => {}
  const key = JSON.stringify(STYLE_ID)
  if (document.querySelector(`style[data-plugin-css=${key}]`) !== null) return () => {}
  const tag = document.createElement('style')
  tag.dataset.plugin = NS
  tag.dataset.pluginCss = STYLE_ID
  tag.textContent = css
  document.head.append(tag)
  return () => { tag.remove() }
}

/**
 * Publish the accent rules, replacing the previous copy.
 * @param accent - the ladder read from the registry.
 * @returns a disposer that removes the rule.
 */
function injectAccent(accent) {
  const key = JSON.stringify(`${STYLE_ID}-accent`)
  const tag = document.createElement('style')
  tag.dataset.plugin = NS
  tag.dataset.pluginCss = `${STYLE_ID}-accent`
  tag.textContent = accentCss(accent)
  const stale = document.querySelector(`style[data-plugin-css=${key}]`)
  if (stale !== null) stale.replaceWith(tag)
  else document.head.append(tag)
  return () => { tag.remove() }
}

/**
 * Apply the Host's system facts: the accent ladder plus the two toggles that
 * decide whether a backdrop material renders at all.
 * @param system - the Host answer.
 * @returns a disposer that removes the accent rule.
 */
function applySystem(system) {
  const root = document.documentElement
  if (system.transparency === false) root.setAttribute('data-winui3-opaque', '')
  else root.removeAttribute('data-winui3-opaque')
  root.setAttribute('data-winui3-typeface', '')
  // Mica tints the neutral base with the Windows system accent colour (the
  // same ladder the controls use; the Host has always returned it, so no Host
  // restart is involved). Ratios calibrated against Windows Settings pixels.
  if (typeof system.accent === 'object' && system.accent !== null && typeof system.accent.accent === 'string') {
    runtimeMicaSample = system.accent
    refreshMicaBase()
  }
  return injectAccent(system.accent)
}

/**
 * Mount the skin.
 * @param ctx - the client plugin context.
 */
export function apply(ctx) {
  ctx.effect(() => injectStyle(WINUI3_CSS), `${NS}: stylesheet`)

  // The skin restyles; it never replaces the base theme. Setting the attribute
  // here (rather than in the sheet) keeps the font stack honest about being an
  // opt-in that a user could turn off.
  ctx.effect(() => {
    document.documentElement.setAttribute('data-winui3-typeface', '')
    return () => { document.documentElement.removeAttribute('data-winui3-typeface') }
  }, `${NS}: typeface`)

  // The accent is runtime data; the Host half owns the registry read. The
  // watch re-reads on an interval and on window focus, so a user changing the
  // Windows accent sees the bar and every accent control follow without a
  // reload (the "颜色不会实时同步主题色" defect: one fetch at activation meant
  // the accent froze at whatever it was when the page loaded).
  let disposeAccent = () => {}
  ctx.effect(() => {
    let disposed = false
    const read = async () => {
      try {
        const response = await fetch(SYSTEM_URL, { headers: { accept: 'application/json' } })
        if (!response.ok) return undefined
        return await response.json()
      } catch {
        // A profile without this route keeps the stylesheet's default accent.
        return undefined
      }
    }
    const stop = startAccentWatch({
      read,
      apply: (system) => {
        if (disposed) return
        disposeAccent()
        disposeAccent = applySystem(system)
      },
      every: ACCENT_POLL_MS,
      windowLike: typeof window !== 'undefined' ? window : null,
    })
    return () => {
      disposed = true
      stop()
      disposeAccent()
      // applySystem may have set the opaque fallback attribute; take it back off
      // so disabling the plugin fully restores the host's own transparency.
      document.documentElement.removeAttribute('data-winui3-opaque')
    }
  }, `${NS}: accent`)

  // The selection bar: first placement instantly, every later change travels.
  ctx.effect(() => {
    let placed = false
    let frame
    const schedule = () => {
      if (frame !== undefined) return
      frame = requestAnimationFrame(() => {
        frame = undefined
        refresh(placed)
        placed = true
      })
    }
    // A reloaded module inherits the outgoing instance's DOM. Sweep its bars
    // before placing ours, or every reload adds one more visible bar.
    sweepOrphans()
    schedule()
    // Workspace row glides (host AnimatedRows, 200ms WAAPI) are not attribute
    // changes: the childList record arrives while the row is still visually at
    // its old position. `noteDomMutations` keeps sampling that glide so the bar
    // rides the row instead of waiting for the next unrelated mutation.
    const observer = new MutationObserver((records) => {
      schedule()
      noteDomMutations(records)
    })
    // `aria-selected` / `aria-current` are the selection signal, and adding or
    // removing rows changes the geometry. `class` is deliberately NOT observed:
    // the rows also flip presentational classes on hover, and every one of
    // those would re-enter `place` and disturb a travel that is still running.
    //
    // `childList` additionally covers the portalled overlays: the image
    // lightbox, modals and menus are inserted into / removed from `<body>`,
    // and opening one must re-run the cover check or the bar stays painted over
    // the photo. `role`/`aria-modal` are listed so a host that toggles a dialog
    // in place (rather than mounting it) still triggers a refresh.
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['aria-selected', 'aria-current', 'data-sidebar-collapsed', 'role', 'aria-modal'],
    })
    window.addEventListener('resize', schedule)
    // The bar is `position: fixed`, so it must follow the list when it scrolls.
    // `noteScroll` marks the active-scroll window: while the wheel is moving,
    // the bar glues to the selected row instead of restarting its 600ms
    // travel on every tick (which made it trail the row until scrolling
    // stopped).
    const onScroll = () => { noteScroll(); refresh(false) }
    document.addEventListener('scroll', onScroll, { capture: true, passive: true })
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', schedule)
      document.removeEventListener('scroll', onScroll, { capture: true })
      if (frame !== undefined) cancelAnimationFrame(frame)
      disposeBars()
    }
  }, `${NS}: selection bar`)

  // Popover scroll indicator: Windows 11 + Chromium 152 paints overlay
  // scrollbars that ignore every authoring feature, so popup lists would show
  // no bar at all. The skin draws its own persistent pill.
  ctx.effect(() => {
    sweepPopoverScrollbars()
    return mountPopoverScrollbar()
  }, `${NS}: popover scrollbar`)

  // Popover search field: the host's own field cannot be made visible (five
  // approaches measured), so the skin replaces it with its own bar.
  ctx.effect(() => {
    sweepSearchBars()
    return decoratePopoverSearch()
  }, `${NS}: popover search`)

  // A theme flip changes the surface palette; re-place the bars so they pick
  // the new indicator colour without travelling. `theme` is reached through
  // ctx.get — the static `inject` map declares only hard dependencies, and the
  // skin's CSS does not need the service at all.
  const theme = ctx.get?.('theme')
  if (theme !== undefined && typeof ctx.on === 'function') {
    ctx.effect(() => ctx.on('theme/change', () => {
      requestAnimationFrame(() => refresh(false))
    }), `${NS}: theme redraw`)
  }

  // Re-apply the saved Acrylic opacities, and take them back off on dispose so
// disabling the plugin restores the per-theme defaults the stylesheet declares.
  ctx.effect(() => {
    applySavedOpacity()
    return () => { unpublishOpacity() }
  }, `${NS}: acrylic opacity`)

  // Optional Mica base: default off (attribute absent) so the ordinary Acrylic
  // skin is unchanged; cleanup removes the base and both attributes. One call
  // applies the exclusive mode, so a stale pair of storage keys cannot leave
  // both switches on.
  ctx.effect(() => {
    applyMicaMode(readDwmMica() ? 'dwm' : readMica() ? 'system' : null)
    refreshMicaBase()
    const onFocus = () => { applyMicaBase(runtimeMicaSample, true) }
    const onBlur = () => { applyMicaBase(runtimeMicaSample, false) }
    window.addEventListener('focus', onFocus)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('blur', onBlur)
      applyDwmMica(false)
      applyMica(false)
    }
  }, `${NS}: real mica`)

  // Fading edges on the workspace list: the scrollport clips rows with a hard
  // cut, and a half-visible group header reads as a rendering fault. The mask
  // follows the scroll position, so it disappears when nothing is clipped.
  ctx.effect(() => {
    let frame
    const schedule = () => {
      if (frame !== undefined) return
      frame = requestAnimationFrame(() => {
        frame = undefined
        applyEdgeFade()
      })
    }
    applyEdgeFade()
    document.addEventListener('scroll', schedule, { capture: true, passive: true })
    window.addEventListener('resize', schedule)
    // React can remount the scrollport (sidebar collapse, workspace switch). A
    // scroll/resize listener alone would leave the fresh container unfaded until
    // the next scroll; watching structural changes re-attaches the mask promptly.
    // rAF coalescing keeps this to at most one cheap re-measure per frame.
    const observer = new MutationObserver(schedule)
    observer.observe(document.body, { childList: true, subtree: true })
    return () => {
      observer.disconnect()
      document.removeEventListener('scroll', schedule, { capture: true })
      window.removeEventListener('resize', schedule)
      if (frame !== undefined) cancelAnimationFrame(frame)
      clearEdgeFade()
    }
  }, `${NS}: edge fade`)

  // The settings page. `slots` is reached with an undefined check rather than a
  // hard inject: the other three jobs of this module work without it, and a
  // composition with no slot service should still get the skin.
  // `slots.inject` waits for a late declaration and re-runs after re-declaration;
  // checking `slots.get` here would deadlock the Settings shell's own child-slot
  // declaration and silently drop the entry.
  const slots = ctx.get?.('slots')
  if (slots !== undefined && typeof slots.inject === 'function') {
    ctx.effect(() => slots.inject('settings.section', () => slots.register({
      name: 'settings.section',
      id: 'dsh-winui3-refresh',
      order: 96,
      label: () => 'WinUI 3 Refresh',
    }, AcrylicSettings)), `${NS}: settings section`)
    // The navigation glyph: without this registration the shell falls back to
    // its own default icon. The id must equal the section id above.
    ctx.effect(() => slots.inject('settings.section.icon', () => slots.register({
      name: 'settings.section.icon',
      id: 'dsh-winui3-refresh',
    }, SettingsNavIcon)), `${NS}: settings icon`)
  }
}

/**
 * Hard dependencies. Empty on purpose: this half owns only a stylesheet and a
 * DOM overlay, and optional services go through `ctx.get`.
 */
export const inject = []



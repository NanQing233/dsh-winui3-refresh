/**
 * The model picker's search field, drawn by the skin as a fixed overlay.
 *
 * Why an overlay (all measured on the live app): the host's own field is
 * invisible by its own stylesheet; restyling it failed five ways; hiding its row
 * with `display: none` closed the menu (the host focuses that field when you
 * drill in); and a replacement inserted inside the React-managed menu never
 * painted. A `position: fixed` layer on `<body>` — the same technique as the
 * self-drawn scrollbar pill — is the only approach that both paints and survives.
 *
 * The bar owns a REAL `<input>`, because a mirrored text node cannot show a caret,
 * a selection or an IME composition window. Typing is written back into the host
 * field (native value setter + bubbling `input`) so the host's own filtering
 * still runs, and the menu's "click outside closes me" handler is swallowed so
 * clicking the bar cannot shut the menu.
 *
 * Appearance follows WinUI 3's `Common_themeresources_any.xaml`: 32px height,
 * ControlCornerRadius 4, ControlFillColorDefault / Secondary on hover,
 * TextFillColorPrimary text, TextFillColorSecondary placeholder, the accent
 * bottom underline on focus, a 16px magnifier and an AutoSuggestBox clear button.
 * One deliberate deviation: the light stroke uses ControlStrokeColorSecondary
 * instead of the near-invisible Default, because this menu is a light acrylic
 * panel rather than the opaque surface WinUI assumes.
 */

/** Attribute on the fixed overlay container. */
const HOSTLAYER_ATTR = 'data-winui3-searchbarhost'

/** Attribute on the bar itself. */
const BAR_ATTR = 'data-winui3-searchbar'

/** Attribute on the skin's real input. */
const INPUT_ATTR = 'data-winui3-searchinput'

/** Attribute on the placeholder label. */
const LABEL_ATTR = 'data-winui3-searchlabel'

/** Attribute on the clear button. */
const CLEAR_ATTR = 'data-winui3-searchclear'

/** Attribute marking the transparent host row. */
const HOST_ATTR = 'data-winui3-host-searchrow'

/** WinUI 3 TextBox geometry. */
const TEXTBOX_HEIGHT = 32
const TEXTBOX_RADIUS = 4
const TEXTBOX_PADDING_LEFT = 11
const ICON_SIZE = 16

/**
 * Pure: WinUI 3 palette for a theme, as literal rgba strings.
 * Order follows the Fluent token names so the mapping stays auditable.
 *
 * The accent is the ONE thing here that is runtime data, so it is emitted as
 * the token the stylesheet (and the Host ladder) owns — a literal stock-blue
 * here was why the search bar's caret and focus underline kept the old colour
 * after the user changed the Windows accent, while every token-following
 * control had already moved on.
 * @param dark - whether the dark palette applies.
 * @returns `{ fill, fillHover, stroke, strokeHover, text, placeholder, accent }`.
 */
function searchPalette(dark) {
  return dark
    ? {
      // ControlFillColorDefault / Secondary
      fill: 'rgba(255, 255, 255, 0.0605)',
      fillHover: 'rgba(255, 255, 255, 0.0824)',
      // ControlStrokeColorSecondary (Default is too faint over acrylic)
      stroke: 'rgba(255, 255, 255, 0.0938)',
      strokeHover: 'rgba(255, 255, 255, 0.1176)',
      // TextFillColorPrimary / TextFillColorSecondary
      text: '#ffffff',
      placeholder: 'rgba(255, 255, 255, 0.7725)',
      accent: 'var(--winui-accent-fill, rgb(76, 194, 255))',
    }
    : {
      fill: 'rgba(255, 255, 255, 0.70)',
      fillHover: 'rgba(249, 249, 249, 0.50)',
      stroke: 'rgba(0, 0, 0, 0.1608)',
      strokeHover: 'rgba(0, 0, 0, 0.1608)',
      text: 'rgba(0, 0, 0, 0.8956)',
      placeholder: 'rgba(0, 0, 0, 0.6180)',
      accent: 'var(--winui-accent-fill, rgb(0, 103, 192))',
    }
}

/**
 * Pure: is the app in its dark theme?
 * @param body - `document.body` (or any element carrying the theme attribute).
 * @param prefersDark - `prefers-color-scheme: dark` result.
 * @returns whether the dark palette applies.
 */
function isDarkTheme(body, prefersDark) {
  if (body !== null && body !== undefined && typeof body.hasAttribute === 'function'
    && body.hasAttribute('data-ds-dark-theme')) return true
  return prefersDark === true
}

/**
 * Pure: how the host row is made invisible WITHOUT losing focusability or its
 * layout slot (the overlay parks over it).
 * @returns `[property, value]` pairs.
 */
function hostRowStyles() {
  return [
    ['opacity', '0'],
    ['pointer-events', 'none'],
  ]
}

/**
 * Pure: where the overlay goes, given the host row's rectangle.
 * @param rect - the host row's bounding rect.
 * @returns `{ left, top, width, height }`, or null when unmeasurable.
 */
function barBox(rect) {
  if (rect === null || rect === undefined) return null
  const width = Number(rect.width)
  const height = Number(rect.height)
  if (!Number.isFinite(width) || !Number.isFinite(height)) return null
  if (width < 40 || height <= 0) return null
  return {
    left: Math.round(Number(rect.left)),
    top: Math.round(Number(rect.top)),
    width: Math.round(width),
    height: TEXTBOX_HEIGHT,
  }
}

/**
 * Pure: styles for the fixed overlay layer.
 * @returns `[property, value]` pairs.
 */
function layerStyles() {
  return [
    ['position', 'fixed'],
    ['left', '0'],
    ['top', '0'],
    ['width', '0'],
    ['height', '0'],
    ['z-index', '1201'],
    ['pointer-events', 'none'],
  ]
}

/**
 * Pure: the TextBox chrome.
 * @param dark - whether the dark palette applies.
 * @param state - `'rest' | 'hover' | 'focus'`.
 * @returns `[property, value]` pairs.
 */
function barStyles(dark, state = 'rest') {
  const palette = searchPalette(dark)
  const hover = state === 'hover'
  const focus = state === 'focus'
  return [
    ['position', 'absolute'],
    ['display', 'flex'],
    ['align-items', 'center'],
    ['gap', '8px'],
    ['box-sizing', 'border-box'],
    ['height', `${TEXTBOX_HEIGHT}px`],
    ['padding', `0 11px 0 ${TEXTBOX_PADDING_LEFT}px`],
    ['background-color', hover ? palette.fillHover : palette.fill],
    ['border', `1px solid ${hover ? palette.strokeHover : palette.stroke}`],
    ['border-radius', `${TEXTBOX_RADIUS}px`],
    ['pointer-events', 'auto'],
    ['cursor', 'text'],
    ['transition', 'background-color 83ms linear, border-color 83ms linear'],
    // WinUI focus: the bottom edge becomes the accent (1px inside the 1px stroke).
    ['box-shadow', focus ? `inset 0 -1px 0 0 ${palette.accent}` : 'none'],
  ]
}

/**
 * Pure: styles for the placeholder label, which sits BEHIND the real input so it
 * can carry WinUI's placeholder colour (a `::placeholder` cannot be styled inline).
 * @param dark - whether the dark palette applies.
 * @returns `[property, value]` pairs.
 */
function labelStyles(dark) {
  const palette = searchPalette(dark)
  return [
    ['position', 'absolute'],
    ['inset-inline-start', `${TEXTBOX_PADDING_LEFT + ICON_SIZE + 8}px`],
    ['top', '50%'],
    ['transform', 'translateY(-50%)'],
    ['max-width', 'calc(100% - 44px)'],
    ['overflow', 'hidden'],
    ['white-space', 'nowrap'],
    ['text-overflow', 'ellipsis'],
    ['pointer-events', 'none'],
    ['font-size', '14px'],
    ['line-height', '20px'],
    ['color', palette.placeholder],
  ]
}

/**
 * Pure: styles for the real input. This is what provides the caret, the text
 * selection and the IME composition window.
 * @param dark - whether the dark palette applies.
 * @returns `[property, value]` pairs.
 */
function inputStyles(dark) {
  const palette = searchPalette(dark)
  return [
    ['flex', '1 1 auto'],
    ['min-width', '0'],
    ['height', '100%'],
    ['margin', '0'],
    ['padding', '0'],
    ['border', '0'],
    ['outline', 'none'],
    ['background', 'transparent'],
    ['color', palette.text],
    ['caret-color', palette.accent],
    ['font', 'inherit'],
    ['font-size', '14px'],
    ['line-height', '20px'],
  ]
}

/**
 * Pure: styles for the 16px magnifier glyph.
 * @param dark - whether the dark palette applies.
 * @returns `[property, value]` pairs.
 */
function iconStyles(dark) {
  const palette = searchPalette(dark)
  return [
    ['flex', 'none'],
    ['width', `${ICON_SIZE}px`],
    ['height', `${ICON_SIZE}px`],
    ['font-size', `${ICON_SIZE}px`],
    ['line-height', `${ICON_SIZE}px`],
    ['color', palette.placeholder],
  ]
}

/**
 * Pure: styles for the AutoSuggestBox clear button.
 * @param dark - whether the dark palette applies.
 * @param hover - whether the pointer is over it.
 * @returns `[property, value]` pairs.
 */
function clearStyles(dark, hover) {
  const palette = searchPalette(dark)
  return [
    ['flex', 'none'],
    ['display', 'grid'],
    ['place-items', 'center'],
    ['width', '20px'],
    ['height', '20px'],
    ['border-radius', '999px'],
    ['border', '0'],
    ['padding', '0'],
    ['font-size', '12px'],
    ['line-height', '12px'],
    ['background', hover ? palette.fillHover : 'transparent'],
    ['color', hover ? palette.text : palette.placeholder],
    ['cursor', 'default'],
  ]
}

/**
 * Pure: should the clear button be shown?
 * @param value - current text.
 * @returns whether there is text to clear.
 */
function showsClear(value) {
  return typeof value === 'string' && value !== ''
}

/**
 * Write one style set onto an element at `important` priority.
 * @param el - target element.
 * @param pairs - property/value pairs.
 */
function applyStyles(el, pairs) {
  for (const [property, value] of pairs) el.style.setProperty(property, value, 'important')
}

/**
 * Put text into the host's React-controlled input so its own onChange runs.
 * @param input - the host search input.
 * @param value - the new text.
 */
function setHostValue(input, value) {
  const proto = typeof HTMLInputElement === 'function' ? HTMLInputElement.prototype : null
  const setter = proto === null ? null : Object.getOwnPropertyDescriptor(proto, 'value')?.set
  if (typeof setter === 'function') setter.call(input, value)
  else input.value = value
  if (typeof Event === 'function') input.dispatchEvent(new Event('input', { bubbles: true }))
}

/** The popover containers a search field may live in (queried one by one). */
const SEARCH_ROOT_QUERIES = [
  '[role="menu"]',
  '[role="listbox"]',
  '[role="dialog"]',
  '[class*="_surface"]',
]

/**
 * Mount the fixed search overlay. Returns its dispose function.
 * @returns cleanup callback.
 */
function decoratePopoverSearch() {
  if (typeof document === 'undefined' || document.body === null) return () => {}

  let layer = null
  let bar = null
  let icon = null
  let field = null
  let label = null
  let clear = null
  let bound = null
  let styledRow = null
  let raf = 0
  let hovering = false
  let focused = false
  let clearHovering = false

  const darkNow = () => isDarkTheme(document.body, typeof matchMedia === 'function'
    && matchMedia('(prefers-color-scheme: dark)').matches)

  /** Undo the transparent treatment on a host row. */
  const restoreRow = (row) => {
    row.removeAttribute(HOST_ATTR)
    for (const [property] of hostRowStyles()) row.style.removeProperty(property)
  }

  const paintChrome = (dark) => {
    if (bar === null) return
    const state = focused ? 'focus' : hovering ? 'hover' : 'rest'
    applyStyles(bar, barStyles(dark, state))
    if (icon !== null) applyStyles(icon, iconStyles(dark))
    if (field !== null) applyStyles(field, inputStyles(dark))
    if (label !== null) applyStyles(label, labelStyles(dark))
    if (clear !== null) {
      applyStyles(clear, [...clearStyles(dark, clearHovering),
        ['display', showsClear(field?.value) ? 'grid' : 'none']])
    }
    syncLabel()
  }

  const syncLabel = () => {
    if (label === null || field === null || bound === null) return
    const value = typeof field.value === 'string' ? field.value : ''
    label.textContent = bound.getAttribute('placeholder') || '搜索模型…'
    label.style.setProperty('display', value === '' ? 'block' : 'none', 'important')
  }

  const ensure = () => {
    if (layer !== null) return
    layer = document.createElement('div')
    layer.setAttribute(HOSTLAYER_ATTR, '')
    applyStyles(layer, layerStyles())

    bar = document.createElement('div')
    bar.setAttribute(BAR_ATTR, '')
    layer.appendChild(bar)

    icon = document.createElement('span')
    icon.setAttribute('aria-hidden', 'true')
    icon.textContent = '\u{1F50D}'
    bar.appendChild(icon)

    label = document.createElement('span')
    label.setAttribute(LABEL_ATTR, '')
    label.setAttribute('aria-hidden', 'true')
    bar.appendChild(label)

    field = document.createElement('input')
    field.setAttribute(INPUT_ATTR, '')
    field.setAttribute('type', 'text')
    field.setAttribute('autocomplete', 'off')
    field.setAttribute('spellcheck', 'false')
    field.setAttribute('aria-label', '搜索模型')
    bar.appendChild(field)

    clear = document.createElement('span')
    clear.setAttribute(CLEAR_ATTR, '')
    clear.setAttribute('aria-hidden', 'true')
    clear.textContent = '\u2715'
    bar.appendChild(clear)

    // Appended to the popover root by place(), not to <body>.
  }

  /** The visible popover search field, with its row and popover root. */
  const findField = () => {
    for (const query of SEARCH_ROOT_QUERIES) {
      for (const root of document.querySelectorAll(query)) {
        const style = getComputedStyle(root)
        if (style.display === 'none' || style.visibility === 'hidden') continue
        for (const input of root.querySelectorAll('[role="searchbox"]')) {
          const row = typeof input.closest === 'function' ? input.closest('[class*="_searchRow"]') : null
          const rect = (row ?? input).getBoundingClientRect()
          if (rect.width >= 40 && rect.height >= 20) return { input, root, row: row ?? input, rect }
        }
      }
    }
    return null
  }

  const place = () => {
    ensure()
    const dark = darkNow()
    const found = findField()
    if (found === null) {
      layer.style.setProperty('opacity', '0', 'important')
      bound = null
      return
    }
    // Mount INSIDE the popover. The layer is `position: fixed`, so it still
    // paints over the menu, but focus stays within the menu subtree — focusing it
    // no longer blurs the host field, which is what used to close the menu.
    if (layer.parentElement !== found.root) found.root.appendChild(layer)
    if (styledRow !== found.row) {
      if (styledRow !== null) restoreRow(styledRow)
      styledRow = found.row
      styledRow.setAttribute(HOST_ATTR, '')
      applyStyles(styledRow, hostRowStyles())
    }
    const box = barBox(found.rect)
    if (box === null) {
      layer.style.setProperty('opacity', '0', 'important')
      bound = null
      return
    }
    layer.style.setProperty('opacity', '1', 'important')
    applyStyles(bar, [...barStyles(dark, focused ? 'focus' : hovering ? 'hover' : 'rest'),
      ['width', `${box.width}px`], ['height', `${box.height}px`]])
    layer.style.setProperty('transform', `translate(${box.left}px, ${box.top}px)`, 'important')
    if (bound !== found.input) {
      if (bound !== null) unbindHost(bound)
      bound = found.input
      bound.setAttribute('placeholder', bound.getAttribute('placeholder') || '搜索模型…')
      bound.addEventListener('input', onHostInput)
      // The host focuses its own (invisible) field when you drill in. Redirect
      // that focus to the skin field so the caret lands where the user can see it.
      const original = bound.focus
      bound.__winui3Focus = typeof original === 'function' ? original : null
      bound.focus = () => { if (field !== null && typeof field.focus === 'function') field.focus() }
    }
    if (field !== null && field.value !== bound.value) field.value = bound.value
    paintChrome(dark)
  }

  /** Detach listeners and restore the host field's own focus method. */
  const unbindHost = (host) => {
    host.removeEventListener('input', onHostInput)
    if ('__winui3Focus' in host) {
      if (host.__winui3Focus === null) delete host.focus
      else host.focus = host.__winui3Focus
      delete host.__winui3Focus
    }
  }

  /** Host changed the query itself (e.g. its own Esc handling). */
  const onHostInput = () => {
    if (field !== null && bound !== null && field.value !== bound.value) field.value = bound.value
    paintChrome(darkNow())
  }

  /** The user typed in the skin field: push it into the host so it filters. */
  const onFieldInput = () => {
    if (bound === null || field === null) return
    setHostValue(bound, field.value)
    paintChrome(darkNow())
  }

  const onFocus = () => { focused = true; paintChrome(darkNow()) }
  const onBlur = () => { focused = false; paintChrome(darkNow()) }
  const onEnter = () => { hovering = true; paintChrome(darkNow()) }
  const onLeave = () => { hovering = false; paintChrome(darkNow()) }
  const onClearEnter = () => { clearHovering = true; paintChrome(darkNow()) }
  const onClearLeave = () => { clearHovering = false; paintChrome(darkNow()) }

  // The bar lives on <body>, OUTSIDE the host menu, so the menu's own
  // "mousedown outside closes me" listener would fire and close it. Swallow the
  // event here (bubble phase, before it reaches document) instead.
  const swallow = (event) => {
    if (typeof event?.preventDefault === 'function') event.preventDefault()
    if (typeof event?.stopPropagation === 'function') event.stopPropagation()
    if (typeof event?.stopImmediatePropagation === 'function') event.stopImmediatePropagation()
  }
  const onMouseDown = (event) => {
    swallow(event)
    if (field !== null && typeof field.focus === 'function') field.focus()
  }
  const onClearMouseDown = (event) => {
    swallow(event)
    if (field === null || bound === null) return
    field.value = ''
    setHostValue(bound, '')
    paintChrome(darkNow())
    if (typeof field.focus === 'function') field.focus()
  }

  const schedule = () => {
    if (raf !== 0) return
    const run = () => {
      raf = 0
      place()
    }
    raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(run) : setTimeout(run, 16)
  }

  ensure()
  bar.addEventListener('mousedown', onMouseDown)
  bar.addEventListener('pointerdown', onMouseDown)
  bar.addEventListener('mouseenter', onEnter)
  bar.addEventListener('mouseleave', onLeave)
  field.addEventListener('input', onFieldInput)
  field.addEventListener('focus', onFocus)
  field.addEventListener('blur', onBlur)
  clear.addEventListener('mousedown', onClearMouseDown)
  clear.addEventListener('pointerdown', onClearMouseDown)
  clear.addEventListener('mouseenter', onClearEnter)
  clear.addEventListener('mouseleave', onClearLeave)
  const observer = typeof MutationObserver === 'undefined' ? null : new MutationObserver(schedule)
  if (observer !== null) observer.observe(document.body, { childList: true, subtree: true })
  document.addEventListener('scroll', schedule, { capture: true, passive: true })
  window.addEventListener('resize', schedule)
  place()

  return () => {
    if (observer !== null) observer.disconnect()
    document.removeEventListener('scroll', schedule, { capture: true })
    window.removeEventListener('resize', schedule)
    if (raf !== 0) {
      if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(raf)
      else clearTimeout(raf)
    }
    if (bound !== null) unbindHost(bound)
    if (styledRow !== null) restoreRow(styledRow)
    bar?.removeEventListener('mousedown', onMouseDown)
    bar?.removeEventListener('pointerdown', onMouseDown)
    bar?.removeEventListener('mouseenter', onEnter)
    bar?.removeEventListener('mouseleave', onLeave)
    field?.removeEventListener('input', onFieldInput)
    field?.removeEventListener('focus', onFocus)
    field?.removeEventListener('blur', onBlur)
    clear?.removeEventListener('mousedown', onClearMouseDown)
    clear?.removeEventListener('pointerdown', onClearMouseDown)
    clear?.removeEventListener('mouseenter', onClearEnter)
    clear?.removeEventListener('mouseleave', onClearLeave)
    if (layer !== null) layer.remove()
    layer = null
    bar = null
    icon = null
    field = null
    label = null
    clear = null
    bound = null
  }
}

/** Remove overlays and restore host rows left behind by a previous instance. */
function sweepSearchBars() {
  if (typeof document === 'undefined' || document.body === null) return
  for (const stale of document.querySelectorAll(`[${HOSTLAYER_ATTR}]`)) stale.remove()
  for (const row of document.querySelectorAll(`[${HOST_ATTR}]`)) {
    row.removeAttribute(HOST_ATTR)
    for (const [property] of hostRowStyles()) row.style.removeProperty(property)
  }
}

export {
  HOSTLAYER_ATTR,
  BAR_ATTR,
  INPUT_ATTR,
  LABEL_ATTR,
  CLEAR_ATTR,
  HOST_ATTR,
  TEXTBOX_HEIGHT,
  TEXTBOX_RADIUS,
  searchPalette,
  isDarkTheme,
  hostRowStyles,
  barBox,
  layerStyles,
  barStyles,
  labelStyles,
  inputStyles,
  iconStyles,
  clearStyles,
  showsClear,
  setHostValue,
  decoratePopoverSearch,
  sweepSearchBars,
}

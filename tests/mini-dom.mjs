/**
 * A deliberately small DOM stand-in for the selection-bar tests.
 *
 * The controller touches a narrow slice of the DOM: `querySelectorAll` with
 * attribute/class/descendant selectors, `getBoundingClientRect`, `style`,
 * `className`/`classList`, `dataset`, attribute get/set, `animate`, and
 * `getComputedStyle(...).overflowY`. Implementing exactly that keeps the tests
 * dependency-free while still failing when the behaviour breaks — which is the
 * point of the exercise, not DOM fidelity.
 *
 * It is NOT a browser: no layout, no cascade, no events. Every box is declared
 * by the markup through `data-test-*` attributes.
 */

/* -------------------------------------------------------------------------
 * Selector matching
 * ---------------------------------------------------------------------- */

/**
 * Split a selector list on top-level commas.
 * @param selector - the selector text.
 * @returns the individual compound selectors.
 */
function splitTop(selector) {
  const out = []
  let depth = 0
  let current = ''
  for (const ch of selector) {
    if (ch === '[') depth += 1
    else if (ch === ']') depth -= 1
    if (ch === ',' && depth === 0) { out.push(current.trim()); current = '' }
    else current += ch
  }
  if (current.trim() !== '') out.push(current.trim())
  return out
}

/**
 * Parse `tag.class[attr="value"]` into a testable predicate.
 * @param simple - one compound selector with no descendant combinator.
 * @returns a predicate over elements.
 */
function parseCompound(simple) {
  const tagMatch = /^([a-zA-Z][a-zA-Z0-9-]*|\*)/.exec(simple)
  const tag = tagMatch === null ? undefined : tagMatch[1].toLowerCase()
  let rest = tagMatch === null ? simple : simple.slice(tagMatch[0].length)

  const attrs = []
  // Attributes are consumed first and removed from `rest`: their quoted values
  // may contain `.` (slot keys are dotted, e.g. `sidebar.workspaces`), and a
  // later class scan over the raw string would read `sidebar.workspaces` as a
  // requirement for a class named `workspaces`.
  rest = rest.replace(
    /\[\s*([A-Za-z0-9_-]+)\s*(?:(\*=|\^=|\$=|=)\s*"([^"]*)"|(\*=|\^=|\$=|=)\s*([^\]\s]*))?\s*\]/g,
    (_, name, opQuoted, valueQuoted, opBare, valueBare) => {
      attrs.push({ name, op: opQuoted ?? opBare, value: valueQuoted ?? valueBare })
      return ''
    },
  )

  const classes = []
  for (const m of rest.matchAll(/\.([A-Za-z0-9_-]+)/g)) classes.push(m[1])

  return (el) => {
    if (tag !== undefined && tag !== '*' && el.tagName.toLowerCase() !== tag) return false
    for (const cls of classes) {
      if (!el.classList.contains(cls)) return false
    }
    for (const attr of attrs) {
      const actual = el.getAttribute(attr.name)
      if (attr.op === undefined) {
        if (actual === null) return false
        continue
      }
      if (actual === null) return false
      if (attr.op === '=' && actual !== attr.value) return false
      // BUG FIXED HERE: comparing against '*' made every `[class*=…]` selector
      // match EVERY element, which silently neutered a whole class of tests.
      if (attr.op === '*=' && !actual.includes(attr.value)) return false
      if (attr.op === '^=' && !actual.startsWith(attr.value)) return false
      if (attr.op === '$=' && !actual.endsWith(attr.value)) return false
    }
    return true
  }
}

/**
 * Match one selector (with descendant combinators) against an element.
 * @param el - the candidate.
 * @param selector - a single (comma-free) selector.
 * @returns whether it matches.
 */
function matches(el, selector) {
  const parts = selector.trim().split(/\s+/u)
  const last = parts.pop()
  if (!parseCompound(last)(el)) return false
  // Walk ancestors for each remaining part, right to left.
  let node = el.parentElement
  let remaining = parts
  while (remaining.length > 0 && node !== null) {
    const target = remaining[remaining.length - 1]
    if (parseCompound(target)(node)) remaining = remaining.slice(0, -1)
    node = node.parentElement
  }
  return remaining.length === 0
}

/* -------------------------------------------------------------------------
 * Elements
 * ---------------------------------------------------------------------- */

let uid = 0

class ClassList {
  constructor(el) { this.el = el; this.tokens = new Set() }

  get value() { return [...this.tokens].join(' ') }

  contains(token) { return this.tokens.has(token) }

  add(...tokens) { for (const token of tokens) this.tokens.add(token); this.el._sync() }

  remove(...tokens) { for (const token of tokens) this.tokens.delete(token); this.el._sync() }
}

export class Element {
  constructor(tagName, document) {
    this.tagName = tagName.toUpperCase()
    this.ownerDocument = document
    this.parentElement = null
    this.children = []
    this.attributes = new Map()
    this.style = new Proxy({}, {
      get(target, prop) {
        if (prop === 'setProperty') return (name, value) => { target[name] = value }
        if (prop === 'getPropertyValue') return (name) => target[name] ?? ''
        if (prop === 'removeProperty') {
          return (name) => {
            const previous = target[name] ?? ''
            delete target[name]
            return previous
          }
        }
        return target[prop] ?? ''
      },
      set(target, prop, value) { target[prop] = value; return true },
    })
    this.dataset = new Proxy({}, {
      get: (_, prop) => this.attributes.get(`data-${String(prop).replace(/[A-Z]/gu, letter => `-${letter.toLowerCase()}`)}`),
      set: (_, prop, value) => {
        this.attributes.set(`data-${String(prop).replace(/[A-Z]/gu, letter => `-${letter.toLowerCase()}`)}`, String(value))
        return true
      },
    })
    this.classList = new ClassList(this)
    this._listeners = new Map()
    this._id = `el${++uid}`
  }

  /**
   * Register a listener (the plugin's decorators attach focus/input handlers).
   * @param type - event type.
   * @param handler - callback.
   */
  addEventListener(type, handler) {
    if (!this._listeners.has(type)) this._listeners.set(type, new Set())
    this._listeners.get(type).add(handler)
  }

  /**
   * Remove a previously registered listener.
   * @param type - event type.
   * @param handler - callback.
   */
  removeEventListener(type, handler) {
    this._listeners.get(type)?.delete(handler)
  }

  /**
   * Fire the registered listeners for an event (test-side dispatch).
   * @param event - an event-like object (needs a `type`).
   * @returns how many listeners ran.
   */
  dispatchEvent(event) { return this.dispatch(event?.type, event) }

  /**
   * Fire the registered listeners for a type (test-side event dispatch).
   * @param type - event type.
   * @param event - the event object handed to each listener.
   * @returns how many listeners ran.
   */
  dispatch(type, event) {
    const handlers = this._listeners.get(type)
    if (handlers === undefined) return 0
    for (const handler of handlers) handler(event ?? { type, target: this })
    return handlers.size
  }

  get id() { return this.getAttribute('id') ?? '' }

  get className() { return this.classList.value }

  set className(value) {
    this.classList.tokens = new Set(String(value).split(/\s+/u).filter(Boolean))
    this._sync()
  }

  _sync() {
    this.attributes.set('class', this.classList.value)
  }

  getAttribute(name) { return this.attributes.get(name) ?? null }

  /**
   * @param name - attribute name.
   * @returns whether the attribute is present.
   */
  hasAttribute(name) { return this.attributes.has(name) }

  /**
   * Walk up to the nearest ancestor matching a selector (real semantics).
   * @param selector - selector to test each ancestor against.
   * @returns the matching element, or null.
   */
  closest(selector) {
    let node = this
    while (node !== null && node !== undefined) {
      if (matches(node, selector)) return node
      node = node.parentElement
    }
    return null
  }

  /**
   * Does this element match a selector?
   * @param selector - selector to test.
   * @returns whether it matches.
   */
  matches(selector) { return matches(this, selector) }

  setAttribute(name, value) {
    if (name === 'class') {
      this.className = value
      // Keep the attribute map in step: `[class*=…]` selectors read it.
      this.attributes.set('class', String(value))
      return
    }
    this.attributes.set(name, String(value))
  }

  removeAttribute(name) { this.attributes.delete(name) }

  append(child) {
    child.parentElement = this
    child.ownerDocument = this.ownerDocument
    this.children.push(child)
    this.ownerDocument._index(child)
    return child
  }

  appendChild(child) { return this.append(child) }

  /**
   * Insert a child before a reference node.
   * @param child - node to insert.
   * @param reference - sibling to insert before (appended when null).
   * @returns the inserted node.
   */
  insertBefore(child, reference) {
    if (reference === null || reference === undefined) return this.append(child)
    const index = this.children.indexOf(reference)
    if (index < 0) return this.append(child)
    child.parentElement = this
    child.ownerDocument = this.ownerDocument
    this.children.splice(index, 0, child)
    this.ownerDocument._index(child)
    return child
  }

  remove() {
    if (this.parentElement === null) return
    const siblings = this.parentElement.children
    const at = siblings.indexOf(this)
    if (at >= 0) siblings.splice(at, 1)
    this.parentElement = null
  }

  getBoundingClientRect() {
    const top = Number(this.getAttribute('data-test-top') ?? '0')
    const height = Number(this.getAttribute('data-test-height') ?? '0')
    const left = Number(this.getAttribute('data-test-left') ?? '0')
    const width = Number(this.getAttribute('data-test-width') ?? '0')
    return { top, left, width, height, bottom: top + height, right: left + width, x: left, y: top }
  }

  /** Viewport of the scroll box, from the declared box. */
  get clientHeight() { return this.getBoundingClientRect().height }

  /**
   * Full scroll extent. Declared separately from the box: a scroller shows a
   * slice of content that is taller than itself.
   */
  get scrollHeight() {
    const declared = this.getAttribute('data-test-scroll-height')
    return Number(declared ?? this.getBoundingClientRect().height)
  }

  /**
   * Record the animations started on this element.
   *
   * The returned handle exposes a `finished` promise and a `finish()` the test
   * drives by hand, so "what happens when the travel ends" is testable without
   * waiting on wall-clock time. `cancel()` settles it too — a browser rejects
   * that promise instead, which the caller already tolerates.
   */
  animate(keyframes, options) {
    const record = { target: this, keyframes, options, cancelled: false, finishedCalled: false }
    this.ownerDocument.animations.push(record)
    let settle
    const finished = new Promise((resolve) => { settle = resolve })
    const api = {
      cancel() {
        record.cancelled = true
        settle()
      },
      finish() {
        record.finishedCalled = true
        settle()
      },
      get playState() { return record.cancelled ? 'idle' : 'running' },
      finished,
    }
    record.api = api
    return api
  }

  /**
 * Descendants (not self) matching a selector list, in document order.
 * @param selector - the selector list.
 * @returns the matching elements.
 */
  querySelectorAll(selector) {
    const out = []
    const selectors = splitTop(selector)
    const visit = (node) => {
      for (const child of node.children) {
        if (selectors.some(sel => matches(child, sel))) out.push(child)
        visit(child)
      }
    }
    visit(this)
    return out
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] ?? null
  }
}

/* -------------------------------------------------------------------------
 * Document
 * ---------------------------------------------------------------------- */

export class Document extends Element {
  constructor() {
    super('#document', null)
    this.ownerDocument = this
    this.animations = []
    this.documentElement = new Element('html', this)
    this.documentElement.ownerDocument = this
    this.documentElement.parentElement = this
    this.children.push(this.documentElement)
    this.head = this.documentElement.append(new Element('head', this))
    this.body = this.documentElement.append(new Element('body', this))
  }

  _index() { /* indexing is implicit via traversal */ }

  /**
   * Create a detached element.
   * @param tagName - the tag.
   * @returns the element.
   */
  createElement(tagName) {
    return new Element(tagName, this)
  }

  /**
   * Query across the whole document.
   *
   * `Element.querySelectorAll` walks *descendants only*, so on the document it
   * would skip `<html>` and `<body>` themselves — `[data-slot]` anchors and
   * body-level portals (the settings dialog) live at exactly those levels.
   * @param selector - the selector list.
   * @returns the matching elements, document order.
   */
  querySelectorAll(selector) {
    const out = []
    const selectors = splitTop(selector)
    const consider = (node) => {
      if (selectors.some(sel => matches(node, sel))) out.push(node)
      for (const child of node.children) consider(child)
    }
    consider(this.documentElement)
    return out
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] ?? null
  }
}

/**
 * Build a document whose `<body>` holds the given child specs.
 * @param children - element specs to append to the body.
 * @returns the document.
 */
export function buildBody(children) {
  const document = new Document()
  for (const child of children) fill(document, child, document.body)
  return document
}

/**
 * Create one element tree under `parent`.
 * @param document - the owning document.
 * @param spec - `{ tag, attrs?, children? }`, or a bare tag string.
 * @param parent - where to append.
 * @returns the created element.
 */
function fill(document, spec, parent) {
  const tag = typeof spec === 'string' ? spec : spec.tag
  const el = new Element(tag, document)
  parent.append(el)
  if (typeof spec !== 'string') {
    for (const [name, value] of Object.entries(spec.attrs ?? {})) {
      if (name === 'class') el.className = value
      else el.setAttribute(name, value)
    }
    for (const child of spec.children ?? []) fill(document, child, el)
  }
  return el
}

/**
 * Install the given document as the ambient globals the controller reads.
 * @param document - the fake document.
 * @returns a cleanup function restoring the previous globals.
 */
/**
 * Install the given document as the ambient globals the controller reads.
 *
 * `customProps` stands in for the stylesheet: real custom-property values live
 * in the cascade, which this stand-in does not implement, so a test that wants
 * "the palette declares 86% here" supplies it explicitly. An inline value set
 * on the element still wins, exactly as in a browser.
 * @param document - the fake document.
 * @param options - optional `{ customProps }` map of property to value.
 * @returns a cleanup function restoring the previous globals.
 */
export function installGlobals(document, options = {}) {
  const doc = document
  const declared = options.customProps ?? {}
  const previous = {
    document: globalThis.document,
    window: globalThis.window,
    getComputedStyle: globalThis.getComputedStyle,
    matchMedia: globalThis.matchMedia,
  }
  globalThis.document = doc
  globalThis.window = { addEventListener() {}, removeEventListener() {} }
  globalThis.getComputedStyle = (el) => ({
    overflowY: el.style.overflowY || 'visible',
    borderInlineStartWidth: el.style.borderInlineStartWidth || '0px',
    getPropertyValue(name) {
      const inline = el.style[name]
      if (inline !== undefined && inline !== '') return inline
      return declared[name] ?? ''
    },
  })
  globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} })
  return () => {
    globalThis.document = previous.document
    globalThis.window = previous.window
    globalThis.getComputedStyle = previous.getComputedStyle
    globalThis.matchMedia = previous.matchMedia
  }
}
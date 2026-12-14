/**
 * Host half of `dsh-winui3-refresh`.
 *
 * The skin itself is entirely a renderer concern (CSS + one animation
 * controller), so this half exists for exactly one thing the browser cannot
 * see: the Windows accent colour and the two system toggles that decide
 * whether a backdrop material renders at all.
 *
 * Windows publishes the accent ladder to the registry as
 * `HKCU\Software\Microsoft\Windows\CurrentVersion\Explorer\Accent\AccentPalette`
 * — a REG_BINARY of 8 RGBA quads whose first seven entries are, in order,
 * SystemAccentColorLight3, Light2, Light1, the accent itself, Dark1, Dark2,
 * Dark3. That is the same ladder WinUI's `AccentFillColorDefaultBrush`
 * consumes, so reading it gives the skin the real WinUI accent values instead
 * of an invented ±L approximation.
 *
 * The answer is served over one loopback route. The desktop shell forwards
 * every `dsh-app://app/*` path that is not a static asset to the Host, so a
 * relative `fetch('/dsh-winui3-refresh/system')` from the page reaches this handler
 * carrying the shell's own Host cookie — every other request cannot.
 *
 * @module dsh-winui3-refresh
 */

import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const run = promisify(execFile)

/** Registry keys this module reads. */
const ACCENT_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Accent'
const PERSONALIZE_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize'
const DWM_KEY = 'HKCU\\Software\\Microsoft\\Windows\\DWM'

/**
 * Fallback ladder: the stock Windows 11 blue, whose seven published values are
 * already known, so a machine where `reg` is unavailable still paints the
 * accent the platform would have chosen out of the box. Lower case throughout:
 * the renderer parses these with a `/^#[0-9a-f]{6}$/i` pattern but re-emits
 * them verbatim, and one casing keeps the Host answer byte-stable.
 */
const FALLBACK = Object.freeze({
  light3: '#99ebff', light2: '#4cc2ff', light1: '#0091f8', accent: '#0078d4',
  dark1: '#0067c0', dark2: '#003e92', dark3: '#001a68',
})

/**
 * Read one registry value as text.
 * @param {string} key - full hive path.
 * @param {string} name - value name.
 * @returns {Promise<string | undefined>} the value text, or undefined when absent.
 */
async function readValue(key, name) {
  try {
    const { stdout } = await run('reg', ['query', key, '/v', name], { windowsHide: true, timeout: 4000 })
    const line = stdout.split(/\r?\n/u).find(row => row.trim().startsWith(name))
    if (line === undefined) return undefined
    const match = /\s(REG_[A-Z_]+)\s+(.*)$/u.exec(line.trim())
    return match === null ? undefined : match[2].trim()
  } catch {
    return undefined
  }
}

/**
 * Decode `REG_BINARY` hex text into bytes.
 * @param {string | undefined} text - hex runs, possibly wrapped over lines.
 * @returns {number[]} the bytes; empty when the text is malformed.
 */
function bytesOf(text) {
  if (text === undefined) return []
  const hex = text.replace(/\s+/gu, '')
  if (hex.length === 0 || hex.length % 2 !== 0 || /[^0-9a-f]/iu.test(hex)) return []
  const out = []
  for (let index = 0; index < hex.length; index += 2) out.push(Number.parseInt(hex.slice(index, index + 2), 16))
  return out
}

/**
 * Format three bytes as `#rrggbb`.
 * @param {number} red - 0–255.
 * @param {number} green - 0–255.
 * @param {number} blue - 0–255.
 * @returns {string} the CSS hex colour.
 */
function hex(red, green, blue) {
  const pair = value => value.toString(16).padStart(2, '0')
  return `#${pair(red)}${pair(green)}${pair(blue)}`
}

/**
 * Turn the accent palette into the seven named rungs the skin consumes.
 * @param {string | undefined} text - `AccentPalette` value text.
 * @returns {{ ladder: typeof FALLBACK, read: boolean }} the ladder, and whether
 * it came from the registry rather than the fallback.
 */
function ladderOf(text) {
  const bytes = bytesOf(text)
  if (bytes.length < 28) return { ladder: FALLBACK, read: false }
  // 8 quads of RGBA; the eighth is a complementary hue the skin ignores.
  const at = index => hex(bytes[index * 4], bytes[index * 4 + 1], bytes[index * 4 + 2])
  return {
    ladder: { light3: at(0), light2: at(1), light1: at(2), accent: at(3), dark1: at(4), dark2: at(5), dark3: at(6) },
    read: true,
  }
}

/**
 * Read the accent ladder and the two system toggles.
 * @returns {Promise<{ accent: typeof FALLBACK, source: string, transparency: boolean, appsLight: boolean, available: boolean }>}
 */
async function readSystem() {
  const [palette, transparency, appsLight, colorization] = await Promise.all([
    readValue(ACCENT_KEY, 'AccentPalette'),
    readValue(PERSONALIZE_KEY, 'EnableTransparency'),
    readValue(PERSONALIZE_KEY, 'AppsUseLightTheme'),
    readValue(DWM_KEY, 'ColorizationColor'),
  ])
  const { ladder, read } = ladderOf(palette)
  // `ColorizationColor` is 0xAARRGGBB and stays authoritative for the single
  // accent rung when the palette is unreadable (a machine with no customised
  // palette still writes it).
  const raw = colorization === undefined ? Number.NaN : Number.parseInt(colorization, 16)
  const accent = Number.isFinite(raw)
    ? hex((raw >>> 16) & 0xff, (raw >>> 8) & 0xff, raw & 0xff)
    : ladder.accent
  return {
    accent: read ? ladder : { ...FALLBACK, accent },
    source: read ? 'AccentPalette' : 'fallback',
    transparency: transparency !== '0x0',
    appsLight: appsLight !== '0x0',
    available: process.platform === 'win32',
  }
}

/**
 * Serve one loopback answer.
 * @param {import('node:http').IncomingMessage} request - the forwarded request.
 * @param {import('node:http').ServerResponse} response - the response to fill.
 * @returns {Promise<void>}
 */
async function handler(request, response) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { allow: 'GET, HEAD' })
    response.end()
    return
  }
  let body
  try {
    body = JSON.stringify(await readSystem())
  } catch {
    body = JSON.stringify({ available: false, accent: FALLBACK, source: 'error', transparency: true, appsLight: false })
  }
  response.writeHead(200, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': String(Buffer.byteLength(body)),
  })
  response.end(request.method === 'HEAD' ? undefined : body)
}

/**
 * Register the system-appearance route.
 *
 * `webServer` is a hard dependency, not an optional lookup. The Desktop Host
 * activates this bundle before the webserver row; the old optional
 * `ctx.get('webServer')` saw undefined and returned silently, so the route was
 * never registered and every Client fetch kept its stock-blue fallback. A
 * static inject makes the Loader wait for the real service before `apply`.
 * @param {import('@deepseek-ai/cordis').Context} ctx - the plugin context.
 */
export const inject = ['webServer']

export function apply(ctx) {
  const server = ctx.get('webServer')
  if (server === undefined) {
    throw new Error('dsh-winui3-refresh: webServer service unavailable despite Host inject')
  }
  ctx.effect(
    () => server.register({ kind: 'exact', path: '/dsh-winui3-refresh/system', handler }),
    'dsh-winui3-refresh: system appearance route',
  )
}
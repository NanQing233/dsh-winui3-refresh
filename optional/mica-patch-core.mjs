import { createHash } from 'node:crypto'

/**
 * Exact, fail-closed single-occurrence replacement.
 *
 * The candidate is validated in memory. The helper never writes the source, so
 * callers can validate every replacement before committing either file.
 */
export function patch(source, from, to, label = 'replacement') {
  const count = source.split(from).length - 1
  if (count !== 1) {
    throw new Error(`"${label}" matched ${count} times (expected 1)`)
  }
  return source.replace(from, to)
}

/** Marker expectations shared by the apply and repack validation paths. */
export const MAIN_MARKERS = Object.freeze([
  'if (platform === "win32") return preferences.windowsMaterial;',
  'if (process.platform === "win32" && typeof window.setBackgroundMaterial === "function")',
])

export const SYSTEM_PROXY_MARKERS = Object.freeze([
  "/* mica-patch: keep user's windowsMaterial (was forced off) */",
  'windowsMaterial: ["off", "mica", "acrylic", "transparent"],',
])

export const CANDIDATE_SHA256 = '0A00FE11B5864C28F37DA13383BEBAE2FD977B638A7FA9121A4B5AC0BBBA4DE9'

/** Recompute an asar entry's SHA256 and block hashes after replacing its bytes. */
export function updateIntegrity(entry, payload) {
  const blockSize = Number(entry.integrity?.blockSize) || 4 * 1024 * 1024
  const blocks = []
  for (let offset = 0; offset < payload.length; offset += blockSize) {
    blocks.push(createHash('sha256').update(payload.subarray(offset, Math.min(offset + blockSize, payload.length))).digest('hex'))
  }
  entry.integrity = {
    algorithm: 'SHA256',
    hash: createHash('sha256').update(payload).digest('hex'),
    blockSize,
    blocks,
  }
}

export function countMarker(source, marker) {
  if (Buffer.isBuffer(source)) source = source.toString('utf8')
  return source.split(marker).length - 1
}

/** Validate the complete patch, not merely one successful replacement. */
export function assertMicaPatched(main, sys, fileLabel = 'candidate') {
  main = Buffer.isBuffer(main) ? main.toString('utf8') : main
  sys = Buffer.isBuffer(sys) ? sys.toString('utf8') : sys
  main = main.replaceAll('\r\n', '\n')
  sys = sys.replaceAll('\r\n', '\n')
  for (const marker of MAIN_MARKERS) {
    const count = countMarker(main, marker)
    if (count !== 1) {
      throw new Error(`${fileLabel}: main.js marker count ${count} (expected 1): ${marker}`)
    }
  }
  for (const marker of SYSTEM_PROXY_MARKERS) {
    const count = countMarker(sys, marker)
    if (count !== 1) {
      throw new Error(`${fileLabel}: system-proxy marker count ${count} (expected 1): ${marker}`)
    }
  }
}

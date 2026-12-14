#!/usr/bin/env node
/**
 * OPTIONAL helper: build a Mica-patched candidate from an Electron `app.asar`.
 *
 * A full `asar extract` + `asar pack` round-trip rebuilds every entry and has to
 * reproduce the original `--unpack-dir` set exactly, or native `.node` modules
 * stop loading. This script instead rewrites the archive while copying every
 * untouched packed entry's bytes verbatim and preserving each entry's metadata,
 * so only the two patched files can differ. `app.asar.unpacked` is never touched.
 *
 * Usage:
 *   node patch-live-asar.mjs extract <app.asar> <work-dir>
 *   node patch-live-asar.mjs repack  <app.asar> <work-dir>
 *
 *   extract  writes <work-dir>/lib/main.js and the system-proxy file
 *   repack   builds <app.asar>.new after validating all four patch markers.
 *            The original archive is read-only in both modes.
 */

import {
  openSync, readSync, closeSync, writeSync, existsSync, mkdirSync,
  readFileSync, writeFileSync, statSync, unlinkSync,
} from 'node:fs'
import { join, dirname } from 'node:path'
import assert from 'node:assert/strict'
import { assertMicaPatched, countMarker, updateIntegrity } from './mica-patch-core.mjs'

const [mode, asarPath, workDir, ...extra] = process.argv.slice(2)
if (!mode || !asarPath || !workDir || extra.length > 0) {
  console.error('usage: node patch-live-asar.mjs <extract|repack> <app.asar> <work-dir>')
  process.exit(2)
}
if (mode !== 'extract' && mode !== 'repack') {
  console.error('unknown mode', mode)
  process.exit(2)
}

function fail(message) {
  console.error(`ABORT: ${message}. Original archive unchanged.`)
  process.exit(1)
}

/** Read exactly length bytes or fail instead of accepting a short read. */
function readExact(fd, buffer, length, position, label) {
  let done = 0
  while (done < length) {
    const got = readSync(fd, buffer, done, length - done, position + done)
    if (got === 0) throw new Error(`short read in ${label} at byte ${position + done}`)
    done += got
  }
}

function writeExact(fd, buffer, length, position, label) {
  let done = 0
  while (done < length) {
    const wrote = writeSync(fd, buffer, done, length - done, position + done)
    if (wrote === 0) throw new Error(`short write in ${label} at byte ${position + done}`)
    done += wrote
  }
}

/** Read the archive header and return the JSON tree plus the data base offset.
 *  Layout: [uint32 4][uint32 pickleSize] then the pickle:
 *  [uint32 payloadSize][uint32 jsonLength][json bytes][padding]. */
function readHeader(path) {
  const fd = openSync(path, 'r')
  try {
    const lead = Buffer.alloc(8)
    readExact(fd, lead, 8, 0, 'asar lead')
    if (lead.readUInt32LE(0) !== 4) throw new Error('unsupported asar header pickle version')
    const pickleSize = lead.readUInt32LE(4)
    if (pickleSize < 8 || pickleSize > statSync(path).size - 8) throw new Error('invalid asar pickle size')
    const pickle = Buffer.alloc(pickleSize)
    readExact(fd, pickle, pickleSize, 8, 'asar header')
    const payloadSize = pickle.readUInt32LE(0)
    const jsonLen = pickle.readUInt32LE(4)
    if (payloadSize < 4 || payloadSize > pickleSize - 4 || jsonLen > payloadSize - 4) {
      throw new Error('invalid asar header payload/JSON length')
    }
    const json = JSON.parse(pickle.toString('utf8', 8, 8 + jsonLen))
    return { json, dataBase: 8 + pickleSize }
  } finally {
    closeSync(fd)
  }
}

/** Build a header pickle the way @electron/asar does. */
function buildPickle(json) {
  const body = Buffer.from(JSON.stringify(json), 'utf8')
  const padded = body.length + ((4 - (body.length % 4)) % 4)
  const pickle = Buffer.alloc(4 + 4 + padded)
  pickle.writeUInt32LE(4 + padded, 0)
  pickle.writeUInt32LE(body.length, 4)
  body.copy(pickle, 8)
  return pickle
}

/** Yield every file entry as `{ path, node }` in archive order. */
function* walk(tree) {
  const stack = [{ node: tree, path: '' }]
  while (stack.length > 0) {
    const { node, path } = stack.pop()
    for (const [name, child] of Object.entries(node.files ?? {})) {
      const childPath = path === '' ? name : `${path}/${name}`
      if (child.files !== undefined) stack.push({ node: child, path: childPath })
      else yield { path: childPath, node: child }
    }
  }
}

function targetPaths(json) {
  const paths = ['lib/main.js']
  for (const { path } of walk(json)) {
    if (/^lib\/system-proxy-.*\.js$/.test(path)) paths.push(path)
  }
  if (paths.length !== 2) fail(`expected main.js and exactly one system-proxy file, found ${paths.length}`)
  return paths
}

function findEntry(json, target) {
  let found = null
  for (const entry of walk(json)) if (entry.path === target) found = entry.node
  return found
}

const { json, dataBase } = readHeader(asarPath)
const targets = targetPaths(json)
const sourceStat = statSync(asarPath)

if (mode === 'extract') {
  const fd = openSync(asarPath, 'r')
  try {
    for (const target of targets) {
      const found = findEntry(json, target)
      if (found === null || found.unpacked === true || found.link !== undefined) {
        fail(`not a regular packed entry: ${target}`)
      }
      const size = Number(found.size)
      const offset = Number(found.offset)
      if (!Number.isSafeInteger(size) || !Number.isSafeInteger(offset) || size < 0 || offset < 0 ||
          dataBase + offset + size > sourceStat.size) {
        fail(`entry outside archive: ${target}`)
      }
      const buf = Buffer.alloc(size)
      readExact(fd, buf, size, dataBase + offset, target)
      const out = join(workDir, target)
      mkdirSync(dirname(out), { recursive: true })
      writeFileSync(out, buf)
      console.log('extracted', target, size, 'bytes ->', out)
    }
  } finally {
    closeSync(fd)
  }
  process.exit(0)
}

// Repack: validate the complete patched payload before opening the output.
const replacements = new Map()
for (const target of targets) {
  const file = join(workDir, target)
  if (!existsSync(file)) fail(`missing ${file}`)
  const node = findEntry(json, target)
  if (node === null || node.unpacked === true || node.link !== undefined) fail(`not a regular packed entry: ${target}`)
  const payload = readFileSync(file)
  replacements.set(target, payload)
}
try {
  assertMicaPatched(replacements.get('lib/main.js').toString('utf8'), replacements.get(targets[1]).toString('utf8'), workDir)
} catch (error) {
  fail(error.message)
}

// Header serialization must not change size between the two passes, so offsets
// are written as fixed-width zero-padded strings (Number() reads them fine).
const WIDTH = Math.max(10, String(sourceStat.size).length + 2)
const sourceJson = JSON.parse(JSON.stringify(json))
const packed = [...walk(json)].filter(entry => entry.node.unpacked !== true && entry.node.link === undefined)
packed.sort((a, b) => Number(a.node.offset) - Number(b.node.offset))
const items = []
for (const entry of packed) {
  if (!Number.isSafeInteger(Number(entry.node.size)) || Number(entry.node.size) < 0 ||
      !Number.isSafeInteger(Number(entry.node.offset)) || Number(entry.node.offset) < 0) {
    fail(`invalid packed entry metadata: ${entry.path}`)
  }
  const payload = replacements.get(entry.path)
  if (payload !== undefined) {
    if (targets.includes(entry.path)) {
      entry.node.size = payload.length
      updateIntegrity(entry.node, payload)
    } else fail(`replacement is not a packed entry: ${entry.path}`)
  }
  const originalOffset = entry.node.offset
  entry.node.offset = '0'.repeat(WIDTH)
  items.push({ path: entry.path, node: entry.node, payload, originalOffset })
}
const probePickle = buildPickle(json)
const newDataBase = 8 + probePickle.length

// Second pass: real offsets. Total payload size is known, so the JSON length
// is unchanged and the header keeps its size.
let position = newDataBase
let previousEnd = newDataBase
for (const item of items) {
  const relative = position - newDataBase
  if (relative >= 10 ** WIDTH) fail(`offset exceeds ${WIDTH} digits`)
  item.start = position
  item.node.offset = String(relative).padStart(WIDTH, '0')
  const end = position + Number(item.node.size)
  if (end < previousEnd) fail(`overlapping packed entries at ${item.path}`)
  previousEnd = end
  position = end + ((4 - (end % 4)) % 4)
}
const pickle = buildPickle(json)
if (pickle.length !== probePickle.length) {
  fail(`header size changed: ${probePickle.length} -> ${pickle.length}`)
}

const outPath = `${asarPath}.new`
const out = openSync(outPath, 'w')
try {
  const lead = Buffer.alloc(8)
  lead.writeUInt32LE(4, 0)
  lead.writeUInt32LE(pickle.length, 4)
  writeExact(out, lead, 8, 0, 'candidate lead')
  writeExact(out, pickle, pickle.length, 8, 'candidate header')

  const src = openSync(asarPath, 'r')
  try {
    for (const item of items) {
      const size = Number(item.node.size)
      if (item.payload !== undefined) {
        writeExact(out, item.payload, item.payload.length, item.start, item.path)
        continue
      }
      const chunk = Buffer.alloc(1 << 20)
      let done = 0
      const from = dataBase + Number(item.originalOffset)
      if (from + size > sourceStat.size) fail(`source entry outside archive: ${item.path}`)
      while (done < size) {
        const want = Math.min(chunk.length, size - done)
        readExact(src, chunk, want, from + done, item.path)
        writeExact(out, chunk, want, item.start + done, item.path)
        done += want
      }
    }
  } finally {
    closeSync(src)
  }
} catch (error) {
  try { closeSync(out) } catch {}
  try { unlinkSync(outPath) } catch {}
  fail(error.message)
}
closeSync(out)

// Re-open the completed candidate, then prove the markers survive repacking and
// every untouched packed entry is byte-identical. This catches partial patches
// and offset mistakes before the candidate can be handed to the installer.
let candidate
let candidateStat
let sourceFd
let checkFd
try {
  candidate = readHeader(outPath)
  candidateStat = statSync(outPath)
  const candidateTargets = targetPaths(candidate.json)
  sourceFd = openSync(asarPath, 'r')
  checkFd = openSync(outPath, 'r')
  for (const target of candidateTargets) {
    const node = findEntry(candidate.json, target)
    if (node === null || node.unpacked === true || node.link !== undefined) throw new Error(`invalid candidate target: ${target}`)
    const size = Number(node.size)
    if (!Number.isSafeInteger(size) || size < 0 ||
        !Number.isSafeInteger(Number(node.offset)) || Number(node.offset) < 0 ||
        candidate.dataBase + Number(node.offset) + size > candidateStat.size) {
      throw new Error(`candidate target outside archive: ${target}`)
    }
    const buf = Buffer.alloc(size)
    readExact(checkFd, buf, size, candidate.dataBase + Number(node.offset), target)
    if (target === 'lib/main.js') assertMicaPatched(buf, replacements.get(targets[1]), target)
    else assertMicaPatched(replacements.get('lib/main.js'), buf, target)
    if (node.integrity !== undefined) {
      const recomputed = { integrity: JSON.parse(JSON.stringify(node.integrity)) }
      updateIntegrity(recomputed, buf)
      assert.deepEqual(node.integrity, recomputed.integrity, `${target}: integrity must match patched bytes`)
    }
    console.log(`verified ${target}: main=${countMarker(target === 'lib/main.js' ? buf.toString('utf8') : replacements.get('lib/main.js'), 'if (platform === "win32") return preferences.windowsMaterial;')}+${countMarker(target === 'lib/main.js' ? buf.toString('utf8') : replacements.get('lib/main.js'), 'setBackgroundMaterial')}, proxy=${countMarker(target === targets[1] ? buf.toString('utf8') : replacements.get(targets[1]), 'mica-patch: keep')}+${countMarker(target === targets[1] ? buf.toString('utf8') : replacements.get(targets[1]), '["off", "mica", "acrylic", "transparent"]')}`)
  }

  let verifiedEntries = 0
  let verifiedBytes = 0
  for (const entry of walk(sourceJson)) {
    const after = findEntry(candidate.json, entry.path)
    const expectedSize = replacements.has(entry.path) ? Number(replacements.get(entry.path).length) : entry.node.size
    if (after === null || after.unpacked !== entry.node.unpacked || after.size !== expectedSize) {
      throw new Error(`metadata changed for ${entry.path}`)
    }
    if (entry.node.unpacked === true || entry.node.link !== undefined || replacements.has(entry.path)) continue
    const size = Number(entry.node.size)
    const from = dataBase + Number(entry.node.offset)
    const to = candidate.dataBase + Number(after.offset)
    if (!Number.isSafeInteger(size) || size < 0 || !Number.isSafeInteger(from) ||
        !Number.isSafeInteger(to) || from + size > sourceStat.size || to + size > candidateStat.size) {
      throw new Error(`entry outside archive: ${entry.path}`)
    }
    const a = Buffer.alloc(1 << 20)
    const b = Buffer.alloc(1 << 20)
    let done = 0
    while (done < size) {
      const want = Math.min(a.length, size - done)
      readExact(sourceFd, a, want, from + done, `original ${entry.path}`)
      readExact(checkFd, b, want, to + done, `candidate ${entry.path}`)
      if (!a.subarray(0, want).equals(b.subarray(0, want))) throw new Error(`bytes changed for untouched entry ${entry.path}`)
      done += want
    }
    verifiedEntries += 1
    verifiedBytes += size
  }
  console.log(`verified untouched packed entries: ${verifiedEntries}, ${verifiedBytes} bytes`)
} catch (error) {
  try { closeSync(checkFd) } catch {}
  try { closeSync(sourceFd) } catch {}
  try { unlinkSync(outPath) } catch {}
  fail(error.message)
} finally {
  try { closeSync(checkFd) } catch {}
  try { closeSync(sourceFd) } catch {}
}

console.log('built', outPath, candidateStat.size, 'bytes (original', sourceStat.size, ')')
console.log('replaced:', [...replacements.keys()].join(', '))
console.log('candidate only; original archive unchanged')

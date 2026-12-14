/**
 * Regression guards for the optional Mica shell patch and candidate archive.
 *
 * These tests use a real asar byte layout (small fixtures), run the real apply /
 * extract / repack scripts, and reject the historical partial candidate that
 * contained only one of the two main.js markers and no system-proxy markers.
 *
 * Run: node --test tests/mica-patch.test.mjs
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync, statSync,
} from 'node:fs'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  MAIN_MARKERS, SYSTEM_PROXY_MARKERS, countMarker, assertMicaPatched, updateIntegrity,
} from '../optional/mica-patch-core.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const optional = resolve(here, '..', 'optional')
const applyScript = join(optional, 'apply-mica-patch.mjs')
const archiveScript = join(optional, 'patch-live-asar.mjs')
const SYS_NAME = 'system-proxy-abc123.js'

const TAB_MAIN = `function windowMaterial(preferences, platform = process.platform) {
\tif (platform === "darwin") return preferences.macosMaterial;
\treturn "off";
}
function applyWindowMaterial(window, preferences) {
\tconst material = windowMaterial(preferences);
\tif (process.platform === "darwin") window.setVibrancy(material === "transparent" ? "sidebar" : null);
\twindow.setBackgroundColor({ color: material === "off" ? "#ffffff" : "#00000000" });
}
`
const SPACE_MAIN = TAB_MAIN.replaceAll('\n\t', '\n  ')
const SYS = `function parsePreferences(source) {
  const result = {};
  if (source.windowsMaterial === "acrylic" || source.windowsMaterial === "mica") result.windowsMaterial = "off";
  result.windowsMaterial = { windowsMaterial: ["off"], }.windowsMaterial;
  return result;
}
`

function scratch(t) {
  const parent = join(here, '..', 'optional', '_mica-repair')
  mkdirSync(parent, { recursive: true })
  const dir = mkdtempSync(join(parent, 'test-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

function node(script, args, options = {}) {
  return spawnSync(process.execPath, [script, ...args], {
    encoding: 'utf8', windowsHide: true, maxBuffer: 8 << 20, ...options,
  })
}

function writeLib(dir, main = TAB_MAIN, sys = SYS) {
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'main.js'), main.replaceAll('\r\n', '\n'))
  writeFileSync(join(dir, SYS_NAME), sys.replaceAll('\r\n', '\n'))
  const extracted = readFileSync(join(dir, 'main.js'), 'utf8')
  assert.equal(extracted.includes('\\tif (platform === "darwin")'), false, 'fixture must contain real tabs, not a literal backslash-t')
}

function buildPickle(json) {
  const body = Buffer.from(JSON.stringify(json), 'utf8')
  const padded = body.length + ((4 - body.length % 4) % 4)
  const pickle = Buffer.alloc(8 + padded)
  pickle.writeUInt32LE(4 + padded, 0)
  pickle.writeUInt32LE(body.length, 4)
  body.copy(pickle, 8)
  return pickle
}

function* walk(tree, path = '') {
  for (const [name, child] of Object.entries(tree.files ?? {})) {
    const childPath = path ? `${path}/${name}` : name
    if (child.files !== undefined) yield* walk(child, childPath)
    else yield { path: childPath, node: child }
  }
}

/** Build a real asar whose packed payload order differs from header walk order. */
function buildAsar(file, entries) {
  const files = {}
  const root = { files }
  for (const { path, payload, unpacked = false } of entries) {
    const parts = path.split('/')
    let node = files
    for (const part of parts.slice(0, -1)) {
      node[part] ??= { files: {} }
      node = node[part].files
    }
    node[parts.at(-1)] = {
      size: payload.length,
      offset: '0'.repeat(10),
      ...(unpacked ? { unpacked: true } : {}),
    }
  }

  const dataBase = 8 + 1024 * 1024
  const header = Buffer.alloc(dataBase - 8)
  header.writeUInt32LE(dataBase - 12, 0)
  header.writeUInt32LE(dataBase - 12, 4)
  const lead = Buffer.alloc(8)
  lead.writeUInt32LE(4, 0)
  lead.writeUInt32LE(header.length, 4)
  let position = dataBase
  const chunks = [lead, header]
  const pending = entries.filter(entry => !entry.unpacked).reverse()
  const byPath = new Map(pending.map(entry => [entry.path, entry.payload]))
  for (const { path } of pending) {
    const leaf = path.split('/').at(-1)
    let node = files
    for (const part of path.split('/').slice(0, -1)) node = node[part].files
    node[leaf].offset = String(position - dataBase).padStart(10, '0')
    const payload = byPath.get(path)
    chunks.push(payload)
    position += payload.length
    const pad = (4 - (position % 4)) % 4
    if (pad) chunks.push(Buffer.alloc(pad))
    position += pad
  }
  // Serialize the now-final header into reserved space. Its fixed 1 MiB pickle
  // keeps offsets stable even when numeric offset string widths change.
  const body = Buffer.from(JSON.stringify(root), 'utf8')
  const padded = body.length + ((4 - body.length % 4) % 4)
  header.writeUInt32LE(4 + padded, 0)
  header.writeUInt32LE(body.length, 4)
  body.copy(header, 8)
  writeFileSync(file, Buffer.concat(chunks))
  return { root, dataBase }
}
function readAsar(file) {
  const bytes = readFileSync(file)
  assert.equal(bytes.readUInt32LE(0), 4, 'asar pickle version')
  const pickleSize = bytes.readUInt32LE(4)
  const pickle = bytes.subarray(8, 8 + pickleSize)
  const payloadSize = pickle.readUInt32LE(0)
  const jsonLength = pickle.readUInt32LE(4)
  assert.equal(payloadSize, 4 + jsonLength + ((4 - (jsonLength % 4)) % 4))
  const json = JSON.parse(pickle.toString('utf8', 8, 8 + jsonLength))
  return { bytes, json, dataBase: 8 + pickleSize }
}

function entryBytes(archive, path) {
  let node = archive.json
  for (const part of path.split('/')) node = node.files[part]
  if (node.unpacked === true || node.link !== undefined) return null
  const start = archive.dataBase + Number(node.offset)
  return archive.bytes.subarray(start, start + Number(node.size))
}

function patchedMain(main) {
  const nl = main.includes('\n\t')
  const n = nl ? '\n\t' : '\n  '
  const returnLine = `${n}return "off";`
  assert.equal(main.split(returnLine).length - 1, 1)
  return main.replace(returnLine, `${n}if (platform === "win32") return preferences.windowsMaterial;${n}${returnLine}`)
    .replace(
      `${n}if (process.platform === "darwin") window.setVibrancy(material === "transparent" ? "sidebar" : null);`,
      `${n}if (process.platform === "darwin") window.setVibrancy(material === "transparent" ? "sidebar" : null);${n}if (process.platform === "win32" && typeof window.setBackgroundMaterial === "function") window.setBackgroundMaterial(material === "mica" ? "mica" : material === "acrylic" ? "acrylic" : "none");`,
    )
}

const PATCHED_SYS = SYS
  .replace('if (source.windowsMaterial === "acrylic" || source.windowsMaterial === "mica") result.windowsMaterial = "off";',
    "/* mica-patch: keep user's windowsMaterial (was forced off) */")
  .replace('windowsMaterial: ["off"],', 'windowsMaterial: ["off", "mica", "acrylic", "transparent"],')

function assertComplete(main, sys) {
  assertMicaPatched(main, sys)
  assert.equal(countMarker(main, MAIN_MARKERS[0]), 1)
  assert.equal(countMarker(main, MAIN_MARKERS[1]), 1)
  assert.equal(countMarker(sys, SYSTEM_PROXY_MARKERS[0]), 1)
  assert.equal(countMarker(sys, SYSTEM_PROXY_MARKERS[1]), 1)
}

test('shared validator rejects the historical one-marker main.js and unpatched proxy', () => {
  const partialMain = TAB_MAIN.replace(
    '\n\treturn "off";',
    '\n\tif (platform === "win32") return preferences.windowsMaterial;\n\treturn "off";',
  )
  assert.throws(() => assertMicaPatched(partialMain, SYS), /setBackgroundMaterial/)
  assert.throws(() => assertMicaPatched(patchedMain(TAB_MAIN), SYS), /mica-patch: keep/)
  assert.doesNotThrow(() => assertMicaPatched(patchedMain(TAB_MAIN), PATCHED_SYS))
})

test('apply retains both main.js edits and both proxy edits for tabs and spaces', (t) => {
  for (const [label, main] of [['tabs', TAB_MAIN], ['spaces', SPACE_MAIN]]) {
    const dir = scratch(t)
    const lib = dir
    writeLib(lib, main)
    const result = node(applyScript, [lib])
    assert.equal(result.status, 0, `${label}: ${result.stderr}`)
    assertComplete(readFileSync(join(lib, 'main.js'), 'utf8'), readFileSync(join(lib, SYS_NAME), 'utf8'))
    assert.equal(readFileSync(join(lib, 'main.js') + '.bak', 'utf8'), main)
    const revert = node(applyScript, [lib, '--revert'])
    assert.equal(revert.status, 0, revert.stderr)
    assert.equal(readFileSync(join(lib, 'main.js'), 'utf8'), main)
    assert.equal(readFileSync(join(lib, SYS_NAME), 'utf8'), SYS)
    assert.equal(existsSync(join(lib, 'main.js') + '.bak'), false)
  }
})

test('apply fails closed on an ambiguous proxy and writes neither file', (t) => {
  const dir = scratch(t)
  const lib = dir
  const ambiguous = `${SYS}\n${SYS}`
  writeLib(lib, TAB_MAIN, ambiguous)
  const result = node(applyScript, [lib])
  assert.notEqual(result.status, 0)
  assert.match(result.stderr, /matched 2 times/)
  assert.equal(readFileSync(join(lib, 'main.js'), 'utf8'), TAB_MAIN)
  assert.equal(readFileSync(join(lib, SYS_NAME), 'utf8'), ambiguous)
  assert.equal(existsSync(join(lib, 'main.js') + '.bak'), false)
})

test('repack refuses a partial candidate before writing app.asar.new', (t) => {
  const dir = scratch(t)
  const asar = join(dir, 'app.asar')
  buildAsar(asar, [
    { path: 'lib/main.js', payload: Buffer.from(TAB_MAIN) },
    { path: `lib/${SYS_NAME}`, payload: Buffer.from(SYS) },
    { path: 'z-untouched.js', payload: Buffer.from('unchanged') },
  ])
  const before = readFileSync(asar)
  const work = join(dir, 'extracted')
  writeLib(join(work, 'lib'), patchedMain(TAB_MAIN), SYS) // historical defect: proxy untouched
  const result = node(archiveScript, ['repack', asar, work])
  assert.notEqual(result.status, 0)
  assert.match(result.stderr, /system-proxy marker count 0/)
  assert.equal(existsSync(`${asar}.new`), false)
  assert.deepEqual(readFileSync(asar), before, 'original archive must remain byte-identical')
})

test('replaced packed entries receive integrity hashes for their new bytes', () => {
  const node = { integrity: { algorithm: 'SHA256', hash: '0'.repeat(64), blockSize: 4 * 1024 * 1024, blocks: ['0'.repeat(64)] } }
  const payload = Buffer.from('patched payload')
  updateIntegrity(node, payload)
  assert.equal(node.integrity.hash, createHash('sha256').update(payload).digest('hex'))
  assert.deepEqual(node.integrity.blocks, [node.integrity.hash])
})

test('real extract → apply → repack preserves untouched bytes and unpacked flags', (t) => {
  const dir = scratch(t)
  const asar = join(dir, 'app.asar')
  const untouched = Buffer.from('this payload must survive byte-for-byte\0\x01\x02\x03')
  const native = Buffer.from('external native payload stays outside asar')
  buildAsar(asar, [
    { path: 'z-untouched.bin', payload: untouched },
    { path: 'lib/native.node', payload: native, unpacked: true },
    { path: `lib/${SYS_NAME}`, payload: Buffer.from(SYS) },
    { path: 'lib/main.js', payload: Buffer.from(SPACE_MAIN) },
  ])
  const original = readAsar(asar)
  const originalBytes = readFileSync(asar)
  const work = join(dir, 'extracted')

  const extract = node(archiveScript, ['extract', asar, work])
  assert.equal(extract.status, 0, extract.stderr)
  assert.equal(existsSync(join(work, 'lib', 'main.js')), true)
  const mainPath = join(work, 'lib', 'main.js')
  const sysPath = join(work, 'lib', SYS_NAME)
  assert.deepEqual([...walk(original.json)].map(entry => entry.path), ['z-untouched.bin', 'lib/native.node', `lib/${SYS_NAME}`, 'lib/main.js'])
  const originalMain = readFileSync(mainPath, 'utf8')
  const originalSys = readFileSync(sysPath, 'utf8')
  assert.match(originalMain, /^function windowMaterial/)
  assert.ok(originalSys.includes('source.windowsMaterial'))
  const secondExtract = node(archiveScript, ['extract', asar, join(dir, 'extract-again')])
  assert.equal(secondExtract.status, 0, secondExtract.stderr)
  assert.equal(readFileSync(join(dir, 'extract-again', 'lib', 'main.js'), 'utf8'), originalMain)
  assert.equal(readFileSync(join(dir, 'extract-again', 'lib', SYS_NAME), 'utf8'), originalSys)
  const apply = node(applyScript, [join(work, 'lib')])
  assert.equal(apply.status, 0, apply.stderr)
  const appliedMain = readFileSync(join(work, 'lib', 'main.js'), 'utf8')
  assert.equal(countMarker(appliedMain, MAIN_MARKERS[0]), 1)
  assert.equal(countMarker(appliedMain, MAIN_MARKERS[1]), 1)
  const repack = node(archiveScript, ['repack', asar, work])
  assert.equal(repack.status, 0, repack.stderr)
  assert.match(repack.stdout, /verified untouched packed entries: 1, \d+ bytes/)

  const candidate = readAsar(`${asar}.new`)
  const main = entryBytes(candidate, 'lib/main.js').toString('utf8')
  const sys = entryBytes(candidate, `lib/${SYS_NAME}`).toString('utf8')
  assertComplete(main, sys)
  assert.deepEqual(entryBytes(candidate, 'z-untouched.bin'), untouched)
  assert.equal(candidate.json.files.lib.files['native.node'].unpacked, true)
  assert.equal(original.json.files.lib.files['native.node'].unpacked, true)
  assert.deepEqual(readFileSync(asar), originalBytes, 'repack must never mutate the original')
})

test('repack rejects a candidate with duplicate patch markers', (t) => {
  const dir = scratch(t)
  const asar = join(dir, 'app.asar')
  buildAsar(asar, [
    { path: 'lib/main.js', payload: Buffer.from(TAB_MAIN) },
    { path: `lib/${SYS_NAME}`, payload: Buffer.from(SYS) },
  ])
  const work = join(dir, 'extracted')
  writeLib(join(work, 'lib'), `${patchedMain(TAB_MAIN)}\n${MAIN_MARKERS[0]}`, PATCHED_SYS)
  const result = node(archiveScript, ['repack', asar, work])
  assert.notEqual(result.status, 0)
  assert.match(result.stderr, /marker count 2/)
  assert.equal(existsSync(`${asar}.new`), false)
})

test('candidate verifier can reject a deliberately incomplete archive fixture', (t) => {
  const dir = scratch(t)
  const asar = join(dir, 'app.asar')
  buildAsar(asar, [
    { path: 'lib/main.js', payload: Buffer.from(TAB_MAIN) },
    { path: `lib/${SYS_NAME}`, payload: Buffer.from(SYS) },
  ])
  const work = join(dir, 'extracted')
  const partialMain = patchedMain(TAB_MAIN).split('\n').filter(line => !line.includes('setBackgroundMaterial')).join('\n')
  writeLib(join(work, 'lib'), partialMain, PATCHED_SYS)
  const result = node(archiveScript, ['repack', asar, work])
  assert.notEqual(result.status, 0)
  assert.match(result.stderr, /setBackgroundMaterial/)
  assert.equal(existsSync(`${asar}.new`), false)
})

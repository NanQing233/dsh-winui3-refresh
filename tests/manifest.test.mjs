/**
 * The browser half cannot activate when `dsh.client.inject` names a module that
 * is absent from the installed Host graph. Host activation alone does not catch
 * this: the row is ACTIVE while the Browser silently skips the whole plugin.
 *
 * These guards read the installed DSH archive when available and always exercise
 * the real package manifest plus generated module-loader envelope.
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, openSync, readSync, closeSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..')
const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const client = readFileSync(join(root, 'client.js'), 'utf8')

/** Read the asar header without installing or invoking an asar package. */
function readAsarHeader(file) {
  const fd = openSync(file, 'r')
  try {
    const lead = Buffer.alloc(8)
    readSync(fd, lead, 0, 8, 0)
    assert.equal(lead.readUInt32LE(0), 4, 'asar pickle version')
    const size = lead.readUInt32LE(4)
    const pickle = Buffer.alloc(size)
    readSync(fd, pickle, 0, size, 8)
    const jsonLength = pickle.readUInt32LE(4)
    return JSON.parse(pickle.toString('utf8', 8, 8 + jsonLength))
  } finally {
    closeSync(fd)
  }
}

/** Collect package names that actually ship a Client bundle in this install. */
function installedClientPackages() {
  const candidates = [
    process.env.DSH_APP_ASAR,
    'E:\\DSH Next\\resources\\app.asar',
    'E:/DSH Next/resources/app.asar',
  ].filter(Boolean)
  const archive = candidates.find(existsSync)
  if (archive === undefined) return null
  const header = readAsarHeader(archive)
  const namespace = header.files?.['node_modules']?.files?.['@deepseek-ai']?.files
  if (namespace === undefined) return null
  const names = new Set()
  for (const [name, node] of Object.entries(namespace)) {
    if (node.files?.lib?.files?.['client.js'] !== undefined) names.add(`@deepseek-ai/${name}`)
  }
  return names
}

/** Return injected names that the installed Client graph cannot provide. */
export function missingClientDependencies(pkg, available) {
  const injected = pkg.dsh?.client?.inject ?? []
  return injected.filter(name => !available.has(name))
}

test('every declared Client dependency exists in the installed DSH graph', () => {
  const available = installedClientPackages()
  assert.ok(available, 'installed DSH archive must be readable for this regression guard')
  assert.deepEqual(missingClientDependencies(manifest, available), [])
})

test('the dependency guard rejects an injected module absent from the installed graph', () => {
  // Historically this used dsh-client-ui-slots, but newer DSH installs ship it
  // for real, so the guard is exercised with a name that cannot exist.
  const absent = '@deepseek-ai/dsh-client-ui-winui3-nonexistent-guard'
  const broken = structuredClone(manifest)
  broken.dsh.client.inject.push(absent)
  const available = installedClientPackages()
  assert.ok(available)
  assert.equal(available.has(absent), false, 'fixture sanity: the guard module is truly absent')
  assert.deepEqual(missingClientDependencies(broken, available), [absent])
})

test('the skin is optional in the Mobile page module catalog', () => {
  // dsh-mobile's requiredClientModule() protects entries with
  // dsh.client.immediately === true. The skin has no parser-preload dependency,
  // so without this flag it stays in the application batch and the Mobile
  // "移动页面模块" dialog can uncheck it. Desktop still loads the same batch.
  assert.notEqual(manifest.dsh.client.immediately, true,
    'immediately:true would make the skin a protected Mobile boot module')
  assert.equal(manifest.dsh.client.platform, 'web')
})

test('the settings navigation glyph is registered for this section', () => {
  // The shell renders `settings.section.icon` by matching the registration id
  // to the section id; without it the nav shows the shell's default glyph.
  assert.match(client, /name: 'settings\.section\.icon',[\s\S]{0,120}?id: 'dsh-winui3-refresh'/,
    'the icon slot is registered under the section id')
  assert.match(client, /SettingsNavIcon/, 'the glyph component is shipped')
  assert.match(client, /stroke: 'currentColor'/, 'the glyph follows the nav text colour in both themes')
})

test('generated browser module id equals the bundle package name', () => {
  assert.equal(manifest.name, 'dsh-winui3-refresh')
  assert.match(client, /window\.__ModuleLoader__\.load\(\{\s*id: 'dsh-winui3-refresh'/)
})

test('generated CSS is exactly the current source stylesheet', () => {
  const literal = /const WINUI3_CSS = ("(?:[^"\\]|\\.)*")/.exec(client)
  assert.ok(literal, 'generated client contains the stylesheet literal')
  const embedded = JSON.parse(literal[1])
  const source = readFileSync(join(root, 'src', 'winui3.css'), 'utf8')
  assert.equal(embedded, source, 'source CSS changed without running node build.mjs')
})

test('generated and Host artifacts contain no temporary diagnostics or embedded wallpaper', () => {
  assert.doesNotMatch(client, /acrylic-diagnostic|visual-diagnostic|layer-diagnostic|__acrylicReport|__reportSurfaces|__layerReport|__diag|postinstall|127\.0\.0\.1:9335|WINUI3_WALLPAPER_DATA_URL|data:image\/jpeg;base64,/)
  const host = readFileSync(join(root, 'index.js'), 'utf8')
  assert.doesNotMatch(host, /acrylicDiagnostic|visualDiagnostic|layerDiagnostic|writeFileSync|appendFileSync|postinstall/)
  assert.doesNotMatch(host, /TranscodedWallpaper|readWallpaperDataUrl|wallpaper/, 'Host stays lean: Mica tints from the accent ladder it already returns')
  assert.doesNotMatch(readFileSync(join(root, 'build.mjs'), 'utf8'), /__acrylicReport|__reportSurfaces|__layerReport|__diag|postinstall|127\.0\.0\.1:9335|WINUI3_WALLPAPER_DATA_URL|wallpaper\.json/)
})

#!/usr/bin/env node
/**
 * OPTIONAL real-Mica shell patch for DSH Desktop (Windows).  EXTRA FEATURE.
 *
 * The dsh-winui3 skin works WITHOUT this patch (it ships a documented Mica
 * fallback). This patch unlocks `windowsMaterial` on Windows in the Electron
 * shell so the window can use real DWM Mica/Acrylic. It is independent of the
 * plugin and fully reversible.
 *
 * It edits a *copy* of the shell's built lib/ directory (extracted from
 * app.asar, or a source build output). It NEVER touches a live app.asar.
 *
 * Usage:
 *   node apply-mica-patch.mjs <path-to-lib-dir>          # apply (writes .bak)
 *   node apply-mica-patch.mjs <path-to-lib-dir> --revert # restore from .bak
 *
 * Every replacement must match exactly once, else the script aborts without
 * writing anything (fail-closed). See README-mica.md for the full procedure,
 * risks, and how to then enable the skin's opt-in "Real Mica base" toggle.
 */

import { readFileSync, writeFileSync, readdirSync, existsSync, copyFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { patch, assertMicaPatched } from './mica-patch-core.mjs'

const [libDir, mode] = process.argv.slice(2)
if (!libDir) {
  console.error('usage: node apply-mica-patch.mjs <lib-dir> [--revert]')
  process.exit(2)
}
const revert = mode === '--revert'

function fail(message) {
  console.error(`ABORT: ${message}. No changes written.`)
  process.exit(1)
}

const mainPath = join(libDir, 'main.js')
const sysFiles = readdirSync(libDir).filter(f => /^system-proxy-.*\.js$/.test(f))
if (sysFiles.length !== 1) {
  fail(`expected exactly one system-proxy-*.js in ${libDir}, found ${sysFiles.length}`)
}
const sysPath = join(libDir, sysFiles[0])
if (!existsSync(mainPath) || !existsSync(sysPath)) {
  fail(`main.js or ${sysFiles[0]} not found in ${libDir}`)
}

if (revert) {
  const paths = [mainPath, sysPath]
  const missing = paths.filter(p => !existsSync(p + '.bak'))
  if (missing.length > 0) {
    fail(`missing backup(s): ${missing.map(p => p + '.bak').join(', ')}`)
  }
  for (const p of paths) {
    copyFileSync(p + '.bak', p)
    rmSync(p + '.bak')
    console.log('reverted', p)
  }
  console.log('revert done. Restart DSH to take effect.')
  process.exit(0)
}

const originalMain = readFileSync(mainPath, 'utf8').replaceAll('\r\n', '\n')
const originalSys = readFileSync(sysPath, 'utf8').replaceAll('\r\n', '\n')
let main
let sys

// The shell's main.js has changed shape across DSH releases (indentation, and
// the applyWindowMaterial signature gained a `dark` parameter). Each layout is
// tried as a whole; the first one where BOTH replacements match exactly once
// wins, and every attempt is validated before anything is written.
const WIN32_MATERIAL_CALL = (indent) => `${indent}if (process.platform === "win32" && typeof window.setBackgroundMaterial === "function") window.setBackgroundMaterial(material === "mica" ? "mica" : material === "acrylic" ? "acrylic" : "none");`

const LAYOUTS = [
  {
    label: 'tabs',
    indent: '\t',
    applyHead: `function applyWindowMaterial(window, preferences) {\n\tconst material = windowMaterial(preferences);\n\tif (process.platform === "darwin") window.setVibrancy(material === "transparent" ? "sidebar" : null);`,
  },
  {
    label: 'spaces',
    indent: '  ',
    applyHead: `function applyWindowMaterial(window, preferences) {\n  const material = windowMaterial(preferences);\n  if (process.platform === "darwin") window.setVibrancy(material === "transparent" ? "sidebar" : null);`,
  },
  {
    // 2.0.24-next and later: applyWindowMaterial(window, preferences, dark).
    label: 'tabs, dark-aware',
    indent: '\t',
    applyHead: `function applyWindowMaterial(window, preferences, dark = safeNativeThemeDark(nativeTheme)) {\n\tconst material = windowMaterial(preferences);\n\tif (process.platform === "darwin") window.setVibrancy(material === "transparent" ? "sidebar" : null);`,
  },
]

const failures = []
let matched = false
for (const layout of LAYOUTS) {
  const head = `function windowMaterial(preferences, platform = process.platform) {\n${layout.indent}if (platform === "darwin") return preferences.macosMaterial;\n${layout.indent}return "off";\n}`
  const headTo = `function windowMaterial(preferences, platform = process.platform) {\n${layout.indent}if (platform === "darwin") return preferences.macosMaterial;\n${layout.indent}if (platform === "win32") return preferences.windowsMaterial;\n${layout.indent}return "off";\n}`
  try {
    main = patch(originalMain, head, headTo, `${layout.label}: windowMaterial win32`)
    main = patch(main, layout.applyHead, `${layout.applyHead}\n${WIN32_MATERIAL_CALL(layout.indent)}`, `${layout.label}: applyWindowMaterial setBackgroundMaterial`)
    matched = true
    break
  } catch (error) {
    failures.push(`${layout.label}: ${error.message}`)
  }
}
if (!matched) fail(`main.js does not match a supported layout (${failures.join('; ')})`)

try {
  sys = patch(originalSys,
    `if (source.windowsMaterial === "acrylic" || source.windowsMaterial === "mica") result.windowsMaterial = "off";`,
    `/* mica-patch: keep user's windowsMaterial (was forced off) */`,
    'remove force-off')
  sys = patch(sys,
    `windowsMaterial: ["off"],`,
    `windowsMaterial: ["off", "mica", "acrylic", "transparent"],`,
    'widen windowsMaterial choices')
  assertMicaPatched(main, sys)
} catch (error) {
  fail(error.message)
}

// All replacements validated; now back up and write.
copyFileSync(mainPath, mainPath + '.bak')
copyFileSync(sysPath, sysPath + '.bak')
    writeFileSync(mainPath, main)
    writeFileSync(sysPath, sys)
console.log('patched', mainPath, 'and', sysPath)
console.log('verified 4 markers: main.js=2, system-proxy=2')
console.log('Backups: *.bak. Revert with --revert. Restart DSH, set desktop-preferences.json windowsMaterial:"mica", then enable the skin toggle.')

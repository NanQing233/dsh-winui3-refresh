/** Regression tests for the optional Mica installer's safe failure paths. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync, statSync, readdirSync, openSync, closeSync, utimesSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn, spawnSync } from 'node:child_process'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..')
const optional = join(root, 'optional')
const ps1 = join(optional, 'install-mica-patch.ps1')
const check = join(optional, 'check-dsh-closed.ps1')
const cmd = join(optional, 'install-mica-patch.cmd')
const powershell = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')

function scratch(t) {
  const parent = join(optional, '_installer-tests')
  mkdirSync(parent, { recursive: true })
  const dir = mkdtempSync(join(parent, 'case-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

function runPs(script, args) {
  return spawnSync(powershell, ['-NoLogo', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, ...args], {
    encoding: 'utf8', windowsHide: true, timeout: 20000, maxBuffer: 4 << 20,
  })
}

function sha256(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex').toUpperCase()
}

function isolatedInstaller(t) {
  const dir = scratch(t)
  writeFileSync(join(dir, 'install-mica-patch.ps1'), readFileSync(ps1))
  writeFileSync(join(dir, 'check-dsh-closed.ps1'), readFileSync(check))
  return { dir, script: join(dir, 'install-mica-patch.ps1') }
}

test('process detector self-test covers main, Host, children, other installs and unknown states', () => {
  const result = runPs(check, ['-SelfTest'])
  assert.equal(result.status, 0, result.stderr || result.stdout)
  assert.match(result.stdout, /8 fixtures/)
})

test('installer stops when app.asar is exclusively locked', async (t) => {
  const dir = scratch(t)
  const app = join(dir, 'DSH NEXT.exe')
  const asar = join(dir, 'app.asar')
  const candidate = `${asar}.new`
  writeFileSync(app, 'fixture')
  writeFileSync(asar, 'original archive')
  writeFileSync(candidate, 'verified candidate')
  mkdirSync(join(dir, 'other-install'))
  writeFileSync(join(dir, 'other-install', 'DSH NEXT.exe'), 'other install')
  const { script } = isolatedInstaller(t)
  writeFileSync(join(dirname(script), 'check-dsh-closed.ps1'), 'exit 0\n')
  const lockScript = join(dir, 'lock.ps1')
  writeFileSync(lockScript, `
$stream = [System.IO.File]::Open($args[0], [System.IO.FileMode]::Open, [System.IO.FileAccess]::ReadWrite, [System.IO.FileShare]::None)
Start-Sleep -Seconds 20
`)
  const lock = spawn(powershell, ['-NoLogo', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', lockScript, asar], {
    windowsHide: true, stdio: 'ignore',
  })
  t.after(() => { if (lock.exitCode === null) lock.kill() })
  // Give the helper time to acquire FileShare.None, then run the real
  // installer while that separate process owns the lock.
  const deadline = Date.now() + 5000
  while (Date.now() < deadline) {
    try {
      const probe = openSync(asar, 'r')
      closeSync(probe)
    } catch {
      break
    }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50)
  }
  const result = runPs(script, [
    '-Mode', 'install', '-AsarPath', asar, '-CandidatePath', candidate, '-AppPath', join(dir, 'other-install', 'DSH NEXT.exe'),
    '-ExpectedCandidateHash', sha256(candidate), '-NoPause', '-NoStart',
  ])
  assert.notEqual(result.status, 0)
  assert.match(result.stderr, /exclusive access/)
  if (lock.exitCode === null) lock.kill()
  await new Promise(resolve => lock.once('exit', resolve))
  assert.equal(readFileSync(asar, 'utf8'), 'original archive')
  assert.equal(readFileSync(candidate, 'utf8'), 'verified candidate')
})

test('installer fails closed when the process checker exists but returns an error', (t) => {
  const { dir, script } = isolatedInstaller(t)
  const app = join(dir, 'DSH NEXT.exe')
  const asar = join(dir, 'app.asar')
  const candidate = `${asar}.new`
  writeFileSync(app, 'fixture')
  writeFileSync(asar, 'original archive')
  writeFileSync(candidate, 'verified candidate')
  writeFileSync(join(dir, 'check-dsh-closed.ps1'), "[Console]::Error.WriteLine('WMI unavailable'); exit 2\n")
  const result = runPs(script, [
    '-Mode', 'install', '-AsarPath', asar, '-CandidatePath', candidate, '-AppPath', app,
    '-ExpectedCandidateHash', sha256(candidate), '-NoPause', '-NoStart',
  ])
  assert.notEqual(result.status, 0)
  assert.match(result.stdout + result.stderr, /Process inspection failed|WMI unavailable/)
  assert.equal(readFileSync(asar, 'utf8'), 'original archive')
  assert.equal(readFileSync(candidate, 'utf8'), 'verified candidate')
})

test('installer refuses a candidate whose SHA256 does not match before touching the archive', (t) => {
  const dir = scratch(t)
  const app = join(dir, 'DSH NEXT.exe')
  const asar = join(dir, 'app.asar')
  const candidate = `${asar}.new`
  writeFileSync(app, 'fixture')
  writeFileSync(asar, 'original archive')
  writeFileSync(candidate, 'unverified candidate')
  const result = runPs(ps1, [
    '-Mode', 'install', '-AsarPath', asar, '-CandidatePath', candidate, '-AppPath', app,
    '-ExpectedCandidateHash', 'A'.repeat(64), '-NoPause', '-NoStart',
  ])
  assert.notEqual(result.status, 0)
  assert.match(result.stderr, /SHA256 mismatch/)
  assert.equal(readFileSync(asar, 'utf8'), 'original archive')
  assert.equal(readFileSync(candidate, 'utf8'), 'unverified candidate')
  assert.equal(existsSync(`${asar}.bak-mica-`), false)
})

test('installer never treats process-query failure as DSH being closed', (t) => {
  const dir = scratch(t)
  const app = join(dir, 'DSH NEXT.exe')
  const asar = join(dir, 'app.asar')
  const candidate = `${asar}.new`
  writeFileSync(app, 'fixture')
  writeFileSync(asar, 'original archive')
  writeFileSync(candidate, 'candidate')
  // A missing checker makes the child query fail. The installer must stop and
  // must not replace either archive file even when the candidate hash matches.
  const isolated = join(dir, 'isolated')
  mkdirSync(isolated)
  writeFileSync(join(isolated, 'install-mica-patch.ps1'), readFileSync(ps1))
  const result = runPs(join(isolated, 'install-mica-patch.ps1'), [
    '-Mode', 'install', '-AsarPath', asar, '-CandidatePath', candidate, '-AppPath', app,
    '-ExpectedCandidateHash', 'B'.repeat(64), '-NoPause', '-NoStart',
  ])
  assert.notEqual(result.status, 0)
  assert.match(result.stderr, /Process inspection failed/)
  assert.equal(readFileSync(asar, 'utf8'), 'original archive')
  assert.equal(readFileSync(candidate, 'utf8'), 'candidate')
})

test('fixture install creates a verified backup and revert restores the exact original bytes', (t) => {
  const { script } = isolatedInstaller(t)
  const dir = dirname(script)
  const app = join(dir, 'DSH NEXT.exe')
  const asar = join(dir, 'app.asar')
  const candidate = `${asar}.new`
  const original = Buffer.from('fixture original archive\0\x01')
  const patched = Buffer.from('fixture verified Mica candidate\0\x02')
  writeFileSync(app, 'fixture executable')
  writeFileSync(asar, original)
  writeFileSync(candidate, patched)
  const args = [
    '-Mode', 'install', '-AsarPath', asar, '-CandidatePath', candidate, '-AppPath', app,
    '-ExpectedCandidateHash', sha256(candidate), '-NoPause', '-NoStart',
  ]

  // The real DSH remains running, so only the process detector is stubbed in
  // this isolated script copy. Hashing, lock probe, backup, replacement and
  // post-write verification all execute for real against fixture files.
  const detector = `
param([string]$AsarPath, [string]$AppPath, [switch]$List, [switch]$SelfTest)
if ($SelfTest) { Write-Output '8 fixtures'; exit 0 }
Write-Output 'No DSH main/Host process is running.'
exit 0
`
  writeFileSync(join(dir, 'check-dsh-closed.ps1'), detector)

  const installed = runPs(script, args)
  assert.equal(installed.status, 0, installed.stderr || installed.stdout)
  assert.deepEqual(readFileSync(asar), patched)
  const backups = readdirSync(dir).filter(name => name.startsWith('app.asar.bak-mica-'))
  assert.equal(backups.length, 1)
  assert.deepEqual(readFileSync(join(dir, backups[0])), original)
  assert.equal(readdirSync(dir).some(name => name.includes('.mica-install-')), false)

  const reverted = runPs(script, [
    '-Mode', 'revert', '-AsarPath', asar, '-CandidatePath', candidate, '-AppPath', app,
    '-ExpectedCandidateHash', sha256(candidate), '-NoPause', '-NoStart',
  ])
  assert.equal(reverted.status, 0, reverted.stderr || reverted.stdout)
  assert.deepEqual(readFileSync(asar), original)
  assert.equal(readdirSync(dir).some(name => name.includes('.mica-revert-')), false)
})

/**
 * One signed-release case: fixture archive, candidate, stubbed minisign.
 * The stub stands in for the real tool (which verifies Ed25519 offline); the
 * installer's job is the fail-closed control flow around it.
 */
function signedCase(t, { exitCode, checksum, installStub = true } = {}) {
  const { script } = isolatedInstaller(t)
  const dir = dirname(script)
  const app = join(dir, 'DSH NEXT.exe')
  const asar = join(dir, 'app.asar')
  const candidate = `${asar}.new`
  writeFileSync(app, 'fixture executable')
  writeFileSync(asar, 'original archive')
  writeFileSync(candidate, 'verified candidate')
  writeFileSync(join(dir, 'check-dsh-closed.ps1'), 'exit 0\n')

  const bin = join(dir, 'bin')
  mkdirSync(bin, { recursive: true })
  if (installStub) writeFileSync(join(bin, 'minisign.cmd'), `@echo off\r\nexit /b ${exitCode ?? 0}\r\n`)

  const checksumFile = join(dir, 'app.asar.new.sha256')
  writeFileSync(checksumFile, `${checksum ?? sha256(candidate).toLowerCase()}  app.asar.new\n`)
  const signatureFile = join(dir, 'app.asar.new.sha256.minisig')
  writeFileSync(signatureFile, 'untrusted comment: fixture\n')
  const publicKeyFile = join(dir, 'minisign.pub')
  writeFileSync(publicKeyFile, 'untrusted comment: fixture\nRWQfixture\n')

  const args = [
    '-Mode', 'install', '-AsarPath', asar, '-CandidatePath', candidate, '-AppPath', app,
    '-ExpectedCandidateHash', sha256(candidate),
    '-ChecksumFile', checksumFile, '-SignatureFile', signatureFile, '-PublicKeyFile', publicKeyFile,
    '-NoPause', '-NoStart',
  ]
  const run = () => spawnSync(powershell,
    ['-NoLogo', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, ...args],
    {
      encoding: 'utf8', windowsHide: true, timeout: 20000, maxBuffer: 4 << 20,
      env: { ...process.env, PATH: `${bin};${process.env.PATH}` },
    })
  return { args, asar, candidate, run }
}

test('a failed minisign verification aborts before touching the archive', (t) => {
  const fixture = signedCase(t, { exitCode: 1 })
  const result = fixture.run()
  assert.notEqual(result.status, 0)
  assert.match(result.stderr, /Signature verification FAILED/)
  assert.equal(readFileSync(fixture.asar, 'utf8'), 'original archive')
  assert.equal(readFileSync(fixture.candidate, 'utf8'), 'verified candidate')
})

test('a verified release checksum installs the candidate', (t) => {
  const fixture = signedCase(t, { exitCode: 0 })
  const result = fixture.run()
  assert.equal(result.status, 0, result.stderr || result.stdout)
  assert.match(result.stdout, /minisign verified the release checksum/)
  assert.equal(readFileSync(fixture.asar, 'utf8'), 'verified candidate')
})

test('a missing minisign skips verification and trusts the pinned hash', (t) => {
  // Best-effort signing by request (2026-12-14): no tool means no signature
  // check, not a refused install.
  const fixture = signedCase(t, { installStub: false })
  const result = fixture.run()
  assert.equal(result.status, 0, result.stderr || result.stdout)
  assert.match(result.stdout, /minisign .* is not installed; skipping signature verification/)
  assert.equal(readFileSync(fixture.asar, 'utf8'), 'verified candidate')
})

test('a signed checksum that disagrees with the pinned hash is rejected', (t) => {
  const fixture = signedCase(t, { exitCode: 0, checksum: 'A'.repeat(64) })
  const result = fixture.run()
  assert.notEqual(result.status, 0)
  assert.match(result.stderr, /disagrees with the installer's pinned hash/)
  assert.equal(readFileSync(fixture.asar, 'utf8'), 'original archive')
})

test('atomic replacement failure keeps both destination and staged file', (t) => {
  const dir = scratch(t)
  const destination = join(dir, 'app.asar')
  const staged = join(dir, 'staged')
  const probe = join(dir, 'replace-probe.ps1')
  writeFileSync(destination, 'original bytes')
  writeFileSync(staged, 'replacement bytes')
  // Destination exists but is a directory, so Replace must fail without
  // deleting either path. This exercises the same .NET API used by installer.
  const directoryDestination = join(dir, 'directory-destination')
  mkdirSync(directoryDestination)
  writeFileSync(join(directoryDestination, 'keep.txt'), 'keep')
  writeFileSync(probe, `
$ErrorActionPreference = 'Stop'
try {
  [System.IO.File]::Replace($args[0], $args[1], (Join-Path $args[2] 'backup'))
  exit 0
} catch {
  [Console]::Error.WriteLine($_.Exception.Message)
  exit 1
}
`)
  const failed = runPs(probe, [staged, directoryDestination, dir])
  assert.notEqual(failed.status, 0)
  assert.equal(readFileSync(staged, 'utf8'), 'replacement bytes')
  assert.equal(readFileSync(join(directoryDestination, 'keep.txt'), 'utf8'), 'keep')
  assert.equal(readFileSync(destination, 'utf8'), 'original bytes')
})

test('revert chooses the newest installation timestamp rather than inherited archive mtime', (t) => {
  const { dir, script } = isolatedInstaller(t)
  const app = join(dir, 'DSH NEXT.exe')
  const asar = join(dir, 'app.asar')
  const candidate = `${asar}.new`
  writeFileSync(app, 'fixture')
  writeFileSync(asar, 'currently installed candidate')
  writeFileSync(candidate, 'unused')
  writeFileSync(join(dir, 'app.asar.bak-mica-20200101-000000'), 'old backup')
  writeFileSync(join(dir, 'app.asar.bak-mica-20301231-235959'), 'new backup')
  const oldDate = new Date('2035-01-01T00:00:00Z')
  const newDate = new Date('2020-01-01T00:00:00Z')
  writeFileSync(join(dir, 'check-dsh-closed.ps1'), 'exit 0\n')
  // utimesSync changes mtime without altering bytes.
  utimesSync(join(dir, 'app.asar.bak-mica-20200101-000000'), oldDate, oldDate)
  utimesSync(join(dir, 'app.asar.bak-mica-20301231-235959'), newDate, newDate)
  const result = runPs(script, [
    '-Mode', 'revert', '-AsarPath', asar, '-CandidatePath', candidate, '-AppPath', app,
    '-ExpectedCandidateHash', sha256(candidate), '-NoPause', '-NoStart',
  ])
  assert.equal(result.status, 0, result.stderr || result.stdout)
  assert.equal(readFileSync(asar, 'utf8'), 'new backup')
  assert.match(result.stdout, /20301231-235959/)
})

test('command wrapper preserves the PowerShell installer exit code', () => {
  const text = readFileSync(cmd, 'utf8')
  assert.match(text, /"%INSTALLER%" -Mode install/)
  assert.match(text, /"%INSTALLER%" -Mode revert/)
  assert.equal((text.match(/exit \/b !ERRORLEVEL!/g) || []).length, 2)
})

test('command wrapper file remains ASCII with CRLF and no BOM', () => {
  const bytes = readFileSync(cmd)
  assert.equal(bytes[0], 64)
  assert.equal(bytes[1], 101)
  assert.equal(bytes[2], 99)
  assert.ok(!bytes.some(byte => byte > 127), 'CMD must remain ASCII')
  const text = bytes.toString('ascii')
  assert.equal((text.match(/\r\n/g) || []).length, (text.match(/\n/g) || []).length, 'CMD must use CRLF')
  assert.match(text, /exit \/b !ERRORLEVEL!/)
  assert.match(text, /install-mica-patch\.ps1/)
})

test('candidate pin in the core and installer matches the verified package', () => {
  const core = readFileSync(join(optional, 'mica-patch-core.mjs'), 'utf8')
  const installer = readFileSync(ps1, 'utf8')
  const hash = '0A00FE11B5864C28F37DA13383BEBAE2FD977B638A7FA9121A4B5AC0BBBA4DE9'
  assert.ok(core.includes(hash))
  assert.ok(installer.includes(hash))
  assert.ok(statSync(join(root, 'client.js')).size > 0)
})

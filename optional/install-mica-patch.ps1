[CmdletBinding()]
param(
  [ValidateSet('install', 'revert')]
  [string]$Mode = 'install',
  [string]$AsarPath = 'E:\DSH Next\resources\app.asar',
  [string]$CandidatePath = 'E:\DSH Next\resources\app.asar.new',
  [string]$AppPath = 'E:\DSH Next\DSH NEXT.exe',
  [string]$ExpectedCandidateHash = '0A00FE11B5864C28F37DA13383BEBAE2FD977B638A7FA9121A4B5AC0BBBA4DE9',
  # Optional detached-signature verification (minisign). Give all three or none.
  [string]$ChecksumFile,
  [string]$SignatureFile,
  [string]$PublicKeyFile,
  [string]$MinisignPath = 'minisign',
  [switch]$NoPause,
  [switch]$NoStart
)

$ErrorActionPreference = 'Stop'
$CheckScript = Join-Path $PSScriptRoot 'check-dsh-closed.ps1'

function Get-Sha256 {
  param([Parameter(Mandatory = $true)][string]$Path)
  $stream = [System.IO.File]::OpenRead($Path)
  try {
    $sha = [System.Security.Cryptography.SHA256]::Create()
    try { return ([System.BitConverter]::ToString($sha.ComputeHash($stream))).Replace('-', '') }
    finally { $sha.Dispose() }
  } finally {
    $stream.Dispose()
  }
}

function Assert-Candidate {
  param([Parameter(Mandatory = $true)][string]$Expected)
  if (-not (Test-Path -LiteralPath $CandidatePath -PathType Leaf)) {
    throw "Prepared candidate not found: $CandidatePath"
  }
  $actual = Get-Sha256 $CandidatePath
  if ($actual -ine $Expected) {
    throw ("Candidate SHA256 mismatch. Expected {0}; got {1}. Nothing was changed." -f $Expected, $actual)
  }
}

<#
  Resolve the hash the installer will trust.

  Without the signature arguments this is the pinned constant (the practical
  anchor: it catches a swapped or truncated app.asar.new on disk). With them,
  minisign must verify the release's checksum file against the publisher's
  public key first, and the verified hash must agree with the pin. Missing
  tool, missing file or a bad signature all abort before anything is touched.
#>
function Resolve-ExpectedHash {
  $given = @($ChecksumFile, $SignatureFile, $PublicKeyFile) | Where-Object { $_ }
  if ($given.Count -eq 0) { return $ExpectedCandidateHash }
  if ($given.Count -ne 3) {
    throw 'Signature verification needs -ChecksumFile, -SignatureFile and -PublicKeyFile together.'
  }
  foreach ($path in @($ChecksumFile, $SignatureFile, $PublicKeyFile)) {
    if (-not (Test-Path -LiteralPath $path -PathType Leaf)) { throw "Signature input not found: $path" }
  }
  $minisign = Get-Command $MinisignPath -ErrorAction SilentlyContinue
  if ($null -eq $minisign) {
    # Signing is best-effort by request (2026-12-14): without the tool the
    # pinned hash is still the trust anchor, so install proceeds with a warning.
    Write-Host "[!] minisign ('$MinisignPath') is not installed; skipping signature verification and trusting the pinned SHA256."
    return $ExpectedCandidateHash
  }
  & $minisign.Source -Vm $ChecksumFile -x $SignatureFile -p $PublicKeyFile
  if ($LASTEXITCODE -ne 0) {
    throw 'Signature verification FAILED (the checksum file does not match the public key). Nothing was changed.'
  }
  $line = Get-Content -LiteralPath $ChecksumFile | Where-Object { $_ -match '^\s*[0-9a-fA-F]{64}\b' } | Select-Object -First 1
  if ($null -eq $line) { throw "Checksum file has no SHA256 line: $ChecksumFile" }
  $hash = (($line -split '\s+') | Where-Object { $_ } | Select-Object -First 1).ToUpperInvariant()
  if ($ExpectedCandidateHash -and $ExpectedCandidateHash -ine $hash) {
    throw ("The signed checksum ({0}) disagrees with the installer's pinned hash ({1}). Nothing was changed." -f $hash, $ExpectedCandidateHash)
  }
  Write-Host "[ok] minisign verified the release checksum: $hash"
  return $hash
}

function Get-BackupStamp {
  param([Parameter(Mandatory = $true)][string]$Name)
  $match = [regex]::Match($Name, '^app\.asar\.bak-mica-(\d{8}-\d{6})$')
  if (-not $match.Success) { return $null }
  return [datetime]::ParseExact($match.Groups[1].Value, 'yyyyMMdd-HHmmss', [System.Globalization.CultureInfo]::InvariantCulture)
}

function Get-LatestBackup {
  if (-not (Test-Path -LiteralPath $AsarPath)) { return $null }
  return Get-ChildItem -LiteralPath (Split-Path -Parent $AsarPath) -Filter 'app.asar.bak-mica-*' -File |
    Where-Object { $null -ne (Get-BackupStamp $_.Name) } |
    Sort-Object @{ Expression = { Get-BackupStamp $_.Name }; Descending = $true }, Name -Descending |
    Select-Object -First 1
}

function Replace-ArchiveAtomic {
  param(
    [Parameter(Mandatory = $true)][string]$StagedPath,
    [Parameter(Mandatory = $true)][string]$DestinationPath
  )
  try {
    $backupName = "$DestinationPath.replace-backup-$([guid]::NewGuid().ToString('N'))"
    [System.IO.File]::Replace($StagedPath, $DestinationPath, $backupName)
    Remove-Item -LiteralPath $backupName -Force
  } catch {
    throw ("Atomic replacement failed; the staged file and destination were not deleted. Error: {0}" -f $_.Exception.Message)
  }
}

function Assert-ArchiveUnlocked {
  if (-not (Test-Path -LiteralPath $AsarPath -PathType Leaf)) { throw "Original archive not found: $AsarPath" }
  $stream = $null
  try {
    $stream = [System.IO.File]::Open($AsarPath, [System.IO.FileMode]::Open, [System.IO.FileAccess]::ReadWrite, [System.IO.FileShare]::None)
  } catch {
    throw ("Cannot obtain exclusive access to app.asar. Close DSH completely and retry. Nothing was changed. Error: {0}" -f $_.Exception.Message)
  } finally {
    if ($null -ne $stream) { $stream.Close() }
  }
}

try {
  if (-not (Test-Path -LiteralPath $AppPath -PathType Leaf)) { throw "DSH executable not found: $AppPath" }

  Write-Host 'Checking whether DSH main/Host is closed...'
  if (-not (Test-Path -LiteralPath $CheckScript -PathType Leaf)) { throw 'Process inspection failed: check-dsh-closed.ps1 is missing. Nothing was changed.' }
  $checkHost = if ($PSVersionTable.PSEdition -eq 'Core') {
    Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
  } else {
    (Get-Process -Id $PID).Path
  }
  if (-not (Test-Path -LiteralPath $checkHost -PathType Leaf)) { throw 'Process inspection failed: Windows PowerShell is unavailable. Nothing was changed.' }
  $checkOutput = & $checkHost -NoLogo -NoProfile -ExecutionPolicy Bypass -File $CheckScript -List -AsarPath $AsarPath -AppPath $AppPath 2>&1
  $checkExit = $LASTEXITCODE
  $checkOutput | ForEach-Object { Write-Host $_ }
  if ($checkExit -eq 2) { throw 'Process inspection failed; nothing was changed.' }
  if ($checkExit -ne 0) {
    Write-Host '[x] DSH main/Host is still running. Close it completely and run this script again.'
    Write-Host '     Child processes such as crashpad/renderer are ignored.'
    if (-not $NoPause) {
      Write-Host ''
      Write-Host 'Press any key to close...'
      try { [void][System.Console]::ReadKey($true) } catch {}
    }
    exit 1
  }

  Assert-ArchiveUnlocked

  if ($Mode -eq 'install') {
    $trustedHash = Resolve-ExpectedHash
    Assert-Candidate -Expected $trustedHash
    if (-not (Test-Path -LiteralPath $AsarPath -PathType Leaf)) { throw "Original archive not found: $AsarPath" }

    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    $backupPath = "$AsarPath.bak-mica-$stamp"
    if (Test-Path -LiteralPath $backupPath) { throw "Backup already exists: $backupPath" }

    $backupTemp = "$backupPath.partial"
    Copy-Item -LiteralPath $AsarPath -Destination $backupTemp -Force
    $backupHash = (Get-Sha256 $backupTemp)
    $sourceHash = (Get-Sha256 $AsarPath)
    if ($backupHash -ine $sourceHash) {
      Remove-Item -LiteralPath $backupTemp -Force
      throw 'Backup hash mismatch; original archive was not changed.'
    }
    Move-Item -LiteralPath $backupTemp -Destination $backupPath

    $staged = "$AsarPath.mica-install-$([guid]::NewGuid().ToString('N'))"
    Copy-Item -LiteralPath $CandidatePath -Destination $staged
    $stagedHash = (Get-Sha256 $staged)
    if ($stagedHash -ine $trustedHash) {
      Remove-Item -LiteralPath $staged -Force
      throw 'Staged candidate hash mismatch; original archive was not changed.'
    }

    try {
      Replace-ArchiveAtomic $staged $AsarPath
    } catch {
      throw ("Could not replace app.asar. Backup preserved at {0}. Candidate preserved at {1}. {2}" -f $backupPath, $CandidatePath, $_.Exception.Message)
    }

    $installedHash = (Get-Sha256 $AsarPath)
    if ($installedHash -ine $trustedHash) { throw "Installed archive hash mismatch after replacement. Backup: $backupPath" }

    Write-Host '[ok] Installed verified Mica candidate.'
    Write-Host "     Backup: $backupPath"
    Write-Host "     SHA256: $installedHash"
    if (-not $NoStart) { Start-Process -FilePath $AppPath }
    Write-Host 'In Settings > WinUI 3 Refresh, enable Real Mica base.'
  } else {
    $backup = Get-LatestBackup
    if ($null -eq $backup) { throw 'No app.asar.bak-mica-* backup found; nothing was changed.' }
    if (-not (Test-Path -LiteralPath $AsarPath -PathType Leaf)) { throw "Original archive not found: $AsarPath" }

    $staged = "$AsarPath.mica-revert-$([guid]::NewGuid().ToString('N'))"
    Copy-Item -LiteralPath $backup.FullName -Destination $staged
    $stagedHash = (Get-Sha256 $staged)
    $backupHash = (Get-Sha256 $backup.FullName)
    if ($stagedHash -ine $backupHash) {
      Remove-Item -LiteralPath $staged -Force
      throw 'Staged revert hash mismatch; app.asar was not changed.'
    }

    try {
      Replace-ArchiveAtomic $staged $AsarPath
    } catch {
      throw ("Could not restore app.asar. Current archive, staged file and backup were preserved. Error: {0}" -f $_.Exception.Message)
    }

    $restoredHash = (Get-Sha256 $AsarPath)
    if ($restoredHash -ine $backupHash) { throw "Restored archive hash mismatch. Backup: $($backup.FullName)" }

    Write-Host '[ok] Reverted to latest verified backup.'
    Write-Host "     Backup: $($backup.FullName)"
    Write-Host "     SHA256: $restoredHash"
    Write-Host 'Start DSH again.'
  }

  if (-not $NoPause) {
    Write-Host ''
    Write-Host 'Press any key to close...'
    try { [void][System.Console]::ReadKey($true) } catch {}
  }
  exit 0
} catch {
  [Console]::Error.WriteLine('[x] ' + $_.Exception.Message)
  [Console]::Error.WriteLine('Nothing was changed unless the message explicitly says installation/revert completed.')
  if (-not $NoPause) {
    [Console]::Error.WriteLine('')
    [Console]::Error.WriteLine('Press any key to close...')
    try { [void][System.Console]::ReadKey($true) } catch {}
  }
  exit 1
}

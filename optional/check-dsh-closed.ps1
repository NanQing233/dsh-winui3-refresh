param(
  [string]$AsarPath = 'E:\DSH Next\resources\app.asar',
  [string]$AppPath = 'E:\DSH Next\DSH NEXT.exe',
  [switch]$List,
  [switch]$SelfTest
)

$ErrorActionPreference = 'Stop'

function Normalize-PathText {
  param([string]$Value)
  return ($Value.Replace('/', '\')).TrimEnd('\')
}

function Get-DshProcessState {
  param([Parameter(Mandatory = $true)]$Process)

  $executable = [string]$Process.ExecutablePath
  $commandLine = [string]$Process.CommandLine
  if ([string]::IsNullOrWhiteSpace($executable)) {
    throw ("Cannot read executable path for DSH NEXT.exe PID {0}; refusing to guess." -f $Process.ProcessId)
  }
  if ((Normalize-PathText $executable) -ine (Normalize-PathText $AppPath)) { return 'other-install' }
  if ([string]::IsNullOrWhiteSpace($commandLine)) {
    throw ("Cannot read command line for DSH NEXT.exe PID {0}; refusing to guess." -f $Process.ProcessId)
  }

  # Electron children do not keep the main application alive and may linger
  # after a clean exit. A crashpad from an older launch has done so here.
  if ($commandLine -match '--type=') { return 'child' }

  # Tool subprocesses use the same executable but are not the Desktop shell or
  # its Host. They can still be finishing a command after the window closes.
  if ($commandLine -match 'dsh-subprocess-local[\\/]lib[\\/]runner\.js') { return 'tool-runner' }

  $escapedApp = [regex]::Escape($AppPath)
  if ($commandLine -match ('^\s*"?' + $escapedApp + '"?\s*$')) { return 'running' }

  $normalizedCommand = $commandLine.Replace('/', '\')
  $normalizedAsar = (Normalize-PathText $AsarPath).ToLowerInvariant()
  if ($normalizedCommand.Contains('--expose-internals') -and
      $normalizedCommand -match '[\\/]lib[\\/]host\.js' -and
      $normalizedCommand.ToLowerInvariant().Contains($normalizedAsar)) {
    return 'running'
  }

  throw ("Unrecognized DSH NEXT.exe PID {0}; refusing to treat it as closed: {1}" -f $Process.ProcessId, $commandLine)
}

if ($SelfTest) {
  $app = 'E:\DSH Next\DSH NEXT.exe'
  $asar = 'E:\DSH Next\resources\app.asar'
  $fixtures = @(
    [pscustomobject]@{ Label = 'main'; ExecutablePath = $app; CommandLine = '"E:\DSH Next\DSH NEXT.exe"'; Expected = 'running' },
    [pscustomobject]@{ Label = 'host'; ExecutablePath = $app; CommandLine = '"E:\DSH Next\DSH NEXT.exe" --expose-internals "E:\DSH Next\resources\app.asar\lib\host.js"'; Expected = 'running' },
    [pscustomobject]@{ Label = 'crashpad'; ExecutablePath = $app; CommandLine = '"E:\DSH Next\DSH NEXT.exe" --type=crashpad-handler'; Expected = 'child' },
    [pscustomobject]@{ Label = 'renderer'; ExecutablePath = $app; CommandLine = '"E:\DSH Next\DSH NEXT.exe" --type=renderer'; Expected = 'child' },
    [pscustomobject]@{ Label = 'tool-runner'; ExecutablePath = $app; CommandLine = '"E:\DSH Next\DSH NEXT.exe" "E:\DSH Next\resources\app.asar\node_modules\@deepseek-ai\dsh-subprocess-local\lib\runner.js" -- powershell.exe'; Expected = 'tool-runner' },
    [pscustomobject]@{ Label = 'other-install'; ExecutablePath = 'F:\Other DSH\DSH NEXT.exe'; CommandLine = '"F:\Other DSH\DSH NEXT.exe"'; Expected = 'other-install' }
  )

  foreach ($fixture in $fixtures) {
    $actual = Get-DshProcessState $fixture
    if ($actual -ne $fixture.Expected) {
      [Console]::Error.WriteLine(("Self-test failed for {0}: expected {1}, got {2}" -f $fixture.Label, $fixture.Expected, $actual))
      exit 1
    }
  }

  foreach ($fixture in @(
    [pscustomobject]@{ Label = 'missing-command-line'; ExecutablePath = $app; CommandLine = '' },
    [pscustomobject]@{ Label = 'unknown-helper'; ExecutablePath = $app; CommandLine = '"E:\DSH Next\DSH NEXT.exe" --unknown-helper' }
  )) {
    $failed = $false
    try { Get-DshProcessState $fixture | Out-Null } catch { $failed = $true }
    if (-not $failed) {
      [Console]::Error.WriteLine(("Self-test failed for {0}: unknown state was accepted." -f $fixture.Label))
      exit 1
    }
  }

  Write-Output 'DSH process detection self-test passed (8 fixtures).'
  exit 0
}

try {
  $processes = @(Get-CimInstance Win32_Process -Filter "Name='DSH NEXT.exe'" -ErrorAction Stop)
  $running = @()
  foreach ($process in $processes) {
    $state = Get-DshProcessState $process
    if ($state -eq 'running') { $running += $process }
  }
} catch {
  [Console]::Error.WriteLine('Cannot determine whether DSH is closed: ' + $_.Exception.Message)
  exit 2
}

if ($running.Count -eq 0) {
  if ($List) { Write-Output 'No DSH main/Host process is running.' }
  exit 0
}

if ($List) {
  Write-Output 'DSH main/Host process is still running:'
  foreach ($process in $running) {
    Write-Output ('  PID {0}: {1}' -f $process.ProcessId, $process.CommandLine)
  }
}
exit 1

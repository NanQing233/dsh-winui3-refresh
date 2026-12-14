@echo off
setlocal enabledelayedexpansion
REM ---------------------------------------------------------------------------
REM Install (or revert) the prepared real-Mica shell patch.
REM
REM Double-click this file. The PowerShell installer checks the DSH main/Host
REM process, verifies the prepared candidate hash, creates a backup, and swaps
REM the archive. Crashpad/renderer leftovers do not block installation.
REM
REM   install : double-click
REM   revert  : install-mica-patch.cmd revert
REM
REM After installing, open Settings > WinUI 3 Refresh and enable Real Mica base.
REM ---------------------------------------------------------------------------
set "ASAR=E:\DSH Next\resources\app.asar"
set "APP=E:\DSH Next\DSH NEXT.exe"
set "PWSH=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"
set "INSTALLER=%~dp0install-mica-patch.ps1"

if /i "%~1"=="revert" (
  "%PWSH%" -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%INSTALLER%" -Mode revert
  exit /b !ERRORLEVEL!
)

"%PWSH%" -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%INSTALLER%" -Mode install
exit /b !ERRORLEVEL!

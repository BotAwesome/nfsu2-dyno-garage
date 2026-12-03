# Builds the helpers and copies the memory of the running game. Needed once, and again after
# changing game mods. The game is only read.
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
if (-not (Get-Process speed2 -ErrorAction SilentlyContinue)) {
  throw 'Need for Speed Underground 2 is not running. Start it, wait for the main menu, run this again.'
}
& "$here\build.ps1" -Name snapshot, dyno
New-Item -ItemType Directory -Force "$here\data" | Out-Null
& "$here\bin\snapshot.exe" "$here\data\speed2.snapshot"
if ($LASTEXITCODE) { throw 'Snapshot failed.' }

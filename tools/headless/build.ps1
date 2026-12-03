# Builds the 32-bit helper tools with the Visual Studio Build Tools.
param([Parameter(Mandatory)][string[]]$Name)
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$vcvars = Get-ChildItem "${env:ProgramFiles(x86)}\Microsoft Visual Studio\*\*\VC\Auxiliary\Build\vcvarsamd64_x86.bat" |
  Sort-Object FullName -Descending | Select-Object -First 1
if (-not $vcvars) { throw 'No Visual Studio C++ build tools with a 32-bit compiler found.' }
New-Item -ItemType Directory -Force "$here\bin" | Out-Null
foreach ($n in $Name) {
  # The helper that hosts the game memory must stay out of the game's address range.
  $link = if ($n -eq 'dyno') { '/BASE:0x50000000 /FIXED /DYNAMICBASE:NO' } else { '' }
  cmd /c "`"$($vcvars.FullName)`" >nul 2>&1 && cl /nologo /O2 /W3 /D_CRT_SECURE_NO_WARNINGS /Fo`"$here\bin\\`" /Fe`"$here\bin\$n.exe`" `"$here\$n.c`" /link $link"
  if ($LASTEXITCODE) { throw "Build of $n failed." }
}

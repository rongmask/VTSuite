$ErrorActionPreference = 'Stop'
$instanceRoot = Join-Path (Split-Path $PSScriptRoot -Parent) '.runtime'
Remove-Item Env:VTSUITE_PROJECT_ROOT -ErrorAction SilentlyContinue
$env:USERPROFILE = Join-Path $instanceRoot 'user'
$env:HOME = $env:USERPROFILE
$env:DSH_HOME = Join-Path $instanceRoot 'dsh-home'
$env:LOCALAPPDATA = Join-Path $instanceRoot 'local'
$env:APPDATA = Join-Path $instanceRoot 'roaming'
$env:PNPM_HOME = Join-Path $instanceRoot 'pnpm-home'
$env:TEMP = Join-Path $instanceRoot 'temp'
$env:TMP = $env:TEMP
$workspace = Join-Path $instanceRoot 'workspace'
$instanceDesktop = Join-Path $env:USERPROFILE 'Desktop'
foreach ($dir in @($env:USERPROFILE,$instanceDesktop,$env:DSH_HOME,$env:LOCALAPPDATA,$env:APPDATA,$env:PNPM_HOME,$env:TEMP,$workspace)) {
    [IO.Directory]::CreateDirectory($dir) | Out-Null
}
$env:PATH = "$instanceRoot\tools\node_modules\node-win-x64\bin;$instanceRoot\tools\node_modules\.bin;$env:PATH"
$dsh = Join-Path $instanceRoot 'host\node_modules\.bin\dsh.cmd'
$profileName = 'vtsuite-rc1'
Set-Location -LiteralPath $workspace

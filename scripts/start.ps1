param([switch]$NoBrowser)
$ErrorActionPreference='Stop'
$base=Join-Path (Split-Path $PSScriptRoot -Parent) '.runtime'
$port=18372
$url="http://127.0.0.1:$port/"
$node=Join-Path $base 'tools\node_modules\node-win-x64\bin\node.exe'
$entry=Join-Path $base 'host\node_modules\@deepseek-ai\dsh\lib\bin.js'
if(!(Test-Path $node) -or !(Test-Path "$base\build.ok")){throw 'Run Setup.cmd first.'}
if([IO.File]::ReadAllText((Join-Path $base 'build.ok')) -ne $base){throw 'Folder moved. Use a fresh setup without the old .runtime directory.'}
$active=Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
if($active){
  if((Get-Process -Id $active.OwningProcess).Path -ne $node){throw "Port $port is in use."}
  if(!$NoBrowser){Start-Process -FilePath $url}
  exit 0
}
if(!$NoBrowser){
  $setup=Join-Path $base 'dsh-home\vtsuite-local\setup.txt'
  Write-Host "First-run setup code file: $setup"
}
. (Join-Path $PSScriptRoot 'Instance.ps1')
Write-Host "VTSuite development: $url"
$opened=$false
& $node $entry --profile $profileName | ForEach-Object {
  if($_ -match 'dsh web:' -and !$NoBrowser -and !$opened){$opened=$true;Start-Process -FilePath $url}
  Write-Host $_
}
exit $LASTEXITCODE

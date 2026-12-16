# Windows PowerShell 5.1. Use only the versioned dependencies shipped with this project.
param([switch]$Repair)
$ErrorActionPreference='Stop'
if (![Environment]::Is64BitOperatingSystem) { throw 'VTSuite requires Windows x64.' }
$root=Split-Path $PSScriptRoot -Parent
Set-Location -LiteralPath $root
$cache=Join-Path $root '.offline'
$runtime=Join-Path $root '.runtime'
$archive=Join-Path $cache 'vtsuite-win-x64.zip'
$expected=((Get-Content -LiteralPath 'dependencies\win-x64.sha256' -Raw).Trim() -split '\s+')[0]
if ($expected -notmatch '^[0-9a-f]{64}$') { throw 'Invalid offline package checksum.' }
function Test-OfflineArchive([string]$FilePath) {
    if (!(Test-Path -LiteralPath $FilePath -PathType Leaf)) { return $false }
    $hash=[Security.Cryptography.SHA256]::Create()
    $file=[IO.File]::OpenRead($FilePath)
    try { return ([BitConverter]::ToString($hash.ComputeHash($file))).Replace('-','') -eq $expected }
    finally { $file.Dispose(); $hash.Dispose() }
}
[IO.Directory]::CreateDirectory($cache) | Out-Null
$lock=[IO.File]::Open((Join-Path $cache 'setup.lock'),'OpenOrCreate','ReadWrite','None')
try {
    Write-Host '[1/3] Checking local offline dependencies...'
    if (!(Test-OfflineArchive $archive)) {
        $partial=Join-Path $cache 'vtsuite-win-x64.zip.pending'
        $stream=[IO.File]::Create($partial)
        try {
            foreach ($n in 1..6) {
                $part=Join-Path $root ('dependencies\offline\win-x64.part{0:00}' -f $n)
                $inputFile=[IO.File]::OpenRead($part)
                try { $inputFile.CopyTo($stream) } finally { $inputFile.Dispose() }
            }
        } finally { $stream.Dispose() }
        if (!(Test-OfflineArchive $partial)) { throw 'Offline package checksum mismatch. Extract all six parts from the same release.' }
        Move-Item -LiteralPath $partial -Destination $archive -Force
    }
    Write-Host '[2/3] Preparing bundled Python...'
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $prefix='.runtime/bundle/package/runtime/python/'
    $dest=Join-Path $runtime 'bootstrap'
    $zip=[IO.Compression.ZipFile]::OpenRead($archive)
    try {
        foreach ($entry in $zip.Entries) {
            if (!$entry.FullName.StartsWith($prefix) -or !$entry.Name) { continue }
            $target=[IO.Path]::GetFullPath((Join-Path $dest $entry.FullName.Substring($prefix.Length)))
            if (!$target.StartsWith($dest+'\',[StringComparison]::OrdinalIgnoreCase)) {throw 'Invalid archive entry'}
            [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($target)) | Out-Null
            [IO.Compression.ZipFileExtensions]::ExtractToFile($entry,$target,$true)
        }
    } finally { $zip.Dispose() }
    Write-Host '[3/3] Building VTSuite. First setup may take several minutes. Keep this window open.'
    $options=@()
    if ($Repair) { $options+='--repair' }
    & (Join-Path $dest 'python.exe') -I -X utf8 -u (Join-Path $PSScriptRoot 'setup.py') @options
    if ($LASTEXITCODE -ne 0) { throw 'Offline build failed. Check the messages above.' }
} finally { $lock.Dispose() }

# Offline packaging. Everything that enters the archive is explicitly listed.
param([Parameter(Mandatory)][string]$CaddyZip)
$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path "$PSScriptRoot\..\..").Path
$hash = 'AD93112D335EE687100C4C9F11BCED16CA590377976B7FE7883882B9E797E472'
if ((Get-FileHash -LiteralPath $CaddyZip).Hash -ne $hash) { throw 'Expected official Caddy v2.11.9 windows_amd64.zip' }
$work = Join-Path $repo ('_scratch\h5-pack-' + [guid]::NewGuid().ToString('N'))
$out = Join-Path $repo 'deploy\yinjia-h5-preview-2.11.9.zip'
Expand-Archive -LiteralPath $CaddyZip -DestinationPath $work
Rename-Item -LiteralPath "$work\README.md" -NewName 'CADDY-README.md'
$files = @('Install.ps1','test-proxy.mjs','Caddyfile','Caddyfile.public','mes.caddy','README.md')
foreach ($file in $files) { Copy-Item -LiteralPath "$PSScriptRoot\$file" -Destination $work }
& "$work\Install.ps1" VALIDATE
$inputs = foreach ($file in ($files + 'LICENSE' + 'CADDY-README.md' + 'caddy.exe')) { Join-Path $work $file }
Compress-Archive -LiteralPath $inputs -DestinationPath "$work\bundle.zip"
$digest = (Get-FileHash -LiteralPath "$work\bundle.zip").Hash
if (Test-Path -LiteralPath $out) { $out = $out.Replace('.zip', '-' + $digest.Substring(0,8) + '.zip') }
Copy-Item -LiteralPath "$work\bundle.zip" -Destination $out
Write-Output "Package $out SHA256 $digest"

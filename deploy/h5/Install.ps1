# Windows PowerShell 5.1. Only the loopback configuration can be installed.
[CmdletBinding()]
param([ValidateSet('VALIDATE','CHECK','GO','VERIFY','DISABLE','RESUME')][string]$Mode = 'CHECK')
$ErrorActionPreference = 'Stop'
$name = 'YinjiaMesH5'
$root = 'C:\Program Files\YinjiaMesH5'
$exe = Join-Path $root 'caddy.exe'
$config = Join-Path $root 'Caddyfile'
$command = '"{0}" run --config "{1}" --adapter caddyfile' -f $exe, $config
$exeHash = '2622E239C79DF700B0EB92CBD950D1EDEE365E155A7859F358F0E55F002DF591'
$files = @('Caddyfile','mes.caddy','Caddyfile.public','test-proxy.mjs','Install.ps1')

function Get-H5Service {
    Get-CimInstance Win32_Service -Filter "Name='$name'"
}

function Get-MesBaseline {
    $app = Get-FileHash -LiteralPath 'C:\yinjia\app.jar' -Algorithm SHA256
    $page = & curl.exe -q --noproxy '*' -fsS --max-time 8 http://127.0.0.1:8090/
    if ($LASTEXITCODE -ne 0 -or ($page -join '') -notmatch 'assets/(index-[a-zA-Z0-9_-]+\.js)') {
        throw 'Local MES unavailable'
    }
    $entry = $Matches[1]
    $query = 'SET NOCOUNT ON; SELECT (SELECT COUNT(*) FROM dbo.yj_schema_log), (SELECT COUNT(*) FROM dbo.yj_panel)'
    $counts = foreach ($db in 'HSDZ_MES','HSDZ_MES_TEST') {
        $row = & sqlcmd -S localhost -E -l 5 -t 8 -b -h -1 -W -s ',' -d $db -Q $query
        if ($LASTEXITCODE -ne 0 -or ($row -join '').Trim() -notmatch '^\d+,\d+$') { throw "CHECK failed: $db" }
        ($row -join '').Trim()
    }
    $listeners = Get-NetTCPConnection -State Listen | Where-Object LocalPort -in 80,443,8090 |
        ForEach-Object { '{0}/{1}/{2}' -f $_.LocalAddress,$_.LocalPort,$_.OwningProcess } | Sort-Object
    return "jar=$($app.Hash) entry=$entry prod=$($counts[0]) test=$($counts[1]) listeners=$($listeners -join ',')"
}

function Assert-H5Package([string]$Folder) {
    $binary = Join-Path $Folder 'caddy.exe'
    if ((Get-FileHash -LiteralPath $binary).Hash -ne $exeHash) { throw 'Binary digest mismatch' }
    foreach ($file in $files) {
        if ((Get-FileHash -LiteralPath "$Folder\$file").Hash -ne (Get-FileHash -LiteralPath "$PSScriptRoot\$file").Hash) {
            throw "File differs: $file"
        }
    }
    $preview = & $binary adapt --adapter caddyfile --config "$Folder\Caddyfile" | ConvertFrom-Json
    if ($LASTEXITCODE -ne 0) { throw 'Invalid preview configuration' }
    $http = $preview.apps.http.servers
    $site = $http.srv0
    $route = $site.routes.handle.routes.handle
    if (($http.PSObject.Properties.Name -join ',') -ne 'srv0' -or
        ($site.listen -join ',') -ne '127.0.0.1:18443' -or
        ($site.protocols -join ',') -ne 'h1,h2' -or
        ($site.routes.match.host -join ',') -ne 'h5.yinjia.soooner.cn' -or
        ($route.handler -join ',') -ne 'reverse_proxy' -or
        ($route.upstreams.dial -join ',') -ne '127.0.0.1:8090' -or
        !$site.automatic_https.disable_redirects -or !$preview.admin.disabled -or
        $preview.apps.pki.certificate_authorities.local.install_trust -ne $false -or
        ($preview.apps.tls.automation.policies.issuers.module -join ',') -ne 'internal') {
        throw 'Not a loopback-only MES configuration'
    }
}

function Assert-H5Preview {
    $svc = Get-H5Service
    if (!$svc -or $svc.PathName -cne $command -or $svc.StartName -ne 'NT AUTHORITY\LocalService') {
        throw 'Unexpected service owner or command'
    }
    Assert-H5Package $root
    if (!$svc.ProcessId -or $svc.State -ne 'Running') { throw 'Service not running' }
    $tcp = @(Get-NetTCPConnection -State Listen | Where-Object OwningProcess -eq $svc.ProcessId)
    $udp = @(Get-NetUDPEndpoint | Where-Object OwningProcess -eq $svc.ProcessId)
    if ($tcp.Count -ne 1 -or $tcp[0].LocalAddress -ne '127.0.0.1' -or $tcp[0].LocalPort -ne 18443 -or $udp.Count) {
        throw 'Unexpected listener'
    }
    & node.exe "$root\test-proxy.mjs" $root
    if ($LASTEXITCODE -ne 0) { throw 'HTTPS verification failed' }
}

function Disable-H5Preview {
    if ((Get-H5Service).PathName -cne $command) { throw 'Refusing to change another service' }
    Set-Service -Name $name -StartupType Disabled
    Stop-Service -Name $name -ErrorAction Stop
    if ((Get-Service -Name $name).Status -ne 'Stopped') { throw 'Stop failed' }
}

if ($Mode -eq 'VALIDATE') {
    Assert-H5Package $PSScriptRoot
    Write-Output 'RESULT: PACKAGE-OK'
    return
}
if ($env:COMPUTERNAME -ne 'ECS-38508784') { throw 'Wrong host' }
if ($Mode -eq 'DISABLE') {
    Disable-H5Preview
    Write-Output 'RESULT: DISABLED'
    return
}
Get-Command node.exe,sqlcmd.exe,curl.exe -ErrorAction Stop | Out-Null
Assert-H5Package $PSScriptRoot
$before = Get-MesBaseline
Write-Output "CHECK $before"
$existing = Get-H5Service
if ($existing -and $Mode -ne 'RESUME') {
    Assert-H5Preview
    if ((Get-H5Service).StartMode -ne 'Auto') { throw 'Unexpected start mode' }
    Write-Output 'RESULT: VERIFIED'
    return
}
if ($Mode -eq 'VERIFY') { throw 'Service absent' }
if ($Mode -eq 'RESUME') {
    if ($existing -and ($existing.PathName -cne $command -or $existing.State -ne 'Stopped' -or
        $existing.StartMode -notin 'Disabled','Manual')) { throw 'Cannot resume this service' }
    Assert-H5Package $root
} elseif (Test-Path -LiteralPath $root) { throw 'Install directory already exists' }
if (Get-NetTCPConnection -State Listen | Where-Object LocalPort -eq 18443) { throw 'Loopback port busy' }
if ($Mode -eq 'CHECK') { Write-Output 'RESULT: CHECK-OK'; return }
if ($Mode -eq 'GO') {
    # Publish the complete verified directory in one rename. Never replace a site.
    $stage = New-Item -ItemType Directory -Path ($root + '.new-' + [guid]::NewGuid().ToString('N'))
    foreach ($file in ($files + 'caddy.exe')) {
        Copy-Item -LiteralPath "$PSScriptRoot\$file" -Destination $stage.FullName
    }
    Assert-H5Package $stage.FullName
    New-Item -ItemType Directory -Path "$($stage.FullName)\state" | Out-Null
    Rename-Item -LiteralPath $stage.FullName -NewName $name
}
$state = Get-Item -LiteralPath "$root\state"
if ($state.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Unexpected state path' }
if (!$existing) { New-Service -Name $name -BinaryPathName $command -StartupType Disabled | Out-Null }
try {
    & sc.exe config $name obj= 'NT AUTHORITY\LocalService' | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Cannot set service identity' }
    & sc.exe sidtype $name unrestricted | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Cannot configure service SID' }
    & icacls.exe $root /grant:r "NT SERVICE\$($name):(OI)(CI)RX" | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Cannot grant service read access' }
    & icacls.exe $state.FullName /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' "NT SERVICE\$($name):(OI)(CI)M" | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Cannot restrict key directory' }
    $svc = Get-H5Service
    if ($svc.PathName -cne $command -or $svc.StartName -ne 'NT AUTHORITY\LocalService') { throw 'Wrong service identity' }
    Set-Service -Name $name -StartupType Manual
    Start-Service -Name $name
    for ($i = 0; $i -lt 20; $i++) {
        if (Test-Path -LiteralPath "$state\preview\certificates\local\h5.yinjia.soooner.cn\h5.yinjia.soooner.cn.crt") { break }
        Start-Sleep -Milliseconds 500
    }
    Assert-H5Preview
    $after = Get-MesBaseline
    Write-Output "AFTER $after"
    if ($after -cne $before) { throw 'MES baseline changed' }
    Set-Service -Name $name -StartupType Automatic
    if ((Get-H5Service).StartMode -ne 'Auto') { throw 'Startup check failed' }
    Write-Output 'RESULT: ALL-OK'
} catch {
    Disable-H5Preview
    throw
}

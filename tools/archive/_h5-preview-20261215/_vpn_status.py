"""Read-only VPN usage check. Keep only aggregate results locally, never client identities."""
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "_winrm-20261214"))
from _check import ROOT, server

STATE = r"""
$tcp = @(Get-NetTCPConnection)
$https = @($tcp | Where-Object { $_.LocalPort -eq 443 })
$svc = @(Get-CimInstance Win32_Service -Filter "Name='SstpSvc' OR Name='RemoteAccess' OR Name='YinjiaMesH5'" |
    Select-Object Name,State,StartMode,ProcessId)
$http = netsh.exe http show servicestate view=requestq verbose=yes
if ($LASTEXITCODE) { throw 'HTTP status' }
$urls = @([regex]::Matches(($http -join ' '),'(?i)https://[^\s/]+:443/[^\s]*') |
    ForEach-Object { $_.Value } | Sort-Object -Unique)
$features = @(Get-WindowsFeature -Name DirectAccess-VPN,RemoteAccess,Routing,NPAS |
    Select-Object Name,Installed)
$rras = ($svc | Where-Object Name -eq 'RemoteAccess').State
$live = 'unavailable'
if ($rras -eq 'Running' -and (Get-Command Get-RemoteAccessConnectionStatistics -ErrorAction SilentlyContinue)) {
    try {
        $sessions = @(Get-RemoteAccessConnectionStatistics -ErrorAction Stop)
        $live = @{ total=$sessions.Count; vpn=@($sessions | Where-Object ConnectionType -eq 'VPN').Count;
            sstp=@($sessions | Where-Object TunnelType -eq 'Sstp').Count }
    } catch { $live = @{error=$_.FullyQualifiedErrorId.Split(',')[0]} }
}
[ordered]@{
    services=$svc; features=$features; rrasSessions=$live
    boot=(Get-CimInstance Win32_OperatingSystem).LastBootUpTime.ToString('s')
    listen443=@($https | Where-Object State -eq 'Listen' | Select-Object -ExpandProperty OwningProcess)
    established443=@($https | Where-Object State -eq 'Established').Count
    sstpUrls=@($urls | Where-Object { $_ -match '/sra_\{' }).Count
    other443Urls=@($urls | Where-Object { $_ -notmatch '/sra_\{' }).Count
    preview=@($tcp | Where-Object { $_.LocalPort -eq 18443 -and $_.State -eq 'Listen' -and $_.LocalAddress -eq '127.0.0.1' }).Count
} | ConvertTo-Json -Depth 4 -Compress
"""

COUNTERS = r"""
$result = [ordered]@{}
foreach ($cmd in 'Get-RemoteAccess','Get-RemoteAccessConnectionStatisticsSummary','Get-RemoteAccessAccounting') {
    try {
        $value = & $cmd -ErrorAction Stop
        $result[$cmd] = $value | Select-Object VpnStatus,TotalVpnConnections,InboxAccountingStatus,RadiusAccountingStatus
    } catch { $result[$cmd] = @{error=$_.FullyQualifiedErrorId.Split(',')[0]} }
}
$classes = @(Get-CimClass -ClassName 'Win32_PerfFormattedData_*RASTotal' -ErrorAction SilentlyContinue)
$result['rasCounters'] = @($classes | ForEach-Object {
    Get-CimInstance -ClassName $_.CimClassName | Select-Object TotalConnections,Connections
})
$result['logCounts'] = @(Get-WinEvent -ListLog '*RemoteAccess*','*RasServer*','*RasSstp*' -ErrorAction SilentlyContinue |
    Where-Object IsEnabled | Select-Object LogName,RecordCount)
$result['accountingFiles90d'] = @(Get-ChildItem "$env:SystemRoot\System32\LogFiles" -File -Filter 'IN*.log' |
    Where-Object LastWriteTime -gt (Get-Date).AddDays(-90)).Count
$result['active443'] = @(Get-NetTCPConnection -State Established | Where-Object LocalPort -eq 443).Count
$result | ConvertTo-Json -Depth 5 -Compress
"""

HISTORY = r"""
$since = (Get-Date).AddDays(-90)
function Get-Aggregate([string]$log, [string]$source) {
    $filter = @{LogName=$log; ProviderName=$source; StartTime=$since}
    try {
        $events = @(Get-WinEvent -FilterHashtable $filter -ErrorAction Stop)
        $totals = [ordered]@{}
        foreach ($group in ($events | Group-Object Id)) { $totals[$group.Name]=$group.Count }
        return @{ total=$events.Count; ids=$totals; last=$events[0].TimeCreated.ToString('s') }
    } catch {
        if ($_.FullyQualifiedErrorId -like 'NoMatchingEventsFound*') { return @{total=0} }
        return @{status=$_.FullyQualifiedErrorId.Split(',')[0]}
    }
}
$logs = [ordered]@{}
foreach ($log in 'System','Application') {
    $logs[$log] = (Get-WinEvent -LogName $log -Oldest -MaxEvents 1).TimeCreated.ToString('s')
}
$providers = @(Get-WinEvent -ListProvider '*RemoteAccess*','*RasSstp*','*RasServer*' -ErrorAction SilentlyContinue |
    Select-Object -ExpandProperty Name)
$data = [ordered]@{}
foreach ($source in $providers) {
    if ($source -in 'RemoteAccess','Microsoft-Windows-RemoteAccess','Microsoft-Windows-RasSstp','Microsoft-Windows-RasServer') {
        $data[$source] = Get-Aggregate 'System' $source
    }
}
[ordered]@{since=$since.ToString('s'); earliest=$logs; providers=$providers; counts=$data} |
    ConvertTo-Json -Depth 5 -Compress
"""


def read(s, body):
    rc, out, _ = s.ps("$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue';\n" + body)
    return json.loads(out) if rc == 0 and out else {"status": "unavailable"}


if __name__ == "__main__":
    session = server()
    report = {"serverTime": read(session, "Get-Date -Format o | ConvertTo-Json -Compress"),
              "state": read(session, STATE), "history": read(session, HISTORY),
              "counters": read(session, COUNTERS)}
    folder = ROOT / "_scratch" / "h5-gateway"
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "vpn-status.json").write_text(json.dumps(report, indent=2), encoding="utf-8")

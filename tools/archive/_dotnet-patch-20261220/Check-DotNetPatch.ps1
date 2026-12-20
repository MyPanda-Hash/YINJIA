# Run locally in an elevated 64-bit Windows PowerShell session. Read-only.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$os = Get-CimInstance Win32_OperatingSystem
$win = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion'
$net = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\NET Framework Setup\NDP\v4\Full'
$kb = $null
if ($os.Caption -like '*Server 2022*' -and $os.BuildNumber -eq 20348) {
    if ($net.Release -eq 533325) { $kb = 'KB5137284' }
    elseif ($net.Release -eq 528449) { $kb = 'KB5137287' }
}

$fixes = @(Get-HotFix | Sort-Object InstalledOn -Descending)
$match = $fixes | Where-Object HotFixID -eq $kb | Select-Object -First 1
$status = 'Check framework version'
if ($kb) {
    # Missing QFE records alone do not rule out a later cumulative update.
    $status = 'KB not listed. Check cumulative packages and Windows Update'
    if ($match) {
        $status = 'KB listed. Verify restart after installation'
        if ($match.InstalledOn -and $os.LastBootUpTime.Date -gt $match.InstalledOn.Date) {
            $status = 'KB listed and a later restart recorded'
        }
    }
}

[ordered]@{
    checked = Get-Date -Format o
    os = $os.Caption
    build = "$($os.Version).$($win.UBR)"
    boot = $os.LastBootUpTime.ToString('s')
    framework = $net.Version
    release = $net.Release
    expectedKB = $kb
    status = $status
    installedDate = $(if ($match.InstalledOn) { $match.InstalledOn.ToString('yyyy-MM-dd') })
    restartPendingCBS = Test-Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Component Based Servicing\RebootPending'
    restartPendingWU = Test-Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\WindowsUpdate\Auto Update\RebootRequired'
    recentKBs = @($fixes | Select-Object -First 8 -ExpandProperty HotFixID)
    systemWeb = @(foreach ($arch in 'Framework','Framework64') {
        foreach ($v in 'v4.0.30319','v2.0.50727') {
            $path = "$env:windir\Microsoft.NET\$arch\$v\System.Web.dll"
            if (Test-Path -LiteralPath $path) {
                "$arch $v " + (Get-Item -LiteralPath $path).VersionInfo.FileVersion
            }
        }
    })
    iis = @(try {
        @(Get-WindowsFeature -Name Web-Server,Web-Asp-Net,Web-Asp-Net45,NET-Framework-Core,NET-Framework-45-ASPNET |
            Select-Object Name,Installed)
    } catch { 'Feature list unavailable' })
    webService = @(Get-Service -Name W3SVC -ErrorAction SilentlyContinue | ForEach-Object {$_.Status.ToString()})
    packages = @(try {
        @(Get-WindowsPackage -Online | Where-Object { $_.PackageName -match 'DotNetRollup|KB513728[47]|KB5139776' } |
            Sort-Object InstallTime -Descending | Select-Object -First 5 PackageName,
                @{n='state';e={$_.PackageState.ToString()}},@{n='installed';e={$_.InstallTime.ToString('s')}})
    } catch { 'Package list unavailable. Run as administrator' })
} | ConvertTo-Json -Depth 5

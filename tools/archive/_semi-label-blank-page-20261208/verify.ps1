# Verify semi-finished label printing: page count must equal label count.
# ASCII-only keys; Chinese property names are built via -join of char codes.
param([int]$Count = 3, [string]$OutDir = '')

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$scriptPath = 'D:\YINJIA-main\deploy\print-agent\print-agent.ps1'
if (-not $OutDir) { $OutDir = Join-Path $env:TEMP 'semi-label-verify' }
if (-not (Test-Path $OutDir)) { New-Item -ItemType Directory -Path $OutDir -Force | Out-Null }

$bytes = [System.IO.File]::ReadAllBytes($scriptPath)
$text  = [System.Text.Encoding]::UTF8.GetString($bytes)
if ($text[0] -eq [char]0xFEFF) { $text = $text.Substring(1) }

$need = @('Send-SemiLabelsToPrinter', 'Get-PdfPrinterName', 'Get-InstalledPrinterNames',
          'Resolve-PrinterName', 'Get-RealPrinterName', 'Test-VirtualPrinter')
$sb = New-Object System.Text.StringBuilder
foreach ($fn in $need) {
    $m = [regex]::Match($text, "(?ms)^function\s+$([regex]::Escape($fn))\b.*?^\}")
    if ($m.Success) { [void]$sb.AppendLine($m.Value) }
    else { Write-Host "  [WARN] missing function $fn" -ForegroundColor Yellow }
}
[void]$sb.AppendLine('function Say { param([string]$T,[string]$C) Write-Host $T }')
$mv = [regex]::Match($text, '(?ms)^\$VirtualPrinterNames\s*=\s*@\(.*?^\)')
if ($mv.Success) { [void]$sb.AppendLine($mv.Value) }
Invoke-Expression $sb.ToString()

$ok = $null -ne (Get-Command Send-SemiLabelsToPrinter -ErrorAction SilentlyContinue)
Write-Host "Send-SemiLabelsToPrinter loaded: $ok"
if (-not $ok) { throw 'function not loaded' }

# Chinese key names, built explicitly so this file stays ASCII.
$K = @{
    Mix    = ([string][char]0x6DF7) + ([string][char]0x6599) + ([string][char]0x7F16) + ([string][char]0x53F7)
    Wo     = ([string][char]0x5DE5) + ([string][char]0x5355) + ([string][char]0x53F7)
    WoLine = ([string][char]0x5DE5) + ([string][char]0x5355) + ([string][char]0x884C) + ([string][char]0x53F7)
    Code   = ([string][char]0x7269) + ([string][char]0x6599) + ([string][char]0x7F16) + ([string][char]0x7801)
    Spec   = ([string][char]0x7269) + ([string][char]0x6599) + ([string][char]0x89C4) + ([string][char]0x683C)
    Weight = ([string][char]0x91CD) + ([string][char]0x91CF)
    Unit   = ([string][char]0x8BA1) + ([string][char]0x91CF) + ([string][char]0x5355) + ([string][char]0x4F4D)
    Batch  = ([string][char]0x6279) + ([string][char]0x6B21)
    Date   = ([string][char]0x751F) + ([string][char]0x4EA7) + ([string][char]0x65E5) + ([string][char]0x671F)
    QrText = ([string][char]0x4E8C) + ([string][char]0x7EF4) + ([string][char]0x7801) + ([string][char]0x5185) + ([string][char]0x5BB9)
    QrImg  = ([string][char]0x4E8C) + ([string][char]0x7EF4) + ([string][char]0x7801) + ([string][char]0x56FE)
}

$list = @()
for ($i = 1; $i -le $Count; $i++) {
    $o = @{}
    $o[$K.Mix]    = 'HL-2026-12-{0:D4}' -f $i
    $o[$K.Wo]     = 'GD-20261208-01'
    $o[$K.WoLine] = $i
    $o[$K.Code]   = 'CB-{0:D3}' -f $i
    $o[$K.Spec]   = 'D50x120'
    $o[$K.Weight] = 1.5 * $i
    $o[$K.Unit]   = 'kg'
    $o[$K.Batch]  = 'PL2026120{0}' -f $i
    $o[$K.Date]   = '2026-12-08'
    $o[$K.QrText] = 'CB-{0:D3}|PL2026120{0}|{1}' -f $i, (1.5 * $i)
    $o[$K.QrImg]  = ''
    $list += [pscustomobject]$o
}
Write-Host "labels = $($list.Count)"

$pdf = Join-Path $OutDir ("semi_{0}pcs_{1}.pdf" -f $Count, (Get-Date -Format 'HHmmss'))
Send-SemiLabelsToPrinter -Labels $list -PdfPath $pdf
if (-not (Test-Path $pdf)) { throw "pdf not created: $pdf" }

$raw = [System.IO.File]::ReadAllBytes($pdf)
$latin = [System.Text.Encoding]::GetEncoding('iso-8859-1').GetString($raw)
$pages  = ([regex]::Matches($latin, '/Type\s*/Page[^s]')).Count
$countO = [regex]::Match($latin, '/Count\s+(\d+)')
$media  = [regex]::Match($latin, '/MediaBox\s*\[([^\]]+)\]')
$kids   = [regex]::Matches($latin, '/Type\s*/Pages').Count

Write-Host ''
Write-Host ("pdf        : $pdf")
Write-Host ("/Type /Page: $pages")
Write-Host ("/Type/Pages: $kids")
Write-Host ("/Count     : " + $(if ($countO.Success) { $countO.Groups[1].Value } else { '(none)' }))
Write-Host ("MediaBox   : " + $(if ($media.Success) { $media.Groups[1].Value } else { '(none)' }))
Write-Host ''
if ($pages -eq $Count) {
    Write-Host ("[PASS] pages {0} == labels {1} (no blank page)" -f $pages, $Count) -ForegroundColor Green
} else {
    Write-Host ("[FAIL] pages {0} != labels {1} (blank page remains)" -f $pages, $Count) -ForegroundColor Red
}

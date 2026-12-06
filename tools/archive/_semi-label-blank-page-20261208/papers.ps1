# List paper sizes offered by a printer (default: Microsoft Print to PDF).
param([string]$PrinterName = 'Microsoft Print to PDF')
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$doc = New-Object System.Drawing.Printing.PrintDocument
$doc.PrinterSettings.PrinterName = $PrinterName
Write-Host ("printer      : " + $PrinterName)
Write-Host ("IsValid      : " + $doc.PrinterSettings.IsValid)
$ps0 = $doc.DefaultPageSettings.PaperSize
Write-Host ("default paper: " + $ps0.PaperName + " " + $ps0.Width + "x" + $ps0.Height)
try { Write-Host ("HardMargin   : " + $doc.DefaultPageSettings.HardMarginX + " , " + $doc.DefaultPageSettings.HardMarginY) } catch { Write-Host 'HardMargin   : (n/a)' }
$target = 100.0 * 100.0 / 25.4
$targetH = 120.0 * 100.0 / 25.4
Write-Host ("want(1/100in): " + [math]::Round($target) + " x " + [math]::Round($targetH))
Write-Host '--- matching sizes (within 3mm) ---'
$hit = 0
foreach ($p in $doc.PrinterSettings.PaperSizes) {
    $dW = [math]::Abs($p.Width - $target)
    $dH = [math]::Abs($p.Height - $targetH)
    if ($dW -le 11.8 -and $dH -le 11.8) {
        Write-Host ("  HIT  " + $p.PaperName + "  " + $p.Width + "x" + $p.Height)
        $hit++
    }
}
Write-Host ("hits = " + $hit)
Write-Host '--- all sizes ---'
foreach ($p in $doc.PrinterSettings.PaperSizes) {
    Write-Host ("  " + $p.PaperName + "  " + $p.Width + "x" + $p.Height + "  kind=" + $p.Kind)
}

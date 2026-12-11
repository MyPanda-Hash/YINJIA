# 把 PDF 逐页渲染成 PNG,只为人工看一眼版面(本机没有 pdftoppm/gs,走 WinRT Windows.Data.Pdf)
param(
    [Parameter(Mandatory = $true)][string]$Pdf,
    [string]$OutDir = '',
    [int]$Width = 1123
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime

$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and
    $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]
$asTaskAction = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and
    $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction'
})[0]

function Await($WinRtTask, $ResultType) {
    $m = $asTaskGeneric.MakeGenericMethod($ResultType)
    $t = $m.Invoke($null, @($WinRtTask))
    $t.Wait(-1) | Out-Null
    return $t.Result
}
function AwaitAction($WinRtAction) {
    $t = $asTaskAction.Invoke($null, @($WinRtAction))
    $t.Wait(-1) | Out-Null
}

$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
$null = [Windows.Data.Pdf.PdfDocument, Windows.Data.Pdf, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.InMemoryRandomAccessStream, Windows.Storage.Streams, ContentType = WindowsRuntime]
$null = [Windows.Data.Pdf.PdfPageRenderOptions, Windows.Data.Pdf, ContentType = WindowsRuntime]

if (-not $OutDir) { $OutDir = Split-Path -Parent $Pdf }
$base = [System.IO.Path]::GetFileNameWithoutExtension($Pdf)

$sf = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($Pdf)) ([Windows.Storage.StorageFile])
$pdfDoc = Await ([Windows.Data.Pdf.PdfDocument]::LoadFromFileAsync($sf)) ([Windows.Data.Pdf.PdfDocument])
"pages=$($pdfDoc.PageCount)"
for ($i = 0; $i -lt $pdfDoc.PageCount; $i++) {
    $page = $pdfDoc.GetPage([uint32]$i)
    $ras = [Windows.Storage.Streams.InMemoryRandomAccessStream]::new()
    $opts = [Windows.Data.Pdf.PdfPageRenderOptions]::new()
    $opts.DestinationWidth = [uint32]$Width
    AwaitAction ($page.RenderToStreamAsync($ras, $opts))
    $ras.Seek(0)
    $png = Join-Path $OutDir ("${base}_p" + ($i + 1) + '.png')
    $net = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($ras)
    $fs = [System.IO.File]::Open($png, [System.IO.FileMode]::Create)
    $net.CopyTo($fs)
    $fs.Dispose(); $net.Dispose(); $ras.Dispose()
    "wrote $png"
}

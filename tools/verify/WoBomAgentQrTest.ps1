# 在仓库根目录运行。只取两份代理的 PrintPage 绘制回调，在内存中模拟 A4 出纸，不打开打印机。
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
$qr = & node -e "require('./frontend/node_modules/qrcode').toDataURL('0@00001',{width:260,margin:4}).then(x => console.log(x))"
foreach ($file in @('deploy/print-agent/print-agent.ps1', 'tools/printing/print-agent.ps1')) {
    $scriptText = [System.IO.File]::ReadAllText((Resolve-Path $file))
    $helpers = [Regex]::Match($scriptText, '(?ms)^function Get-CellLines \{.*?^\}').Value
    . ([scriptblock]::Create($helpers))
    $table = $scriptText.Substring($scriptText.IndexOf('function Send-TableSheetToPrinter {'))
    $draw = [Regex]::Match($table, '(?ms)\$doc\.add_PrintPage\(\{(.*?)^    \}\)').Groups[1].Value
    if (!$draw) { throw 'Missing PrintPage callback' }
    $render = [scriptblock]::Create($draw)
    $columns = @('行序','二维码','子件编码','子件名称','子件规格','计量单位','标准用量','损耗量','备注')
    $widths = @(5,10,13,19,18,7,9,8,12)
    $script:tblSheet = [pscustomobject]@{
        标题 = '组装物料表'
        列 = @(for ($i=0; $i -lt $columns.Count; $i++) {[pscustomobject]@{ 标题=$columns[$i]; 键=$columns[$i]; 宽=$widths[$i] }})
    }
    $script:tblRows = @(1..34 | ForEach-Object { [pscustomobject]@{ 行序=$_; 子件编码='00001'; 二维码图=$qr } })
    $script:tblPage=0
    $script:tblRowIdx=0
    function Say {param($Text) Write-Host $Text}
    do {
        $before=$script:tblRowIdx
        $imgPage=New-Object System.Drawing.Bitmap(827,1169)
        $imgPage.SetResolution(100,100)
        $gr=[System.Drawing.Graphics]::FromImage($imgPage)
        try {
            $gr.Clear([System.Drawing.Color]::White)
            $arg=[pscustomobject]@{Graphics=$gr;PageBounds=[System.Drawing.Rectangle]::new(0,0,827,1169);HasMorePages=$false}
            & $render $null $arg
            if ($script:tblRowIdx -le $before) {throw 'No progress'}
            $y0=if ($before -eq 0) {116} else {68}
            for ($idx=$before;$idx -lt $script:tblRowIdx;$idx++) {
                $dark=0
                for ($x=85;$x -lt 144;$x+=3) {
                    for ($y=$y0+5;$y -lt $y0+66;$y+=3) {
                        if ($imgPage.GetPixel($x,$y).R -lt 60) {$dark++}
                    }
                }
                if ($dark -lt 30) {throw "Blank QR on row $idx"}
                $y0+=71
            }
        } finally {
            $gr.Dispose()
            $imgPage.Dispose()
        }
    } while ($arg.HasMorePages)
    if ($script:tblRowIdx -ne 34 -or $script:tblPage -ne 3) {throw "Bad pagination $script:tblPage $script:tblRowIdx"}
    Write-Output "[PASS] $file $script:tblPage pages $script:tblRowIdx rows"
}

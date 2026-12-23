# 在仓库根目录运行。只执行两份代理的纸张设置和 PrintPage 回调，全程使用内存位图。
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
$qr = & node -e "require('./frontend/node_modules/qrcode').toDataURL('0@00001',{width:260,margin:4}).then(x => console.log(x))"
function Say {param($Text) Write-Host $Text}
function Assert-Ink($image,$x,$y,$w,$h,$min,$label) {
    $dark=0
    for ($ix=$x; $ix -lt $x+$w; $ix+=2) {
        for ($iy=$y; $iy -lt $y+$h; $iy+=2) {
            if ($image.GetPixel($ix,$iy).R -lt 100) { $dark++ }
        }
    }
    if ($dark -lt $min) { throw "$label missing ink at ($x, $y), found $dark" }
}

function Test-TableLayout([bool]$assembly) {
    if ($assembly) {
        $keys = @('行序','二维码','子件编码','子件名称','子件规格','计量单位','标准用量','损耗量','备注')
        $widths = @(5,10,13,19,18,7,9,8,12)
        $pageRows = @(8,9,9,8)
        $secondHeaderX=591
        $qrX=113
    } else {
        $keys = @('行序','二维码','物料编号','物料名称','规格型号','单位','添加比例','标准用量','应配量')
        $widths = @(5,10,13,19,16,6,9,11,11)
        $pageRows = @(13,14,7)
        $secondHeaderX=420
        $qrX=85
    }
    # 两张表用相同的显示标题，编码列也用译名，方向只能靠键判断。
    $Sheet = [pscustomobject]@{
        版式='A4_TABLE'
        标题='Material list'
        抬头=@(@{标签='工单号';值='GD-01'},@{标签='产品编码';值='PP-01'})
        续页=@{左='GD-01 #1';右='PP-01 BOM-02'}
        列=@(for ($i=0; $i -lt $keys.Count; $i++) {
            $title=if ($i -eq 2) {'Code'} else {$keys[$i]}
            [pscustomobject]@{ 标题=$title; 键=$keys[$i]; 宽=$widths[$i] }
        })
    }
    $Rows = @(1..34 | ForEach-Object { [pscustomobject]@{ 行序=$_; 子件编码='00001'; 物料编号='00001'; 二维码图=$qr } })
    $doc=@{
        PrinterSettings=@{PaperSizes=@(@{Kind='A4';Width=827;Height=1169})}
        DefaultPageSettings=@{Landscape=(!$assembly)}
    }
    & $setup
    $settings=$doc.DefaultPageSettings
    if ($settings.Landscape -ne $assembly -or $settings.PaperSize.Kind -ne 'A4') {throw "Bad paper settings for $($keys[2])"}
    $w=$settings.PaperSize.Width
    $h=$settings.PaperSize.Height
    if ($settings.Landscape) { $w,$h=$h,$w }
    do {
        $before=$script:tblRowIdx
        $page=$script:tblPage
        $imgPage=New-Object System.Drawing.Bitmap($w,$h)
        $imgPage.SetResolution(100,100)
        $gr=[System.Drawing.Graphics]::FromImage($imgPage)
        try {
            $gr.Clear([System.Drawing.Color]::White)
            $arg=[pscustomobject]@{Graphics=$gr;PageBounds=[System.Drawing.Rectangle]::new(0,0,$w,$h);HasMorePages=$false}
            & $render $null $arg
            if ($script:tblPage -ne ($page+1) -or ($script:tblRowIdx-$before) -ne $pageRows[$page]) {
                throw "Bad pagination on $($keys[2]) page $page, rows $before to $script:tblRowIdx"
            }
            $y0=68
            if ($page -eq 0) {
                $y0=144
                Assert-Ink $imgPage ($w/2-35) 28 70 34 20 'Centered title'
                Assert-Ink $imgPage $secondHeaderX 72 100 18 10 'Second header'
            }
            Assert-Ink $imgPage 40 ($y0-44) 90 16 10 'Left ID'
            Assert-Ink $imgPage ($w-140) ($y0-44) 100 16 10 'Right ID'
            Assert-Ink $imgPage ($w-40) ($y0-25) 1 90 40 'Right border'
            for ($idx=$before;$idx -lt $script:tblRowIdx;$idx++) {
                Assert-Ink $imgPage $qrX ($y0+5) 57 60 70 "QR on row $idx"
                $y0+=71
            }
        } finally {
            $gr.Dispose()
            $imgPage.Dispose()
        }
    } while ($arg.HasMorePages)
    if ($script:tblRowIdx -ne 34 -or $script:tblPage -ne $pageRows.Count) {throw "Bad pagination $script:tblPage $script:tblRowIdx"}
    Write-Output "[PASS] $file $($keys[2]) $w x $h $script:tblPage pages $script:tblRowIdx rows"
}

foreach ($file in @('deploy/print-agent/print-agent.ps1', 'tools/printing/print-agent.ps1')) {
    $scriptText = [System.IO.File]::ReadAllText((Resolve-Path $file))
    $helpers = [Regex]::Match($scriptText, '(?ms)^function Get-CellLines \{.*?^\}').Value
    . ([scriptblock]::Create($helpers))
    $table = [Regex]::Match($scriptText, '(?ms)^function Send-TableSheetToPrinter \{.*?^\}').Value
    $init = [Regex]::Match($table, '(?ms)^    \$doc\.PrintController = [^\n]+\n(.*?)^    \$doc\.add_PrintPage').Groups[1].Value
    $draw = [Regex]::Match($table, '(?ms)\$doc\.add_PrintPage\(\{(.*?)^    \}\)').Groups[1].Value
    if (!$init -or !$draw) { throw 'Missing page settings or PrintPage callback' }
    $setup = [scriptblock]::Create($init)
    $render = [scriptblock]::Create($draw)
    Test-TableLayout $true
    Test-TableLayout $false
}

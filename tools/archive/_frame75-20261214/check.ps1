param([string]$Agent='deploy/print-agent/print-agent.ps1')
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
$source=Get-Content -Encoding utf8 -Raw $Agent
$tree=[System.Management.Automation.Language.Parser]::ParseInput($source,[ref]$null,[ref]$null)
foreach($name in 'Select-SemiPaper','Assert-SemiPaper'){
    $func=$tree.Find({param($node) $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq $name},$true)
    . ([scriptblock]::Create($func.Extent.Text))
}
$script:semiPageW=75/0.254
$script:semiPageH=100/0.254
$right=New-Object Drawing.Printing.PaperSize('75x100',295,394)
$wrong=New-Object Drawing.Printing.PaperSize('4x6',400,600)
$near=New-Object Drawing.Printing.PaperSize('near',297,395)
if ((Select-SemiPaper @($wrong,$near,$right) $semiPageW $semiPageH).PaperName -ne '75x100'){ throw 'selection' }
if (Select-SemiPaper @($wrong) $semiPageW $semiPageH){ throw 'mismatch' }
foreach($s in @(@{PaperSize=$wrong; Landscape=$false},@{PaperSize=$right; Landscape=$true})){
    $failed=$false
    try {Assert-SemiPaper $s $semiPageW $semiPageH} catch {$failed=$true}
    if(!$failed){throw 'size check failed'}
}
$fn=$tree.Find({param($node) $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq 'Send-SemiLabelsToPrinter'},$true)
if($fn.Extent.Text -notmatch '\$LabelW = 75,' -or $fn.Extent.Text -notmatch '\$LabelH = 100,'){throw 'defaults'}
$handler=$fn.Find({param($node) $node -is [System.Management.Automation.Language.ScriptBlockExpressionAst] -and $node.Extent.Text.Contains('$e.HasMorePages')},$true)
$draw=$handler.ScriptBlock.GetScriptBlock()
function Say($text) { throw $text }
$script:semiOX=0
$script:semiOY=0
$script:semiPage=0
$script:finishCards=$false
$b64=(& node -e "require('./frontend/node_modules/qrcode').toDataURL('A-32-32|20261214-01',{margin:0,width:220},(e,v)=>console.log(v))")
$card=@{混料编号='PL2612140012';工单号='GD-2026-12-0017';工单行号=1;物料编码='A-32-32';物料规格='40.5 × 16 × 80';批次='20261214-01';生产日期='2026-12-14';二维码图=$b64}
$long=$card.Clone()
$long.物料规格='超长规格测试 40.5 × 16 × 80 mm / 复合阻垢抑菌炭棒滤芯'*3
$script:semiLabels=@($card,$long,$card)
foreach($i in 1..3){
    $img=New-Object Drawing.Bitmap(295,394)
    $img.SetResolution(100,100)
    $g=[Drawing.Graphics]::FromImage($img)
    $g.Clear([Drawing.Color]::White)
    $e=@{Graphics=$g;PageSettings=@{PaperSize=$right;Landscape=$false};HasMorePages=$false}
    & $draw $null $e
    if($e.HasMorePages -ne ($i -lt 3)){throw "page $i"}
    $img.Save("$PSScriptRoot/agent-$i.png",[Drawing.Imaging.ImageFormat]::Png)
    $g.Dispose();$img.Dispose()
}
'PASS paper sizes, graphics, 3 pages'

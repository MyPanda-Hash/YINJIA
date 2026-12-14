# 校验两份打印代理的纸型和实际 PrintPage 回调。仅在内存位图绘制，绝不启动代理或调用打印机。
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$root = (Resolve-Path "$PSScriptRoot/../../..").Path
function Say([string]$message) { Write-Host $message }
foreach ($file in 'tools/printing/print-agent.ps1','deploy/print-agent/print-agent.ps1') {
    $errors=$null
    $tree = [System.Management.Automation.Language.Parser]::ParseFile((Join-Path $root $file),[ref]$null,[ref]$errors)
    if ($errors.Count) { throw $errors[0] }
    function Get-FunctionAst($name) {
        $tree.Find({param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $name},$true)
    }
    . ([ScriptBlock]::Create((Get-FunctionAst 'Assert-SemiPaper').Extent.Text))
    $render = (Get-FunctionAst 'Send-SemiLabelsToPrinter').Find({
        param($n) $n -is [Management.Automation.Language.InvokeMemberExpressionAst] -and $n.Member.Value -eq 'add_PrintPage'
    },$true)
    $draw = $render.Arguments[0].ScriptBlock.GetScriptBlock()
    if (!$draw -or !$draw.ToString().Contains('成品卡图')) {throw '未找到成品回调'}
    foreach ($w in 70,75) {
        $h = if ($w -eq 70) { 50 } else { 100 }
        $script:semiPageW = $w * 100 / 25.4
        $script:semiPageH = $h * 100 / 25.4
        $script:semiOX = 0
        $script:semiOY = 0
        $script:semiPage = 0
        $script:finishCards = $true
        $script:semiLabels = foreach ($mode in 'qr','original') {
            $img = [IO.File]::ReadAllBytes("$PSScriptRoot/${w}x${h}-$mode.png")
            @{ '成品卡图' = 'data:image/png;base64,' + [Convert]::ToBase64String($img); '纸宽' = $w; '纸高' = $h }
        }
        $settings = @{ Landscape=$false; PaperSize=@{Width=[int]$script:semiPageW;Height=[int]$script:semiPageH} }
        for ($index=0; $index -lt 2; $index++) {
            $bitmap = [Drawing.Bitmap]::new(($w*12),($h*12))
            $canvas = [Drawing.Graphics]::FromImage($bitmap)
            try {
                $canvas.Clear([Drawing.Color]::White)
                $canvas.PageUnit = [Drawing.GraphicsUnit]::Pixel
                $canvas.ScaleTransform(3.048,3.048)
                $eventArgs = [pscustomobject]@{ Graphics=$canvas; PageSettings=$settings; HasMorePages=$false }
                & $draw $null $eventArgs
                if ($eventArgs.HasMorePages -ne ($index -eq 0) -or $script:semiPage -ne ($index+1)) { throw '分页错误' }
                $black=0
                for ($x=0; $x -lt $bitmap.Width; $x+=8) {
                    for ($y=0; $y -lt $bitmap.Height; $y+=8) {
                        if ($bitmap.GetPixel($x,$y).R -lt 128) { $black++ }
                    }
                }
                if ($black -lt 100) { throw '空白页' }
            } finally {
                $canvas.Dispose()
                $bitmap.Dispose()
            }
        }
        $mismatch=$false
        try { Assert-SemiPaper $settings 827 1169 } catch { $mismatch=$true }
        if (!$mismatch) {throw '纸型不匹配时未拒绝'}
        Write-Host "PASS $file ${w}x${h} mm, two non-empty pages, wrong paper rejected"
    }
}

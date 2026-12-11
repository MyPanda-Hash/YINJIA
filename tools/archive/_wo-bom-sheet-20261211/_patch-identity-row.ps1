# 契约微调(2026-12-11,lead 口径):
#   身份行(续页.左 / 续页.右)**每一页都画**,位置 = 抬头网格与表头行之间,
#   它下面那条 1.2px 横线就是表格上边框(不额外画重复线,不画竖线)。
# 只改 Send-TableSheetToPrinter 内部与它的注释,别的一行不动。
$ErrorActionPreference = 'Stop'
$root = 'D:\workspace\yinjia'
$arch = Join-Path $root 'tools\archive\_wo-bom-sheet-20261211'

$oldDoc = @'
      续页规则(第 2 页起):
        页顶先画一行 `续页.左 … 续页.右`,再**重画一遍表头行**,然后接着画数据。
'@

$newDoc = @'
      每页固定结构(2026-12-11 契约微调):
        标题 + 抬头网格(只有第 1 页)
        → 身份行(`续页.左` 左端 / `续页.右` 右对齐,**每一页都画**;这一行的下沿就是表格上边框,
          不再单独画一条重复线,也不画竖线)
        → 表头行 → 数据行。续页没有标题与抬头,页顶直接是身份行 + 表头行。
        浏览器那份把身份行放在 thead 里、打印时每页自动重复 ⇒ 代理每页也画,两端纸面才一致。
'@

$oldVer = @'
        表头行:列[].标题,按 列[].宽 的相对权重把可用宽 747px(827 - 左右各 40)分完,
'@

$newVer = @'
        身份行:`续页.左`(左端)/ `续页.右`(右对齐),8.5pt,每页都画,下沿 = 表格上边框
        表头行:列[].标题,按 列[].宽 的相对权重把可用宽 747px(827 - 左右各 40)分完,
'@

$oldBody = @'
            } else {
                # ② 第 2 页起:页顶先画 `续页.左 … 续页.右` 一行,再重画表头行(下面统一画)
                $cont = $null
                if ($null -ne $sheet) {
                    $sn2 = @($sheet.PSObject.Properties.Name)
                    if ($sn2 -contains '续页') { $cont = $sheet.'续页' }
                }
                $contL = & $cellVal $cont '左'
                $contR = & $cellVal $cont '右'
                $contY = 24
                if ($contL) {
                    $lr = New-Object System.Drawing.RectangleF($x0, $contY, ($availW / 2), 18)
                    $g.DrawString($contL, $fontSmall, $black, $lr, $fmtL)
                }
                if ($contR) {
                    $rr = New-Object System.Drawing.RectangleF(($x0 + ($availW / 2)), $contY, ($availW / 2), 18)
                    $g.DrawString($contR, $fontSmall, $black, $rr, $fmtR)
                }
                $y = $contY + 18 + 12
            }
'@

$newBody = @'
            } else {
                # 第 2 页起:没有标题与抬头,页顶直接是身份行(身份行与表头行下面统一画)
                $y = 24
            }

            # ② 身份行 —— **每一页都画**(2026-12-11 契约微调):左端 续页.左、右端 续页.右(右对齐),8.5pt。
            #    这一行的下沿就是**表格上边框**(不再单独画一条重复线),也不画竖线。
            #    浏览器那份把身份行放在 thead 里、打印时每页自动重复 ⇒ 代理每页都画,两端纸面才一致。
            $cont = $null
            if ($null -ne $sheet) {
                $sn2 = @($sheet.PSObject.Properties.Name)
                if ($sn2 -contains '续页') { $cont = $sheet.'续页' }
            }
            $contL = & $cellVal $cont '左'
            $contR = & $cellVal $cont '右'
            $contY = $y
            if ($contL) {
                $lr = New-Object System.Drawing.RectangleF($x0, $contY, ($availW / 2), 18)
                $g.DrawString($contL, $fontSmall, $black, $lr, $fmtL)
            }
            if ($contR) {
                $rr = New-Object System.Drawing.RectangleF(($x0 + ($availW / 2)), $contY, ($availW / 2), 18)
                $g.DrawString($contR, $fontSmall, $black, $rr, $fmtR)
            }
            $y = $contY + 18
'@

$nl = "`r`n"
function Norm([string]$s) { return (($s -replace "`r`n", "`n") -replace "`n", $nl) }
function Cut([string]$s) { return $s.Trim("`r", "`n") }

$targets = @(
    (Join-Path $root 'deploy\print-agent\print-agent.ps1'),
    (Join-Path $root 'tools\printing\print-agent.ps1'),
    (Join-Path $arch '_tableblock-template.txt')
)

foreach ($p in $targets) {
    $text = [System.IO.File]::ReadAllText($p)
    foreach ($pair in @(
        @{ Old = $oldDoc;  New = $newDoc },
        @{ Old = $oldVer;  New = $newVer },
        @{ Old = $oldBody; New = $newBody }
    )) {
        $o = Norm (Cut $pair.Old)
        $n = Norm (Cut $pair.New)
        $c = ([regex]::Matches($text, [regex]::Escape($o))).Count
        if ($c -ne 1) { throw ("替换锚点出现 {0} 次(应 1 次) 于 {1}:{2}" -f $c, $p, $o.Substring(0, 40)) }
        $text = $text.Replace($o, $n)
    }
    [System.IO.File]::WriteAllText($p, $text, (New-Object System.Text.UTF8Encoding($true)))
    "patched $p"
}

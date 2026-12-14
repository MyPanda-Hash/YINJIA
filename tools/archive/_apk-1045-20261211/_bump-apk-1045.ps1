# _bump-apk-1045.ps1 — android/build.ps1 + README 精确改到 1.0.45 / versionCode 46(2026-12-11 第二次出包)
#
# 仅替换行内容,不动 BOM(build.ps1 带 BOM;README 无 BOM)、按锚点所在行的行尾插入新行。
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..\..\..')).Path
$android = Join-Path $root 'android'

function Edit-File([string]$path, [hashtable[]]$pairs, [bool]$withBom) {
  $enc = New-Object System.Text.UTF8Encoding($withBom)
  $txt = [System.IO.File]::ReadAllText($path, [System.Text.Encoding]::UTF8)
  foreach ($p in $pairs) {
    if (-not $txt.Contains($p.Old)) { throw "没找到待替换内容($path): " + $p.Old.Substring(0, [Math]::Min(60, $p.Old.Length)) }
    if (([regex]::Matches($txt, [regex]::Escape($p.Old))).Count -ne 1) { throw "待替换内容不唯一($path)" }
    $txt = $txt.Replace($p.Old, $p.New)
  }
  [System.IO.File]::WriteAllText($path, $txt, $enc)
  Write-Host ("  OK {0} ({1} 处)" -f (Split-Path -Leaf $path), $pairs.Count)
}

# ── build.ps1(带 BOM)──
$buildPs1 = Join-Path $android 'build.ps1'
$bTxt = [System.IO.File]::ReadAllText($buildPs1, [System.Text.Encoding]::UTF8)
$anchor = '# 1.0.44 = 45(2026-12-11:整站前端重打'
$idx = $bTxt.IndexOf($anchor)
if ($idx -lt 0) { throw '找不到 1.0.44 注释锚点' }
$nl = if ($bTxt.Substring([Math]::Max(0, $idx - 2), 2) -eq "`r`n") { "`r`n" } else { "`n" }
$newComment = @(
  '# 1.0.45 = 46(2026-12-11 第二次出包:整站前端重打,原生壳未改 —— 1.0.44 之后只有 1 个前端修复):'
  '#           ① **手机端「生产领料」列表混料卡片白屏**修复(847928707):MobilePickList.progText() 调 fmtQty'
  '#              却没 import ⇒ 渲染到混料卡片 ReferenceError、整片白;补 import + 新增护栏'
  '#              `business/mobileViewImports.test.js`(手机 5 页静态扫描:调用的纯函数必须 import 或本地定义);'
  '#           ② 手机包入口 index-Bi6hUtdc.js，部署台账 #146 已记录网页端修复及验收。'
) -join $nl
Edit-File $buildPs1 @(
  @{ Old = '$version = ''1.0.44'''; New = '$version = ''1.0.45''' },
  @{ Old = $anchor; New = $newComment + $nl + $anchor },
  @{ Old = '$versionCode = 45'; New = '$versionCode = 46' }
) $true

# ── android/README.md(无 BOM)──
$readme = Join-Path $android 'README.md'
$rTxt = [System.IO.File]::ReadAllText($readme, [System.Text.Encoding]::UTF8)
$rAnchor = '| 1.0.44 内容 |'
$rIdx = $rTxt.IndexOf($rAnchor)
if ($rIdx -lt 0) { throw '找不到 README 1.0.44 行锚点' }
$rnl = if ($rTxt.Substring([Math]::Max(0, $rIdx - 2), 2) -eq "`r`n") { "`r`n" } else { "`n" }
$row = '| 1.0.45 内容 | `847928707` 修复手机生产领料列表混料卡片白屏，入口 `index-Bi6hUtdc.js`。网页端已由部署台账 #146 验收。 |'
Edit-File $readme @(
  @{ Old = '最新 **1.0.44** = 2026-12-11 出包(对齐服务器 bc0cbb742:扫码领料用料表/分批生单/混料多轮 / 送货单联单窄纸 / 水分改称重 / 标识卡版式 / 使用记录汇总表)'
     New = '最新 **1.0.45** = 2026-12-11 第二次出包(修手机端「生产领料」混料卡片白屏 fmtQty 未导入;其余与 1.0.44 相同)' },
  @{ Old = '`android/dist/yinjia-mes-1.0.44.apk`'; New = '`android/dist/yinjia-mes-1.0.45.apk`' },
  @{ Old = $rAnchor; New = $row + $rnl + $rAnchor },
  @{ Old = '`versionName=1.0.44`、`versionCode=45`(1.0.43 = 44;'
     New = '`versionName=1.0.45`、`versionCode=46`(1.0.44 = 45;1.0.43 = 44;' }
) $false

Write-Host 'done'

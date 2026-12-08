# _bump-apk-1040.ps1 — android/build.ps1 + README 精确改到 1.0.40 / versionCode 41(2026-12-08)
#
# 仅替换行内容,不动行尾/BOM(build.ps1 带 BOM + 全 CRLF;README 无 BOM + 混合行尾)。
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
$newComment = @(
  "# 1.0.40 = 41(2026-12-08:整站前端重打,原生壳未改 —— 合并 origin/main 后重打,与服务器同源):"
  "#           ① 出货检验(功能/表观)纸面「红框四项必填」;② 不合格品处理单(来料)从 来料品质 搬进 质量单据;"
  "#           ③ 生产看板「待品质检验」改成逐单明细(首件/出货检验功能分开、点行开单)+ 环下徽标;"
  "#           ④ 待检验目录:作废单据行删不掉 修复;⑤ 出货检验「检验项目」行高守卫 12 → 20(长文本);"
  "#           ⑥ 打印审计:首件/质量单据单页化;⑦ 检验报告检测结果换行。"
  "#           本版**无新增后端接口**,服务器早一版 jar 也能开界面;手机上要看到这批改动必须换包。"
) -join "`n"
Edit-File $buildPs1 @(
  @{ Old = '$version = ''1.0.39'''; New = '$version = ''1.0.40''' },
  @{ Old = '# 1.0.39 = 40(2026-12-07:整站前端重打,原生壳未改 —— 半成品称重改单件 + 混料记录扫码明细补全):'
     New = $newComment + "`n" + '# 1.0.39 = 40(2026-12-07:整站前端重打,原生壳未改 —— 半成品称重改单件 + 混料记录扫码明细补全):' },
  @{ Old = '$versionCode = 40'; New = '$versionCode = 41' }
) $true

# ── android/README.md(无 BOM)──
$readme = Join-Path $android 'README.md'
$row = '| 1.0.40 内容 | **整站前端重打(原生壳代码未改)**,与服务器同一份构建(合并 origin/main 后重打):① 出货检验(功能/表观)纸面**红框四项必填**;② **不合格品处理单(来料)**从「来料品质」搬进「质量单据」;③ 生产看板「待品质检验」改**逐单明细**(首件 / 出货检验(功能)分开、点哪行开哪张)+ 环下徽标;④ 待检验目录:作废单据行删不掉 修复;⑤ 出货检验「检验项目」行高守卫 **12 → 20**(长文本不再被截);⑥ 打印审计:首件/质量单据**单页化**;⑦ 检验报告检测结果换行。本版无新增后端接口,老 jar 也能开界面 |'
Edit-File $readme @(
  @{ Old = '最新 **1.0.39** = 2026-12-07 半成品称重改单件 + 混料记录扫码明细补全)'
     New = '最新 **1.0.40** = 2026-12-08 合并 origin/main 后重打(出货检验四项必填 / 处理单搬家 / 看板逐单提示 / 等)' },
  @{ Old = '`android/dist/yinjia-mes-1.0.39.apk`'; New = '`android/dist/yinjia-mes-1.0.40.apk`' },
  @{ Old = '| 1.0.39 内容 |'; New = $row + "`n" + '| 1.0.39 内容 |' },
  @{ Old = '| 本版 | `versionName=1.0.39`、`versionCode=40`'; New = '| 本版 | `versionName=1.0.40`、`versionCode=41`' }
) $false

Write-Host 'done'

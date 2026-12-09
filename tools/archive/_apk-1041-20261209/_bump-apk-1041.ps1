# _bump-apk-1041.ps1 — android/build.ps1 + README 精确改到 1.0.41 / versionCode 42(2026-12-09)
#
# 仅替换行内容,不动 BOM(build.ps1 带 BOM;README 无 BOM)、按文件原有行尾插入新行。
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

# ── build.ps1(带 BOM,CRLF)──
$buildPs1 = Join-Path $android 'build.ps1'
$bTxt = [System.IO.File]::ReadAllText($buildPs1, [System.Text.Encoding]::UTF8)
$nl = if ($bTxt.Contains("`r`n")) { "`r`n" } else { "`n" }
$newComment = @(
  "# 1.0.41 = 42(2026-12-09:整站前端重打,原生壳未改 —— 分出 1.0.40 之后的前端改动):"
  "#           ① 扫码混料**分锅混料 + 配料批次号**(填最大混料重量并落库、按剩余量算本锅应投、"
  "#              一批=一张混料单=一条记录=一件半成品、提交本锅后可继续下一锅;电脑端混料记录印配料批次号/第N锅);"
  "#           ② 工序「参与排产」标识 + 工序「默认车间」改真实车间并接入排产判据(投料不排产);"
  "#           ③ 手机工序报工:有「本人自审」的账号提交即直审;④ 产成品入库不再覆盖手填仓库;"
  "#           ⑤ 产品文件列表点状态改 ?docNo= 深链;⑥ 混料物料清单加「超额数量%」(默认 3)。"
  "#           ⚠ 分锅混料依赖服务器 2947c7239 那版 jar(/px/mix/weight、按锅计划与提交);"
  "#           服务器仍是 c079911d2 ⇒ 要一并部署 jar,否则手机上分锅那张卡会报错。"
) -join $nl
Edit-File $buildPs1 @(
  @{ Old = '$version = ''1.0.40'''; New = '$version = ''1.0.41''' },
  @{ Old = '# 1.0.40 = 41(2026-12-08:整站前端重打,原生壳未改 —— 合并 origin/main 后重打,与服务器同源):'
     New = $newComment + $nl + '# 1.0.40 = 41(2026-12-08:整站前端重打,原生壳未改 —— 合并 origin/main 后重打,与服务器同源):' },
  @{ Old = '$versionCode = 41'; New = '$versionCode = 42' }
) $true

# ── android/README.md(无 BOM)──
$readme = Join-Path $android 'README.md'
$rTxt = [System.IO.File]::ReadAllText($readme, [System.Text.Encoding]::UTF8)
$rnl = if ($rTxt.Contains("`r`n")) { "`r`n" } else { "`n" }
$row = '| 1.0.41 内容 | **整站前端重打(原生壳代码未改)**,分出 1.0.40 之后的前端:① **扫码混料分锅混料 + 配料批次号** —— 手机端在混料单上填「最大混料重量」(落库 `plang.混料最大重量`,关后台不丢)、按剩余量自动算**本锅应投**(剩余应投 × 本锅重量 ÷ 剩余合计,折 kg 加总),一锅 = 一张混料单 = 一条混料记录 = 一件半成品,按钮改「提交本锅」、提交后给结果卡(去称重 / 继续下一锅);电脑端混料记录与纸面显示**配料批次号 + 第 N 锅**;② 工序「参与排产」标识(投料不排产)+ 工序「默认车间」改真实车间并接入排产判据;③ 手机工序报工:有「本人自审」的账号**提交即直审**;④ 产成品入库不再覆盖手填仓库、自动草稿不预填仓库;⑤ 产品文件列表点状态改 `?docNo=` 深链(跨页签不停在上一张单);⑥ 混料物料清单加「超额数量%」(默认 3)、单支含量按理论最高灌料重量×比例。⚠ **分锅混料依赖服务器 2947c7239 那版 jar**(`/px/mix/weight` 等),服务器当前 `c079911d2` ⇒ 要一并换 jar,否则手机上分锅卡报错;其余前端项老 jar 可用 |'
Edit-File $readme @(
  @{ Old = '最新 **1.0.40** = 2026-12-08 合并 origin/main 后重打(出货检验四项必填 / 处理单搬家 / 看板逐单提示 / 等)'
     New = '最新 **1.0.41** = 2026-12-09 分出 1.0.40 之后的前端(扫码混料分锅+配料批次号 / 工序参与排产 / 报工自审直审 / 混料清单超额数量)' },
  @{ Old = '`android/dist/yinjia-mes-1.0.40.apk`'; New = '`android/dist/yinjia-mes-1.0.41.apk`' },
  @{ Old = '| 1.0.40 内容 |'; New = $row + $rnl + '| 1.0.40 内容 |' },
  @{ Old = '`versionName=1.0.40`、`versionCode=41`(1.0.37 = 38;'
     New = '`versionName=1.0.41`、`versionCode=42`(1.0.40 = 41;1.0.37 = 38;' }
) $false

Write-Host 'done'

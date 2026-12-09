# _bump-apk-1043.ps1 — android/build.ps1 + README 精确改到 1.0.43 / versionCode 44(2026-12-09 第三次出包)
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

# ── build.ps1(带 BOM)──
$buildPs1 = Join-Path $android 'build.ps1'
$bTxt = [System.IO.File]::ReadAllText($buildPs1, [System.Text.Encoding]::UTF8)
$nl = if ($bTxt.Contains("`r`n")) { "`r`n" } else { "`n" }
$newComment = @(
  "# 1.0.43 = 44(2026-12-09:整站前端重打,原生壳未改 —— 1.0.42 之后对齐 origin/main 的 47 个提交):"
  "#           ① **批次号改「日期-序号」**(yyyyMMdd-NN),按**不同物料编码**取号(不同物料可同号),"
  "#              生单/打印逐行带、号落明细行(单头只在整单一个物料时带);作废号回收只数存活行;"
  "#           ② **来料检验单「跳检审核」**:不填合格数量直接审核、整单全数进采购入库;"
  "#              明细加「不合格率 / 是否全部入库」并随链带入采购入库行;"
  "#           ③ **历史送货单打印**重做:选单 → 弹窗填「每箱数量 / 批次号」→ 打印,下面打印记录可补打;"
  "#              双击行进入打材料码;合单的一批单一起打;"
  "#           ④ **打印纸型可调**(自动/纵向/横向/联单)+ 全版式打印基线(@page 钉纸型、线宽/字号/纯黑);"
  "#              打印订单无金额弹窗补备注列;"
  "#           ⑤ **混料**:同一物料一锅只能一个批次(不同批次拆锅编号)、分锅提示与后端拦截对齐;"
  "#              配料批次号只在同一天内复用(跨天取新号,流水超 99 加位);"
  "#           ⑥ en 词条并集(补 51 条)。"
  "#           ⚠ 服务器 jar 是 e13a9b24b(台账 #130),本包前端到 HEAD d8f2c7c9d ⇒ 要再换 jar 并按迁移链补齐"
  "#           (批次号号池 yj_batch_no_seq 等),否则送货单弹窗填数量/双击行、打印纸型、跳检审核都会缺接口。"
) -join $nl
Edit-File $buildPs1 @(
  @{ Old = '$version = ''1.0.42'''; New = '$version = ''1.0.43''' },
  @{ Old = '# 1.0.42 = 43(2026-12-09:整站前端重打,原生壳未改 —— 1.0.41 之后的前端改动):'
     New = $newComment + $nl + '# 1.0.42 = 43(2026-12-09:整站前端重打,原生壳未改 —— 1.0.41 之后的前端改动):' },
  @{ Old = '$versionCode = 43'; New = '$versionCode = 44' }
) $true

# ── android/README.md(无 BOM)──
$readme = Join-Path $android 'README.md'
$rTxt = [System.IO.File]::ReadAllText($readme, [System.Text.Encoding]::UTF8)
$rnl = if ($rTxt.Contains("`r`n")) { "`r`n" } else { "`n" }
$row = '| 1.0.43 内容 | **整站前端重打(原生壳代码未改)**,带 1.0.42 之后对齐 origin/main 的 47 个提交(17 个动前端):**① 批次号改「日期-序号」**(`yyyyMMdd-NN`)—— 按**不同物料编码**取号(不同物料可以是同一个号)、打印与生单共用一个号池,**号落明细行、单头只在整单只有一个物料时带**,下游逐行继承,作废回收只数存活行;② **来料检验单「跳检审核」** —— 不填合格数量直接审核、整单全数进采购入库(生产加急),明细加「不合格率 / 是否全部入库」并随链带入入库行;③ **历史送货单打印**整条重做 —— 选单 → 弹窗填「每箱数量 / 批次号」→ 打印,下方打印记录可**补打**,**双击行**进入打材料码,合单的一批单一起打;④ **打印纸型可调**(自动 / 纵向 / 横向 / 联单)+ 全版式打印基线(`@page` 钉纸型、线宽 / 字号 / 纯黑),打印订单无金额弹窗补备注列;⑤ **混料** —— 同一物料一锅只能一个批次(不同批次拆锅编号)、分锅提示与后端拦截对齐,配料批次号只在同一天内复用(跨天取新号、流水超 99 加位);⑥ en 词条并集补 51 条。⚠ **依赖服务器更新 jar + 迁移**:服务器 jar 是 `e13a9b24b`(台账 #130),本包前端已到 HEAD `d8f2c7c9d` ⇒ 要再换 jar 并补齐迁移链(批次号号池 `yj_batch_no_seq` 等),否则送货单弹窗填数量 / 双击行、打印纸型、跳检审核会缺接口 |'
Edit-File $readme @(
  @{ Old = '最新 **1.0.42** = 2026-12-09 第二次出包(1.0.41 之后:补工单 / 混料批次号复用+最大重量页面缓存 / 自制料数量与二维码)'
     New = '最新 **1.0.43** = 2026-12-09 第三次出包(对齐 origin/main:批次号日期-序号 / 跳检审核 / 历史送货单打印 / 打印纸型可调 / 混料拆锅)' },
  @{ Old = '`android/dist/yinjia-mes-1.0.42.apk`'; New = '`android/dist/yinjia-mes-1.0.43.apk`' },
  @{ Old = '| 1.0.42 内容 |'; New = $row + $rnl + '| 1.0.42 内容 |' },
  @{ Old = '`versionName=1.0.42`、`versionCode=43`(1.0.41 = 42;'
     New = '`versionName=1.0.43`、`versionCode=44`(1.0.42 = 43;1.0.41 = 42;' }
) $false

Write-Host 'done'

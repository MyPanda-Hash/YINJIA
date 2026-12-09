# _bump-apk-1042.ps1 — android/build.ps1 + README 精确改到 1.0.42 / versionCode 43(2026-12-09 第二次出包)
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
  "# 1.0.42 = 43(2026-12-09:整站前端重打,原生壳未改 —— 1.0.41 之后的前端改动):"
  "#           ① 生产工单**补工单**:欠产按缺口(需求数量 − 已审核入库数量)另建独立工单(新 GD 号 + 是否补工单/"
  "#              来源工单号/来源行 id,原单数量与销售订单占用都不动);原单结案判据改「入库 + 补产计划量 ≥ 排产」;"
  "#              删补工单时原单结案退回;列表两列 + 权限词 replenish;"
  "#           ② 扫码混料:配料批次号按**物料批次组合复用**(同批次沿用同一个号、只加第 N 锅)、"
  "#              「最大混料重量」改**只在页面内缓存不写库**(输入防抖只重拉明细),转速/物料水分提交后沿用;"
  "#           ③ 自制料子批次加「数量」列,二维码改 材料名#主批次#总数量(录入/查询/导出/打印同格式)。"
  "#           ⚠ 依赖服务器新版 jar + 3 条迁移(补工单 plang 三列+触发器+replenish 授权 / 自制料数量列与字段 /"
  "#           混料新接口口径);服务器仍是 c079911d2 ⇒ 要连同 jar 与迁移一起部署。"
) -join $nl
Edit-File $buildPs1 @(
  @{ Old = '$version = ''1.0.41'''; New = '$version = ''1.0.42''' },
  @{ Old = '# 1.0.41 = 42(2026-12-09:整站前端重打,原生壳未改 —— 分出 1.0.40 之后的前端改动):'
     New = $newComment + $nl + '# 1.0.41 = 42(2026-12-09:整站前端重打,原生壳未改 —— 分出 1.0.40 之后的前端改动):' },
  @{ Old = '$versionCode = 42'; New = '$versionCode = 43' }
) $true

# ── android/README.md(无 BOM)──
$readme = Join-Path $android 'README.md'
$rTxt = [System.IO.File]::ReadAllText($readme, [System.Text.Encoding]::UTF8)
$rnl = if ($rTxt.Contains("`r`n")) { "`r`n" } else { "`n" }
$row = '| 1.0.42 内容 | **整站前端重打(原生壳代码未改)**,带 1.0.41 之后的前端:**① 生产工单「补工单」** —— 欠产按缺口(需求数量 − 已审核入库数量)另建独立工单(新 GD 号 +「是否补工单 / 补工单来源工单号 / 来源行 id」),原单数量与销售订单占用都不动;原单结案判据改「入库 + 补产计划量 ≥ 排产」(触发器同源),删补工单时原单结案退回;门槛 = 有已审核入库单、无未审核入库单、无存活补工单、路线已审核;列表多两列 + 权限词 `replenish`。**② 扫码混料** —— 配料批次号改按**物料批次组合复用**(同批次沿用同一个号、只加「第 N 锅」)、「最大混料重量」改**只在页面内缓存不写库**(输入防抖只重拉明细,提交后沿用下一锅),转速/物料水分提交后沿用。**③ 自制料** —— 子批次加「数量」列、二维码改 `材料名#主批次#总数量`(录入 / 查询 / 导出 / 打印同格式)。⚠ **依赖服务器新版 jar + 3 条迁移**(补工单 `plang` 三列+触发器+`replenish` 授权 / 自制料数量列与字段 / 混料新接口口径),服务器当前 `c079911d2` ⇒ 要连同 jar 与迁移一起部署;否则补工单按钮、混料本批应投、自制料数量都出不来 |'
Edit-File $readme @(
  @{ Old = '最新 **1.0.41** = 2026-12-09 分出 1.0.40 之后的前端(扫码混料分锅+配料批次号 / 工序参与排产 / 报工自审直审 / 混料清单超额数量)'
     New = '最新 **1.0.42** = 2026-12-09 第二次出包(1.0.41 之后:补工单 / 混料批次号复用+最大重量页面缓存 / 自制料数量与二维码)' },
  @{ Old = '`android/dist/yinjia-mes-1.0.41.apk`'; New = '`android/dist/yinjia-mes-1.0.42.apk`' },
  @{ Old = '| 1.0.41 内容 |'; New = $row + $rnl + '| 1.0.41 内容 |' },
  @{ Old = '`versionName=1.0.41`、`versionCode=42`(1.0.40 = 41;'
     New = '`versionName=1.0.42`、`versionCode=43`(1.0.41 = 42;1.0.40 = 41;' }
) $false

Write-Host 'done'

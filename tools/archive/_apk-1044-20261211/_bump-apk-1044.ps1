# _bump-apk-1044.ps1 — android/build.ps1 + README 精确改到 1.0.44 / versionCode 45(2026-12-11 出包)
#
# 仅替换行内容,不动 BOM(build.ps1 带 BOM;README 无 BOM)、按锚点所在行的行尾插入新行。
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..\..\..')).Path
$android = Join-Path $root 'android'

function Edit-File([string]$path, [hashtable[]]$pairs, [bool]$withBom) {
  $enc = New-Object System.Text.UTF8Encoding($withBom)
  $txt = [System.IO.File]::ReadAllText($path, [System.Text.Encoding]::UTF8)
  foreach ($p in $pairs) {
    if (-not $p.ContainsKey('Old') -or $p.Old -eq '') { throw "替换项缺 Old($path)" }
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
$anchor = '# 1.0.43 = 44(2026-12-09:整站前端重打,原生壳未改'
$idx = $bTxt.IndexOf($anchor)
if ($idx -lt 0) { throw '找不到 1.0.43 注释锚点' }
# 按锚点所在行的行尾插新行(不动别的行尾)
$nl = if ($bTxt.Substring([Math]::Max(0, $idx - 2), 2) -eq "`r`n") { "`r`n" } else { "`n" }
$newComment = @(
  '# 1.0.44 = 45(2026-12-11:整站前端重打,原生壳未改 —— 1.0.43 之后 23 个前端提交):'
  '#           ① **扫码领料「用料表」可编辑 + 分批生单**(提交本批 / 结单,一工单多轮领料)+ **混料多轮领料**;'
  '#           ② **送货单打印**:窄纸(<=700px)右边不再整块裁掉、新增 241×140 联单版式、联单行表按内容列宽;'
  '#           ③ 扫码混料「物料水分」改到**半成品称重提交**且必填;「已投 / 剩余应投」按前面各锅实投计算;'
  '#           ④ **合单生单加「选择送货单」**(按送货单带入批次号/本次送货/赠品数量)、送货单(无金额)去交期列、'
  '#              打材料码弹窗批次号/生产日期改整单统一填、生单页「领料单」打印默认不勾选;'
  '#           ⑤ **标识卡**:商品标识卡改竖排、二维码内缩、内容整体下移 27mm(横版一次打全);新增自制料标识卡(75×100);'
  '#           ⑥ **菜单**:「试验记录汇总表」改名「使用记录汇总表」+ 新增「设备使用汇总表」独立页(导出/权限);'
  '#           ⑦ 产品信息表双列版式 + 产品名称输入带入规格书;标准库维护改完只刷配置、不再冲掉填写;'
  '#           ⑧ 待检验目录「挂靠单据已作废」给原因并可关掉死行;规格书标准库勾选落点修复、修订记录只读补 18 行;'
  '#           ⑨ 扫码混料「已投/剩余应投」按前几锅实投重算。'
  '#           ✅ 服务器 jar 已到 bc0cbb742(部署台账 #145),本包接口全在 —— 只装 APK 即与线上口径一致。'
) -join $nl
Edit-File $buildPs1 @(
  @{ Old = '$version = ''1.0.43'''; New = '$version = ''1.0.44''' },
  @{ Old = $anchor; New = $newComment + $nl + $anchor },
  @{ Old = '$versionCode = 44'; New = '$versionCode = 45' }
) $true

# ── android/README.md(无 BOM)──
$readme = Join-Path $android 'README.md'
$rTxt = [System.IO.File]::ReadAllText($readme, [System.Text.Encoding]::UTF8)
$rAnchor = '| 1.0.43 内容 |'
$rIdx = $rTxt.IndexOf($rAnchor)
if ($rIdx -lt 0) { throw '找不到 README 1.0.43 行锚点' }
$rnl = if ($rTxt.Substring([Math]::Max(0, $rIdx - 2), 2) -eq "`r`n") { "`r`n" } else { "`n" }
$row = '| 1.0.44 内容 | **整站前端重打(原生壳代码未改)**,带 1.0.43 之后的 23 个前端提交(2026-12-09 16:56 → 12-11 14:23):① **扫码领料「用料表」可编辑 + 分批生单**(提交本批 / 结单,一工单多轮领料)+ **混料多轮领料**;② **送货单打印** —— 窄纸(≤700px)右边不再整块裁掉、新增 241×140 联单版式、联单行表按内容列宽;③ 扫码混料「物料水分」改到**半成品称重提交**且必填,「已投 / 剩余应投」按前面各锅实投计算;④ **合单生单加「选择送货单」**(按送货单带入批次号 / 本次送货 / 赠品数量)、送货单(无金额)去交期列、打材料码弹窗的批次号/生产日期改为整单统一填、生单页「领料单」打印默认不勾选;⑤ **标识卡**:商品标识卡改竖排、二维码内缩、内容整体下移 27mm(横版一次打全),新增**自制料标识卡**(75×100);⑥ **菜单**:「试验记录汇总表」改名「使用记录汇总表」,新增「设备使用汇总表」独立页(导出 / 权限);⑦ 产品信息表双列版式 + 产品名称输入带入规格书,标准库维护改完只刷配置、不再冲掉填写;⑧ 待检验目录「挂靠单据已作废」给原因并可关掉死行,规格书标准库勾选落点修复、修订记录只读补到 18 行。✅ **服务器已对齐**(部署台账 #145:`bc0cbb742` jar + `migrate-pick-batch-rounds-20261211.sql`),本包接口全在,只装 APK 即可 |'
Edit-File $readme @(
  @{ Old = '最新 **1.0.43** = 2026-12-09 第三次出包(对齐 origin/main:批次号日期-序号 / 跳检审核 / 历史送货单打印 / 打印纸型可调 / 混料拆锅)'
     New = '最新 **1.0.44** = 2026-12-11 出包(对齐服务器 bc0cbb742:扫码领料用料表/分批生单/混料多轮 / 送货单联单窄纸 / 水分改称重 / 标识卡版式 / 使用记录汇总表)' },
  @{ Old = '`android/dist/yinjia-mes-1.0.43.apk`'; New = '`android/dist/yinjia-mes-1.0.44.apk`' },
  @{ Old = $rAnchor; New = $row + $rnl + $rAnchor },
  @{ Old = '`versionName=1.0.43`、`versionCode=44`(1.0.42 = 43;'
     New = '`versionName=1.0.44`、`versionCode=45`(1.0.43 = 44;1.0.42 = 43;' }
) $false

Write-Host 'done'

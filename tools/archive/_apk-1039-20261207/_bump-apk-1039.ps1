# _bump-apk-1039.ps1 — 把 android/build.ps1 + README.md 精确改到 1.0.39 / versionCode 40
#
# 为什么不用编辑器直接改:两个文件都是**混合行尾**(build.ps1 主要 LF、README 主要 CRLF 但夹 91 行 LF),
# 编辑器整篇重写会把行尾统一 ⇒ diff 里混进上百行"空白变化"。这里只替换**行内容**、不碰行尾字节。
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..\..\..')).Path  # tools/archive/_x → 仓库根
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
  "# 1.0.39 = 40(2026-12-07:整站前端重打,原生壳未改 —— 半成品称重改单件 + 混料记录扫码明细补全):"
  "#           ① 「半成品称重 · 打标」改成**一件成品**:删掉重量输入框 /「取秤值」中转 /「称重加一件」,"
  "#              改成「成品称重 0/1」+ 整宽「称重提交」(点一下直接拿秤上实时读数落库并打标识卡),"
  "#              已称过后只给「重新过秤」;② 「混料记录扫码」的投料明细补齐 **添加比例 / 规格型号 /"
  "#              单位 / 应投合计·实投合计**(之前只印 5 项,用户报「没有把明细数据全部显示出来(如比例那些)」)。"
  "#           依赖服务器新版 jar(weigh 单件闸门 + bySemi 带两个合计字段),老 jar 会缺合计。"
) -join "`n"
Edit-File $buildPs1 @(
  @{ Old = '$version = ''1.0.38'''; New = '$version = ''1.0.39''' },
  @{ Old = '# 1.0.38 = 39(2026-12-08:整站前端重打,原生壳未改 —— 自制料拍照三段各自一张卡):'
     New = $newComment + "`n" + '# 1.0.38 = 39(2026-12-08:整站前端重打,原生壳未改 —— 自制料拍照三段各自一张卡):' },
  @{ Old = '$versionCode = 39'; New = '$versionCode = 40' }
) $true

# ── android/README.md(无 BOM)──
$readme = Join-Path $android 'README.md'
$row1039 = '| 1.0.39 内容 | **整站前端重打(原生壳代码未改)**,入口 `assets/index-bBTUFAYs.js` —— ① **半成品称重改「一件成品」**:删掉重量输入框 /「取秤值」中转 /「称重加一件」/ 自动打印勾选框,改成「成品称重 0/1」+ 整宽「称重提交」(读数稳定才可点,点一下直接拿秤上实时读数落库并打标识卡),已称过后只给「重新过秤」(用户口径「不能手动填数。不是重新加一件……只有一件就是混料bom表头的成品」);② **混料记录扫码 · 投料明细补全**:加上 `添加比例` / `规格型号` / `单位` / `应投合计·实投合计`(用户报「没有把数据混料记录的明细数据全部显示出来(如比例那些)」)。⚠ **依赖服务器新版 jar**:`weigh` 的单件闸门 + `bySemi` 带两个合计字段;老 jar 上合计会显示 0 |'
Edit-File $readme @(
  @{ Old = '最新 **1.0.38** = 2026-12-08 自制料拍照:两面改称「流程卡 / 配料表」+ 列表只显示已保存 + **三段各自一张卡**)'
     New = '最新 **1.0.39** = 2026-12-07 半成品称重改单件 + 混料记录扫码明细补全)' },
  @{ Old = '`android/dist/yinjia-mes-1.0.38.apk`'; New = '`android/dist/yinjia-mes-1.0.39.apk`' },
  @{ Old = '| 1.0.38 内容 |'; New = $row1039 + "`n" + '| 1.0.38 内容 |' },
  @{ Old = '| 本版 | `versionName=1.0.38`、`versionCode=39`'; New = '| 本版 | `versionName=1.0.39`、`versionCode=40`' }
) $false

Write-Host 'done'

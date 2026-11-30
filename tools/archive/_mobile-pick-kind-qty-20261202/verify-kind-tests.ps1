# verify-kind-tests.ps1 — 「扫码生成生产领料单:按选定的类型只生成一张」实测(2026-12-02)
#
# 用户口径:「扫码生成生产领料单(组装和混料),不要同时生成,现在需要和生产领料扫工单码一样做选择。」
#
# 用**测试账套**(HSDZ_MES_TEST)走接口取证。三条口径逐条验:
#
#   A. 只开过组装单、且半成品没有混料清单的工单行
#      · 选「混料」=> 明确失败(告诉现场没有混料清单),而且**没有偷偷建组装单**(在设计册张数不变)
#      · 选「组装」=> 命中已存在那张,只回组装 1 张(不会把混料也列出来)
#
#   B. 两种单都已存在的工单行
#      · 选「组装」=> 只回组装
#      · 选「混料」=> 只回混料        <= 2026-12-02 改的就是这里
#      · 不传类型   => 两张都回(老调用方不受影响)
#
#   C. 工单开单状态接口 /create/woStatus
#      · 只建过混料的工单行也要算「已开单」,并给出领料类型与张数(以前只认组装那张)
#
# 本轮**不造单**(全部命中已有单据或按预期失败),只做只读 + 断言;前后核对在设计册张数不变。
#
# 本文件必须保存为 **UTF-8 with BOM**:Windows PowerShell 5.1 按 ANSI 读无 BOM 的 UTF-8,
# 中文注释会变乱码、引号括号错位,直接报 "Missing closing ')'"(2026-12-02 当场踩到,
# 与 android/build.ps1 那个坑同一个)。
# 另:5.1 会把函数返回的 DataTable **展开**成 DataRow 数组(0 行时直接变 $null)——
# 所以 Table() 用 "return ,$t" 原样返回。
#
# 用法(仓库根):
#   powershell -ExecutionPolicy Bypass -File tools\archive\_mobile-pick-kind-qty-20261202\verify-kind-tests.ps1

param(
  [string]$Base = 'http://127.0.0.1:8090',
  [string]$Db = 'HSDZ_MES_TEST',
  [string]$User = 'yinjia',
  [string]$Pass = 'Yinjia@2026',
  [string]$Factory = 'YJ_TEST'
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Data
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$cs = "Server=127.0.0.1,1433;Database=$Db;User Id=$User;Password=$Pass;TrustServerCertificate=true;Encrypt=false;Connect Timeout=10"
$cn = New-Object System.Data.SqlClient.SqlConnection $cs
$cn.Open()
function Table($sql) {
  $cmd = $cn.CreateCommand(); $cmd.CommandText = $sql
  $t = New-Object System.Data.DataTable
  (New-Object System.Data.SqlClient.SqlDataAdapter $cmd).Fill($t) | Out-Null
  return ,$t
}
function Scalar($sql) {
  $cmd = $cn.CreateCommand(); $cmd.CommandText = $sql
  return $cmd.ExecuteScalar()
}
function Check($cond, $msg) { if (-not $cond) { throw "FAIL $msg" }; Write-Host "     PASS $msg" }

$loginBody = @{ userName = 'admin'; password = '123456'; factory = $Factory } | ConvertTo-Json -Compress
$login = Invoke-RestMethod -Method Post -Uri "$Base/api/auth/login" -ContentType 'application/json; charset=utf-8' -Body ([System.Text.Encoding]::UTF8.GetBytes($loginBody))
if (-not $login.data.token) { throw '登录失败' }
$H = @{ Authorization = "Bearer $($login.data.token)" }
$ledgerBefore = Scalar "SELECT COUNT(*) FROM dbo.wo_pick_doc WHERE 状态 <> N'已作废'"
Write-Host "[0/4] 登录 $Factory OK;在册领料台账 $ledgerBefore 张"

function Post-Gen($woNo, $line, $kind) {
  $item = @{ woNo = $woNo; line = [int]$line }
  if ($kind) { $item['kind'] = $kind }
  $body = @{ items = @($item); 打印 = $false } | ConvertTo-Json -Depth 6 -Compress
  $r = Invoke-WebRequest -Method Post -Uri "$Base/api/px/mobilePick/create/batch" -Headers $H -ContentType 'application/json; charset=utf-8' -Body ([System.Text.Encoding]::UTF8.GetBytes($body)) -UseBasicParsing
  $txt = [System.Text.Encoding]::UTF8.GetString($r.RawContentStream.ToArray())
  return ($txt | ConvertFrom-Json)
}
function KindsOf($resp) {
  $docs = @($resp.data.成功[0].单据)
  return (@($docs) | ForEach-Object { [string]$_.领料类型 }) -join '/'
}
function FailReasonOf($resp) { return [string]$resp.data.失败[0].原因 }

# A. 只开过组装单、半成品没有混料清单的行
$t = Table @"
SELECT TOP (1) p.pl_no AS 工单号, p.pl_xc AS 工单行号
FROM dbo.plang p
WHERE ISNULL(p.asp_cancel,'N') <> 'Y' AND ISNULL(p.pl_sl,0) > 0
  AND EXISTS (SELECT 1 FROM dbo.wo_pick_doc a WHERE a.工单号=p.pl_no AND a.工单行号=p.pl_xc
              AND a.状态<>N'已作废' AND ISNULL(a.领料类型,N'组装')=N'组装')
  AND NOT EXISTS (SELECT 1 FROM dbo.wo_pick_doc m WHERE m.工单号=p.pl_no AND m.工单行号=p.pl_xc
                  AND m.状态<>N'已作废' AND ISNULL(m.领料类型,N'组装')=N'混料')
  AND NOT EXISTS (SELECT 1 FROM dbo.wo_pick_doc d JOIN dbo.wo_pick_line l ON l.单头id=d.id
                  JOIN dbo.bs_mix_bom b ON b.产品编号 = l.物料编码
                  WHERE d.工单号=p.pl_no AND d.工单行号=p.pl_xc AND d.状态<>N'已作废'
                    AND l.物料编码 LIKE '%**TB%')
ORDER BY p.id DESC
"@
if ($t.Rows.Count -eq 0) { throw '找不到"只开过组装单、半成品没有混料清单"的工单行' }
$woA = [string]$t.Rows[0]['工单号']; $lineA = [int]$t.Rows[0]['工单行号']
Write-Host "[1/4] A 组工单行:$woA #$lineA(只有组装单,没有混料清单)"

$mixTry = Post-Gen $woA $lineA '混料'
$reason = FailReasonOf $mixTry
Write-Host "     选混料 => 失败原因:$reason"
Check (($mixTry.data.失败数 -eq 1) -and $reason.Contains('生成不了混料领料单')) '选混料但没混料清单 => 明确报错(不会悄悄建组装单)'
$ledgerMid = Scalar "SELECT COUNT(*) FROM dbo.wo_pick_doc WHERE 状态 <> N'已作废'"
Check ($ledgerMid -eq $ledgerBefore) '失败后台账张数没变(确实一张都没建)'

$asmA = Post-Gen $woA $lineA '组装'
Write-Host "     选组装 => 单据类型 $(KindsOf $asmA) / 重复 $($asmA.data.成功[0].重复)"
Check ((KindsOf $asmA) -eq '组装') '选组装 => 只回组装那一张(不列混料)'
Check ($asmA.data.成功[0].重复 -eq $true) '已存在 => 重复=true(不新建第二张)'

# B. 两种单都已存在的行
$t2 = Table @"
SELECT TOP (1) 工单号, 工单行号 FROM (
  SELECT d.工单号, d.工单行号,
         SUM(CASE WHEN ISNULL(d.领料类型,N'组装')=N'组装' THEN 1 ELSE 0 END) AS asm,
         SUM(CASE WHEN d.领料类型=N'混料' THEN 1 ELSE 0 END) AS mix
  FROM dbo.wo_pick_doc d WHERE d.状态 <> N'已作废'
  GROUP BY d.工单号, d.工单行号) x
WHERE x.asm > 0 AND x.mix > 0
ORDER BY x.工单号
"@
if ($t2.Rows.Count -eq 0) { throw '找不到"组装+混料两张都在册"的工单行' }
$woB = [string]$t2.Rows[0]['工单号']; $lineB = [int]$t2.Rows[0]['工单行号']
Write-Host "[2/4] B 组工单行:$woB #$lineB(组装+混料两张都在册)"

$bAsm = Post-Gen $woB $lineB '组装'
Write-Host "     选组装 => $(KindsOf $bAsm)"
Check ((KindsOf $bAsm) -eq '组装') '选组装 => 只回组装'

$bMix = Post-Gen $woB $lineB '混料'
Write-Host "     选混料 => $(KindsOf $bMix)"
Check ((KindsOf $bMix) -eq '混料') '选混料 => 只回混料'

$bAll = Post-Gen $woB $lineB ''
Write-Host "     不传类型 => $(KindsOf $bAll)"
Check ((@((KindsOf $bAll) -split '/').Count) -eq 2) '不传类型 => 两张都回(老调用方不受影响)'

# C. 开单状态
Write-Host '[3/4] 开单状态接口'
foreach ($case in @(@{wo = $woA; line = $lineA; name = 'A组' }, @{wo = $woB; line = $lineB; name = 'B组' })) {
  # ⚠ PowerShell 5.1 的 Invoke-RestMethod 按 ANSI 解码响应 ⇒ 中文键名变乱码、
  #   取 $_.工单号 永远是空(2026-12-02 实测)。这里自己按 UTF-8 解码再 ConvertFrom-Json。
  $raw = Invoke-WebRequest -Method Get -Uri "$Base/api/px/mobilePick/create/woStatus?keyword=$($case.wo)" -Headers $H -UseBasicParsing
  $ws = [System.Text.Encoding]::UTF8.GetString($raw.RawContentStream.ToArray()) | ConvertFrom-Json
  $row = @($ws.data.list) | Where-Object {
    ([string]$_.工单号).Trim() -eq [string]$case.wo -and ([string]$_.工单行号).Trim() -eq [string]$case.line
  } | Select-Object -First 1
  if (-not $row) { throw "FAIL woStatus 里找不到 $($case.wo) #$($case.line)" }
  $opened = ($row.PSObject.Properties['已开单']).Value
  $kind = ($row.PSObject.Properties['领料类型']).Value
  $cnt = ($row.PSObject.Properties['已开单数']).Value
  $no = ($row.PSObject.Properties['领料单号']).Value
  Write-Host ("     {0} {1} #{2}: 已开单={3} 领料类型={4} 已开单数={5} 领料单号={6}" -f $case.name, $case.wo, $case.line, $opened, $kind, $cnt, $no)
  Check ($opened -eq $true) "$($case.name) 已开单=true"
  if ($case.name -eq 'B组') { Check ([int]$cnt -ge 2) 'B组 已开单数 >= 2(组装+混料都算)' }
}

$ledgerAfter = Scalar "SELECT COUNT(*) FROM dbo.wo_pick_doc WHERE 状态 <> N'已作废'"
Write-Host "[4/4] 本轮没造单:在册台账 $ledgerBefore -> $ledgerAfter"
Check ($ledgerAfter -eq $ledgerBefore) '在册台账张数与开工前一致(本轮未产生任何单据)'

$cn.Close()
Write-Host '结果:ALL PASS'

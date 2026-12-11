param()
$ErrorActionPreference = 'Stop'
$base = 'http://36.140.66.163:8090'
$login = Invoke-RestMethod -Uri "$base/api/auth/login" -Method Post -ContentType 'application/json' -Body (@{userName='admin';password='123456'} | ConvertTo-Json)
$H = @{ Authorization = "Bearer $($login.data.token)" }

function Q($panel, $cond, $pageSize = 20) {
  $body = @{ panelCode = $panel; pageNo = 1; pageSize = $pageSize; condition = $cond } | ConvertTo-Json -Depth 6
  try { return Invoke-RestMethod -Uri "$base/api/px/queryFormDataList" -Method Post -ContentType 'application/json' -Headers $H -Body $body -TimeoutSec 30 }
  catch { return @{ error = $_.Exception.Message; detail = $_.ErrorDetails.Message } }
}

"=== 1) 四张《烧结工艺清单》的日期/状态 ==="
foreach ($no in 'MP-2026-12-0016','MP-2026-12-0017','MP-2026-12-0067','MP-2026-12-0069') {
  $r = Q 'RD_MOLD_PROC' @{ '单据编号' = $no } 3
  if ($r.error) { "$no => ERR $($r.error)"; continue }
  $row = $r.data.list | Where-Object { $_.单据编号 -eq $no } | Select-Object -First 1
  if (-not $row) { "$no => 未命中(或被过滤)"; continue }
  "$no | 产品编号=" + $row.产品编号 + " | 单据日期=" + $row.单据日期 + " | 状态=" + $row.单据状态
}

"=== 2) 12 月《烧结工艺清单》全量(看建单节奏) ==="
$r = Q 'RD_MOLD_PROC' @{} 200
if ($r.error) { "ERR $($r.error)" } else {
  "total=" + $r.data.totalSize
  $r.data.list | Where-Object { "$($_.单据编号)" -like 'MP-2026-12-*' } |
    Sort-Object 单据编号 | ForEach-Object { "  " + $_.单据编号 + " | " + $_.单据日期 + " | " + $_.产品编号 + " | " + $_.单据状态 }
}

"=== 3) 首件检验单 12 月是否有任何一张(按单据日期筛) ==="
$r = Q 'QC_FIRST_INSP' @{} 300
if (-not $r.error) {
  ($r.data.list | Where-Object { "$($_.单据编号)" -like 'SJ-2026-12-*' }).Count | ForEach-Object { "SJ-2026-12-* 张数 = $_" }
  ($r.data.list | Where-Object { "$($_.单据编号)" -like 'SJ-2026-11-*' }).Count | ForEach-Object { "SJ-2026-11-* 张数 = $_" }
}

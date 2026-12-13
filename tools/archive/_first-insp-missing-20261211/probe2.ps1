param()
$ErrorActionPreference = 'Stop'
$base = 'http://36.140.66.163:8090'
$login = Invoke-RestMethod -Uri "$base/api/auth/login" -Method Post -ContentType 'application/json' -Body (@{userName='admin';password='123456'} | ConvertTo-Json)
$H = @{ Authorization = "Bearer $($login.data.token)" }

function Q($panel, $cond, $pageSize = 20, $pageNo = 1) {
  $body = @{ panelCode = $panel; pageNo = $pageNo; pageSize = $pageSize; condition = $cond } | ConvertTo-Json -Depth 6
  try { return Invoke-RestMethod -Uri "$base/api/px/queryFormDataList" -Method Post -ContentType 'application/json' -Headers $H -Body $body -TimeoutSec 30 }
  catch { return @{ error = $_.Exception.Message; detail = $_.ErrorDetails.Message } }
}

"=== A) 全库首件检验单(按时间倒序前 15) ==="
$r = Q 'QC_FIRST_INSP' @{} 15
if ($r.error) { "ERR $($r.error) $($r.detail)" } else {
  "total=" + $r.data.totalSize
  $r.data.list | ForEach-Object { "  " + $_.单据编号 + " | 工单 " + $_.工单号 + " #" + $_.工单行号 + " | 单据日期 " + $_.单据日期 + " | 状态 " + $_.单据状态 + " | 产品 " + $_.产品编码 }
}

"=== B) 12 月出的首件检验单(工单号 GD-2026-12-% 之类) ==="
$r = Q 'QC_FIRST_INSP' @{} 200
if (-not $r.error) {
  $dec = $r.data.list | Where-Object { "$($_.单据编号)" -like 'SJ-2026-12-*' -or "$($_.工单号)" -like 'GD-2026-12-*' }
  "命中 " + $dec.Count + " 行"
  $dec | ForEach-Object { "  " + $_.单据编号 + " | 工单 " + $_.工单号 + " #" + $_.工单行号 + " | " + $_.单据日期 + " | " + $_.单据状态 }
}

"=== C) 出货检验(功能) ZC-2026-12-0002 详情 ==="
$r = Q 'QC_PROC_INSP' @{ '单据编号' = 'ZC-2026-12-0002' } 3
if ($r.error) { "ERR $($r.error)" } else { $r.data.list | ForEach-Object { "  单据日期=" + $_.单据日期 + " 检验日期=" + $_.检验日期 + " 工单号=" + $_.工单号 + " 工单行号=" + $_.工单行号 + " 状态=" + $_.单据状态 } }

"=== D) 生产工单列表(取这 5 张的日期/建立) ==="
try {
  $wl = Invoke-RestMethod -Uri "$base/api/px/workOrderList" -Method Post -ContentType 'application/json' -Headers $H -Body (@{} | ConvertTo-Json) -TimeoutSec 60
  $rows = $wl.data
  "返回 " + $rows.Count + " 行"
  $rows | Where-Object { "$($_.工单号)" -like 'GD-2026-12-*' -or "$($_.编号)" -like 'GD-2026-12-*' -or "$($_.单据编号)" -like 'GD-2026-12-*' } | Select-Object -First 10 | ForEach-Object { ($_ | ConvertTo-Json -Compress -Depth 3) }
} catch { "ERR " + $_.Exception.Message + " " + $_.ErrorDetails.Message }

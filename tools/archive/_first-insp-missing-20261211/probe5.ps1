param()
$ErrorActionPreference = 'Stop'
$base = 'http://36.140.66.163:8090'
$login = Invoke-RestMethod -Uri "$base/api/auth/login" -Method Post -ContentType 'application/json' -Body (@{userName='admin';password='123456'} | ConvertTo-Json)
$H = @{ Authorization = "Bearer $($login.data.token)" }

function Q($panel, $cond, $pageSize = 50) {
  $body = @{ panelCode = $panel; pageNo = 1; pageSize = $pageSize; condition = $cond } | ConvertTo-Json -Depth 6
  try { return Invoke-RestMethod -Uri "$base/api/px/queryFormDataList" -Method Post -ContentType 'application/json' -Headers $H -Body $body -TimeoutSec 30 }
  catch { return @{ error = $_.Exception.Message; detail = $_.ErrorDetails.Message } }
}

"=== 1) 出货检验(功能) 12 月全部 ==="
$r = Q 'QC_PROC_INSP' @{} 200
if ($r.error) { "ERR $($r.error)" } else {
  "total=" + $r.data.totalSize
  $r.data.list | Where-Object { "$($_.单据编号)" -like 'ZC-2026-12-*' } |
    ForEach-Object { "  " + $_.单据编号 + " | 工单 " + $_.工单号 + " #" + $_.工单行号 + " | 单据日期 " + $_.单据日期 + " | 报工单号=" + $_.报工单号 + " | 报工数量=" + $_.报工数量 + " | 检验员=" + $_.检验员 + " | 状态 " + $_.单据状态 }
}

"=== 2) ZC-2026-12-0002 单据详情(头) ==="
try {
  $d = Invoke-RestMethod -Uri "$base/api/px/getFormDescriptor?panelCode=QC_PROC_INSP&code=ZC-2026-12-0002" -Headers $H -TimeoutSec 30
  $h = $d.data.head
  if (-not $h) { $h = $d.data.data }
  ($h | ConvertTo-Json -Depth 3 -Compress)
} catch { "ERR " + $_.Exception.Message }

"=== 3) 首件检验单 11 月那 3 张(看口径/来源) ==="
$r = Q 'QC_FIRST_INSP' @{} 200
if (-not $r.error) {
  $r.data.list | Where-Object { "$($_.单据编号)" -like 'SJ-2026-11-*' } |
    ForEach-Object { "  " + $_.单据编号 + " | 工单 " + $_.工单号 + " #" + $_.工单行号 + " | 单据日期 " + $_.单据日期 + " | 报工单号=" + $_.报工单号 + " | 报工数量=" + $_.报工数量 + " | 工序=" + $_.工序 + " | 产品=" + $_.产品编码 + " | 状态 " + $_.单据状态 }
}

"=== 4) 首件检验单可选的工单行(手工入口返回什么) ==="
try {
  $w = Invoke-RestMethod -Uri "$base/api/qc/firstInsp/woLines?pageNo=1&pageSize=20" -Headers $H -TimeoutSec 30
  "totalSize=" + $w.data.totalSize
  $w.data.list | Select-Object -First 20 | ForEach-Object { "  " + $_.工单号 + " #" + $_.工单行号 + " | " + $_.产品编码 + " | " + $_.生产状态 }
} catch { "ERR " + $_.Exception.Message + " " + $_.ErrorDetails.Message }

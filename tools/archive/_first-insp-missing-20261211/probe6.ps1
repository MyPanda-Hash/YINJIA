param()
$ErrorActionPreference = 'Stop'
$base = 'http://36.140.66.163:8090'
$login = Invoke-RestMethod -Uri "$base/api/auth/login" -Method Post -ContentType 'application/json' -Body (@{userName='admin';password='123456'} | ConvertTo-Json)
$H = @{ Authorization = "Bearer $($login.data.token)" }

"=== 功能单明细行数(建单即出会预铺 1PCS 明细;手工选单是空明细) ==="
foreach ($no in 'ZC-2026-12-0002','ZC-2026-12-0003') {
  try {
    $d = Invoke-RestMethod -Uri "$base/api/px/getFormDescriptor?panelCode=QC_PROC_INSP&code=$no" -Headers $H -TimeoutSec 30
    $det = $d.data.detail
    $cnt = 0
    if ($det -and $det.items) { $cnt = @($det.items).Count }
    "  $no => 明细 $cnt 行"
    if ($cnt -gt 0) { @($det.items)[0..([Math]::Min(2,$cnt-1))] | ForEach-Object { "      " + ($_ | ConvertTo-Json -Compress -Depth 2) } }
  } catch { "  $no => ERR " + $_.Exception.Message }
}

"=== 首件检验单手工入口:今天可选的工单行 ==="
try {
  $w = Invoke-RestMethod -Uri "$base/api/qc/firstInsp/woLines?pageNo=1&pageSize=20" -Headers $H -TimeoutSec 30
  "totalSize=" + $w.data.totalSize
  $w.data.list | Select-Object -First 20 | ForEach-Object { "  " + $_.工单号 + " #" + $_.工单行号 + " | " + $_.产品编码 + " | " + $_.生产状态 + " | 可开单=" + $_.可开单 }
} catch { "ERR " + $_.Exception.Message + " " + $_.ErrorDetails.Message }

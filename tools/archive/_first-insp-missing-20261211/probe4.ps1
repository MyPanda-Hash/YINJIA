param()
$ErrorActionPreference = 'Stop'
$base = 'http://36.140.66.163:8090'
$login = Invoke-RestMethod -Uri "$base/api/auth/login" -Method Post -ContentType 'application/json' -Body (@{userName='admin';password='123456'} | ConvertTo-Json)
$H = @{ Authorization = "Bearer $($login.data.token)" }

"=== 工艺清单的审批/归档留痕(能看出建档时刻) ==="
foreach ($no in 'MP-2026-12-0016','MP-2026-12-0017','MP-2026-12-0067','MP-2026-12-0069') {
  try {
    $r = Invoke-RestMethod -Uri "$base/api/px/getApprovalHistory?panelCode=RD_MOLD_PROC&code=$no" -Headers $H -TimeoutSec 20
    "--- $no ---"
    if ($r.data -and $r.data.Count -gt 0) {
      $r.data | ForEach-Object { "   " + ($_ | ConvertTo-Json -Compress -Depth 2) }
    } else { "   (无留痕)" }
  } catch { "--- $no => ERR " + $_.Exception.Message }
}

"=== 出货检验计划(看 1PCS 判据) ==="
$body = @{ panelCode = 'RD_INSP_PLAN'; pageNo = 1; pageSize = 50; condition = @{} } | ConvertTo-Json -Depth 5
try {
  $r = Invoke-RestMethod -Uri "$base/api/px/queryFormDataList" -Method Post -ContentType 'application/json' -Headers $H -Body $body -TimeoutSec 30
  "total=" + $r.data.totalSize
  $r.data.list | ForEach-Object { "  " + $_.单据编号 + " | " + $_.单据日期 + " | 产品 " + $_.产品编号 + " | " + $_.单据状态 }
} catch { "ERR " + $_.Exception.Message }

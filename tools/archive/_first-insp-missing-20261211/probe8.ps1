param()
$ErrorActionPreference = 'Stop'
$base = 'http://36.140.66.163:8090'
$login = Invoke-RestMethod -Uri "$base/api/auth/login" -Method Post -ContentType 'application/json' -Body (@{userName='admin';password='123456'} | ConvertTo-Json)
$H = @{ Authorization = "Bearer $($login.data.token)" }

"=== 用首件单自己的取清单接口验一遍(foldProcNo 为空=判据取不到清单) ==="
foreach ($dm in 'C-78-11','C-78-10','S022-3','B-34-04','A-32-25') {
  try {
    $r = Invoke-RestMethod -Uri "$base/api/qc/firstInsp/fromMoldProc?productCode=$dm" -Headers $H -TimeoutSec 25
    $rows = @($r.data.rows)
    "  $dm => moldProcNo=" + $r.data.moldProcNo + " | 明细行 " + $rows.Count
  } catch { "  $dm => ERR " + $_.Exception.Message }
}

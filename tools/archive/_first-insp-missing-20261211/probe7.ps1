param()
$ErrorActionPreference = 'Stop'
$base = 'http://36.140.66.163:8090'
$login = Invoke-RestMethod -Uri "$base/api/auth/login" -Method Post -ContentType 'application/json' -Body (@{userName='admin';password='123456'} | ConvertTo-Json)
$H = @{ Authorization = "Bearer $($login.data.token)" }

"=== 出货检验计划(按产品取,含检查频率) ==="
foreach ($dm in 'A-32-25','B-34-04','S022-3','C-78-11','C-78-10') {
  try {
    $r = Invoke-RestMethod -Uri "$base/api/qc/inspPlan/fromShipPlan?productCode=$dm" -Headers $H -TimeoutSec 25
    $rows = $r.data.rows
    $freqs = ($rows | ForEach-Object { $_.检查频率 }) -join ' | '
    "$dm => 计划 " + ($r.data.planNo) + " | 明细 " + @($rows).Count + " 行 | 频率: " + $freqs
  } catch { "$dm => ERR " + $_.Exception.Message }
}

param()
$ErrorActionPreference = 'Stop'
$base = 'http://36.140.66.163:8090'
$login = Invoke-RestMethod -Uri "$base/api/auth/login" -Method Post -ContentType 'application/json' -Body (@{userName='admin';password='123456'} | ConvertTo-Json)
$H = @{ Authorization = "Bearer $($login.data.token)" }

function Trail($panel, $code) {
  try {
    $r = Invoke-RestMethod -Uri "$base/api/px/getApprovalHistory?panelCode=$panel&code=$code" -Headers $H -TimeoutSec 60
    $out = @()
    foreach ($a in $r.data) {
      $t = [datetime]::ParseExact($a.createTime, 'yyyy-MM-dd HH:mm:ss', $null)
      $out += ("{0} {1} (UTC {2})" -f $a.action, $t.AddHours(8).ToString('yyyy-MM-dd HH:mm'), $a.createTime)
    }
    return ($out -join ' ; ')
  } catch { return 'ERR ' + $_.Exception.Message }
}

"=== 烧结工艺清单 归档时刻(已换算成本地时间) ==="
foreach ($no in 'MP-2026-12-0016','MP-2026-12-0017','MP-2026-12-0067','MP-2026-12-0069') {
  "  $no => " + (Trail 'RD_MOLD_PROC' $no)
}

"=== 出货检验计划 归档时刻(本地) ==="
foreach ($no in 'IP-2026-12-0003','IP-2026-12-0004') {
  "  $no => " + (Trail 'RD_INSP_PLAN' $no)
}

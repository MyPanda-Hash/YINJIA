param()
$ErrorActionPreference = 'Stop'
$base = 'http://36.140.66.163:8090'
$login = Invoke-RestMethod -Uri "$base/api/auth/login" -Method Post -ContentType 'application/json' -Body (@{userName='admin';password='123456'} | ConvertTo-Json)
$tok = $login.data.token
$H = @{ Authorization = "Bearer $tok" }

function Q($panel, $cond, $pageSize = 20) {
  $body = @{ panelCode = $panel; pageNo = 1; pageSize = $pageSize; condition = $cond } | ConvertTo-Json -Depth 6
  try {
    $r = Invoke-RestMethod -Uri "$base/api/px/queryFormDataList" -Method Post -ContentType 'application/json' -Headers $H -Body $body -TimeoutSec 30
    return $r
  } catch {
    return @{ error = $_.Exception.Message; detail = $_.ErrorDetails.Message }
  }
}

"=== A) 首件检验单(这些工单号) ==="
foreach ($wo in 'GD-2026-12-0002','GD-2026-12-0003','GD-2026-12-0004','GD-2026-12-0005') {
  $r = Q 'QC_FIRST_INSP' @{ '工单号' = $wo } 5
  if ($r.error) { "$wo => ERR $($r.error) $($r.detail)" ; continue }
  $rows = $r.data.list
  "$wo => 命中 $($rows.Count) 张" + $(if ($rows.Count -gt 0) { " 单号: " + (($rows | ForEach-Object { $_.单据编号 + '(' + $_.单据状态 + ')' }) -join ', ') } else { '' })
}

"=== B) 出货检验(功能)(对照) ==="
foreach ($wo in 'GD-2026-12-0002','GD-2026-12-0003','GD-2026-12-0004','GD-2026-12-0005') {
  $r = Q 'QC_PROC_INSP' @{ '工单号' = $wo } 5
  if ($r.error) { "$wo => ERR $($r.error) $($r.detail)"; continue }
  $rows = $r.data.list
  "$wo => 命中 $($rows.Count) 张" + $(if ($rows.Count -gt 0) { " 单号: " + (($rows | ForEach-Object { $_.单据编号 + '(' + $(if ($_.单据状态) { $_.单据状态 } else { '草稿?' }) + ')' }) -join ', ') } else { '' })
}

"=== C) 烧结工艺清单(按产品编号) ==="
foreach ($dm in 'C-78-11','C-78-10','S022-3','A-32','B-34-04') {
  $r = Q 'RD_MOLD_PROC' @{ '产品编号' = $dm } 5
  if ($r.error) { "$dm => ERR $($r.error) $($r.detail)"; continue }
  $rows = $r.data.list
  "$dm => 命中 $($rows.Count) 张" + $(if ($rows.Count -gt 0) { " 单号: " + (($rows | ForEach-Object { $_.单据编号 + ' / 产品编号=' + $_.产品编号 }) -join ', ') } else { '' })
}

"=== D) 烧结工艺清单(产品编号带 -tb) ==="
foreach ($dm in 'C-78-11-tb','C-78-10-tb','S022-3-tb','A-32-tb','B-34-04-tb') {
  $r = Q 'RD_MOLD_PROC' @{ '产品编号' = $dm } 5
  if ($r.error) { "$dm => ERR $($r.error)"; continue }
  "$dm => 命中 $($r.data.list.Count) 张"
}

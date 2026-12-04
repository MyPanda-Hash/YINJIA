# guard-test.ps1 - 工艺路线「在用不许改工序」闸门的复跑脚本(2026-12-04)
#
# 用法(仓库根):
#   powershell -ExecutionPolicy Bypass -File tools\archive\_route-inuse-guard-20261204\guard-test.ps1
#   ① ② 默认就跑;③~⑥ 需要先按 README §2 备好自测路线与"在用"引用,加 -WithFixture 才跑。
#
# 前提:本机 8090 在跑(新包),登录工厂 YJ_TEST = 测试账套。
param(
  [string]$Base = 'http://127.0.0.1:8090',
  [string]$Account = 'admin',
  [string]$Pass = '123456',
  [string]$Factory = 'YJ_TEST',
  [string]$InUseRoute = 'GY-CB-STD',
  [string]$FreeRoute = 'GY-001',
  [switch]$WithFixture,
  [string]$FixtureRoute = 'GY-TEST-GUARD'
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$login = Invoke-RestMethod -Uri "$Base/api/auth/login" -Method Post -ContentType 'application/json; charset=utf-8' `
  -Body ([System.Text.Encoding]::UTF8.GetBytes("{`"userName`":`"$Account`",`"password`":`"$Pass`",`"factory`":`"$Factory`"}")) -TimeoutSec 20
$H = @{ Authorization = "Bearer $($login.data.token)" }

function Call([string]$Panel, [string]$Button, [hashtable]$Form) {
  $json = @{ panelCode = $Panel; buttonName = $Button; formData = $Form } | ConvertTo-Json -Depth 8 -Compress
  try {
    $r = Invoke-WebRequest -Uri "$Base/api/px/callButton" -Method Post -Headers $H `
      -ContentType 'application/json; charset=utf-8' -Body ([System.Text.Encoding]::UTF8.GetBytes($json)) `
      -TimeoutSec 30 -UseBasicParsing
    $msg = ''
    try { $msg = ($r.Content | ConvertFrom-Json).message } catch { $msg = $r.Content }
    return [pscustomobject]@{ Status = [int]$r.StatusCode; Message = [string]$msg }
  } catch {
    $resp = $_.Exception.Response
    $code = 0
    $txt = ''
    try { $code = [int]$resp.StatusCode } catch {}
    try { $sr = New-Object System.IO.StreamReader($resp.GetResponseStream()); $txt = $sr.ReadToEnd() } catch {}
    $msg = $txt
    try { $msg = ($txt | ConvertFrom-Json).message } catch {}
    return [pscustomobject]@{ Status = $code; Message = [string]$msg }
  }
}

$script:failed = 0
function Check([string]$Name, [string]$Expect, $Got) {
  $ok = if ($Expect -eq '409') { $Got.Status -eq 409 } else { $Got.Status -eq 200 }
  $flag = if ($ok) { '[PASS]' } else { '[FAIL]' }
  Write-Host ("{0} {1} -> {2} {3}" -f $flag, $Name, $Got.Status, $Got.Message)
  if (-not $ok) { $script:failed++ }
}

Check "① 弃审在用路线 $InUseRoute" '409' (Call 'ROUTE' '弃审' @{ '编号' = $InUseRoute })
Check "②a 审核没用过的路线 $FreeRoute" '200' (Call 'ROUTE' '审核' @{ '编号' = $FreeRoute })
Check "②b 弃审没用过的路线 $FreeRoute" '200' (Call 'ROUTE' '弃审' @{ '编号' = $FreeRoute })

if ($WithFixture) {
  $i1 = @{ '工序编码' = 'OP-CX'; '工序名称' = '成型'; '计划数量换算率' = 1; '工序序列' = 1 }
  $i2 = @{ '工序编码' = 'OP-QT'; '工序名称' = '切炭'; '计划数量换算率' = 1; '工序序列' = 2 }
  $i3 = @{ '工序编码' = 'OP-ZZ'; '工序名称' = '组装'; '计划数量换算率' = 1; '工序序列' = 3 }
  $i2b = @{ '工序编码' = 'OP-QT'; '工序名称' = '切炭'; '计划数量换算率' = 1.5; '工序序列' = 2 }
  $i2c = @{ '工序编码' = 'OP-QT'; '工序名称' = '切炭X'; '计划数量换算率' = 1; '工序序列' = 2 }
  function SaveFixture($items) {
    Call 'ROUTE' '保存' @{ '编号' = $FixtureRoute; '工艺路线编码' = $FixtureRoute; '工艺路线名称' = '闸门自测(用完即删)'; detail = @{ items = $items } }
  }
  Check '③ 在用 + 工序没改(放行)' '200' (SaveFixture @($i1, $i2))
  Check '④ 在用 + 加一道(拦)' '409' (SaveFixture @($i1, $i2, $i3))
  Check '⑤ 在用 + 改换算率(拦)' '409' (SaveFixture @($i1, $i2b))
  Check '⑥ 在用 + 改工序名(拦)' '409' (SaveFixture @($i1, $i2c))
}

if ($script:failed -gt 0) {
  Write-Host "RESULT: FAIL ($($script:failed) 项)"
  exit 1
}
Write-Host 'RESULT: PASS'

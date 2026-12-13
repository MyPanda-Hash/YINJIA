# 扫码混料「已投 / 剩余应投」按实投计算的**端到端验证**(2026-12-10)
#
# 做三件事,全部只动 HSDZ_MES_TEST:
#   ① 造数:给 GD-2026-12-0017 #1 造 3 行混料清单(A-32-32,排产 100 ⇒ 整单应投 20.6kg);
#   ② 走真接口:登录(YJ_TEST)→ 扫 3 种料(**实投故意与计划不同**:5.5 / 3.2 / 1.8 = 10.5kg)
#      → 提交本锅(最大混料重量 10) → 再取 task/doc;
#   ③ 断言:已投合计 = 10.5(实投,不是计划 10)、剩余 = 10.1(20.6 − 10.5,不是 10.6),
#      提交回包/单据上的本锅重量与配料批次号正常;最后清场(删混料行 + BOM)并打印残留。
#
# 用法(仓库根,8090 已用新 jar 起好):
#   pwsh -File tools\archive\_mix-actual-remain-20261210\e2e.ps1
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$root = Split-Path -Parent (Split-Path -Parent (Split-Path -Parent $PSScriptRoot))
Set-Location $root
$env:JAVA_HOME = if ($env:JAVA_HOME) { $env:JAVA_HOME } else { 'C:\Users\vigna\.jdks\ms-25.0.4' }
$env:Path = "$env:JAVA_HOME\bin;$env:Path"

$base = 'http://127.0.0.1:8090/api'
$wo = 'GD-2026-12-0017'
$line = 1
$pass = 0; $fail = 0
function ok($m) { $script:pass++; Write-Host "  [PASS] $m" -ForegroundColor Green }
function bad($m) { $script:fail++; Write-Host "  [FAIL] $m" -ForegroundColor Red }
function near($what, $expect, $got, $tol = 0.0001) {
  if ($null -eq $got) { bad "$what :期望 $expect,实际 null"; return }
  if ([Math]::Abs([double]$expect - [double]$got) -le $tol) { ok "$what = $got" } else { bad "$what :期望 $expect,实际 $got" }
}
function postJson($url, $obj, $headers) {
  $json = $obj | ConvertTo-Json -Compress -Depth 5
  $bytes = [System.Text.Encoding]::UTF8.GetBytes($json)
  Invoke-RestMethod -Uri $url -Method Post -ContentType 'application/json; charset=utf-8' -Body $bytes -Headers $headers -TimeoutSec 30
}
function getJson($url, $headers) { Invoke-RestMethod -Uri $url -Method Get -Headers $headers -TimeoutSec 30 }

Write-Host '== ① 造数(HSDZ_MES_TEST):A-32-32 的混料清单 ==' -ForegroundColor Cyan
java '-Dstdout.encoding=UTF-8' -cp 'tools\lib\mssql-jdbc.jar' 'tools\archive\_mix-actual-remain-20261210\_E2eData.java' seed
if ($LASTEXITCODE -ne 0) { throw '造数失败' }

try {
  Write-Host '== ② 登录(登录工厂 YJ_TEST)+ 走真接口 ==' -ForegroundColor Cyan
  $login = postJson "$base/auth/login" @{ userName = 'admin'; password = '123456'; factory = 'YJ_TEST' } @{}
  if ($login.code -ne 200) { throw "登录失败:$($login.message)" }
  $h = @{ Authorization = "Bearer $($login.data.token)" }
  Write-Host "  登录成功:$($login.data.user.userName) / $($login.data.user.factory)"

  $t0 = (getJson "$base/px/mix/task?orderNo=$wo&lineNo=$line&maxWeight=0" $h).data
  near '整单应投合计(kg)' 20.6 $t0.整单应投合计
  near '已投合计(还没投)' 0 $t0.已投合计
  near '剩余应投合计(还没投)' 20.6 $t0.剩余应投合计
  near '本锅混料重量(没填最大重量=剩余全部)' 20.6 $t0.本批混料重量

  $mats = @(
    @{ 物料编号 = 'A-32-26'; 物料名称 = '载银颗粒碳'; 物料批次 = 'B-A32-2610'; 实际用量 = 5.5 },
    @{ 物料编号 = 'AGC-2040'; 物料名称 = '颗粒载银炭'; 物料批次 = 'B-AGC-0910'; 实际用量 = 3.2 },
    @{ 物料编号 = 'A-57-01'; 物料名称 = '压电抑菌陶瓷球'; 物料批次 = 'B-A57-1210'; 实际用量 = 1.8 }
  )
  foreach ($m in $mats) {
    $r = postJson "$base/px/mix/scan" (@{ 工单号 = $wo; 工单行号 = $line } + $m + @{ 最大混料重量 = 10 }) $h
    if ($r.code -ne 200) { throw "扫料失败($($m.物料编号)):$($r.message)" }
    near "扫料 $($m.物料编号) 实投" $m.实际用量 $r.data.实际用量
  }

  # 本批应投(计划口径)合计 = 10(最大混料重量),实投合计 10.5 —— 两者故意不同
  $t1 = (getJson "$base/px/mix/task?orderNo=$wo&lineNo=$line&maxWeight=10" $h).data
  $sumPlan = ($t1.明细 | Measure-Object -Property 本批应投 -Sum).Sum
  $sumActual = ($t1.明细 | Measure-Object -Property 实投 -Sum).Sum
  near '本批应投合计(计划,按最大混料重量 10 折算)' 10 $sumPlan
  near '本批实投合计(电子秤)' 10.5 $sumActual

  $save = postJson "$base/px/mix/save" @{
    工单号 = $wo; 工单行号 = $line; 最大混料重量 = 10;
    开始时间 = '2026-12-10 09:00'; 结束时间 = '2026-12-10 09:30'; 转速 = '1200'; 物料水分 = '8.5%'
  } $h
  if ($save.code -ne 200) { throw "提交失败:$($save.message)" }
  Write-Host "  已提交:$($save.data.单据编号) / 配料批次号 $($save.data.配料批次号) / 第 $($save.data.混料批次) 锅"
  near '提交回包:本锅重量(计划)' 10 $save.data.混料重量
  near '提交回包:剩余应投合计(按实投重算 20.6−10.5)' 10.1 $save.data.剩余应投合计
  if ($save.data.是否混完 -eq $false) { ok '提交回包:是否混完 = false' } else { bad '提交回包:是否混完 应为 false' }

  Write-Host '== ③ 断言:提交后页面拿到的数 ==' -ForegroundColor Cyan
  $t2 = (getJson "$base/px/mix/task?orderNo=$wo&lineNo=$line&maxWeight=10" $h).data
  near '整单应投合计' 20.6 $t2.整单应投合计
  near '已投合计(实投 5.5+3.2+1.8,不是计划 10)' 10.5 $t2.已投合计
  near '剩余应投合计(20.6−10.5,不是 20.6−10=10.6)' 10.1 $t2.剩余应投合计
  if ([Math]::Abs([double]$t2.已投合计 - 10.0) -lt 0.0001) { bad '已投合计 仍等于计划量 10(没生效)' } else { ok '已投合计 不是计划量 10' }
  near '本锅混料重量(填了 10)' 10 $t2.本批混料重量
  near '已混批次' 1 $t2.已混批次
  $row0 = $t2.明细 | Where-Object { $_.物料编号 -eq 'A-32-26' }
  near 'A-32-26 已投 = 实投 5.5' 5.5 $row0.已投
  near 'A-32-26 剩余 = 10.3−5.5' 4.8 $row0.剩余应投

  $doc = (getJson "$base/px/mix/doc?docNo=$($save.data.单据编号)" $h).data
  near '单据:本锅混料重量(计划口径)' 10 $doc.混料重量
  near '单据:实投合计' 10.5 (($doc.明细 | Measure-Object -Property 实投重量 -Sum).Sum)
  if ($doc.配料批次号) { ok "单据配料批次号 = $($doc.配料批次号)" } else { bad '单据没有配料批次号' }
}
finally {
  Write-Host '== 清场:删本轮混料行 + 验证 BOM ==' -ForegroundColor Cyan
  java '-Dstdout.encoding=UTF-8' -cp 'tools\lib\mssql-jdbc.jar' 'tools\archive\_mix-actual-remain-20261210\_E2eData.java' clean
}

Write-Host ''
if ($fail -eq 0) { Write-Host "RESULT: PASS $pass/$($pass + $fail)" -ForegroundColor Green }
else { Write-Host "RESULT: FAIL $fail 项(通过 $pass)" -ForegroundColor Red; exit 1 }

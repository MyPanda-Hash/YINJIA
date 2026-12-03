$ErrorActionPreference = 'Continue'
$ProgressPreference = 'SilentlyContinue'
$login = @{ userName='admin'; password='123456'; factory='YJ_TEST' } | ConvertTo-Json
$r = (Invoke-WebRequest -Uri 'http://127.0.0.1:8090/api/auth/login' -Method Post -ContentType 'application/json; charset=utf-8' -Body ([System.Text.Encoding]::UTF8.GetBytes($login)) -TimeoutSec 25).Content | ConvertFrom-Json
$h = @{ Authorization = "Bearer $($r.data.token)"; 'Content-Type' = 'application/json; charset=utf-8' }

function Call($label, $panel, $button, $form) {
  $body = @{ panelCode = $panel; buttonName = $button; formData = $form; buttonParam = @{} } | ConvertTo-Json -Depth 8
  try {
    $resp = Invoke-WebRequest -Uri 'http://127.0.0.1:8090/api/px/callButton' -Method Post -Headers $h -Body ([System.Text.Encoding]::UTF8.GetBytes($body)) -TimeoutSec 30
    $j = $resp.Content | ConvertFrom-Json
    Write-Output ("[OK ] {0} -> HTTP {1} code={2} msg={3}" -f $label, $resp.StatusCode, $j.code, $j.message)
  } catch {
    $detail = ''
    if ($_.ErrorDetails -and $_.ErrorDetails.Message) { $detail = $_.ErrorDetails.Message }
    Write-Output ("[ERR] {0} -> {1} :: {2}" -f $label, $_.Exception.Message, $detail)
  }
}

Write-Output '=== ① 空明细保存(只带编号,没有 detail)应被后端拒绝 ==='
Call '保存 IJ-2026-99-0002(载荷无明细)' 'QC_INSP' '提交' @{ 编号 = 'IJ-2026-99-0002' }

Write-Output '=== ② 正常保存(带那 1 行明细)应通过 ==='
Call '保存 IJ-2026-99-0002(带 detail)' 'QC_INSP' '提交' @{
  编号 = 'IJ-2026-99-0002'; 单据日期 = '2026-12-05'; 供应商 = '护栏测试供应商'; 供应商代码 = 'TEST'
  批次号 = '20261205'; 暂收单号 = 'SL-2026-99-0001'; 检验类型 = '抽检'
  detail = @{ items = @(@{ id = 357; 物料编码 = 'Y-XC-2040'; 物料名称 = '方解石(20-40目）'; 送检数量 = 10; 合格数量 = 10; 不合格数量 = 0; 批次号 = '20261205' }) }
}

Write-Output '=== ③ 作废暂收单(下游 检验单 → 采购入库单 都还活着)应被拒绝,且列出最下游 ==='
Call '删除 SL-2026-99-0001' 'QC_RECV' '删除' @{ 编号 = 'SL-2026-99-0001' }

Write-Output '=== ④ 作废检验单(下游 采购入库单 还活着)应被拒绝 ==='
Call '删除 IJ-2026-99-0002' 'QC_INSP' '删除' @{ 编号 = 'IJ-2026-99-0002' }

Write-Output '=== ⑤ 作废采购入库单(最下游、无下游)应通过 ==='
Call '删除 PI-2026-99-0003' 'PURCHASE_IN' '删除' @{ 编号 = 'PI-2026-99-0003' }

Write-Output '=== ⑥ 再作废检验单(下游已作废)应通过 ==='
Call '删除 IJ-2026-99-0002(下游已作废)' 'QC_INSP' '删除' @{ 编号 = 'IJ-2026-99-0002' }

Write-Output '=== ⑦ 再作废暂收单(下游检验单已作废、入库单已作废)应通过 ==='
Call '删除 SL-2026-99-0001(下游已作废)' 'QC_RECV' '删除' @{ 编号 = 'SL-2026-99-0001' }

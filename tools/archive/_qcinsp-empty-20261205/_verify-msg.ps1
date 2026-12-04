$ErrorActionPreference = 'Continue'
$ProgressPreference = 'SilentlyContinue'
$login = @{ userName='admin'; password='123456'; factory='YJ_TEST' } | ConvertTo-Json
$r = (Invoke-WebRequest -Uri 'http://127.0.0.1:8090/api/auth/login' -Method Post -ContentType 'application/json; charset=utf-8' -Body ([System.Text.Encoding]::UTF8.GetBytes($login)) -TimeoutSec 25).Content | ConvertFrom-Json
$h = @{ Authorization = "Bearer $($r.data.token)" }

function CallMsg($label, $panel, $button, $form) {
  $body = @{ panelCode = $panel; buttonName = $button; formData = $form; buttonParam = @{} } | ConvertTo-Json -Depth 8
  try {
    $resp = Invoke-WebRequest -Uri 'http://127.0.0.1:8090/api/px/callButton' -Method Post -Headers $h -Body ([System.Text.Encoding]::UTF8.GetBytes($body)) -ContentType 'application/json; charset=utf-8' -TimeoutSec 30
    Write-Output ("--- {0}  ==> HTTP {1}" -f $label, $resp.StatusCode)
    Write-Output $resp.Content
  } catch {
    $status = ''
    if ($_.Exception.Response) { $status = [int]$_.Exception.Response.StatusCode }
    $txt = ''
    if ($_.Exception.Response) {
      $sr = New-Object System.IO.StreamReader($_.Exception.Response.GetResponseStream(), [System.Text.Encoding]::UTF8)
      $txt = $sr.ReadToEnd()
    }
    Write-Output ("--- {0}  ==> HTTP {1}" -f $label, $status)
    Write-Output $txt
  }
}

CallMsg '空明细保存 IJ-2026-99-0012' 'QC_INSP' '提交' @{ 编号 = 'IJ-2026-99-0012' }
CallMsg '作废暂收单 SL-2026-99-0011(下游 检验+入库 都活着)' 'QC_RECV' '删除' @{ 编号 = 'SL-2026-99-0011' }
CallMsg '作废检验单 IJ-2026-99-0012(下游 入库单 活着)' 'QC_INSP' '删除' @{ 编号 = 'IJ-2026-99-0012' }

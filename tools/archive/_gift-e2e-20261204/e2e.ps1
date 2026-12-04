param(
  [switch]$Cleanup
)
# 2026-12-04 全流程验证(本地 8090 → 金蝶测试沙箱):
#   ① 手工建一张采购入库单:正常行(有价) + 赠品行(采购订单行号 0 / 单价 0 / 是否赠品=是)
#   ② 审核 → ③ 转ERP   验证「赠品行带 is_free=1 能被金蝶收下」
# 用法:
#   powershell -ExecutionPolicy Bypass -File tools\archive\_gift-e2e-20261204\e2e.ps1
#   powershell -ExecutionPolicy Bypass -File tools\archive\_gift-e2e-20261204\e2e.ps1 -Cleanup
$ErrorActionPreference = 'Stop'
$base = 'http://127.0.0.1:8090'

function Post($path, $obj, $token) {
  $json = $obj | ConvertTo-Json -Depth 12 -Compress
  $h = @{ 'Content-Type' = 'application/json' }
  if ($token) { $h['Authorization'] = "Bearer $token" }
  try {
    return Invoke-RestMethod -Uri "$base$path" -Method Post -Headers $h -Body ([Text.Encoding]::UTF8.GetBytes($json)) -TimeoutSec 120
  } catch {
    $resp = $_.Exception.Response
    if ($resp) {
      $sr = New-Object IO.StreamReader($resp.GetResponseStream())
      $body = $sr.ReadToEnd()
      return [pscustomobject]@{ code = 500; msg = "HTTP $([int]$resp.StatusCode): $body" }
    }
    return [pscustomobject]@{ code = 500; msg = $_.Exception.Message }
  }
}

$login = Post '/api/auth/login' @{ userName = 'admin'; password = '123456' } $null
if ($login.code -ne 200) { throw "登录失败: $($login | ConvertTo-Json -Compress)" }
$token = $login.data.token

$docNo = $null
if (-not $Cleanup) {
  $batch = 'E2E' + (Get-Date -Format 'MMddHHmm')
  $formData = @{
    单据日期   = (Get-Date -Format 'yyyy-MM-dd')
    供应商    = '惠州市双喜科技有限公司'
    供应商编码  = 'YJ-SX'
    采购订单号  = 'YJ-20261111-06'
    批次号    = $batch
    detail  = @{
      items = @(
        @{ 存货编码 = 'YJ-SX-003-1'; 存货名称 = '端盖'; 规格型号 = 'FLP复合上盖'; 实收数量 = 150; 计量单位 = '个'
           单价 = 0.285; 含税单价 = 0.285; 仓库 = '华北工控仓'; 采购订单行号 = 3; 源单编号 = 'YJ-20261111-06'
           批次号 = $batch; 是否来料检验 = '是'; 特采 = '否' },
        @{ 存货编码 = 'YJ-SX-003-1'; 存货名称 = '端盖'; 规格型号 = 'FLP复合上盖'; 实收数量 = 20; 计量单位 = '个'
           单价 = 0; 含税单价 = 0; 金额 = 0; 赠品数量 = 20; 是否赠品 = '是'; 采购订单行号 = 0
           仓库 = '华北工控仓'; 源单编号 = 'YJ-20261111-06'; 批次号 = $batch; 是否来料检验 = '是'; 特采 = '否' }
      )
    }
  }
  $save = Post '/api/px/callButton' @{ panelCode = 'PURCHASE_IN'; buttonName = '保存为草稿'; formData = $formData } $token
  if ($save.code -ne 200) { throw "建单失败: $($save | ConvertTo-Json -Depth 8 -Compress)" }
  $docNo = $save.data.'编号'
  Write-Host "[1] 建单 OK 单号=$docNo"

  $audit = Post '/api/px/callButton' @{ panelCode = 'PURCHASE_IN'; buttonName = '审核'; formData = @{ '编号' = $docNo } } $token
  Write-Host "[2] 审核: $($audit.code) $($audit.msg)"
  if ($audit.code -ne 200) { exit 1 }

  $push = Post '/api/px/callButton' @{ panelCode = 'PURCHASE_IN'; buttonName = '转ERP'; formData = @{ '编号' = $docNo } } $token
  Write-Host "[3] 转ERP: $($push.code)"
  $msg = if ($push.data -is [hashtable]) { $push.data.message } else { $push.data.message }
  Write-Host "    message = $msg"
  if ($push.code -ne 200) { Write-Host "    msg = $($push.msg)"; exit 1 }
  Write-Host "    ERP单号 = $($push.data.'ERP单号')"
  Set-Content -Path (Join-Path $PSScriptRoot 'last-doc.txt') -Value $docNo -Encoding UTF8
} else {
  $docNo = (Get-Content (Join-Path $PSScriptRoot 'last-doc.txt') -Raw).Trim()
  $un = Post '/api/px/callButton' @{ panelCode = 'PURCHASE_IN'; buttonName = '弃审'; formData = @{ '编号' = $docNo } } $token
  Write-Host "[cleanup] 弃审 $docNo : $($un.code) $($un.msg)"
  $del = Post '/api/px/callButton' @{ panelCode = 'PURCHASE_IN'; buttonName = '删除'; formData = @{ '编号' = $docNo } } $token
  Write-Host "[cleanup] 删除 $docNo : $($del.code) $($del.msg)"
  if ($del.code -ne 200) {
    $del2 = Post '/api/px/deleteForms' @{ panelCode = 'PURCHASE_IN'; rowCodes = @($docNo) } $token
    Write-Host "[cleanup] deleteForms: $($del2.code) $($del2.msg)"
  }
}

# 读 test 目录行 id,调用真实按钮接口「删除记录」
param(
    [int]$CatalogRowId,
    [string]$BaseUrl = 'http://127.0.0.1:8091',
    [string]$UserName = 'admin',
    [string]$Password = '123456'
)
$ErrorActionPreference = 'Stop'

$login = Invoke-RestMethod -Uri "$BaseUrl/api/auth/login" -Method Post -ContentType 'application/json' `
    -Body (@{ userName = $UserName; password = $Password } | ConvertTo-Json)
$token = $login.data.token
$headers = @{ Authorization = "Bearer $token" }

$body = @{
    panelCode  = 'QC_CATALOG'
    buttonName = '删除记录'
    formData   = @{ 编号 = 'JYML-2026-10-0001'; id = $CatalogRowId }
    buttonParam = @{}
} | ConvertTo-Json -Depth 6

try {
    Invoke-RestMethod -Uri "$BaseUrl/api/px/callButton" -Method Post -ContentType 'application/json' `
        -Headers $headers -Body $body | ConvertTo-Json -Depth 6
} catch {
    "HTTP $($_.Exception.Response.StatusCode.value__)"
    $_.ErrorDetails.Message
}

# fetch-payloads.ps1 — 从**正在跑的后端**取三张真实单据的纸面载荷(其他领料 / 生产退料 / 其他退料)
#   为什么要真数据:这三张单的明细是 OtherSlipController 按单号取的,纸上有没有物料编码
#   取决于它返回的行里有没有「物料编码」键 —— 合成数据证明不了这一点。
#
#   用法:powershell -NoProfile -ExecutionPolicy Bypass -File tools\archive\_slip-material-code-20261203\fetch-payloads.ps1
#   产出:同目录 payload-OTHER_PICK.json / payload-MAT_RET.json / payload-OTHER_RET.json
param(
    [string]$Base = 'http://127.0.0.1:8090',
    [string]$Factory = 'YJ_TEST'
)
$ErrorActionPreference = 'Stop'
$dir = $PSScriptRoot

function Api($Method, $Path, $BodyJson, $Token) {
    $id = [guid]::NewGuid().ToString('N')
    $req = Join-Path $dir "_req_$id.json"; $res = Join-Path $dir "_res_$id.json"
    $cargs = @('-s', '-X', $Method, "$Base$Path", '-o', $res)
    if ($Token) { $cargs += @('-H', "Authorization: Bearer $Token") }
    if ($BodyJson) {
        [System.IO.File]::WriteAllText($req, $BodyJson, (New-Object System.Text.UTF8Encoding($false)))
        $cargs += @('-H', 'Content-Type: application/json', '--data-binary', "@$req")
    }
    & curl.exe @cargs 2>$null | Out-Null
    $raw = if (Test-Path $res) { [System.IO.File]::ReadAllText($res, [System.Text.Encoding]::UTF8) } else { '' }
    Remove-Item $req, $res -Force -ErrorAction SilentlyContinue
    return ($raw | ConvertFrom-Json)
}

$login = Api 'POST' '/api/auth/login' ('{"userName":"admin","password":"123456","factory":"' + $Factory + '"}') $null
if ($login.code -ne 200) { throw "登录失败: $($login.message)" }
$token = $login.data.token
Write-Host ("[OK] 已登录 factory={0}" -f $Factory)

function DocList($panel) {
    $list = Api 'POST' '/api/px/slip/list' ('{"面板":"' + $panel + '","上限":50}') $token
    if ($list.code -ne 200) { throw "$panel 列表失败: $($list.message)" }
    # 行数多的优先:纸上行数越多,越能看出「每一行都带编码」而不是只有第一行带
    return @($list.data.list | Sort-Object -Property 行数 -Descending)
}

function RowsOf($panel, $no) {
    $r = Api 'POST' '/api/px/slip/rows' ('{"面板":"' + $panel + '","单据编号":"' + $no + '"}') $token
    if ($r.code -ne 200) { Write-Host ("  [skip] {0} {1}: {2}" -f $panel, $no, $r.message); return $null }
    return $r.data
}

$found = @{}

# ① 其他领料 = OTHER_OUT(最近一张有明细的)
foreach ($d in (DocList 'OTHER_OUT')) {
    if ($d.行数 -lt 1) { continue }
    $data = RowsOf 'OTHER_OUT' $d.单据编号
    if ($data) { $found['OTHER_PICK'] = $data; break }
}

# ② / ③ MATERIAL_RET 一张面板装两种单(靠头上有没有工单号区分):
#     带 加工单号 = 生产退料(手机扫码退料写的);不带 = 其他退料
foreach ($d in (DocList 'MATERIAL_RET')) {
    if ($d.行数 -lt 1) { continue }
    $data = RowsOf 'MATERIAL_RET' $d.单据编号
    if (-not $data) { continue }
    if ([string]::IsNullOrWhiteSpace([string]$data.工单号)) {
        if (-not $found.ContainsKey('OTHER_RET')) { $found['OTHER_RET'] = $data }
    } else {
        if (-not $found.ContainsKey('MAT_RET')) { $found['MAT_RET'] = $data }
    }
    if ($found.ContainsKey('OTHER_RET') -and $found.ContainsKey('MAT_RET')) { break }
}

foreach ($k in @('OTHER_PICK', 'MAT_RET', 'OTHER_RET')) {
    if (-not $found.ContainsKey($k)) { Write-Host ("[MISS] " + $k); continue }
    $data = $found[$k]
    $rows = @($data.明细)
    $withCode = @($rows | Where-Object { ($_.PSObject.Properties.Name -contains '物料编码') -and $_.物料编码 }).Count
    Write-Host ("[{0}] {1}  行数={2}  带物料编码={3}  工单号='{4}'" -f `
        $k, [string]$data.单据编号, $rows.Count, $withCode, [string]$data.工单号)
    $p = Join-Path $dir ("payload-{0}.json" -f $k)
    [System.IO.File]::WriteAllText($p, ($data | ConvertTo-Json -Depth 8), (New-Object System.Text.UTF8Encoding($false)))
    Write-Host ("  -> " + $p)
}

<#
.SYNOPSIS
    迁移链 ↔ 服务器 yj_schema_log 记账比对(部署缺口审计,可复跑)。

.DESCRIPTION
    yj_schema_log 记 script_name + content_hash(DbSync 的 SHA-256,内容是**原始字节**)。
    本脚本把 tools/db-migrations.txt 每条脚本按三种字节形态(raw / LF 归一 / CRLF 归一)各算一次哈希,
    与服务器记账比对 —— 只做哈希归一是因为服务器当年跑的是 LF、本地 git checkout 成 CRLF,
    不归一会出现大批假"内容不同"(2026-12-15 实测:不归一 670 条,归一后 48 条)。

    输出三类:
      · 未记账     = 服务器从没跑过(且 DbSync 下次会重跑;清单里可能有"有意不跑"的开发机专用脚本)
      · 内容不同   = 脚本在服务器跑过之后又被改过(幂等前提下重跑即可对齐,但**不要整批重放**,见 AGENTS §2.5)
      · 一致

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File AuditMigrationChain.ps1 -SqlHost 36.140.66.163 -Db HSDZ_MES
#>
param(
    [string]$SqlHost = '36.140.66.163',
    [string]$Db = 'HSDZ_MES',
    [string]$User = 'yinjia',
    [string]$Pass = $(if ($env:YINJIA_SQL_PASS) { $env:YINJIA_SQL_PASS } else { 'Yinjia@2026' }),
    [int]$Port = 1433
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent (Split-Path -Parent $PSScriptRoot))   # 仓库根
$chainFile = Join-Path $root 'tools\db-migrations.txt'
if (-not (Test-Path $chainFile)) { throw "找不到迁移链:$chainFile" }

# ---- 1. 拉服务器记账 ----
$q = 'SET NOCOUNT ON; SELECT script_name, content_hash FROM yj_schema_log;'
$raw = & sqlcmd -S "$SqlHost,$Port" -U $User -P $Pass -d $Db -h -1 -W -s '|' -f 65001 -Q $q 2>&1
if ($LASTEXITCODE -ne 0) { $raw | ForEach-Object { Write-Host $_ }; throw "sqlcmd 失败(exit $LASTEXITCODE)" }
$log = @{}
foreach ($line in $raw) {
    $p = $line -split '\|'
    if ($p.Count -lt 2) { continue }
    $name = (($p[0].Trim() -split '[\\/]')[-1]).ToLower()      # 记账里可能是 tools/../tools/xxx.sql,按文件名归一
    $log[$name] = $p[1].Trim()
}
Write-Host "服务器 $SqlHost / ${Db}:yj_schema_log $($log.Count) 条"

# ---- 2. 逐条比对(三种字节形态) ----
$sha = [System.Security.Cryptography.SHA256]::Create()
function Get-Hashes([string]$path) {
    $bytes = [System.IO.File]::ReadAllBytes($path)
    $text = [System.Text.Encoding]::UTF8.GetString($bytes)
    $lf = $text -replace "`r`n", "`n"
    $crlf = $lf -replace "`n", "`r`n"
    @(
        ([BitConverter]::ToString($sha.ComputeHash($bytes)) -replace '-', '').ToLower(),
        ([BitConverter]::ToString($sha.ComputeHash([System.Text.Encoding]::UTF8.GetBytes($lf))) -replace '-', '').ToLower(),
        ([BitConverter]::ToString($sha.ComputeHash([System.Text.Encoding]::UTF8.GetBytes($crlf))) -replace '-', '').ToLower()
    )
}

$chain = Get-Content -Encoding utf8 $chainFile | ForEach-Object { $_.Trim() } | Where-Object { $_ -and -not $_.StartsWith('#') }
$notLogged = @(); $changed = @(); $same = 0
foreach ($s in $chain) {
    $base = ($s -split '[\\/]')[-1].ToLower()
    $path = Join-Path $root "tools\$s"
    if (-not (Test-Path -LiteralPath $path)) { Write-Warning "链上脚本本地不存在:$s"; continue }
    if (-not $log.ContainsKey($base)) { $notLogged += $s; continue }
    if ((Get-Hashes $path) -contains $log[$base]) { $same++ } else { $changed += $s }
}

Write-Host ''
Write-Host "链上 $($chain.Count) 条:一致(含换行归一口径)=$same,未记账=$($notLogged.Count),内容不同=$($changed.Count)"
Write-Host ''
Write-Host '--- 未记账(服务器从没跑过) ---'
$notLogged | ForEach-Object { Write-Host "  $_" }
Write-Host ''
Write-Host '--- 内容不同(跑过之后又改过;幂等重跑可对齐,但勿整批重放) ---'
$changed | ForEach-Object { Write-Host "  $_" }

# 一键回退 2026-12-09 13:32「DbSync 全链重放」的损失（正式库 + 测试库）
#
# 用法：
#   $env:YINJIA_SQL_PASS = '***'
#   powershell -NoProfile -ExecutionPolicy Bypass -File tools\archive\_user-roles-restore-20261209\run-all-restores.ps1
#   （加 -DryRun 只在事务里预演、全部 ROLLBACK，不留痕）
param(
  [string]$Server   = '36.140.66.163,1433',
  [string]$User     = 'yinjia',
  [string]$Password = $env:YINJIA_SQL_PASS,
  [string[]]$Databases = @('HSDZ_MES', 'HSDZ_MES_TEST'),
  [switch]$DryRun
)
$ErrorActionPreference = 'Stop'
if (-not $Password) { throw '需要 YINJIA_SQL_PASS（或 -Password）' }

$dir = Split-Path -Parent $MyInvocation.MyCommand.Path
$scripts = @(
  'restore-user-roles-after-replay.sql',      # 32 个已知账号的角色（按 role_code 映射，幂等）
  'cleanup-replay-demo-rows.sql',             # 208 行演示数据（asp_user1='migration' + 13:32 时间窗）
  'fix-panel-module-group-after-replay.sql'   # 7 个面板的分组（只在仍是重放旧值时才改）
)

foreach ($db in $Databases) {
  Write-Host "`n================ $db ================" -ForegroundColor Cyan
  foreach ($s in $scripts) {
    $path = Join-Path $dir $s
    if (-not (Test-Path $path)) { Write-Host "  跳过(缺文件) $s" -ForegroundColor Yellow; continue }
    Write-Host "`n--- $s ---" -ForegroundColor Green
    if ($DryRun) {
      $wrap = Join-Path $env:TEMP ("dryrun_" + $s)
      Set-Content -Path $wrap -Encoding UTF8 -Value ("BEGIN TRAN;`n:r " + $path + "`nROLLBACK;`nPRINT N'[dry-run] 已回滚';")
      & sqlcmd -S $Server -U $User -P $Password -d $db -C -l 30 -f 65001 -i $wrap
    } else {
      & sqlcmd -S $Server -U $User -P $Password -d $db -C -l 30 -f 65001 -b -i $path
    }
  }
}
Write-Host "`n全部脚本执行完毕。" -ForegroundColor Cyan


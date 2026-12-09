@echo off
rem =============================================================================
rem  run-on-server.bat —— 在【服务器本机】以管理员身份运行
rem  作用：按 2026-12-08/09 的备份回正被「整链重放」覆盖的 词条 / 面板口径 / 字段 place，
rem        并删掉重放插进来的 demo 面板与字段。审批留痕与用户角色已另行恢复，不在本脚本内。
rem  用法：右键「以管理员身份运行」；或  run-on-server.bat HSDZ_MES_TEST
rem =============================================================================
setlocal
set "DB=%~1"
if "%DB%"=="" set "DB=HSDZ_MES"
set "TOOLS=%~dp0"

where sqlcmd >nul 2>nul
if errorlevel 1 (
  echo [FAIL] 找不到 sqlcmd，请在装了 SQL 客户端工具的机器上跑，或改用 SSMS 打开同目录的 .sql
  exit /b 2
)

echo ============================================================
echo  目标库: %DB%
echo  备份  : C:\yinjia\backup\pre-deploy-20261209-002120.bak
echo ============================================================
echo.

if not exist "C:\yinjia\backup\pre-deploy-20261209-002120.bak" (
  echo [FAIL] 备份不存在：C:\yinjia\backup\pre-deploy-20261209-002120.bak
  echo        如已清理，请把 .sql 顶部的 @BAK 改成现存的、且在 13:32 之前的备份。
  exit /b 3
)

sqlcmd -S localhost -E -d %DB% -b -f 65001 -i "%TOOLS%repair-replay-damage-20261209.sql"
if errorlevel 1 (
  echo.
  echo [FAIL] 执行失败，未改动或部分改动 —— 把上面报错发回，不要重复乱跑。
  exit /b 1
)

echo.
echo [OK] 完成。请把上面的 [1]~[5] 回执行原样发回（台账要记这五个数）。
echo      收尾（可选，确认无误后再删临时库）：
echo      sqlcmd -S localhost -E -Q "DROP DATABASE HSDZ_MES_REC_AUDIT"
endlocal

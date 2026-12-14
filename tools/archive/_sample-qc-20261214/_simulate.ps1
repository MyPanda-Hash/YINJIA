# SQL Server local temporary tables only. Use a JDK 25+ via JAVA_HOME.
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path "$PSScriptRoot/../../..").Path
Set-Location $root
if (!$env:YINJIA_SQL_PASS) { throw 'Set YINJIA_SQL_PASS before running' }
$java = if ($env:JAVA_HOME) { Join-Path $env:JAVA_HOME 'bin/java.exe' } else { 'java' }
$fixture = Get-Content -Raw -Encoding UTF8 "$PSScriptRoot/_fixture.sql"
$migration = Get-Content -Raw -Encoding UTF8 'tools/migrate-sample-qcinsp-recover-20261214.sql'
$body = $migration.Replace('dbo.', '#')
$proof = @'
IF (SELECT COUNT(*) FROM #rd_sample_ext_detail WHERE 单据编号='A-26121401' AND id IN (22,23) AND asp_cancel='N')<>2
   OR (SELECT COUNT(*) FROM #rd_sample_ext_detail WHERE 单据编号='A-26121401' AND asp_cancel='N')<>2
   OR (SELECT COUNT(*) FROM #yj_form_approval WHERE action='SUBMIT' AND result='PENDING'
           AND operator='test' AND create_time='20261209 10:15:10.093')<>1
   OR (SELECT COUNT(*) FROM #yj_doc_status WHERE pending='Y' AND shr IS NULL)<>1
   THROW 51030,'fixture mismatch',1;
SELECT 'PASS-REPLAY';
'@
$rollback = @'
UPDATE #rd_sample_ext_detail SET 背景=N'补填' WHERE id=25;
BEGIN TRY
'@ + "`n" + $body + "`n" + @'
    THROW 51031,'expected conflict',1;
END TRY
BEGIN CATCH
    IF ERROR_NUMBER()<>51006 THROW;
END CATCH;
IF EXISTS(SELECT 1 FROM #rd_sample_ext_detail WHERE asp_cancel='Y') OR EXISTS (SELECT 1 FROM #yj_form_approval)
    THROW 51032,'rollback failed',1;
SELECT 'PASS-ROLLBACK';
UPDATE #rd_sample_ext_detail SET 背景=NULL WHERE id=25;
'@
$dir = New-Item -ItemType Directory -Force -Path "$root/_scratch/sample-qc-1214"
$file = Join-Path $dir 'simulation.sql'
$missingLog = @'
UPDATE #yj_usage_log SET user_name=N'wrong-user' WHERE id=248581;
BEGIN TRY
'@ + "`n" + $body + "`n" + @'
    THROW 51033,'expected log mismatch',1;
END TRY
BEGIN CATCH
    IF ERROR_NUMBER()<>51009 THROW;
END CATCH;
IF EXISTS(SELECT 1 FROM #rd_sample_ext_detail WHERE asp_cancel='Y') OR EXISTS (SELECT 1 FROM #yj_form_approval)
    OR (SELECT COUNT(*) FROM #rd_sample_ext_detail WHERE 单据编号='smm-2026-12-14-03')<>2
    OR (SELECT COUNT(*) FROM #yj_doc_status WHERE panel_code='RD_SAMPLE_EXT')<>2
    OR EXISTS (SELECT 1 FROM #s_allno WHERE dh='A-26121401')
    THROW 51034,'partial write',1;
SELECT 'PASS-LOG-GUARD';
UPDATE #yj_usage_log SET user_name=N'test' WHERE id=248581;
'@
@($fixture,$rollback,'GO',$missingLog,'GO',$body,'GO',$body,'GO',$proof) -join "`n" | Set-Content $file -Encoding UTF8
& $java '-Dstdout.encoding=UTF-8' '-Dstderr.encoding=UTF-8' -cp tools/lib/mssql-jdbc.jar tools/SqlRunner.java 'jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES_TEST;encrypt=true;trustServerCertificate=true' yinjia env $file
exit $LASTEXITCODE

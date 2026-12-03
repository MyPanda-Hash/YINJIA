/* 清理「误落到正式库」的护栏验证残留(2026-12-05;只是本地正式库副本上的 -99- 测试号) */
SET NOCOUNT ON;
DECLARE @nos TABLE (no nvarchar(60) PRIMARY KEY);
INSERT INTO @nos VALUES (N'SL-2026-99-0001'), (N'IJ-2026-99-0002'), (N'PI-2026-99-0003');

DELETE FROM dbo.qc_insp_detail WHERE 单据编号 IN (SELECT no FROM @nos);  PRINT N'qc_insp_detail 删除 ' + CAST(@@ROWCOUNT AS nvarchar(10));
DELETE FROM dbo.qc_insp        WHERE 单据编号 IN (SELECT no FROM @nos);  PRINT N'qc_insp 删除 '        + CAST(@@ROWCOUNT AS nvarchar(10));
DELETE FROM dbo.bl_purchase_in WHERE 单据编号 IN (SELECT no FROM @nos);  PRINT N'bl_purchase_in 删除 ' + CAST(@@ROWCOUNT AS nvarchar(10));
DELETE FROM dbo.bd_purchase_in WHERE 单据编号 IN (SELECT no FROM @nos);  PRINT N'bd_purchase_in 删除 ' + CAST(@@ROWCOUNT AS nvarchar(10));
DELETE FROM dbo.sl_recv_detail WHERE 单据编号 IN (SELECT no FROM @nos);  PRINT N'sl_recv_detail 删除 ' + CAST(@@ROWCOUNT AS nvarchar(10));
DELETE FROM dbo.sl_recv        WHERE 单据编号 IN (SELECT no FROM @nos);  PRINT N'sl_recv 删除 '        + CAST(@@ROWCOUNT AS nvarchar(10));
DELETE FROM dbo.form_flow_link WHERE source_form_no IN (SELECT no FROM @nos) OR target_form_no IN (SELECT no FROM @nos);
PRINT N'form_flow_link 删除 ' + CAST(@@ROWCOUNT AS nvarchar(10));
DELETE FROM dbo.yj_doc_status  WHERE doc_no IN (SELECT no FROM @nos);     PRINT N'yj_doc_status 删除 '  + CAST(@@ROWCOUNT AS nvarchar(10));
DELETE FROM dbo.yj_usage_log   WHERE doc_no IN (SELECT no FROM @nos);     PRINT N'yj_usage_log 删除 '   + CAST(@@ROWCOUNT AS nvarchar(10));

SELECT N'[自检] 残留(应全 0)' AS k,
       (SELECT COUNT(*) FROM dbo.qc_insp WHERE 单据编号 IN (SELECT no FROM @nos)) AS 检验头,
       (SELECT COUNT(*) FROM dbo.qc_insp_detail WHERE 单据编号 IN (SELECT no FROM @nos)) AS 检验行,
       (SELECT COUNT(*) FROM dbo.yj_doc_status WHERE doc_no IN (SELECT no FROM @nos)) AS 状态,
       (SELECT COUNT(*) FROM dbo.yj_usage_log WHERE doc_no IN (SELECT no FROM @nos)) AS 日志;

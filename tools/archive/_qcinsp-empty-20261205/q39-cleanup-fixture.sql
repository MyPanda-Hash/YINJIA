/* 清理护栏验证用的两组 fixture(测试账套 HSDZ_MES_TEST) */
SET NOCOUNT ON;
DECLARE @nos TABLE (no nvarchar(60) PRIMARY KEY);
INSERT INTO @nos VALUES (N'SL-2026-99-0001'), (N'IJ-2026-99-0002'), (N'PI-2026-99-0003'),
                        (N'SL-2026-99-0011'), (N'IJ-2026-99-0012'), (N'PI-2026-99-0013');

DELETE FROM dbo.qc_insp_detail WHERE 单据编号 IN (SELECT no FROM @nos);
DELETE FROM dbo.qc_insp        WHERE 单据编号 IN (SELECT no FROM @nos);
DELETE FROM dbo.bl_purchase_in WHERE 单据编号 IN (SELECT no FROM @nos);
DELETE FROM dbo.bd_purchase_in WHERE 单据编号 IN (SELECT no FROM @nos);
DELETE FROM dbo.sl_recv_detail WHERE 单据编号 IN (SELECT no FROM @nos);
DELETE FROM dbo.sl_recv        WHERE 单据编号 IN (SELECT no FROM @nos);
DELETE FROM dbo.form_flow_link WHERE source_form_no IN (SELECT no FROM @nos) OR target_form_no IN (SELECT no FROM @nos);
DELETE FROM dbo.yj_doc_status  WHERE doc_no IN (SELECT no FROM @nos);
DELETE FROM dbo.yj_usage_log   WHERE doc_no IN (SELECT no FROM @nos);

SELECT N'[自检] 残留(应全 0)' AS k,
       (SELECT COUNT(*) FROM dbo.qc_insp WHERE 单据编号 IN (SELECT no FROM @nos)) AS 检验头,
       (SELECT COUNT(*) FROM dbo.qc_insp_detail WHERE 单据编号 IN (SELECT no FROM @nos)) AS 检验行,
       (SELECT COUNT(*) FROM dbo.sl_recv WHERE 单据编号 IN (SELECT no FROM @nos)) AS 暂收,
       (SELECT COUNT(*) FROM dbo.bd_purchase_in WHERE 单据编号 IN (SELECT no FROM @nos)) AS 入库,
       (SELECT COUNT(*) FROM dbo.form_flow_link WHERE source_form_no IN (SELECT no FROM @nos)) AS 链路,
       (SELECT COUNT(*) FROM dbo.yj_doc_status WHERE doc_no IN (SELECT no FROM @nos)) AS 状态,
       (SELECT COUNT(*) FROM dbo.yj_usage_log WHERE doc_no IN (SELECT no FROM @nos)) AS 日志,
       (SELECT COUNT(*) FROM dbo.qc_insp) AS 测试库检验单总数;

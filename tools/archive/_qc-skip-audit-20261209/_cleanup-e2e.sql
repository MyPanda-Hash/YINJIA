/* ============================================================================
 * _cleanup-e2e.sql —— 清掉本轮(2026-12-09 跳检审核验证)在**测试账套**造的单
 * ----------------------------------------------------------------------------
 * 造数清单(全部由 tools/archive/_qc-skip-audit-20261209/verify-skip-audit.mjs + ego 界面操作产生):
 *   来料检验单 IJ-2026-12-0005 / 0006 / 0007 / 0008
 *   采购入库单 PI-2026-12-0006 / 0007 / 0008 / 0009(都是草稿,未过账,无库存影响)
 *   暂收退回单 TH-2026-12-0001(草稿)
 * 删 head / detail / yj_doc_status / yj_form_approval / form_flow_link 五类。
 * ⚠ 只在测试账套执行(HSDZ_MES_TEST);正式账套本轮零写入。
 * ========================================================================== */
SET NOCOUNT ON;
DECLARE @db sysname = DB_NAME();
IF @db <> N'HSDZ_MES_TEST'
    RAISERROR(N'本脚本只允许在测试账套 HSDZ_MES_TEST 执行(当前 %s)', 16, 1, @db);
GO

DECLARE @insp TABLE (no nvarchar(50) PRIMARY KEY);
INSERT INTO @insp (no) VALUES (N'IJ-2026-12-0005'), (N'IJ-2026-12-0006'), (N'IJ-2026-12-0007'), (N'IJ-2026-12-0008');
DECLARE @pi TABLE (no nvarchar(50) PRIMARY KEY);
INSERT INTO @pi (no) VALUES (N'PI-2026-12-0006'), (N'PI-2026-12-0007'), (N'PI-2026-12-0008'), (N'PI-2026-12-0009');
DECLARE @rt TABLE (no nvarchar(50) PRIMARY KEY);
INSERT INTO @rt (no) VALUES (N'TH-2026-12-0001');

DELETE l FROM form_flow_link l
 WHERE l.source_form_no IN (SELECT no FROM @insp)
    OR l.target_form_no IN (SELECT no FROM @pi) OR l.target_form_no IN (SELECT no FROM @rt);
PRINT N'[del] form_flow_link ' + CAST(@@ROWCOUNT AS nvarchar(10)) + N' 行';

DELETE a FROM yj_form_approval a
 WHERE (a.panel_code = N'QC_INSP'   AND a.form_no IN (SELECT no FROM @insp))
    OR (a.panel_code = N'PURCHASE_IN' AND a.form_no IN (SELECT no FROM @pi))
    OR (a.panel_code = N'QC_RETURN'  AND a.form_no IN (SELECT no FROM @rt));
PRINT N'[del] yj_form_approval ' + CAST(@@ROWCOUNT AS nvarchar(10)) + N' 行';

DELETE s FROM yj_doc_status s
 WHERE (s.panel_code = N'QC_INSP'   AND s.doc_no IN (SELECT no FROM @insp))
    OR (s.panel_code = N'PURCHASE_IN' AND s.doc_no IN (SELECT no FROM @pi))
    OR (s.panel_code = N'QC_RETURN'  AND s.doc_no IN (SELECT no FROM @rt));
PRINT N'[del] yj_doc_status ' + CAST(@@ROWCOUNT AS nvarchar(10)) + N' 行';

DELETE d FROM qc_insp_detail d WHERE d.单据编号 IN (SELECT no FROM @insp);
PRINT N'[del] qc_insp_detail ' + CAST(@@ROWCOUNT AS nvarchar(10)) + N' 行';
DELETE h FROM qc_insp h WHERE h.单据编号 IN (SELECT no FROM @insp);
PRINT N'[del] qc_insp ' + CAST(@@ROWCOUNT AS nvarchar(10)) + N' 行';

DELETE d FROM qc_return_detail d WHERE d.单据编号 IN (SELECT no FROM @rt);
PRINT N'[del] qc_return_detail ' + CAST(@@ROWCOUNT AS nvarchar(10)) + N' 行';
DELETE h FROM qc_return h WHERE h.单据编号 IN (SELECT no FROM @rt);
PRINT N'[del] qc_return ' + CAST(@@ROWCOUNT AS nvarchar(10)) + N' 行';

DELETE d FROM bl_purchase_in d WHERE d.单据编号 IN (SELECT no FROM @pi);
PRINT N'[del] bl_purchase_in ' + CAST(@@ROWCOUNT AS nvarchar(10)) + N' 行';
DELETE h FROM bd_purchase_in h WHERE h.单据编号 IN (SELECT no FROM @pi);
PRINT N'[del] bd_purchase_in ' + CAST(@@ROWCOUNT AS nvarchar(10)) + N' 行';

/* 自检:以上单号应全部 0 行 */
SELECT N'残留-检验单' AS 项, COUNT(*) AS 值 FROM qc_insp WHERE 单据编号 LIKE N'IJ-2026-12-%'
UNION ALL SELECT N'残留-检验明细', COUNT(*) FROM qc_insp_detail WHERE 单据编号 LIKE N'IJ-2026-12-%'
UNION ALL SELECT N'残留-入库单', COUNT(*) FROM bd_purchase_in WHERE 单据编号 LIKE N'PI-2026-12-%'
UNION ALL SELECT N'残留-入库明细', COUNT(*) FROM bl_purchase_in WHERE 单据编号 LIKE N'PI-2026-12-%'
UNION ALL SELECT N'残留-退回单', COUNT(*) FROM qc_return WHERE 单据编号 LIKE N'TH-2026-12-%'
UNION ALL SELECT N'残留-链路', COUNT(*) FROM form_flow_link WHERE source_form_no LIKE N'IJ-2026-12-%'
UNION ALL SELECT N'残留-状态', COUNT(*) FROM yj_doc_status WHERE doc_no LIKE N'IJ-2026-12-%' OR doc_no LIKE N'PI-2026-12-%' OR doc_no LIKE N'TH-2026-12-%'
UNION ALL SELECT N'残留-审批留痕', COUNT(*) FROM yj_form_approval WHERE form_no LIKE N'IJ-2026-12-%' OR form_no LIKE N'PI-2026-12-%' OR form_no LIKE N'TH-2026-12-%';
GO

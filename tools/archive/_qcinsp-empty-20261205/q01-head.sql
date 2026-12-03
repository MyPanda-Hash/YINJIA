/* 空单排查 ①(服务器 36.140.66.163 / HSDZ_MES)
   两张被指认的来料检验单:IJ-2026-12-0002 / IJ-2026-11-0005 —— 单头 / 明细(含作废) / 状态 / 链路 */
SET NOCOUNT ON;
DECLARE @nos TABLE (no nvarchar(60) PRIMARY KEY);
INSERT INTO @nos VALUES (N'IJ-2026-12-0002'), (N'IJ-2026-11-0005');

SELECT N'1.单头' AS k, h.单据编号, h.单据日期, h.暂收单号, h.采购订单号, h.批次号, h.批次键,
       h.供应商, h.供应商代码, h.数量, h.检验类型, h.asp_cancel, h.asp_user1, h.asp_time1,
       h.asp_user2, h.asp_time2, h.审核人, h.审核时间
FROM dbo.qc_insp h WHERE h.单据编号 IN (SELECT no FROM @nos);

SELECT N'2.明细(含作废)' AS k, d.单据编号, d.id AS 行id, d.物料编码, d.物料名称, d.规格型号,
       d.采购订单行号, d.批次号, d.送检数量, d.合格数量, d.不合格数量, d.处置方式,
       d.asp_cancel, d.asp_user1, d.asp_time1
FROM dbo.qc_insp_detail d WHERE d.单据编号 IN (SELECT no FROM @nos) ORDER BY d.单据编号, d.id;

SELECT N'3.状态' AS k, s.*
FROM dbo.yj_doc_status s WHERE s.panel_code = N'QC_INSP' AND s.doc_no IN (SELECT no FROM @nos);

SELECT N'4.链路' AS k, l.source_panel_code, l.source_form_no, l.source_line_key,
       l.target_panel_code, l.target_form_no, l.target_line_key, l.link_status,
       l.inventory_code, l.source_quantity, l.linked_quantity, l.batch_no, l.create_by, l.create_time
FROM dbo.form_flow_link l
WHERE l.source_form_no IN (SELECT no FROM @nos) OR l.target_form_no IN (SELECT no FROM @nos)
ORDER BY l.create_time;

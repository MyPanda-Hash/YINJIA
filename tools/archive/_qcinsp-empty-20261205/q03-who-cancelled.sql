/* 空单排查 ③:两张空单的明细行「谁作废的/什么时候」+ 上游暂收单及其明细状态 */
SET NOCOUNT ON;

SELECT N'【1】检验明细行的两个戳' AS k, d.单据编号, d.id AS 行id, d.物料编码, d.asp_cancel,
       d.asp_user1 AS 建行人, d.asp_time1 AS 建行时间,
       d.asp_user2 AS 最后写人, d.asp_time2 AS 最后写时间
FROM dbo.qc_insp_detail d
WHERE d.单据编号 IN (N'IJ-2026-11-0005', N'IJ-2026-12-0002') ORDER BY d.单据编号, d.id;

SELECT N'【2】暂收单 SL-2026-11-0011 / SL-2026-12-0023 单头' AS k,
       h.单据编号, h.单据日期, h.供应商, h.asp_cancel, h.asp_user1, h.asp_time1, h.asp_user2, h.asp_time2,
       ISNULL(s.canceled, N'-') AS 状态作废, s.cancel_by, s.cancel_at, s.shr, s.update_at
FROM dbo.sl_recv h
LEFT JOIN dbo.yj_doc_status s ON s.panel_code = N'QC_RECV' AND s.doc_no = h.单据编号
WHERE h.单据编号 IN (N'SL-2026-11-0011', N'SL-2026-12-0023')
ORDER BY h.单据编号;

SELECT N'【3】暂收单明细行(含作废)' AS k, d.id AS 行id, d.单据编号, d.物料编码, d.物料名称,
       d.数量, d.采购订单行号, d.asp_cancel, d.asp_user1, d.asp_time1, d.asp_user2, d.asp_time2
FROM dbo.sl_recv_detail d
WHERE d.单据编号 IN (N'SL-2026-11-0011', N'SL-2026-12-0023')
ORDER BY d.单据编号, d.id;

SELECT N'【4】这两张暂收单的全部链路' AS k, l.source_panel_code, l.source_form_no, l.source_line_key,
       l.target_panel_code, l.target_form_no, l.target_line_key, l.link_status, l.inventory_code,
       l.source_quantity, l.linked_quantity, l.create_by, l.create_time, l.release_time
FROM dbo.form_flow_link l
WHERE l.source_form_no IN (N'SL-2026-11-0011', N'SL-2026-12-0023')
   OR l.target_form_no IN (N'SL-2026-11-0011', N'SL-2026-12-0023')
ORDER BY l.id;

SELECT N'【5】修改留痕行数列' AS k, COUNT(*) AS 行数 FROM dbo.yj_doc_modify_log
WHERE doc_no IN (N'IJ-2026-11-0005', N'IJ-2026-12-0002', N'SL-2026-11-0011', N'SL-2026-12-0023');

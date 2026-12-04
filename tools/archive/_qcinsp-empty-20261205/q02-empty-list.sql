/* 空单排查 ②:服务器 HSDZ_MES —— 所有「有效明细为 0」的来料检验单 + 其暂收单/状态 */
SET NOCOUNT ON;

SELECT N'【A】有效明细为 0 的来料检验单' AS k, h.单据编号, h.单据日期, h.暂收单号, h.采购订单号, h.批次号,
       h.供应商代码,
       (SELECT COUNT(*) FROM dbo.qc_insp_detail d WHERE d.单据编号 = h.单据编号) AS 明细总行,
       (SELECT COUNT(*) FROM dbo.qc_insp_detail d WHERE d.单据编号 = h.单据编号 AND ISNULL(d.asp_cancel,N'N')=N'Y') AS 作废行,
       (SELECT MAX(d.asp_user1) FROM dbo.qc_insp_detail d WHERE d.单据编号 = h.单据编号 AND ISNULL(d.asp_cancel,N'N')=N'Y') AS 作废人,
       (SELECT MAX(d.asp_time1) FROM dbo.qc_insp_detail d WHERE d.单据编号 = h.单据编号 AND ISNULL(d.asp_cancel,N'N')=N'Y') AS 作废时间,
       h.asp_user1 AS 建单人, h.asp_time1 AS 建单时间,
       h.asp_user2 AS 最后写人, h.asp_time2 AS 最后写时间
FROM dbo.qc_insp h
WHERE ISNULL(h.asp_cancel,N'N') <> N'Y'
  AND NOT EXISTS (SELECT 1 FROM dbo.qc_insp_detail d
                  WHERE d.单据编号 = h.单据编号 AND ISNULL(d.asp_cancel,N'N') <> N'Y')
ORDER BY h.单据编号;

SELECT N'【B】这些单的状态行' AS k, s.doc_no, s.shr, s.shsj, s.pending, s.pending_by, s.pending_at,
       s.canceled, s.cancel_by, s.cancel_at, s.saved, s.archived, s.deleting,
       s.modify_state, s.modify_req_by, s.modify_req_at, s.update_at
FROM dbo.yj_doc_status s
WHERE s.panel_code = N'QC_INSP'
  AND s.doc_no IN (SELECT h.单据编号 FROM dbo.qc_insp h
                   WHERE ISNULL(h.asp_cancel,N'N') <> N'Y'
                     AND NOT EXISTS (SELECT 1 FROM dbo.qc_insp_detail d
                                     WHERE d.单据编号 = h.单据编号 AND ISNULL(d.asp_cancel,N'N') <> N'Y'))
ORDER BY s.doc_no;

SELECT N'【C】这些单的上游链路(暂收→检验)' AS k, l.source_form_no AS 暂收单号, l.target_form_no AS 检验单号,
       l.source_line_key, l.target_line_key, l.link_status, l.inventory_code,
       l.source_quantity, l.linked_quantity, l.batch_no, l.create_by, l.create_time, l.release_time
FROM dbo.form_flow_link l
WHERE l.target_panel_code = N'QC_INSP'
  AND l.target_form_no IN (SELECT h.单据编号 FROM dbo.qc_insp h
                   WHERE ISNULL(h.asp_cancel,N'N') <> N'Y'
                     AND NOT EXISTS (SELECT 1 FROM dbo.qc_insp_detail d
                                     WHERE d.单据编号 = h.单据编号 AND ISNULL(d.asp_cancel,N'N') <> N'Y'))
ORDER BY l.target_form_no, l.id;

SELECT N'【D】总量对照' AS k,
       (SELECT COUNT(*) FROM dbo.qc_insp) AS 检验单总,
       (SELECT COUNT(*) FROM dbo.qc_insp WHERE ISNULL(asp_cancel,N'N')<>N'Y') AS 未作废,
       (SELECT COUNT(*) FROM dbo.qc_insp_detail) AS 明细总行,
       (SELECT COUNT(*) FROM dbo.qc_insp_detail WHERE ISNULL(asp_cancel,N'N')=N'Y') AS 明细作废行;

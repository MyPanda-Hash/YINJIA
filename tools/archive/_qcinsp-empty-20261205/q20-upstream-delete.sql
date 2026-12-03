/* 上游送料暂收单被作废/删除 对下游来料检验单的影响 —— 生产库 36.140.66.163 / HSDZ_MES */
SET NOCOUNT ON;

/* ① 暂收单总体存活情况 */
SELECT N'【1 暂收单存活】' AS k, COUNT(*) AS 总数,
       SUM(CASE WHEN ISNULL(s.canceled,N'N')=N'Y' THEN 1 ELSE 0 END) AS 已作废,
       SUM(CASE WHEN ISNULL(h.asp_cancel,N'N')=N'Y' THEN 1 ELSE 0 END) AS 头软删
FROM dbo.sl_recv h
LEFT JOIN dbo.yj_doc_status s ON s.panel_code=N'QC_RECV' AND s.doc_no=h.单据编号;

/* ② 已作废的暂收单 + 它是否已经产出过下游单(链路仍在册) */
SELECT N'【2 作废暂收单的下游】' AS k, h.单据编号 AS 暂收单号, s.cancel_by AS 作废人, s.cancel_at AS 作废时间,
       l.target_panel_code AS 下游面板, l.target_form_no AS 下游单号, l.link_status,
       l.source_quantity, l.linked_quantity, l.create_time AS 链路建立时间
FROM dbo.sl_recv h
JOIN dbo.yj_doc_status s ON s.panel_code=N'QC_RECV' AND s.doc_no=h.单据编号 AND ISNULL(s.canceled,N'N')=N'Y'
LEFT JOIN dbo.form_flow_link l ON l.source_panel_code=N'QC_RECV' AND l.source_form_no=h.单据编号
ORDER BY s.cancel_at DESC, h.单据编号, l.target_panel_code;

/* ③ 检验单的「暂收单号」指向哪里:不存在 / 已作废 / 正常 */
SELECT N'【3 检验单→暂收单 归属】' AS k,
       CASE WHEN r.单据编号 IS NULL THEN N'暂收单不存在'
            WHEN ISNULL(rs.canceled,N'N')=N'Y' THEN N'暂收单已作废'
            WHEN ISNULL(r.asp_cancel,N'N')=N'Y' THEN N'暂收单头软删'
            ELSE N'暂收单正常' END AS 归属,
       COUNT(*) AS 检验单张数
FROM dbo.qc_insp h
LEFT JOIN dbo.sl_recv r ON r.单据编号 = h.暂收单号
LEFT JOIN dbo.yj_doc_status rs ON rs.panel_code=N'QC_RECV' AND rs.doc_no = r.单据编号
WHERE ISNULL(h.暂收单号,N'') <> N'' AND ISNULL(h.asp_cancel,N'N')<>N'Y'
GROUP BY CASE WHEN r.单据编号 IS NULL THEN N'暂收单不存在'
            WHEN ISNULL(rs.canceled,N'N')=N'Y' THEN N'暂收单已作废'
            WHEN ISNULL(r.asp_cancel,N'N')=N'Y' THEN N'暂收单头软删'
            ELSE N'暂收单正常' END;

/* ④ 明细:暂收单已作废、但检验单还活着(且还有明细)的清单 */
SELECT N'【4 悬空检验单】' AS k, h.单据编号 AS 检验单号, h.暂收单号, h.单据日期,
       ISNULL(rs.canceled,N'N') AS 暂收单已作废, rs.cancel_at AS 暂收单作废时间,
       (SELECT COUNT(*) FROM dbo.qc_insp_detail d WHERE d.单据编号=h.单据编号 AND ISNULL(d.asp_cancel,N'N')<>N'Y') AS 检验有效行,
       CASE WHEN ISNULL(s.shr,N'')<>N'' THEN N'已审核' WHEN ISNULL(s.pending,N'N')=N'Y' THEN N'审批中'
            WHEN ISNULL(s.canceled,N'N')=N'Y' THEN N'已作废' ELSE N'草稿' END AS 检验单状态
FROM dbo.qc_insp h
JOIN dbo.sl_recv r ON r.单据编号 = h.暂收单号
JOIN dbo.yj_doc_status rs ON rs.panel_code=N'QC_RECV' AND rs.doc_no=r.单据编号 AND ISNULL(rs.canceled,N'N')=N'Y'
LEFT JOIN dbo.yj_doc_status s ON s.panel_code=N'QC_INSP' AND s.doc_no=h.单据编号
WHERE ISNULL(h.asp_cancel,N'N')<>N'Y'
ORDER BY h.单据编号;

/* ⑤ 链路一致性:检验单链路(ACTIVE)但暂收单已作废 */
SELECT N'【5 链路仍 ACTIVE 但源单已作废】' AS k, l.source_form_no AS 暂收单号, l.target_form_no AS 检验单号,
       l.link_status, l.linked_quantity, l.create_time
FROM dbo.form_flow_link l
JOIN dbo.yj_doc_status rs ON rs.panel_code=N'QC_RECV' AND rs.doc_no=l.source_form_no AND ISNULL(rs.canceled,N'N')=N'Y'
WHERE l.source_panel_code=N'QC_RECV' AND l.target_panel_code=N'QC_INSP' AND l.link_status='ACTIVE'
ORDER BY l.source_form_no;

/* ⑥ 反向:检验单已作废/删除,但暂收单那行的占用还 ACTIVE(占用是否释放) */
SELECT N'【6 检验单作废后占用是否释放】' AS k, l.source_form_no AS 暂收单号, l.target_form_no AS 检验单号,
       l.link_status, l.linked_quantity, ISNULL(s.canceled,N'N') AS 检验单已作废
FROM dbo.form_flow_link l
LEFT JOIN dbo.yj_doc_status s ON s.panel_code=N'QC_INSP' AND s.doc_no=l.target_form_no
WHERE l.source_panel_code=N'QC_RECV' AND l.target_panel_code=N'QC_INSP'
  AND ISNULL(s.canceled,N'N')=N'Y'
ORDER BY l.source_form_no;

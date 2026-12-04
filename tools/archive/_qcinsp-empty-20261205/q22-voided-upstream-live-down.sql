SET NOCOUNT ON;
SELECT N'【源暂收单已作废、下游采购入库单链路仍 ACTIVE】' AS k,
       l.source_form_no AS 暂收单号, rs.cancel_by AS 暂收作废人, rs.cancel_at AS 暂收作废时间,
       l.target_form_no AS 采购入库单号, l.inventory_code AS 物料, l.linked_quantity AS 占用数量,
       CASE WHEN ISNULL(pi.canceled,N'N')=N'Y' THEN N'入库单已作废'
            WHEN ISNULL(pi.shr,N'')<>N'' THEN N'入库单已审核'
            WHEN ISNULL(pi.pending,N'N')=N'Y' THEN N'入库单审批中' ELSE N'入库单草稿' END AS 入库单状态,
       (SELECT COUNT(*) FROM dbo.bl_purchase_in d WHERE d.单据编号=l.target_form_no AND ISNULL(d.asp_cancel,N'N')<>N'Y') AS 入库有效行
FROM dbo.form_flow_link l
JOIN dbo.yj_doc_status rs ON rs.panel_code=N'QC_RECV' AND rs.doc_no=l.source_form_no AND ISNULL(rs.canceled,N'N')=N'Y'
LEFT JOIN dbo.yj_doc_status pi ON pi.panel_code=N'PURCHASE_IN' AND pi.doc_no=l.target_form_no
WHERE l.source_panel_code=N'QC_RECV' AND l.target_panel_code=N'PURCHASE_IN' AND l.link_status='ACTIVE'
ORDER BY l.source_form_no;

SELECT N'【源暂收单作废的下游单里,还有多少是活着的】' AS k, l.target_panel_code AS 下游面板,
       CASE WHEN l.target_panel_code=N'PURCHASE_IN' THEN
            CASE WHEN ISNULL(pi.canceled,N'N')=N'Y' THEN N'已作废' WHEN ISNULL(pi.shr,N'')<>N'' THEN N'已审核'
                 WHEN ISNULL(pi.pending,N'N')=N'Y' THEN N'审批中' ELSE N'草稿' END
       ELSE CASE WHEN ISNULL(ix.canceled,N'N')=N'Y' THEN N'已作废' WHEN ISNULL(ix.shr,N'')<>N'' THEN N'已审核'
                 WHEN ISNULL(ix.pending,N'N')=N'Y' THEN N'审批中' ELSE N'草稿' END END AS 下游状态,
       COUNT(*) AS 段数
FROM dbo.form_flow_link l
JOIN dbo.yj_doc_status rs ON rs.panel_code=N'QC_RECV' AND rs.doc_no=l.source_form_no AND ISNULL(rs.canceled,N'N')=N'Y'
LEFT JOIN dbo.yj_doc_status pi ON pi.panel_code=N'PURCHASE_IN' AND pi.doc_no=l.target_form_no
LEFT JOIN dbo.yj_doc_status ix ON ix.panel_code=N'QC_INSP' AND ix.doc_no=l.target_form_no
WHERE l.source_panel_code=N'QC_RECV' AND l.link_status='ACTIVE'
GROUP BY l.target_panel_code,
       CASE WHEN l.target_panel_code=N'PURCHASE_IN' THEN
            CASE WHEN ISNULL(pi.canceled,N'N')=N'Y' THEN N'已作废' WHEN ISNULL(pi.shr,N'')<>N'' THEN N'已审核'
                 WHEN ISNULL(pi.pending,N'N')=N'Y' THEN N'审批中' ELSE N'草稿' END
       ELSE CASE WHEN ISNULL(ix.canceled,N'N')=N'Y' THEN N'已作废' WHEN ISNULL(ix.shr,N'')<>N'' THEN N'已审核'
                 WHEN ISNULL(ix.pending,N'N')=N'Y' THEN N'审批中' ELSE N'草稿' END END
ORDER BY 2,3;

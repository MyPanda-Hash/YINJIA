SET NOCOUNT ON;
SELECT N'【指向暂收单的链路(采购订单→暂收)×暂收单存活】' AS k,
       CASE WHEN ISNULL(rs.canceled,N'N')=N'Y' THEN N'暂收单已作废' ELSE N'暂收单有效' END AS 暂收单,
       l.link_status, COUNT(*) AS 段数, SUM(CAST(l.linked_quantity AS decimal(18,4))) AS 占用量
FROM dbo.form_flow_link l
LEFT JOIN dbo.yj_doc_status rs ON rs.panel_code=N'QC_RECV' AND rs.doc_no=l.target_form_no
WHERE l.target_panel_code=N'QC_RECV'
GROUP BY CASE WHEN ISNULL(rs.canceled,N'N')=N'Y' THEN N'暂收单已作废' ELSE N'暂收单有效' END, l.link_status
ORDER BY 2,3;

SELECT N'【作废暂收单的明细行是否还在】' AS k,
       SUM(CASE WHEN ISNULL(d.asp_cancel,N'N')<>N'Y' THEN 1 ELSE 0 END) AS 有效行,
       SUM(CASE WHEN ISNULL(d.asp_cancel,N'N')=N'Y' THEN 1 ELSE 0 END) AS 已软删行
FROM dbo.sl_recv_detail d
JOIN dbo.yj_doc_status rs ON rs.panel_code=N'QC_RECV' AND rs.doc_no=d.单据编号 AND ISNULL(rs.canceled,N'N')=N'Y';

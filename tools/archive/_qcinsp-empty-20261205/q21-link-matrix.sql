SET NOCOUNT ON;
SELECT N'【A 暂收单为源的链路 × 暂收单存活】' AS k,
       CASE WHEN ISNULL(rs.canceled,N'N')=N'Y' THEN N'暂收单已作废' ELSE N'暂收单有效' END AS 源单,
       l.target_panel_code AS 下游面板, l.link_status, COUNT(*) AS 链路段数,
       SUM(CAST(l.linked_quantity AS decimal(18,4))) AS 占用数量
FROM dbo.form_flow_link l
JOIN dbo.sl_recv r ON r.单据编号 = l.source_form_no
LEFT JOIN dbo.yj_doc_status rs ON rs.panel_code=N'QC_RECV' AND rs.doc_no=r.单据编号
WHERE l.source_panel_code=N'QC_RECV'
GROUP BY CASE WHEN ISNULL(rs.canceled,N'N')=N'Y' THEN N'暂收单已作废' ELSE N'暂收单有效' END,
         l.target_panel_code, l.link_status
ORDER BY 2,3,4;

SELECT N'【B 作废暂收单 → 检验单, 下游检验单的存活】' AS k,
       CASE WHEN ISNULL(isx.canceled,N'N')=N'Y' THEN N'检验单已作废'
            WHEN ISNULL(isx.shr,N'')<>N'' THEN N'检验单已审核'
            WHEN ISNULL(isx.pending,N'N')=N'Y' THEN N'检验单审批中' ELSE N'检验单草稿' END AS 下游状态,
       COUNT(*) AS 链路段数
FROM dbo.form_flow_link l
JOIN dbo.yj_doc_status rs ON rs.panel_code=N'QC_RECV' AND rs.doc_no=l.source_form_no AND ISNULL(rs.canceled,N'N')=N'Y'
LEFT JOIN dbo.yj_doc_status isx ON isx.panel_code=N'QC_INSP' AND isx.doc_no=l.target_form_no
WHERE l.source_panel_code=N'QC_RECV' AND l.target_panel_code=N'QC_INSP'
GROUP BY CASE WHEN ISNULL(isx.canceled,N'N')=N'Y' THEN N'检验单已作废'
             WHEN ISNULL(isx.shr,N'')<>N'' THEN N'检验单已审核'
             WHEN ISNULL(isx.pending,N'N')=N'Y' THEN N'检验单审批中' ELSE N'检验单草稿' END;

SELECT N'【C 悬空:暂收单作废但检验单仍有效(未作废)】' AS k, COUNT(*) AS 张数
FROM dbo.qc_insp h
JOIN dbo.yj_doc_status rs ON rs.panel_code=N'QC_RECV' AND rs.doc_no=h.暂收单号 AND ISNULL(rs.canceled,N'N')=N'Y'
LEFT JOIN dbo.yj_doc_status s ON s.panel_code=N'QC_INSP' AND s.doc_no=h.单据编号
WHERE ISNULL(h.asp_cancel,N'N')<>N'Y' AND ISNULL(s.canceled,N'N')<>N'Y';

SELECT N'【D 检验单暂收单号指向不存在的暂收单】' AS k, COUNT(*) AS 张数
FROM dbo.qc_insp h
WHERE ISNULL(h.暂收单号,N'')<>N'' AND ISNULL(h.asp_cancel,N'N')<>N'Y'
  AND NOT EXISTS (SELECT 1 FROM dbo.sl_recv r WHERE r.单据编号 = h.暂收单号);

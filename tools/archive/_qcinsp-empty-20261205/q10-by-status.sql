SET NOCOUNT ON;
;WITH x AS (
  SELECT h.单据编号,
    CASE WHEN ISNULL(s.canceled,N'N')=N'Y' THEN N'已作废'
         WHEN ISNULL(s.pending,N'N')=N'Y' THEN N'审批中'
         WHEN ISNULL(s.shr,N'')<>N'' THEN N'已审核'
         ELSE N'草稿' END AS 状态,
    CASE WHEN EXISTS (SELECT 1 FROM dbo.qc_insp_detail d
                      WHERE d.单据编号=h.单据编号 AND ISNULL(d.asp_cancel,N'N')<>N'Y') THEN 0 ELSE 1 END AS 空单
  FROM dbo.qc_insp h
  LEFT JOIN dbo.yj_doc_status s ON s.panel_code=N'QC_INSP' AND s.doc_no=h.单据编号
)
SELECT 状态, COUNT(*) AS 张数, SUM(空单) AS 其中无有效明细 FROM x GROUP BY 状态 ORDER BY 状态;

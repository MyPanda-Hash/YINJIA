SET NOCOUNT ON;
SELECT N'【被软删的那 1 行暂收明细】' AS k, d.id AS 行id, d.单据编号, d.物料编码, d.数量, d.asp_cancel,
       d.asp_user2, d.asp_time2,
       (SELECT COUNT(*) FROM dbo.form_flow_link l WHERE l.source_panel_code=N'QC_RECV'
          AND l.source_line_key = d.单据编号 + N'#' + CAST(d.id AS nvarchar(20))) AS 该行链路段数,
       (SELECT TOP 1 l.target_form_no FROM dbo.form_flow_link l WHERE l.source_panel_code=N'QC_RECV'
          AND l.source_line_key = d.单据编号 + N'#' + CAST(d.id AS nvarchar(20))) AS 下游单号
FROM dbo.sl_recv_detail d
WHERE ISNULL(d.asp_cancel,N'N')=N'Y';

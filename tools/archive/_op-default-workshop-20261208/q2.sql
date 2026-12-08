SET NOCOUNT ON;
SELECT panel_code, col_name, label, data_type, dict_sql, editable, seq FROM yj_field
 WHERE panel_code IN ('OP','ROUTE') AND col_name IN (N'默认车间', N'生产车间');
GO
SELECT id, 工序编码, 工序名称, 默认车间, 是否停用, 状态, asp_user1, CONVERT(varchar(19),asp_time1,120) AS t1,
       asp_user2, CONVERT(varchar(19),asp_time2,120) AS t2, asp_cancel
  FROM bs_op WHERE 工序名称 IN (N'投料', N'成型', N'切炭', N'组装', N'混料') ORDER BY 工序名称;
GO
SELECT 生产线, 生产车间, 停用, 排序, asp_user1, CONVERT(varchar(19),asp_time1,120) AS t1, asp_cancel
  FROM bs_prod_line WHERE 生产车间 = N'投料' OR 生产线 LIKE N'投料%' ORDER BY 排序;
GO
SELECT TOP 20 p.pl_no, p.pl_xc, p.[工艺路线], p.scx AS 当前线, p.当前工序, p.pl_sl, p.xq_sl, p.dm, p.mc
  FROM plang p WHERE ISNULL(p.asp_cancel,'N')<>'Y' AND (p.当前工序 = N'投料' OR p.scx IN (N'投料1',N'投料2'))
  ORDER BY p.id DESC;
GO
SELECT TOP 20 工单号, 工单行id, 工序, 工序序, 状态, 计划生产线, 实际生产线, 计划数量
  FROM wo_process_line WHERE 工序 = N'投料' AND ISNULL(asp_cancel,'N')<>'Y' ORDER BY id DESC;
GO
SELECT COUNT(*) AS 投料路线数 FROM bs_route WHERE 工序名称 = N'投料' AND ISNULL(asp_cancel,'N')<>'Y';
GO

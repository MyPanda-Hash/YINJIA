SET NOCOUNT ON;
SELECT 生产线, 生产车间, 产线分组, 日产能, 停用, 排序, asp_cancel FROM bs_prod_line ORDER BY ISNULL(排序,999), 生产线;
GO
SELECT 工序编码, 工序名称, 默认车间, 是否停用, 状态, asp_cancel FROM bs_op ORDER BY 工序编码;
GO
SELECT 工艺路线编码, 加工顺序, 工序名称, 生产车间 FROM bs_route WHERE ISNULL(asp_cancel,'N')<>'Y' ORDER BY 工艺路线编码, 加工顺序;
GO
SELECT panel_code, col_name, label, data_type, seq, hidden, visible FROM yj_field
 WHERE panel_code IN ('OP','ROUTE') AND (label LIKE N'%车间%' OR label LIKE N'%产线%' OR col_name LIKE N'%车间%' OR col_name LIKE N'%产线%')
 ORDER BY panel_code, seq;
GO

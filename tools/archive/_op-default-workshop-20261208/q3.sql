SET NOCOUNT ON;
SELECT panel_code, col_name, dict_sql FROM yj_field WHERE panel_code='OP' AND col_name=N'默认车间';
GO
SELECT 工序名称, ISNULL(默认车间,N'') AS 默认车间 FROM dbo.bs_op WHERE ISNULL(asp_cancel,'N')<>'Y' ORDER BY 工序名称;
GO

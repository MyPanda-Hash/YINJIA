SET NOCOUNT ON;
PRINT 'MIX docs';
SELECT 领料单号, 工单号, 工单行号, 产品编号, 领料类型, 状态, 物料项数, 创建人, 创建时间 FROM dbo.wo_pick_doc WHERE 领料类型 = N'混料' ORDER BY id DESC;
SELECT 领料类型, 状态, COUNT(*) AS 张数 FROM dbo.wo_pick_doc GROUP BY 领料类型, 状态;
SELECT x.物料编码, x.物料名称, x.计量单位, x.需求数量, x.实领数量 FROM dbo.wo_pick_line x JOIN dbo.wo_pick_doc d ON d.id = x.单头id WHERE d.领料类型 = N'混料' ORDER BY x.单头id, x.id;

SELECT r.轮次, r.领料单号, r.数量合计, r.asp_cancel FROM dbo.wo_pick_round r WHERE r.台账id = 2011 ORDER BY r.轮次;
SELECT 状态, ISNULL(完成方式,N'') AS 完成方式 FROM dbo.wo_pick_doc WHERE id = 2011;
SELECT x.物料编码, x.实领数量, x.已提交数量 FROM dbo.wo_pick_line x WHERE x.单头id = 2011;

SELECT r.轮次, r.领料单号, r.数量合计, ISNULL(r.幂等键,N'') AS 幂等键, r.asp_cancel FROM dbo.wo_pick_round r WHERE r.台账id = 2011 ORDER BY r.轮次;
SELECT COUNT(*) AS out_docs FROM dbo.bd_material_out WHERE 加工单号 = N'GD-2026-09-0135' AND ISNULL(asp_cancel,'N') <> 'Y';
SELECT x.物料编码, x.需求数量, x.实领数量, x.已提交数量 FROM dbo.wo_pick_line x WHERE x.单头id = 2011;

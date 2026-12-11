SELECT d.id, d.工单号, d.工单行号, d.领料类型, d.状态, d.领料单号 FROM dbo.wo_pick_doc d ORDER BY d.id;

SELECT h.单据编号, h.加工单号, h.工单行号, h.业务类型
FROM dbo.bd_material_out h
WHERE h.加工单号 IN (SELECT 工单号 FROM dbo.wo_pick_doc) ORDER BY h.单据编号;

SELECT x.单头id, x.行号, x.物料编码, x.需求数量, x.实领数量 FROM dbo.wo_pick_line x WHERE x.单头id = 2010;

SELECT s.panel_code, s.doc_no, s.shr, s.canceled FROM dbo.yj_doc_status s WHERE s.panel_code = N'MATERIAL_OUT' ORDER BY s.doc_no;

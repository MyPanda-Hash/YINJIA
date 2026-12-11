SELECT label, col_name, data_type, place, seq, visible, hidden FROM dbo.yj_field WHERE panel_code = N'MATERIAL_OUT' AND place NOT LIKE '%detail%' ORDER BY seq;

SELECT label, col_name, place, seq FROM dbo.yj_field WHERE panel_code = N'MATERIAL_OUT' AND label IN (N'领料类型', N'工单行号', N'加工单号', N'备注') ORDER BY place, seq;

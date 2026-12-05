SET NOCOUNT ON;
SELECT '暂收行' t, d.单据编号, d.物料编码, ISNULL(d.仓库,N'<空>') 仓库, ISNULL(d.仓位编码,N'<空>') 仓位, d.数量
FROM sl_recv_detail d WHERE d.单据编号=N'SL-2026-12-0001' ORDER BY d.id;
SELECT '入库行' t, 单据编号, 存货编码, ISNULL(仓库,N'<空>') 仓库, ISNULL(仓位编码,N'<空>') 仓位, 实收数量
FROM bl_purchase_in WHERE 单据编号=N'PI-2026-12-0003' ORDER BY id;
SELECT '链路' t, source_panel_code, source_form_no, target_panel_code, target_form_no, link_status
FROM form_flow_link WHERE target_form_no=N'PI-2026-12-0003';

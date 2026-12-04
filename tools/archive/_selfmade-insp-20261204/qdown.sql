SET NOCOUNT ON;
SELECT 单据编号, 业务类型, 入库类别, 经手人, 备注 FROM bd_finish_in WHERE 单据编号=N'FI-2026-12-0001';
SELECT 单据编号, 序号, 产品编码, 产品名称, 规格型号, 批号, 实收数量, 计量单位, 仓库 FROM bl_finish_in WHERE 单据编号=N'FI-2026-12-0001';
SELECT 单据编号, 物料名称, 物料编码, 物料批次, 生产数量, 问题来源, 问题描述, 备注, 检验数据记录单号 FROM qc_bhz WHERE 单据编号=N'BHZ-2026-12-0001';
SELECT 单据编号, 入库单号, 不合格品处理单号 FROM qc_self_insp_rec WHERE 单据编号=N'ZZJY-2026-12-0001';
SELECT source_panel_code, source_form_no, target_panel_code, target_form_no, inventory_code, source_quantity, linked_quantity, batch_no, link_status FROM form_flow_link WHERE source_form_no=N'ZZJY-2026-12-0001';

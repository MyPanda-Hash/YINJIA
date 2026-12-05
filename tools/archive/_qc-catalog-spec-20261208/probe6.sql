SET NOCOUNT ON;
SELECT TOP 5 N'RECV' AS k, 物料编码, 规格型号, 批次号, 单据编号 FROM sl_recv_detail WHERE 物料编码 IN (N'YJ-XH-001',N'YJ-XH-002',N'YJ-YKRS-014') AND ISNULL(规格型号,N'')<>N'' ORDER BY id DESC;
SELECT TOP 5 N'PU' AS k, 存货编码, 规格型号, 批号 FROM bl_pu_order WHERE 存货编码 IN (N'YJ-XH-001',N'YJ-XH-002',N'YJ-YKRS-014') AND ISNULL(规格型号,N'')<>N'' ORDER BY id DESC;
SELECT TOP 5 N'SALE' AS k, 存货编码, 规格型号 FROM bl_sale_out WHERE 存货编码 IN (N'YJ-XH-001') AND ISNULL(规格型号,N'')<>N'';

-- 只读:两条规格型号差异的取证
SELECT 单据编号, 序号, 产品编码, 产品名称, 规格型号 FROM bl_finish_in
WHERE 单据编号='CPRK-20260907-00001' OR 单据编号='CPRK-20260912-00004' ORDER BY 单据编号, 序号;
GO
SELECT 存货编码, 存货名称, 规格型号 FROM bs_inv WHERE 存货编码 IN (
  SELECT 产品编码 FROM bl_finish_in WHERE 单据编号 IN ('CPRK-20260907-00001','CPRK-20260912-00004'));

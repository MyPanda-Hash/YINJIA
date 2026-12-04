SET NOCOUNT ON;
SELECT 物料类别, 物料编号 FROM qc_insp_req;
SELECT 物料类别, 物料编号 FROM qc_insp_req_series;
SELECT TOP 5 存货编码, 存货名称, 计量单位 FROM bs_inv WHERE 存货名称 = N'YJ-XH-001';
SELECT COUNT(*) AS bk FROM bs_inv WHERE 存货名称 LIKE N'BK1%';

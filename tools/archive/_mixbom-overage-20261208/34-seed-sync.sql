SET NOCOUNT ON;
-- 清理上一次
DELETE FROM dbo.rd_mold_proc_detail WHERE 单据编号=N'ZZ-MP-OVERAGE-TEST';
DELETE FROM dbo.rd_mold_proc_head WHERE 单据编号=N'ZZ-MP-OVERAGE-TEST';
DELETE FROM dbo.yj_doc_status WHERE panel_code='RD_MOLD_PROC' AND doc_no=N'ZZ-MP-OVERAGE-TEST';
DELETE FROM dbo.bs_mix_bom WHERE 单据编号=N'ZZ-MIX-OVERAGE-TEST-01';
DELETE FROM dbo.yj_doc_status WHERE panel_code='MIX_BOM' AND doc_no=N'ZZ-MIX-OVERAGE-TEST-01';

-- 目标清单(让 sync 走覆盖分支,不占新号)
INSERT INTO dbo.bs_mix_bom (单据编号,产品编号,产品名称,烧结类型,来源单号,版本号,状态,行序,物料种类,物料编号,物料名称,添加比例,单支含量g,设计添加量,行备注,超额数量,理论最高灌料重量g,asp_user1,asp_time1,asp_cancel)
VALUES (N'ZZ-MIX-OVERAGE-TEST-01',N'ZZ-MIX-OVERAGE-TEST',N'超额测试',N'烧结工艺清单',NULL,N'OLD',N'启用',1,N'占位',N'OLD-1',N'旧行',N'1%',N'1',N'1%',N'',N'3',NULL,N'test',GETDATE(),'N');

-- 源烧结单(已归档)
INSERT INTO dbo.rd_mold_proc_head (单据编号,单据日期,产品编号,产品名称,版本号,理论最低灌料重量g,理论灌料中间值g,理论最高灌料重量g,理论水分)
VALUES (N'ZZ-MP-OVERAGE-TEST',N'2026-12-08',N'ZZ-MIX-OVERAGE-TEST-tb',N'超额测试',N'V-TEST',N'151.9',N'156.2',N'160.3',N'4.38%');
INSERT INTO dbo.rd_mold_proc_detail (单据编号,表区,序号,物料种类,物料编号,物料名称,实际添加比例,单支物料含量,设计添加量)
VALUES
(N'ZZ-MP-OVERAGE-TEST',N'配方表',N'1',N'炭粉',N'A-32-13',N'富锶料',N'39.00%',N'58.27',N'39.00%'),
(N'ZZ-MP-OVERAGE-TEST',N'配方表',N'2',N'炭粉',N'A-48-26',N'SSC-Q3阻垢料',N'25.00%',N'37.35',N'25.00%'),
(N'ZZ-MP-OVERAGE-TEST',N'配方表',N'3',N'胶粉',N'A-32-26',N'载银颗粒碳',N'28.00%',N'41.83',N'28.00%'),
(N'ZZ-MP-OVERAGE-TEST',N'配方表',N'4',N'胶粉',N'3-01-16-0012',N'SP-FX2-X60-RO',N'8.00%',N'11.95',N'8.00%');
INSERT INTO dbo.yj_doc_status (panel_code,doc_no,canceled,saved,archived,update_at) VALUES ('RD_MOLD_PROC',N'ZZ-MP-OVERAGE-TEST','N','Y','Y',GETDATE());
SELECT 单据编号,产品编号,版本号,理论最高灌料重量g FROM dbo.rd_mold_proc_head WHERE 单据编号=N'ZZ-MP-OVERAGE-TEST';
GO

SET NOCOUNT ON;
DELETE FROM dbo.bs_mix_bom WHERE 单据编号 = N'ZZ-MIX-OVERAGE-TEST-01';
INSERT INTO dbo.bs_mix_bom (单据编号,产品编号,产品名称,烧结类型,来源单号,版本号,状态,行序,物料种类,物料编号,物料名称,添加比例,单支含量g,设计添加量,行备注,超额数量,理论最高灌料重量g,asp_user1,asp_time1,asp_cancel)
VALUES
(N'ZZ-MIX-OVERAGE-TEST-01',N'ZZ-MIX-OVERAGE-TEST',N'超额测试',N'烧结工艺清单',NULL,N'TEST',N'启用',1,N'炭粉',N'A-32-13',N'富锶料',N'39.00%',N'62.52',N'39.00%',N'',N'3',N'160.3',N'test',GETDATE(),'N'),
(N'ZZ-MIX-OVERAGE-TEST-01',N'ZZ-MIX-OVERAGE-TEST',N'超额测试',N'烧结工艺清单',NULL,N'TEST',N'启用',2,N'炭粉',N'A-48-26',N'SSC-Q3阻垢料',N'25.00%',N'40.08',N'25.00%',N'',N'3',N'160.3',N'test',GETDATE(),'N'),
(N'ZZ-MIX-OVERAGE-TEST-01',N'ZZ-MIX-OVERAGE-TEST',N'超额测试',N'烧结工艺清单',NULL,N'TEST',N'启用',3,N'胶粉',N'A-32-26',N'载银颗粒碳',N'28.00%',N'44.88',N'28.00%',N'',N'3',N'160.3',N'test',GETDATE(),'N'),
(N'ZZ-MIX-OVERAGE-TEST-01',N'ZZ-MIX-OVERAGE-TEST',N'超额测试',N'烧结工艺清单',NULL,N'TEST',N'启用',4,N'胶粉',N'3-01-16-0012',N'SP-FX2-X60-RO',N'8.00%',N'12.82',N'8.00%',N'',N'3',N'160.3',N'test',GETDATE(),'N');
SELECT 单据编号,行序,物料编号,添加比例,单支含量g,超额数量,理论最高灌料重量g FROM dbo.bs_mix_bom WHERE 单据编号=N'ZZ-MIX-OVERAGE-TEST-01' ORDER BY 行序;
GO

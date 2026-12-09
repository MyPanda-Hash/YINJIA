/* 测试账套验证数据:给 A-32-32 造一张《混料物料清单》(3 个 kg 料)。
   只允许 HSDZ_MES_TEST;幂等(先删本脚本造的单)。
   用法: cd tools && YINJIA_SQL_DB=HSDZ_MES_TEST java -cp lib/mssql-jdbc.jar DbSync.java run archive/_mix-batch-20261209/seed-test-bom.sql */
SET NOCOUNT ON;
IF DB_NAME() <> N'HSDZ_MES_TEST'
    THROW 51000, N'只允许在 HSDZ_MES_TEST 造验证数据。', 1;

DELETE FROM dbo.bs_mix_bom WHERE 单据编号 = N'MB-T2901';

INSERT INTO dbo.bs_mix_bom
  (单据编号, 产品编号, 产品名称, 烧结类型, 来源单号, 版本号, 状态, 行序,
   物料种类, 物料编号, 物料名称, 添加比例, 单支含量g, 设计添加量, 行备注,
   理论最高灌料重量g, 超额数量, asp_user1, asp_time1, asp_cancel)
VALUES
  (N'MB-T2901', N'A-32-32', N'PP复合阻垢抑菌炭棒/滤芯', N'烧结工艺清单', N'TEST-20261209', N'VTEST-001', N'启用', 1,
   N'粉料', N'A-32-26', N'载银颗粒碳', '50%', '100', '0', N'', N'200', N'3', N'verify', SYSDATETIME(), 'N'),
  (N'MB-T2901', N'A-32-32', N'PP复合阻垢抑菌炭棒/滤芯', N'烧结工艺清单', N'TEST-20261209', N'VTEST-001', N'启用', 2,
   N'粉料', N'AGC-2040', N'颗粒载银炭', '30%', '60', '0', N'', N'200', N'3', N'verify', SYSDATETIME(), 'N'),
  (N'MB-T2901', N'A-32-32', N'PP复合阻垢抑菌炭棒/滤芯', N'烧结工艺清单', N'TEST-20261209', N'VTEST-001', N'启用', 3,
   N'粉料', N'A-57-01', N'压电抑菌陶瓷球', '20%', '40', '0', N'', N'200', N'3', N'verify', SYSDATETIME(), 'N');

SELECT 单据编号, COUNT(*) AS 行数, MAX(版本号) AS 版本 FROM dbo.bs_mix_bom WHERE 单据编号 = N'MB-T2901' GROUP BY 单据编号;

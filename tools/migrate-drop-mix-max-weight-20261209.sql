/* ============================================================================
   migrate-drop-mix-max-weight-20261209.sql
   撤掉「最大混料重量落库」——改成手机页面内缓存(2026-12-09 用户口径二次修正)

   用户口径(原话):「最大混料重量……这个不需要写库,不需要只需要在页面内缓存」

   背景:当天上午的 migrate-mix-batch-no-20261209.sql 给 plang 加过 [混料最大重量],
   原意是"填一次固定、关页面不清零"。用户随后明确:**不写库**,值只在本页有效
   (提交本锅后还留着、接着下一锅;刷新/换单/退出就没了)。服务端改为每次
   task / scanMaterial / save 随请求带上该值现算本批应投 —— 这一列成了死列,清掉。

   做的事(幂等):
     ① plang 删列 [混料最大重量](列上挂着的中文注明随列一起删);
     ② 守卫:列不存在。
   ⚠ 先换 jar 再跑本脚本:旧 jar 还会 SELECT 这一列,先删列会让扫码混料页 500。

   执行(两账套,先正式后测试):
     cd tools && java -cp lib/mssql-jdbc.jar DbSync.java run migrate-drop-mix-max-weight-20261209.sql
     YINJIA_SQL_DB=HSDZ_MES_TEST java -cp lib/mssql-jdbc.jar DbSync.java run migrate-drop-mix-max-weight-20261209.sql
   ============================================================================ */
SET NOCOUNT ON;
SET XACT_ABORT ON;

IF DB_NAME() NOT IN (N'HSDZ_MES', N'HSDZ_MES_TEST')
    THROW 51000, N'请显式选择 HSDZ_MES 或 HSDZ_MES_TEST,禁止在其他数据库执行。', 1;
IF OBJECT_ID(N'dbo.plang', N'U') IS NULL
    THROW 51000, N'plang 不存在,不能在无工单表的库里执行本脚本。', 1;

BEGIN TRY
    BEGIN TRANSACTION;

    IF COL_LENGTH(N'dbo.plang', N'混料最大重量') IS NOT NULL
        ALTER TABLE dbo.plang DROP COLUMN [混料最大重量];

    IF COL_LENGTH(N'dbo.plang', N'混料最大重量') IS NOT NULL
        THROW 51000, N'plang.混料最大重量 删除失败。', 1;

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;
GO

SELECT CASE WHEN COL_LENGTH(N'dbo.plang', N'混料最大重量') IS NULL THEN N'OK(已无该列)' ELSE N'FAIL' END AS 结果;
SELECT N'RESULT: MIX-MAX-WEIGHT-DROPPED' AS 结果;

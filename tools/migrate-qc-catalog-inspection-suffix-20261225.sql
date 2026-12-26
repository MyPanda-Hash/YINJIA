-- 目录只在检验单号后显示来源行序号。撤销 migrate-qc-catalog-source-20261225.sql
-- 新增的两个展示字段，不动列、视图、跨面板共用译名、检验数据和历史目录。
SET NOCOUNT ON;
SET XACT_ABORT ON;
IF OBJECT_ID(N'dbo.yj_field',N'U') IS NULL OR OBJECT_ID(N'dbo.qc_catalog_detail',N'U') IS NULL
BEGIN
    PRINT N'[SKIP] 本账套未安装待检验目录';
    RETURN;
END;

BEGIN TRY
    BEGIN TRANSACTION;
    IF EXISTS (
        SELECT panel_code FROM dbo.yj_field WITH (UPDLOCK,HOLDLOCK)
         WHERE panel_code IN ('QC_CATALOG','QC_SELF_CATALOG')
           AND col_name=N'采购订单号' AND place='detail'
         GROUP BY panel_code HAVING COUNT(*)>1
    )
        RAISERROR(N'待检验目录存在多个采购订单号字段，需先核对',16,1);

    DELETE FROM dbo.yj_field
     WHERE panel_code IN ('QC_CATALOG','QC_SELF_CATALOG')
       AND col_name=N'采购订单号' AND label=N'采购订单号' AND place='detail'
       AND data_type=N'文本' AND seq=25 AND width=160 AND editable=0 AND required=0
       AND hidden=0 AND visible=1 AND label_en=N'Purchase Order Number';
    DECLARE @removed int=@@ROWCOUNT;
    IF @removed>2 OR EXISTS (
        SELECT 1 FROM dbo.yj_field
         WHERE panel_code IN ('QC_CATALOG','QC_SELF_CATALOG')
           AND col_name=N'采购订单号' AND place='detail'
    )
        RAISERROR(N'采购订单号字段与前置迁移不一致，已停止处理',16,1);
    COMMIT TRANSACTION;
    PRINT CONCAT(N'[OK] 待检验目录移除独立采购订单号展示字段 ',@removed,N' 个');
END TRY
BEGIN CATCH
    IF @@TRANCOUNT>0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;

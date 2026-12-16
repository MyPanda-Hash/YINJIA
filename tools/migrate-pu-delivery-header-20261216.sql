-- 送货单按打印记录保留地址全文及送货日期。存量记录缺少地址，不用当前默认值回填。
IF DB_NAME() = N'master' USE HSDZ_MES;
GO
SET XACT_ABORT ON;
SET NOCOUNT ON;
IF OBJECT_ID(N'dbo.bd_pu_print', N'U') IS NULL
BEGIN
    PRINT N'[SKIP] 本账套没有采购订单打印表';
    RETURN;
END;
BEGIN TRY
    BEGIN TRANSACTION;
    IF COL_LENGTH('dbo.bd_pu_print', N'送货日期') IS NULL
        EXEC sys.sp_executesql N'ALTER TABLE dbo.bd_pu_print ADD [送货日期] date NULL';
    IF COL_LENGTH('dbo.bd_pu_print', N'送货地址') IS NULL
        EXEC sys.sp_executesql N'ALTER TABLE dbo.bd_pu_print ADD [送货地址] nvarchar(200) NULL';
    IF (SELECT COUNT(*) FROM sys.columns WHERE object_id=OBJECT_ID('dbo.bd_pu_print') AND is_nullable=1
        AND ((name=N'送货日期' AND TYPE_NAME(user_type_id)='date') OR
             (name=N'送货地址' AND TYPE_NAME(user_type_id)='nvarchar' AND max_length>=400)))<>2
        RAISERROR(N'送货单快照列类型或长度不符合要求',16,1);
    IF NOT EXISTS (SELECT 1 FROM sys.extended_properties WHERE class=1 AND major_id=OBJECT_ID('dbo.bd_pu_print')
        AND name=N'MS_Description' AND minor_id=COLUMNPROPERTY(major_id,N'送货日期','ColumnId'))
        EXEC sys.sp_addextendedproperty N'MS_Description',N'送货单首印时选定的送货日期，与订单日期独立',
            N'SCHEMA',N'dbo',N'TABLE',N'bd_pu_print',N'COLUMN',N'送货日期';
    IF NOT EXISTS (SELECT 1 FROM sys.extended_properties WHERE class=1 AND major_id=OBJECT_ID('dbo.bd_pu_print')
        AND name=N'MS_Description' AND minor_id=COLUMNPROPERTY(major_id,N'送货地址','ColumnId'))
        EXEC sys.sp_addextendedproperty N'MS_Description',N'送货单首印时选定的收货地址全文，重打沿用',
            N'SCHEMA',N'dbo',N'TABLE',N'bd_pu_print',N'COLUMN',N'送货地址';
    COMMIT;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK;
    THROW;
END CATCH;
GO

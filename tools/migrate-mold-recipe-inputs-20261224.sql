-- 弹窗输入随唯一的单据头保存，仅由配方接口读写，不加入纸面字段或打印。
SET NOCOUNT ON;
SET XACT_ABORT ON;
IF DB_NAME() NOT IN (N'HSDZ_MES', N'HSDZ_MES_TEST')
    THROW 51000, N'请在 MES 正式或测试账套执行', 1;
DECLARE @obj int = OBJECT_ID(N'dbo.rd_mold_proc_head', N'U');
IF @obj IS NULL
BEGIN
    PRINT N'[SKIP] 此账套无烧结工艺清单头表';
    RETURN;
END;

BEGIN TRANSACTION;
IF COL_LENGTH(N'dbo.rd_mold_proc_head', N'配方计算参数') IS NULL
    ALTER TABLE dbo.rd_mold_proc_head ADD [配方计算参数] nvarchar(max) NULL;
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id=@obj AND name=N'配方计算参数'
               AND system_type_id=TYPE_ID(N'nvarchar') AND max_length=-1 AND is_nullable=1)
    THROW 51001, N'配方计算参数列类型或可空性不正确', 1;
IF NOT EXISTS (SELECT 1 FROM sys.extended_properties WHERE class=1 AND major_id=@obj
               AND minor_id=COLUMNPROPERTY(@obj, N'配方计算参数', 'ColumnId') AND name=N'MS_Description')
    EXEC sys.sp_addextendedproperty N'MS_Description',
        N'本单最近一次手动保存的配方计算输入（工艺参数、车间、模具、物料行及料位含水率 JSON）',
        N'SCHEMA', N'dbo', N'TABLE', N'rd_mold_proc_head', N'COLUMN', N'配方计算参数';
COMMIT;
PRINT N'[PASS] 烧结工艺清单配方计算参数列已就绪';

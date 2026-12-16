-- 12-15 现场 08 / 21。规格书的组号与手填序号不作排序键，表区行序仅供服务端持久化。
-- 存量行不回写，未再次保存的单据仍按主键顺序展示。prod.perf 历史词条原样保留。
IF DB_NAME() = N'master' USE HSDZ_MES;
GO
SET NOCOUNT ON;
SET XACT_ABORT ON;
BEGIN TRY
    BEGIN TRAN;
    IF NOT EXISTS (SELECT 1 FROM dbo.yj_field WHERE panel_code=N'RD_PROD_INFO' AND label=N'主要性能描述' AND place=N'header')
        PRINT N'[rd-sheet] 无产品信息表性能描述，跳过';
    ELSE BEGIN
        IF (SELECT COUNT(*) FROM dbo.yj_field WHERE panel_code=N'RD_PROD_INFO' AND label=N'主要性能描述' AND place=N'header') <> 1
            RAISERROR(N'产品信息表性能描述注册重复',16,1);
        UPDATE dbo.yj_field SET data_type=N'多行文本', dict_sql=NULL
         WHERE panel_code=N'RD_PROD_INFO' AND label=N'主要性能描述' AND place=N'header'
           AND col_name=N'特殊性能描述' AND (ISNULL(data_type,N'')<>N'多行文本' OR dict_sql IS NOT NULL);
        IF NOT EXISTS (SELECT 1 FROM dbo.yj_field WHERE panel_code=N'RD_PROD_INFO' AND label=N'主要性能描述'
                        AND place=N'header' AND col_name=N'特殊性能描述' AND data_type=N'多行文本' AND dict_sql IS NULL)
            RAISERROR(N'产品信息表主要性能描述映射异常',16,1);
    END;

    -- 产品信息表可以录入 1000 字，避免分发草稿或手工引用到规格书时超过旧 500 字限制。
    IF COL_LENGTH('dbo.rd_spec_doc_head', N'产品主要性能') IS NULL
        PRINT N'[rd-sheet] 无规格书产品主要性能，跳过';
    ELSE BEGIN
        IF NOT EXISTS (SELECT 1 FROM dbo.yj_field WHERE panel_code=N'RD_SPEC_DOC' AND place=N'header'
                        AND label=N'产品主要性能' AND col_name=N'产品主要性能')
            RAISERROR(N'规格书产品主要性能映射异常',16,1);
        IF EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID(N'dbo.rd_spec_doc_head')
                    AND name=N'产品主要性能' AND TYPE_NAME(user_type_id)=N'nvarchar' AND is_nullable=1
                    AND max_length BETWEEN 1 AND 1999)
            EXEC sys.sp_executesql N'ALTER TABLE dbo.rd_spec_doc_head ALTER COLUMN [产品主要性能] nvarchar(1000) NULL';
        IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID(N'dbo.rd_spec_doc_head')
                    AND name=N'产品主要性能' AND TYPE_NAME(user_type_id)=N'nvarchar' AND (max_length>=2000 OR max_length=-1))
            RAISERROR(N'规格书产品主要性能长度不足',16,1);
    END;

    IF OBJECT_ID(N'dbo.rd_spec_doc_detail', N'U') IS NULL
        PRINT N'[rd-sheet] 无规格书明细，跳过';
    ELSE BEGIN
        IF COL_LENGTH('dbo.rd_spec_doc_detail', N'表区行序') IS NULL
            EXEC sys.sp_executesql N'ALTER TABLE dbo.rd_spec_doc_detail ADD [表区行序] int NULL';
        IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID(N'dbo.rd_spec_doc_detail')
                         AND name=N'表区行序' AND TYPE_NAME(user_type_id)=N'int' AND is_nullable=1)
            RAISERROR(N'规格书表区行序列类型异常',16,1);
        IF NOT EXISTS (SELECT 1 FROM sys.extended_properties WHERE class=1 AND major_id=OBJECT_ID(N'dbo.rd_spec_doc_detail')
                          AND minor_id=COLUMNPROPERTY(OBJECT_ID(N'dbo.rd_spec_doc_detail'),N'表区行序','ColumnId') AND name=N'MS_Description')
            EXEC sys.sp_addextendedproperty N'MS_Description', N'规格书明细在所属表区内的纸面顺序，从 1 开始。历史空值按主键排列。',
                'SCHEMA','dbo','TABLE','rd_spec_doc_detail','COLUMN',N'表区行序';
    END;
    COMMIT;
    PRINT N'[rd-sheet] 主要性能描述、规格书长度与表区行序已核对';
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK;
    THROW;
END CATCH;
GO

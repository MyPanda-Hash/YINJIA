-- 加标水的每一行按测试项目分组。原链只有改名脚本，缺登记时改名会空跑。
-- 复用旧行表的“测试项目”列。没有该列的账套用独立的“项目归属”列，避免与头字段同名。
-- 留空的老行仍由纸面按原规则归组。此迁移不回写任何业务记录。
IF DB_NAME() = N'master' USE HSDZ_MES;
SET NOCOUNT ON;
SET XACT_ABORT ON;
IF NOT EXISTS (SELECT 1 FROM dbo.yj_panel WHERE panel_code='RD_SPIKE_WATER')
BEGIN
    PRINT N'[SKIP] 该账套未登记加标水配置记录表';
    RETURN;
END;
BEGIN TRY
    BEGIN TRANSACTION;
    IF NOT EXISTS (SELECT 1 FROM dbo.yj_panel WHERE panel_code='RD_SPIKE_WATER' AND line_table=N'rd_spike_water_detail')
       OR OBJECT_ID(N'dbo.rd_spike_water_detail',N'U') IS NULL
        RAISERROR(N'加标水行表与面板登记不符',16,1);
    DECLARE @col sysname;
    SELECT @col=col_name FROM dbo.yj_field
     WHERE panel_code='RD_SPIKE_WATER' AND place='detail' AND label=N'项目归属';
    IF @col IS NOT NULL AND @col NOT IN (N'项目归属',N'测试项目')
        RAISERROR(N'项目归属已绑定其他字段，拒绝覆盖',16,1);
    IF @col IS NULL
        SET @col=CASE WHEN COL_LENGTH(N'dbo.rd_spike_water_detail',N'测试项目') IS NOT NULL THEN N'测试项目' ELSE N'项目归属' END;
    IF @col=N'项目归属' AND COL_LENGTH(N'dbo.rd_spike_water_detail',@col) IS NULL
        EXEC sys.sp_executesql N'ALTER TABLE dbo.rd_spike_water_detail ADD [项目归属] nvarchar(100) NULL';
    IF COL_LENGTH(N'dbo.rd_spike_water_detail',@col) IS NULL
        RAISERROR(N'加标水行归属列缺失',16,1);
    IF EXISTS (SELECT 1 FROM dbo.yj_field WHERE panel_code='RD_SPIKE_WATER' AND place LIKE '%detail%'
               AND (col_name IN (N'测试项目',N'项目归属') OR label IN (N'测试项目',N'项目归属'))
               AND (col_name<>@col OR label NOT IN (N'项目归属',N'测试项目') OR place<>'detail'))
        RAISERROR(N'加标水分组字段存在冲突，拒绝覆盖',16,1);

    IF NOT EXISTS (SELECT 1 FROM dbo.yj_field WHERE panel_code='RD_SPIKE_WATER' AND place='detail' AND col_name=@col)
        INSERT dbo.yj_field (panel_code,col_name,label,data_type,place,seq,width,editable,required,hidden,visible)
        VALUES ('RD_SPIKE_WATER',@col,N'项目归属',N'文本','detail',900,120,0,0,1,1);
    ELSE
    BEGIN
        UPDATE dbo.yj_field SET label=N'项目归属',hidden=1,editable=0,required=0
         WHERE panel_code='RD_SPIKE_WATER' AND place='detail' AND col_name=@col
           AND label IN (N'测试项目',N'项目归属') AND (label<>N'项目归属' OR hidden<>1 OR editable<>0 OR required<>0);
        IF @@ROWCOUNT>1 RAISERROR(N'加标水分组字段重复，拒绝覆盖',16,1);
    END;
    INSERT dbo.yj_translation (scope,ref_key,locale,[text],source)
    SELECT 'field',N'项目归属',l.locale,l.title,'manual'
      FROM (VALUES('en',N'Test item (row owner)'),('ja',N'所属試験項目')) l(locale,title)
     WHERE NOT EXISTS (SELECT 1 FROM dbo.yj_translation t WHERE t.scope='field' AND t.ref_key=N'项目归属' AND t.locale=l.locale);
    IF (SELECT COUNT(*) FROM dbo.yj_field WHERE panel_code='RD_SPIKE_WATER' AND place='detail'
        AND label=N'项目归属' AND col_name=@col AND hidden=1 AND editable=0 AND required=0)<>1
        RAISERROR(N'加标水分组登记自检失败',16,1);
    COMMIT;
    SELECT DB_NAME() AS [账套],@col AS [行归属物理列],N'项目归属' AS [字段名];
END TRY
BEGIN CATCH
    IF @@TRANCOUNT>0 ROLLBACK;
    DECLARE @msg nvarchar(2048)=ERROR_MESSAGE();
    RAISERROR(N'加标水分组登记失败：%s',16,1,@msg);
END CATCH;

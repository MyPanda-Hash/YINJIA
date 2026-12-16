-- 研发数据记录表统一基本信息。沿用原有目的、尺寸/规格、标准等数据键，补齐缺项。
-- 功能性滤效已有完整基本信息。特殊数据记录表为文件档案，不参与纸面字段迁移。
IF DB_NAME() = N'master' USE HSDZ_MES;
SET NOCOUNT ON;
SET XACT_ABORT ON;

DECLARE @panels TABLE (code varchar(30) PRIMARY KEY, tbl sysname);
INSERT @panels VALUES
('RD_ALKALINE', N'rd_alkaline_head'), ('RD_ANTIBACT', N'rd_antibact_head'),
('RD_DROP_PREC', N'rd_drop_prec_head'), ('RD_MINERAL', N'rd_mineral_head'),
('RD_RO_PROTECT', N'rd_ro_protect_head'), ('RD_SCALE', N'rd_scale_head'),
('RD_SOAK', N'rd_soak_head');

DECLARE @defs TABLE (k sysname PRIMARY KEY, seq int, n int, en nvarchar(100), ja nvarchar(100));
INSERT @defs VALUES
(N'样品数', 310, 10, N'Sample count', N'試料数'),
(N'规格', 320, 200, N'Specification', N'仕様'),
(N'测试要求', 350, 1000, N'Test requirements', N'試験要件'),
(N'测试标准', 360, 300, N'Test standard', N'試験規格'),
(N'测试时间', 370, 200, N'Test time', N'試験時間'),
(N'本次测试时间', 370, 200, N'Overall test time', N'今回の試験時間'),
(N'本次实验目的', 380, 1000, N'Experiment objective', N'今回の実験目的');
DECLARE @i int = 1;
WHILE @i <= 6
BEGIN
    DECLARE @s nvarchar(1) = CONVERT(nvarchar(1),@i);
    INSERT @defs VALUES
      (N'样品配方'+@s, 330+@i, 1000, N'Sample formula '+@s, N'試料配合'+@s),
      (N'样品信息'+@s, 340+@i, 1000, N'Sample information '+@s, N'試料情報'+@s);
    SET @i = @i + 1;
END;

-- 压降精度的“测试时间”已是明细键，新增独立头字段。其余已有键直接由纸面复用。
DECLARE @need TABLE (code varchar(30), tbl sysname, k sysname, n int, seq int, PRIMARY KEY(code,k));
INSERT @need
SELECT p.code, p.tbl, d.k, d.n, d.seq FROM @panels p CROSS JOIN @defs d
WHERE d.k LIKE N'样品%'
   OR (d.k=N'规格' AND p.code IN ('RD_ANTIBACT','RD_SOAK'))
   OR (d.k=N'测试要求' AND p.code<>'RD_DROP_PREC')
   OR (d.k=N'测试标准' AND p.code IN ('RD_ALKALINE','RD_DROP_PREC','RD_SCALE','RD_RO_PROTECT'))
   OR (d.k=N'测试时间' AND p.code IN ('RD_MINERAL','RD_SCALE','RD_RO_PROTECT'))
   OR (d.k IN (N'本次测试时间',N'本次实验目的') AND p.code='RD_DROP_PREC');

-- 静态父表头作为显示名白名单，不改明细字段、分组和水质指标原设置。
DECLARE @groups TABLE (code varchar(30), title nvarchar(100), PRIMARY KEY(code,title));
INSERT @groups VALUES
('RD_FILTER_EFF',N'取样前样品：压力（PSI)/流速（L/min）'),
('RD_FILTER_EFF',N'出水含量（ug/L）'), ('RD_FILTER_EFF',N'去除率%'),
('RD_ALKALINE',N'浸泡24H口感测试(浸泡水量15.8ml）'), ('RD_ALKALINE',N'离子分析（mg/L)'),
('RD_MINERAL',N'锶 mg/L'), ('RD_MINERAL',N'偏硅酸 mg/L'), ('RD_MINERAL',N'PH'), ('RD_MINERAL',N'TDS'),
('RD_SCALE',N'过滤后出水烧开后硬度H2'), ('RD_SCALE',N'阻垢率（%）'),
('RD_RO_PROTECT',N'流速衰减'), ('RD_RO_PROTECT',N'脱盐率'),
('RD_DROP_PREC',N'冲水10分钟后压降');

BEGIN TRY
    BEGIN TRANSACTION;
    IF EXISTS (SELECT 1 FROM @panels x JOIN dbo.yj_panel p ON p.panel_code=x.code
               WHERE ISNULL(p.head_table,'')<>x.tbl OR OBJECT_ID(N'dbo.'+x.tbl,N'U') IS NULL)
        RAISERROR(N'研发记录头表与面板登记不符，拒绝写入',16,1);
    IF EXISTS (SELECT 1 FROM @panels x WHERE NOT EXISTS (SELECT 1 FROM dbo.yj_panel p WHERE p.panel_code=x.code))
        PRINT N'[SKIP] 缺失的研发面板不加列';
    DELETE n FROM @need n WHERE NOT EXISTS (SELECT 1 FROM dbo.yj_panel p WHERE p.panel_code=n.code);
    IF EXISTS (SELECT 1 FROM @need n JOIN dbo.yj_field f ON f.panel_code=n.code AND (f.col_name=n.k OR f.label=n.k)
               WHERE f.label<>n.k OR f.col_name<>n.k OR f.place NOT LIKE '%header%')
        RAISERROR(N'研发新增字段已被其他键或位置占用，拒绝覆盖',16,1);

    DECLARE @tbl sysname, @k sysname, @n int, @sql nvarchar(max);
    DECLARE addcol CURSOR LOCAL FAST_FORWARD FOR SELECT tbl,k,n FROM @need ORDER BY tbl,seq;
    OPEN addcol;
    FETCH NEXT FROM addcol INTO @tbl,@k,@n;
    WHILE @@FETCH_STATUS=0
    BEGIN
        IF COL_LENGTH(N'dbo.'+@tbl,@k) IS NULL
        BEGIN
            SET @sql=N'ALTER TABLE dbo.'+QUOTENAME(@tbl)+N' ADD '+QUOTENAME(@k)
                   + N' nvarchar('+CONVERT(nvarchar(5),@n)+N') NULL';
            EXEC sys.sp_executesql @sql;
        END;
        FETCH NEXT FROM addcol INTO @tbl,@k,@n;
    END;
    CLOSE addcol;
    DEALLOCATE addcol;

    INSERT dbo.yj_field (panel_code,col_name,label,data_type,place,seq,width,editable,required,hidden,visible)
    SELECT n.code,n.k,n.k,N'文本',N'header',n.seq,150,1,0,0,1
    FROM @need n WHERE NOT EXISTS (SELECT 1 FROM dbo.yj_field f WHERE f.panel_code=n.code AND f.col_name=n.k);

    INSERT dbo.yj_translation (scope,ref_key,locale,[text],source)
    SELECT 'field',d.k,l.locale,CASE WHEN l.locale='en' THEN d.en ELSE d.ja END,'manual'
    FROM @defs d CROSS JOIN (VALUES ('en'),('ja')) l(locale)
    WHERE EXISTS (SELECT 1 FROM @need n WHERE n.k=d.k)
      AND NOT EXISTS (SELECT 1 FROM dbo.yj_translation t WHERE t.scope='field' AND t.ref_key=d.k AND t.locale=l.locale);

    DECLARE @code varchar(30), @title nvarchar(110), @cfg nvarchar(max);
    DECLARE titles CURSOR LOCAL FAST_FORWARD FOR
        SELECT g.code,N'父表头：'+g.title FROM @groups g JOIN dbo.yj_panel p ON p.panel_code=g.code ORDER BY g.code,g.title;
    OPEN titles;
    FETCH NEXT FROM titles INTO @code,@title;
    WHILE @@FETCH_STATUS=0
    BEGIN
        SELECT @cfg=ISNULL(NULLIF(LTRIM(RTRIM(config)),N''),N'{}') FROM dbo.yj_panel WITH (UPDLOCK) WHERE panel_code=@code;
        IF ISJSON(@cfg)<>1 OR LEFT(@cfg,1)<>N'{' RAISERROR(N'研发面板配置异常，拒绝覆盖',16,1);
        IF JSON_QUERY(@cfg,'$.editableRowLabels') IS NULL
            SET @cfg=JSON_MODIFY(@cfg,'$.editableRowLabels',JSON_QUERY(N'[]'));
        IF LEFT(JSON_QUERY(@cfg,'$.editableRowLabels'),1)<>N'[' RAISERROR(N'行标题配置不是数组',16,1);
        -- 数据库兼容级别 100，不能使用 OPENJSON。
        IF CHARINDEX(N'"'+@title+N'"',REPLACE(JSON_QUERY(@cfg,'$.editableRowLabels'),N'\/',N'/'))=0
        BEGIN
            SET @cfg=JSON_MODIFY(@cfg,'append $.editableRowLabels',@title);
            UPDATE dbo.yj_panel SET config=@cfg,config_at=SYSDATETIME() WHERE panel_code=@code;
            IF @@ROWCOUNT<>1 RAISERROR(N'研发面板配置写入行数异常',16,1);
        END;
        FETCH NEXT FROM titles INTO @code,@title;
    END;
    CLOSE titles;
    DEALLOCATE titles;

    IF EXISTS (SELECT 1 FROM @need n WHERE COL_LENGTH(N'dbo.'+n.tbl,n.k) IS NULL OR
               (SELECT COUNT(*) FROM dbo.yj_field f WHERE f.panel_code=n.code AND f.col_name=n.k AND f.label=n.k AND f.place LIKE '%header%')<>1)
        RAISERROR(N'研发记录基本信息登记自检失败',16,1);
    IF EXISTS (SELECT 1 FROM @groups g JOIN dbo.yj_panel p ON p.panel_code=g.code
               WHERE CHARINDEX(N'"父表头：'+g.title+N'"',REPLACE(ISNULL(JSON_QUERY(p.config,'$.editableRowLabels'),N''),N'\/',N'/'))=0)
        RAISERROR(N'研发记录父表头登记自检失败',16,1);
    COMMIT;
    SELECT DB_NAME() AS [账套],code AS [面板],COUNT(*) AS [基本信息新增字段基线] FROM @need GROUP BY code;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT>0 ROLLBACK;
    DECLARE @msg nvarchar(2048)=ERROR_MESSAGE();
    RAISERROR(N'研发数据记录表基本信息迁移失败：%s',16,1,@msg);
END CATCH;

-- 加标水一单可登记多个测试项目。每行选填一张数据记录表，面板码和单号成对保存。
-- 不推断历史记录、不占用项目名称或自定义模板字段。回退脚本见 archive/_rd-spike-link-20261227/。
SET NOCOUNT ON;
SET XACT_ABORT ON;
IF NOT EXISTS (SELECT 1 FROM dbo.yj_panel WHERE panel_code='RD_SPIKE_WATER')
BEGIN
    PRINT N'[SKIP] 该账套未登记加标水配置记录表';
    RETURN;
END;
BEGIN TRY
    BEGIN TRANSACTION;
    DECLARE @table int=OBJECT_ID(N'dbo.rd_spike_water_detail',N'U');
    IF @table IS NULL OR NOT EXISTS (
        SELECT 1 FROM dbo.yj_panel WHERE panel_code='RD_SPIKE_WATER'
        AND line_table=N'rd_spike_water_detail' AND group_col=N'单据编号' AND pk_col=N'id')
        THROW 51000,N'加标水行表与面板登记不符',1;

    DECLARE @owner sysname=N'YJ_RD_SPIKE_LINK_20261227', @ids nvarchar(200);
    SELECT @ids=CONVERT(nvarchar(200),e.value)
      FROM sys.extended_properties e JOIN sys.columns c ON c.object_id=e.major_id AND c.column_id=e.minor_id
     WHERE e.class=1 AND c.object_id=@table AND c.name=N'数据记录单号' AND e.name=@owner;
    IF @ids IS NULL
    BEGIN
        IF EXISTS (SELECT 1 FROM sys.columns WHERE object_id=@table AND name IN (N'数据记录面板',N'数据记录单号'))
           OR EXISTS (SELECT 1 FROM dbo.yj_field WHERE panel_code='RD_SPIKE_WATER'
                AND (label IN (N'数据记录面板',N'数据记录单号') OR col_name IN (N'数据记录面板',N'数据记录单号')))
            THROW 51001,N'加标水关联字段已被占用，拒绝覆盖',1;
        EXEC sys.sp_executesql N'ALTER TABLE dbo.rd_spike_water_detail
            ADD [数据记录面板] nvarchar(40) NULL, [数据记录单号] nvarchar(60) NULL';
        EXEC sys.sp_addextendedproperty N'MS_Description',N'本行关联的数据记录表面板码，与数据记录单号配对',
             N'SCHEMA',N'dbo',N'TABLE',N'rd_spike_water_detail',N'COLUMN',N'数据记录面板';
        EXEC sys.sp_addextendedproperty N'MS_Description',N'本行关联的数据记录表单据编号，未关联时为空',
             N'SCHEMA',N'dbo',N'TABLE',N'rd_spike_water_detail',N'COLUMN',N'数据记录单号';
        -- 由纸面参照成对选择，不开放通用文本手填。可见字段允许显式解除时写 NULL。
        INSERT dbo.yj_field (panel_code,col_name,label,data_type,place,seq,width,editable,required,hidden,visible)
        VALUES ('RD_SPIKE_WATER',N'数据记录面板',N'数据记录面板',N'文本','detail',880,160,0,0,0,1),
               ('RD_SPIKE_WATER',N'数据记录单号',N'数据记录单号',N'文本','detail',890,180,0,0,0,1);
    END;

    DECLARE @inserted TABLE (id int);
    INSERT dbo.yj_translation (scope,ref_key,locale,[text],source)
    OUTPUT inserted.id INTO @inserted
    SELECT 'field',v.label,v.locale,v.title,'manual'
      FROM (VALUES (N'数据记录面板','en',N'Data record panel'),
                   (N'数据记录面板','ja',N'データ記録表の画面コード'),
                   (N'数据记录单号','en',N'Data record no.'),
                   (N'数据记录单号','ja',N'データ記録表の伝票番号')) v(label,locale,title)
     WHERE NOT EXISTS (SELECT 1 FROM dbo.yj_translation t
         WHERE t.scope='field' AND t.ref_key=v.label AND t.locale=v.locale);
    -- 记下本脚本实际新增的译名 ID，回退时不删既有译名。
    IF @ids IS NULL
    BEGIN
        SELECT @ids=N','+ISNULL((SELECT CONVERT(nvarchar(11),id)+N',' FROM @inserted ORDER BY id FOR XML PATH('')),N'');
        EXEC sys.sp_addextendedproperty @owner,@ids,
             N'SCHEMA',N'dbo',N'TABLE',N'rd_spike_water_detail',N'COLUMN',N'数据记录单号';
    END;
    IF (SELECT COUNT(*) FROM sys.columns WHERE object_id=@table AND is_nullable=1 AND system_type_id=TYPE_ID('nvarchar')
          AND ((name=N'数据记录面板' AND max_length=80) OR (name=N'数据记录单号' AND max_length=120)))<>2
       OR EXISTS (SELECT 1 FROM (VALUES(N'数据记录面板'),(N'数据记录单号')) l(k)
                  WHERE (SELECT COUNT(*) FROM dbo.yj_field f WHERE f.panel_code='RD_SPIKE_WATER'
                      AND (f.label=l.k OR f.col_name=l.k))<>1
                     OR NOT EXISTS (SELECT 1 FROM dbo.yj_field f WHERE f.panel_code='RD_SPIKE_WATER'
                          AND f.label=l.k AND f.col_name=l.k AND f.place='detail' AND f.data_type=N'文本'
                          AND f.required=0 AND f.hidden=0 AND f.visible=1))
        THROW 51002,N'加标水关联字段自检失败，请检查物理列和字段登记',1;
    COMMIT;
    PRINT N'[OK] 加标水行关联数据记录表，已保留原有业务数据';
END TRY
BEGIN CATCH
    IF @@TRANCOUNT>0 ROLLBACK;
    THROW;
END CATCH;

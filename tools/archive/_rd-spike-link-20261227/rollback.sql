-- 仅供回退 migrate-rd-spike-link-20261227.sql 时单独执行，不登记迁移链。
-- 先回退应用。任一行（含已作废行）使用过关联且仍有值时整批拒绝，保留列及数据。
SET NOCOUNT ON;
SET XACT_ABORT ON;
IF DB_NAME() NOT IN (N'HSDZ_MES',N'HSDZ_MES_TEST')
    THROW 51000,N'请在对应的 MES 账套执行',1;
BEGIN TRY
    BEGIN TRANSACTION;
    DECLARE @table int=OBJECT_ID(N'dbo.rd_spike_water_detail',N'U'), @ids nvarchar(200);
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id=@table AND name IN (N'数据记录面板',N'数据记录单号'))
    BEGIN
        PRINT N'[SKIP] 不存在本次关联列';
        COMMIT;
        RETURN;
    END;
    SELECT @ids=CONVERT(nvarchar(200),e.value)
      FROM sys.extended_properties e JOIN sys.columns c ON c.object_id=e.major_id AND c.column_id=e.minor_id
     WHERE e.class=1 AND c.object_id=@table AND c.name=N'数据记录单号' AND e.name=N'YJ_RD_SPIKE_LINK_20261227';
    IF @ids IS NULL OR COL_LENGTH(N'dbo.rd_spike_water_detail',N'数据记录面板') IS NULL
        THROW 51001,N'关联列缺失或来源无法确认，拒绝删除',1;
    EXEC sys.sp_executesql N'IF EXISTS (SELECT 1 FROM dbo.rd_spike_water_detail WITH (TABLOCKX,HOLDLOCK)
        WHERE [数据记录面板] IS NOT NULL OR [数据记录单号] IS NOT NULL)
        THROW 51002,N''关联列已有数据，保留关联列和字段登记'',1;';
    IF EXISTS (SELECT 1 FROM dbo.yj_field f JOIN dbo.yj_panel p ON p.panel_code=f.panel_code
               WHERE p.line_table=N'rd_spike_water_detail' AND f.col_name IN (N'数据记录面板',N'数据记录单号')
                 AND (f.panel_code<>'RD_SPIKE_WATER' OR f.place<>'detail' OR f.label<>f.col_name))
        THROW 51003,N'关联列已被其他字段引用，拒绝删除',1;
    DELETE FROM dbo.yj_field WHERE panel_code='RD_SPIKE_WATER' AND place='detail'
      AND col_name=label AND label IN (N'数据记录面板',N'数据记录单号') AND data_type=N'文本'
      AND editable=0 AND required=0 AND hidden=0 AND visible=1 AND alias IS NULL;
    IF @@ROWCOUNT<>2 THROW 51004,N'字段登记已变化，拒绝删除',1;
    DELETE t FROM dbo.yj_translation t
      WHERE t.scope='field' AND t.source='manual' AND t.locale IN ('en','ja')
        AND t.ref_key IN (N'数据记录面板',N'数据记录单号')
        AND CHARINDEX(N','+CONVERT(nvarchar(11),t.id)+N',',@ids)>0
        AND t.[text] IN (N'Data record panel',N'データ記録表の画面コード',N'Data record no.',N'データ記録表の伝票番号')
        AND NOT EXISTS (SELECT 1 FROM dbo.yj_field f WHERE f.label=t.ref_key);
    EXEC sys.sp_executesql N'ALTER TABLE dbo.rd_spike_water_detail DROP COLUMN [数据记录面板],[数据记录单号]';
    DELETE FROM dbo.yj_schema_log WHERE script_name=N'migrate-rd-spike-link-20261227.sql';
    COMMIT;
    PRINT N'[OK] 已撤销空的加标水关联列和本次登记';
END TRY
BEGIN CATCH
    IF @@TRANCOUNT>0 ROLLBACK;
    THROW;
END CATCH;

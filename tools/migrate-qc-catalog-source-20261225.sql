-- 待检目录按检验明细区分，报告仍可按检验单、物料、批次共用。
-- 仅加可空列、约束、元数据和视图。不猜测历史行的来源，不修改历史业务记录。
SET NOCOUNT ON;
SET XACT_ABORT ON;
SET ANSI_NULLS ON;
SET ANSI_PADDING ON;
SET ANSI_WARNINGS ON;
SET ARITHABORT ON;
SET CONCAT_NULL_YIELDS_NULL ON;
SET QUOTED_IDENTIFIER ON;
SET NUMERIC_ROUNDABORT OFF;

IF OBJECT_ID(N'dbo.qc_catalog_detail',N'U') IS NULL
BEGIN
    PRINT N'[SKIP] 本账套尚未安装待检验目录';
    RETURN;
END;

BEGIN TRY
    BEGIN TRANSACTION;
    DECLARE @table int=OBJECT_ID(N'dbo.qc_catalog_detail');
    IF COL_LENGTH(N'dbo.qc_insp_detail',N'采购单号') IS NULL
       OR NOT EXISTS (SELECT 1 FROM dbo.yj_panel WHERE panel_code='QC_CATALOG' AND line_table='qc_catalog_detail')
        RAISERROR(N'请先安装来料检验明细采购单号及外部待检验目录',16,1);

    IF COL_LENGTH(N'dbo.qc_catalog_detail',N'来源检验明细ID') IS NULL
        ALTER TABLE dbo.qc_catalog_detail ADD [来源检验明细ID] int NULL;
    IF COL_LENGTH(N'dbo.qc_catalog_detail',N'采购订单号') IS NULL
        ALTER TABLE dbo.qc_catalog_detail ADD [采购订单号] nvarchar(200) NULL;
    IF (SELECT COUNT(*) FROM sys.columns WHERE object_id=@table AND is_nullable=1 AND
        ((name=N'来源检验明细ID' AND TYPE_NAME(user_type_id)='int') OR
         (name=N'采购订单号' AND TYPE_NAME(user_type_id)='nvarchar' AND max_length=400)))<>2
        RAISERROR(N'检验目录来源列定义不符',16,1);

    IF NOT EXISTS (SELECT 1 FROM sys.extended_properties WHERE class=1 AND major_id=@table
        AND minor_id=COLUMNPROPERTY(@table,N'来源检验明细ID','ColumnId') AND name=N'MS_Description')
        EXEC sys.sp_addextendedproperty N'MS_Description',N'来源来料检验明细 qc_insp_detail.id。历史无来源行保持为空。',
             N'SCHEMA',N'dbo',N'TABLE',N'qc_catalog_detail',N'COLUMN',N'来源检验明细ID';
    IF NOT EXISTS (SELECT 1 FROM sys.extended_properties WHERE class=1 AND major_id=@table
        AND minor_id=COLUMNPROPERTY(@table,N'采购订单号','ColumnId') AND name=N'MS_Description')
        EXEC sys.sp_addextendedproperty N'MS_Description',N'来自该条检验明细的采购单号，同一份检验报告可对应多张采购订单。',
             N'SCHEMA',N'dbo',N'TABLE',N'qc_catalog_detail',N'COLUMN',N'采购订单号';

    -- 旧表 asp_cancel 为可空 char(1) 默认 N。仅对有来源的新行要求明确状态，防止空值绕过唯一约束。
    IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE parent_object_id=@table AND name='ck_qc_catalog_detail_source')
        EXEC sys.sp_executesql N'ALTER TABLE dbo.qc_catalog_detail WITH CHECK ADD CONSTRAINT ck_qc_catalog_detail_source
            CHECK ([来源检验明细ID] IS NULL OR ([检验单号] IS NOT NULL AND asp_cancel IS NOT NULL AND asp_cancel IN (''N'',''Y'')))';
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id=@table AND name='uq_qc_catalog_detail_source')
        EXEC sys.sp_executesql N'CREATE UNIQUE INDEX uq_qc_catalog_detail_source
            ON dbo.qc_catalog_detail ([检验单号],[来源检验明细ID]) WHERE [来源检验明细ID] IS NOT NULL AND asp_cancel=''N''';
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id=@table AND name='uq_qc_catalog_detail_source'
                   AND is_unique=1 AND has_filter=1 AND is_disabled=0)
        RAISERROR(N'检验目录明细来源唯一索引未启用',16,1);

    IF EXISTS (SELECT 1 FROM dbo.yj_panel WHERE panel_code='QC_SELF_CATALOG')
    BEGIN
        IF NOT EXISTS (SELECT 1 FROM dbo.yj_panel WHERE panel_code='QC_SELF_CATALOG' AND line_table='v_qc_self_catalog')
           OR OBJECT_ID(N'dbo.v_qc_self_catalog',N'V') IS NULL
            RAISERROR(N'请先安装自制待检目录共享视图',16,1);
        EXEC sys.sp_executesql N'
ALTER VIEW dbo.v_qc_self_catalog AS
SELECT d.id,d.单据编号,d.检测物料类别,d.物料名称,d.物料编码,d.规格型号,d.批次号,d.数量,d.计量单位,
       d.检验状态,d.是否合格,d.检验单号,d.检验数据记录单号,d.asp_cancel,
       d.id AS 目录行id,d.单据编号 AS 目录单号,d.asp_user1,d.asp_time1,d.asp_user2,d.asp_time2,
       d.采购订单号,d.来源检验明细ID
FROM dbo.qc_catalog_detail d
JOIN dbo.qc_self_catalog h ON h.单据编号=d.单据编号
WHERE ISNULL(h.asp_cancel,''N'')<>''Y'' AND ISNULL(d.asp_cancel,''N'')<>''Y''
  AND d.检验单号 LIKE N''IJ-%'' AND ISNULL(d.检验状态,N'''')<>N''已完成检验'';';
    END
    ELSE PRINT N'[SKIP] 未安装自制待检验目录';

    -- 两个汇总视图均为一报告一行。保留现有查询，仅对取目录行的 TOP 1 加完成优先级。
    -- 撤销当前完成行后下一条已完成行即可被选中。找不到原有排序时停止，避免误改其它 TOP 1。
    DECLARE @view sysname,@sql nvarchar(max),@pos int,@start int,@order nvarchar(300),@priority nvarchar(100);
    DECLARE reports CURSOR LOCAL FAST_FORWARD FOR
        SELECT name FROM sys.views WHERE schema_id=SCHEMA_ID(N'dbo')
        AND name IN ('v_qc_insp_rec_detail','v_qc_self_insp_rec_detail');
    OPEN reports;
    FETCH NEXT FROM reports INTO @view;
    WHILE @@FETCH_STATUS=0
    BEGIN
        SET @sql=OBJECT_DEFINITION(OBJECT_ID(N'dbo.'+@view));
        SET @start=CHARINDEX(N'VIEW dbo.'+@view+N' AS',@sql);
        SET @pos=CHARINDEX(N'FROM dbo.qc_catalog_detail ',@sql,@start);
        IF ISNULL(@start,0)=0 OR ISNULL(@pos,0)=0
            RAISERROR(N'检验汇总视图 %s 与基线不符',16,1,@view);
        SET @pos=CHARINDEX(N'ORDER BY ',@sql,@pos);
        SET @priority=CASE WHEN @view='v_qc_insp_rec_detail' THEN N'z' ELSE N'd' END;
        SET @priority=N'CASE WHEN '+@priority+N'.[检验状态]=N''已完成检验'' THEN 0 ELSE 1 END, ';
        SET @order=CASE WHEN @view='v_qc_insp_rec_detail'
            THEN N'CASE WHEN ISNULL(z.[物料编码], N'''') = ISNULL(r.[物料编码], N'''') THEN 0 ELSE 1 END, z.id DESC'
            ELSE N'd.id DESC' END;
        IF @pos=0 RAISERROR(N'检验汇总视图 %s 缺少目录行排序',16,1,@view);
        SET @pos=@pos+9;
        IF SUBSTRING(@sql,@pos,LEN(@order))=@order
        BEGIN
            SET @sql=STUFF(@sql,@pos,0,@priority);
            SET @sql=STUFF(@sql,1,@start-1,N'ALTER ');
            EXEC sys.sp_executesql @sql;
        END
        ELSE IF SUBSTRING(@sql,@pos,LEN(@priority+@order))<>@priority+@order
            RAISERROR(N'检验汇总视图 %s 目录行排序与基线不符',16,1,@view);
        FETCH NEXT FROM reports INTO @view;
    END;
    CLOSE reports;
    DEALLOCATE reports;

    INSERT dbo.yj_field(panel_code,col_name,label,data_type,place,seq,width,editable,required,hidden,visible,label_en)
    SELECT p.panel_code,N'采购订单号',N'采购订单号',N'文本','detail',25,160,0,0,0,1,N'Purchase Order Number'
    FROM dbo.yj_panel p WHERE p.panel_code IN ('QC_CATALOG','QC_SELF_CATALOG')
      AND NOT EXISTS (SELECT 1 FROM dbo.yj_field f WHERE f.panel_code=p.panel_code AND f.col_name=N'采购订单号');
    IF EXISTS (SELECT 1 FROM dbo.yj_panel p WHERE p.panel_code IN ('QC_CATALOG','QC_SELF_CATALOG')
        AND (COL_LENGTH(N'dbo.'+p.line_table,N'采购订单号') IS NULL OR
            (SELECT COUNT(*) FROM dbo.yj_field f WHERE f.panel_code=p.panel_code AND f.col_name=N'采购订单号'
             AND f.label=N'采购订单号' AND f.place='detail' AND f.visible=1 AND f.hidden=0 AND f.editable=0)<>1))
        RAISERROR(N'待检验目录采购订单号字段登记失败',16,1);

    INSERT dbo.yj_translation(scope,ref_key,locale,text,source)
    SELECT 'field',N'采购订单号',t.locale,t.txt,'manual'
    FROM (VALUES ('en',N'Purchase Order Number'),('ja',N'調達注文番号')) t(locale,txt)
    WHERE NOT EXISTS (SELECT 1 FROM dbo.yj_translation y
                      WHERE y.scope='field' AND y.ref_key=N'采购订单号' AND y.locale=t.locale);
    COMMIT TRANSACTION;
    PRINT N'[OK] 待检验目录按来源明细关联，采购订单号只读展示，历史业务数据保持不变';
END TRY
BEGIN CATCH
    IF @@TRANCOUNT>0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;

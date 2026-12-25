-- 下架内部开发样品申请单及其专属数据。执行前备份，按正式、测试顺序单条运行。
-- 2026-12-23 全表取证（含作废行）：现场正式 9/14，本地正式 0/0，两处测试均 9/13。
-- 保留外部样品、号池、翻译、消息、审批轨迹、修改记录和操作日志。任何新依赖都需先复核。
SET NOCOUNT ON;
SET XACT_ABORT ON;
IF DB_NAME() NOT IN (N'HSDZ_MES', N'HSDZ_MES_TEST')
    THROW 51000, N'仅允许在 MES 正式或测试账套下架内部开发样品单', 1;

BEGIN TRY
    BEGIN TRANSACTION;
    DECLARE @panel varchar(40) = 'RD_SAMPLE_INT', @menu nvarchar(64) = N'rdSampleInt',
            @head int = OBJECT_ID(N'dbo.rd_sample_int_head', N'U'),
            @detail int = OBJECT_ID(N'dbo.rd_sample_int_detail', N'U'),
            @heads bigint = 0, @lines bigint = 0;

    IF (@head IS NULL AND @detail IS NOT NULL) OR (@head IS NOT NULL AND @detail IS NULL)
        THROW 51001, N'内部样品头行表单边缺失，请先复核', 1;
    IF @head IS NULL AND EXISTS (SELECT 1 FROM dbo.yj_panel WITH (UPDLOCK,HOLDLOCK) WHERE panel_code=@panel)
        THROW 51009, N'内部样品表不存在但面板仍注册，请先复核绑定', 1;
    IF @head IS NOT NULL
    BEGIN
        -- 动态查询避免复跑时解析已下架的表。锁到事务结束，防止检查后又有新单落库。
        EXEC sys.sp_executesql
            N'SELECT @h=COUNT_BIG(*) FROM dbo.rd_sample_int_head WITH (TABLOCKX,HOLDLOCK);
              SELECT @d=COUNT_BIG(*) FROM dbo.rd_sample_int_detail WITH (TABLOCKX,HOLDLOCK);',
            N'@h bigint OUTPUT, @d bigint OUTPUT', @h=@heads OUTPUT, @d=@lines OUTPUT;
        IF NOT ((DB_NAME() = N'HSDZ_MES' AND ((@heads=0 AND @lines=0) OR (@heads=9 AND @lines=14)))
             OR (DB_NAME() = N'HSDZ_MES_TEST' AND @heads=9 AND @lines=13))
            THROW 51002, N'内部样品头行总数与取证结果不符，停止下架', 1;
        IF (SELECT COUNT(*) FROM dbo.yj_panel WITH (UPDLOCK,HOLDLOCK)
            WHERE panel_code=@panel AND mode='doc' AND head_table='rd_sample_int_head'
              AND line_table='rd_sample_int_detail') <> 1
            THROW 51003, N'内部样品面板与头行表绑定不符，停止下架', 1;
    END;

    IF EXISTS (SELECT 1 FROM sys.foreign_keys
               WHERE referenced_object_id IN (@head,@detail) OR parent_object_id IN (@head,@detail))
       OR EXISTS (SELECT 1 FROM sys.sql_expression_dependencies
                  WHERE referenced_id IN (@head,@detail)
                     OR referenced_entity_name IN (N'rd_sample_int_head',N'rd_sample_int_detail'))
       OR EXISTS (SELECT 1 FROM sys.sql_modules
                  WHERE CHARINDEX(N'rd_sample_int_head',definition)>0
                     OR CHARINDEX(N'rd_sample_int_detail',definition)>0)
       OR EXISTS (SELECT 1 FROM sys.synonyms
                  WHERE PARSENAME(base_object_name,1) IN (N'rd_sample_int_head',N'rd_sample_int_detail'))
        THROW 51004, N'内部样品表仍有外键、SQL 对象或同义词依赖', 1;

    IF EXISTS (SELECT 1 FROM dbo.yj_panel WITH (HOLDLOCK)
               WHERE panel_code<>@panel AND
                    (CHARINDEX(@panel,config)>0 OR CHARINDEX('rd_sample_int',config)>0
                     OR PARSENAME(head_table,1) IN ('rd_sample_int_head','rd_sample_int_detail')
                     OR PARSENAME(line_table,1) IN ('rd_sample_int_head','rd_sample_int_detail')))
       OR EXISTS (SELECT 1 FROM dbo.yj_field WITH (HOLDLOCK)
                  WHERE panel_code<>@panel AND (ref_panel=@panel OR CHARINDEX(@panel,ref_filter)>0
                     OR CHARINDEX('rd_sample_int',ref_filter)>0
                     OR CHARINDEX('rd_sample_int_head',dict_sql)>0
                     OR CHARINDEX('rd_sample_int_detail',dict_sql)>0
                     OR CHARINDEX(@panel,dict_sql)>0))
       OR EXISTS (SELECT 1 FROM dbo.yj_report_template WITH (HOLDLOCK)
                  WHERE panel_code=@panel OR CHARINDEX('rd_sample_int_head',jrxml_text)>0
                     OR CHARINDEX('rd_sample_int_detail',jrxml_text)>0)
        THROW 51005, N'其他面板、字段或报表模板仍依赖内部样品单', 1;

    IF EXISTS (SELECT 1 FROM dbo.form_flow_link WITH (HOLDLOCK)
               WHERE source_panel_code=@panel OR target_panel_code=@panel)
       OR EXISTS (SELECT 1 FROM dbo.yj_doc_batch WITH (HOLDLOCK)
                  WHERE source_panel_code=@panel OR target_panel_code=@panel)
       OR EXISTS (SELECT 1 FROM dbo.yj_attachment WITH (HOLDLOCK) WHERE panel_code=@panel)
        THROW 51006, N'内部样品单仍有关联单据、批次或附件，停止下架', 1;
    IF EXISTS (SELECT 1 FROM dbo.yj_menu_node WITH (UPDLOCK,HOLDLOCK)
               WHERE parent_code=@menu OR (menu_code=@menu AND is_new=1))
        THROW 51007, N'内部样品菜单存在子节点或同名自定义分组，停止下架', 1;

    DECLARE @trail bigint = (SELECT COUNT_BIG(*) FROM dbo.yj_form_approval WITH (HOLDLOCK) WHERE panel_code=@panel);
    -- 在换包之前，旧客户端仍有 RD_SAMPLE_INT 代码菜单。删除覆盖行会让旧入口重新显示。
    -- 新客户端没有此基线节点，非自定义的隐藏行会被忽略。
    UPDATE dbo.yj_menu_node SET hidden=1 WHERE menu_code=@menu AND is_new=0 AND ISNULL(hidden,0)=0;
    DELETE FROM dbo.yj_doc_annotation WHERE panel_code=@panel;
    DELETE FROM dbo.yj_doc_status WHERE panel_code=@panel;
    DELETE FROM dbo.yj_field_view WHERE panel_code=@panel;
    DELETE FROM dbo.yj_role_panel WHERE panel_code=@panel;
    DELETE FROM dbo.yj_field WHERE panel_code=@panel;
    DELETE FROM dbo.yj_panel WHERE panel_code=@panel;
    IF @detail IS NOT NULL DROP TABLE dbo.rd_sample_int_detail;
    IF @head IS NOT NULL DROP TABLE dbo.rd_sample_int_head;

    IF OBJECT_ID(N'dbo.rd_sample_int_detail') IS NOT NULL OR OBJECT_ID(N'dbo.rd_sample_int_head') IS NOT NULL
       OR EXISTS (SELECT 1 FROM dbo.yj_menu_node WHERE menu_code=@menu AND ISNULL(hidden,0)=0)
       OR EXISTS (SELECT 1 FROM dbo.yj_doc_annotation WHERE panel_code=@panel)
       OR EXISTS (SELECT 1 FROM dbo.yj_doc_status WHERE panel_code=@panel)
       OR EXISTS (SELECT 1 FROM dbo.yj_field_view WHERE panel_code=@panel)
       OR EXISTS (SELECT 1 FROM dbo.yj_role_panel WHERE panel_code=@panel)
       OR EXISTS (SELECT 1 FROM dbo.yj_field WHERE panel_code=@panel)
       OR EXISTS (SELECT 1 FROM dbo.yj_panel WHERE panel_code=@panel)
       OR (SELECT COUNT_BIG(*) FROM dbo.yj_form_approval WHERE panel_code=@panel)<>@trail
        THROW 51008, N'内部样品下架后仍有残留或审批历史发生变化', 1;
    COMMIT TRANSACTION;
    PRINT CONCAT(N'[PASS] ',DB_NAME(),N' RD_SAMPLE_INT 下架完成，原头/行=',@heads,N'/',@lines,N'，保留审批记录=',@trail);
END TRY
BEGIN CATCH
    IF XACT_STATE()<>0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;

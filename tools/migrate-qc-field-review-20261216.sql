-- 现场问题 13 / 15~18。只增加纸面填写位，不从编制人、单据日期推断过去的签名或签字时间。
-- 紧急放行原因沿用建单日期，单头、会签、审批留痕不动。工单号 + 行号一起选填。
IF DB_NAME() = N'master' USE HSDZ_MES;
GO
SET NOCOUNT ON;
SET XACT_ABORT ON;
BEGIN TRY
  BEGIN TRANSACTION;

  DECLARE @panels TABLE (code sysname PRIMARY KEY, tbl sysname);
  INSERT @panels VALUES
    ('QC_BHG','qc_bhg'),('QC_SCY','qc_scy'),('QC_SCP','qc_scp'),('QC_LYB','qc_lyb'),
    ('QC_BHC','qc_bhc'),('QC_BHCP','qc_bhc_cp'),('QC_BHZ','qc_bhz');
  IF EXISTS (SELECT 1 FROM @panels p JOIN yj_panel y ON y.panel_code=p.code
             WHERE ISNULL(y.head_table,'')<>p.tbl OR OBJECT_ID('dbo.'+p.tbl,'U') IS NULL)
    RAISERROR(N'质量单据登记与头表不一致，请核对账套。',16,1);
  DELETE p FROM @panels p WHERE NOT EXISTS (SELECT 1 FROM yj_panel y WHERE y.panel_code=p.code);
  IF @@ROWCOUNT>0 PRINT N'[跳过] 本账套未注册的质量单据';

  DECLARE @fields TABLE (code sysname, col sysname, seq int, en nvarchar(160), ja nvarchar(160),
                         PRIMARY KEY(code,col));
  INSERT @fields
  SELECT p.code,d.col,d.seq,d.en,d.ja FROM @panels p CROSS JOIN (VALUES
    (N'异常描述日期',701,N'Issue description date',N'異常内容記入日'),
    (N'原因分析日期',702,N'Cause analysis date',N'原因分析日'),
    (N'改善对策日期',703,N'Corrective action date',N'改善対策日'),
    (N'效果跟踪日期',704,N'Follow-up date',N'効果確認日'),
    (N'品质部意见日期',705,N'Quality review date',N'品質部所見記入日')
  ) d(col,seq,en,ja) WHERE p.code IN ('QC_BHG','QC_SCY');
  INSERT @fields
  SELECT p.code,d.col,d.seq,d.en,d.ja FROM @panels p CROSS JOIN (VALUES
    (N'问题描述日期',701,N'Problem description date',N'問題内容記入日'),
    (N'原因分析日期',702,N'Cause analysis date',N'原因分析日'),
    (N'性能验证日期',703,N'Performance verification date',N'性能検証日'),
    (N'处理意见日期',704,N'Disposition review date',N'処置意見記入日'),
    (N'改善效果验证日期',705,N'Corrective action verification date',N'改善効果検証日')
  ) d(col,seq,en,ja) WHERE p.code IN ('QC_BHC','QC_BHCP','QC_BHZ');
  INSERT @fields
  SELECT p.code,d.col,d.seq,d.en,d.ja FROM @panels p JOIN (VALUES
    ('QC_BHG',N'异常描述签名',711,N'Issue description signature',N'異常内容署名'),
    ('QC_BHG',N'原因分析签名',712,N'Cause analysis signature',N'原因分析署名'),
    ('QC_BHG',N'改善对策签名',713,N'Corrective action signature',N'改善対策署名'),
    ('QC_BHG',N'效果跟踪签名',714,N'Follow-up signature',N'効果確認署名'),
    ('QC_BHG',N'品质部意见签名',715,N'Quality review signature',N'品質部所見署名'),
    ('QC_SCP',N'材料来源描述日期',701,N'Material source description date',N'材料入手先記入日'),
    ('QC_SCP',N'测试结果日期',702,N'Test result date',N'試験結果記入日'),
    ('QC_LYB',N'异常描述日期',701,N'Issue description date',N'異常内容記入日'),
    ('QC_LYB',N'处理方式日期',702,N'Disposition date',N'処置日'),
    ('QC_SCY',N'工单号',61,N'Work order no.',N'製造指図番号'),
    ('QC_SCY',N'工单行号',62,N'Work order line no.',N'製造指図行番号')
  ) d(code,col,seq,en,ja) ON d.code=p.code;

  DECLARE @t sysname, @c sysname, @sql nvarchar(1000), @desc nvarchar(400);
  DECLARE fields_cursor CURSOR LOCAL FAST_FORWARD FOR
    SELECT p.tbl,f.col FROM @fields f JOIN @panels p ON p.code=f.code ORDER BY p.tbl,f.seq;
  OPEN fields_cursor;
  FETCH NEXT FROM fields_cursor INTO @t,@c;
  WHILE @@FETCH_STATUS=0
  BEGIN
    IF COL_LENGTH(N'dbo.'+@t,@c) IS NULL
    BEGIN
      SET @sql=N'ALTER TABLE dbo.'+QUOTENAME(@t)+N' ADD '+QUOTENAME(@c)+
        CASE WHEN @c=N'工单行号' THEN N' int'
             WHEN @c LIKE N'%日期' THEN N' nvarchar(20)' ELSE N' nvarchar(100)' END+N' NULL';
      EXEC sys.sp_executesql @sql;
    END;
    IF NOT EXISTS (SELECT 1 FROM sys.extended_properties
                   WHERE class=1 AND major_id=OBJECT_ID('dbo.'+@t)
                     AND minor_id=COLUMNPROPERTY(OBJECT_ID('dbo.'+@t),@c,'ColumnId') AND name=N'MS_Description')
    BEGIN
      SET @desc=CASE WHEN @c LIKE N'工单%' THEN N'生产异常关联的生产工单行，工单号与工单行号共同定位：'
                     ELSE N'质量报告章节独立手填：' END+@c;
      EXEC sys.sp_addextendedproperty N'MS_Description',@desc,N'SCHEMA',N'dbo',N'TABLE',@t,N'COLUMN',@c;
    END;
    FETCH NEXT FROM fields_cursor INTO @t,@c;
  END;
  CLOSE fields_cursor;
  DEALLOCATE fields_cursor;

  INSERT yj_field(panel_code,col_name,label,data_type,place,seq,width,editable,required,hidden,visible)
  SELECT f.code,f.col,f.col,CASE WHEN f.col=N'工单行号' THEN N'整数' ELSE N'文本' END,
         CASE WHEN f.col LIKE N'工单%' THEN N'query,header' ELSE N'header' END,f.seq,
         CASE WHEN f.col=N'工单号' THEN 165 ELSE 110 END,1,0,CASE WHEN f.col LIKE N'工单%' THEN 0 ELSE 1 END,1
  FROM @fields f WHERE NOT EXISTS (SELECT 1 FROM yj_field y WHERE y.panel_code=f.code AND y.col_name=f.col);
  INSERT yj_translation(scope,ref_key,locale,text,source)
  SELECT DISTINCT N'field', f.col,l.locale,l.txt,N'manual' FROM @fields f
  CROSS APPLY (VALUES ('en',f.en),('ja',f.ja)) l(locale,txt)
  WHERE NOT EXISTS (SELECT 1 FROM yj_translation y WHERE y.scope=N'field' AND y.ref_key=f.col AND y.locale=l.locale);
  IF EXISTS (SELECT 1 FROM @fields f JOIN @panels p ON p.code=f.code
             WHERE COL_LENGTH('dbo.'+p.tbl,f.col) IS NULL OR NOT EXISTS
             (SELECT 1 FROM yj_field y WHERE y.panel_code=f.code AND y.col_name=f.col AND y.label=f.col
               AND y.place LIKE '%header%' AND y.editable=1 AND y.visible=1))
    RAISERROR(N'章节签名、日期或关联工单字段登记不完整。',16,1);

  -- 第 5 位的物料类别及 tab_key 仍存 PP管，显示层改称超滤。第 8 位使用原预留 141 至 160。
  IF EXISTS (SELECT 1 FROM yj_field WHERE panel_code='QC_INSP_REQ' AND col_name=N'物料类别')
  BEGIN
    IF (SELECT COUNT(*) FROM sys.columns WHERE object_id=OBJECT_ID('dbo.qc_insp_req')
        AND name COLLATE Latin1_General_BIN2 LIKE N'备用1[45][0-9]' AND name<>N'备用140')<>19
       OR COL_LENGTH('dbo.qc_insp_req',N'备用160') IS NULL
      RAISERROR(N'来料检验要求第八段扩展列不齐。',16,1);
    DECLARE @old nvarchar(1000)=N'SELECT v FROM (VALUES (N''折叠棉''),(N''垫片''),(N''无纺布''),(N''网套''),(N''PP管''),(N''端盖''),(N''PP棉'')) AS t(v)';
    DECLARE @dict nvarchar(1000)=REPLACE(@old,N')) AS t(v)',N'),(N''T筒'')) AS t(v)');
    UPDATE yj_field SET dict_sql=@dict WHERE panel_code=N'QC_INSP_REQ' AND label=N'物料类别' AND col_name=N'物料类别'
      AND REPLACE(REPLACE(dict_sql,' ',''),CHAR(13)+CHAR(10),'')=REPLACE(@old,' ','');
    IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code='QC_INSP_REQ' AND col_name=N'物料类别' AND dict_sql=@dict)
      RAISERROR(N'来料检验要求词典与基线不一致，不可覆盖自定义页签。',16,1);
    SET @desc=N'来料检验要求表（8 个页签，超滤沿用 PP管 数据键，T筒使用第 8 段备用列，档案式资料，物料类别对应页签）';
    IF EXISTS (SELECT 1 FROM sys.extended_properties WHERE class=1 AND major_id=OBJECT_ID('dbo.qc_insp_req')
               AND minor_id=0 AND name=N'MS_Description')
      EXEC sys.sp_updateextendedproperty N'MS_Description',@desc,N'SCHEMA',N'dbo',N'TABLE',N'qc_insp_req';
    ELSE
      EXEC sys.sp_addextendedproperty N'MS_Description',@desc,N'SCHEMA',N'dbo',N'TABLE',N'qc_insp_req';
  END ELSE PRINT N'[跳过] 本账套未登记 QC_INSP_REQ.物料类别';

  -- 无覆盖的节点走 menus.js。定向同步原来料组，保留隐藏设置，其他模块和自定义分组不动。
  DECLARE @menus TABLE (code nvarchar(80) PRIMARY KEY, parent nvarchar(80), title nvarchar(100), seq int);
  INSERT @menus VALUES
    ('qcStandards','qc',N'检验规范',1),('qcMonitoring','qc',N'流程监控及数据汇总',2),
    ('incoming','qc',N'检验数据',3),
    ('qcInspReq','qcStandards',N'来料检验要求',1),('qcInspReqSeries','qcStandards',N'来料检验要求（系列）',2),
    ('qcFlowMonitor','qcMonitoring',N'来料品质流程监控（外部来料）',1),
    ('qcInspRecDetail','qcMonitoring',N'检验数据记录明细表',2),
    ('qcSelfInspRecDetail','qcMonitoring',N'检验数据记录明细表（自制）',3),
    ('qcInsp','incoming',N'来料检验单（外部来料）',1),
    ('qcInspRec','incoming',N'检验数据记录（外部来料）',2),
    ('qcCatalog','incoming',N'待检验目录（外部来料）',3),
    ('qcSelfInspRec','incoming',N'检验数据记录（自制）',4),
    ('qcSelfCatalog','incoming',N'待检验目录（自制）',5);
  INSERT yj_menu_node(menu_code,parent_code,title,seq,hidden,is_new)
  SELECT m.code,m.parent,m.title,m.seq,n.hidden,0
  FROM @menus m JOIN yj_menu_node n ON n.menu_code='incoming' AND n.parent_code='qc'
  WHERE m.code IN ('qcStandards','qcMonitoring')
    AND NOT EXISTS (SELECT 1 FROM yj_menu_node x WHERE x.menu_code=m.code);
  UPDATE n SET parent_code=m.parent, title=m.title, seq=m.seq
  FROM yj_menu_node n JOIN @menus m ON m.code=n.menu_code
  WHERE n.is_new=0 AND (n.parent_code=N'incoming' OR n.parent_code=m.parent)
    AND (n.parent_code<>m.parent OR ISNULL(n.title,N'')<>m.title OR ISNULL(n.seq,-1)<>m.seq);
  COMMIT TRANSACTION;
  PRINT N'[PASS] 质量报告手填签名与日期、关联工单、来料检验类别和菜单';
END TRY
BEGIN CATCH
  IF @@TRANCOUNT>0 ROLLBACK TRANSACTION;
  DECLARE @error nvarchar(2000)=ERROR_MESSAGE();
  RAISERROR(N'%s',16,1,@error);
END CATCH;
GO

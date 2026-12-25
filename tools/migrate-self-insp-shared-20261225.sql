-- 自制待检读取真实目录行，保留已挂接但来源作废的记录，供目录死链检查、删除。
-- 仅同步两个自制面板的字段。采购四单、外购面板、历史报告及其审批留痕不作改动。
SET NOCOUNT ON;
SET XACT_ABORT ON;
IF OBJECT_ID(N'dbo.qc_self_catalog',N'U') IS NULL OR OBJECT_ID(N'dbo.qc_self_insp_rec',N'U') IS NULL
BEGIN
    PRINT N'[SKIP] 本账套尚未安装自制检验';
    RETURN;
END;
BEGIN TRY
BEGIN TRANSACTION;
IF (SELECT COUNT(*) FROM dbo.yj_panel WHERE panel_code IN
    ('QC_CATALOG','QC_SELF_CATALOG','QC_INSP_REC_DETAIL','QC_SELF_INSP_REC_DETAIL'))<>4
    RAISERROR(N'自制或外购检验面板缺失',16,1);
IF EXISTS (SELECT 1 FROM dbo.qc_catalog a JOIN dbo.qc_self_catalog b ON a.单据编号=b.单据编号)
    RAISERROR(N'自制目录与外购目录重号',16,1);

EXEC sys.sp_executesql N'
CREATE OR ALTER VIEW dbo.v_qc_self_catalog AS
SELECT d.id,d.单据编号,d.检测物料类别,d.物料名称,d.物料编码,d.规格型号,d.批次号,d.数量,d.计量单位,
       d.检验状态,d.是否合格,d.检验单号,d.检验数据记录单号,d.asp_cancel,
       d.id AS 目录行id,d.单据编号 AS 目录单号,d.asp_user1,d.asp_time1,d.asp_user2,d.asp_time2
FROM dbo.qc_catalog_detail d
JOIN dbo.qc_self_catalog h ON h.单据编号=d.单据编号
WHERE ISNULL(h.asp_cancel,''N'')<>''Y'' AND ISNULL(d.asp_cancel,''N'')<>''Y''
  AND d.检验单号 LIKE N''IJ-%'' AND ISNULL(d.检验状态,N'''')<>N''已完成检验'';';

-- 目录、检验、暂收、入库按物料和批次取值。多行不猜行号，同批多订单不指向任意一单。
EXEC sys.sp_executesql N'
CREATE OR ALTER VIEW dbo.v_qc_self_insp_rec_detail AS
WITH insp AS (
    SELECT d.*,ROW_NUMBER() OVER(PARTITION BY d.单据编号 ORDER BY d.id) AS rn
    FROM dbo.qc_insp_detail d WHERE ISNULL(d.asp_cancel,''N'')<>''Y''
), recv AS (
    SELECT d.*,ROW_NUMBER() OVER(PARTITION BY d.单据编号 ORDER BY d.id) AS rn
    FROM dbo.sl_recv_detail d WHERE ISNULL(d.asp_cancel,''N'')<>''Y''
), pin AS (
    SELECT d.*,ROW_NUMBER() OVER(PARTITION BY d.单据编号 ORDER BY d.id) AS rn
    FROM dbo.bl_purchase_in d WHERE ISNULL(d.asp_cancel,''N'')<>''Y''
)
SELECT CAST(r.id AS bigint) AS id, r.单据日期, r.单据编号 AS 检验数据记录单号, r.来源单号,
       COALESCE(NULLIF(c.检测物料类别,N''''),inv.所属类别,N'''') AS 检测物料类别,
       r.物料编码,r.物料名称,r.主批次,COALESCE(NULLIF(c.批次号,N''''),NULLIF(r.物料批次,N''''),r.主批次) AS 物料批次,
       ISNULL(sb.子批次,N'''') AS 子批次,r.送检数量,r.合格数量,r.不合格数量,
       CASE WHEN c.id IS NOT NULL THEN ISNULL(NULLIF(c.检验状态,N''''),N''正在检验中'')
            WHEN ISNULL(s.shr,N'''')=N'''' THEN N''正在检验中'' ELSE N''已完成检验'' END AS 检验状态,
       CASE WHEN c.id IS NOT NULL THEN ISNULL(c.是否合格,N'''')
            WHEN r.检验结论=N''不合格'' THEN N''否'' WHEN r.检验结论=N''合格'' THEN N''是'' ELSE N'''' END AS 是否合格,
       r.检验结论,r.处理意见,r.检验日期,r.检验人,
       CASE WHEN ISNULL(s.shr,N'''')<>N'''' THEN N''已审核'' WHEN s.pending=''Y'' THEN N''审批中'' ELSE N''草稿'' END AS 单据状态,
       r.入库单号,r.不合格品处理单号,r.备注,r.asp_cancel,c.id AS 目录行id,c.检验单号,c.单据编号 AS 目录单号,
       COALESCE(NULLIF(c.规格型号,N''''),dd.规格型号,inv.规格型号) AS 规格型号,
       c.数量 AS 来料数量,i.供应商,dd.来料检验单行号,i.暂收单号 AS 送料暂收单号,sv.送料暂收单行号,
       CASE WHEN dd.订单数>1 OR sv.订单数>1 THEN NULL ELSE COALESCE(dd.采购单号,sv.采购单号) END AS 采购订单号,
       CASE WHEN dd.订单数>1 OR sv.订单数>1 THEN NULL ELSE COALESCE(dd.采购订单行号,sv.采购订单行号) END AS 采购订单行号,
       pi.单据编号 AS 采购入库单号,pl.采购入库单行号,r.asp_user1,r.asp_time1
FROM dbo.qc_self_insp_rec r
LEFT JOIN dbo.yj_doc_status s ON s.panel_code=''QC_SELF_INSP_REC'' AND s.doc_no=r.单据编号
OUTER APPLY (
    SELECT TOP 1 d.id,d.单据编号,d.检验单号,d.检验状态,d.是否合格,d.检测物料类别,d.批次号,d.规格型号,d.数量
    FROM dbo.qc_catalog_detail d JOIN dbo.qc_self_catalog h ON h.单据编号=d.单据编号
    WHERE d.检验单号 LIKE N''IJ-%'' AND d.检验数据记录单号=r.单据编号 AND d.检验单号=r.来源单号
      AND ISNULL(d.asp_cancel,''N'')<>''Y'' AND ISNULL(h.asp_cancel,''N'')<>''Y''
    ORDER BY d.id DESC
) c
LEFT JOIN dbo.qc_insp i ON i.单据编号=c.检验单号 AND ISNULL(i.asp_cancel,''N'')<>''Y''
LEFT JOIN dbo.sl_recv a ON a.单据编号=i.暂收单号 AND ISNULL(a.asp_cancel,''N'')<>''Y''
OUTER APPLY (
    SELECT TOP 1 b.所属类别,b.规格型号 FROM dbo.bs_inv b
    WHERE b.存货编码=r.物料编码 AND ISNULL(b.asp_cancel,''N'')<>''Y'' ORDER BY b.id
) inv
OUTER APPLY (
    SELECT STUFF((SELECT N''、''+d.子批次 FROM dbo.rd_selfmade_detail d
                  WHERE d.单据编号=r.来源单号 AND ISNULL(d.asp_cancel,''N'')<>''Y'' AND ISNULL(d.子批次,N'''')<>N''''
                  ORDER BY d.id FOR XML PATH(''''), TYPE).value(''.'', ''nvarchar(max)''),1,1,N'''') AS 子批次
) sb
OUTER APPLY (
    SELECT CASE WHEN COUNT(*)=1 THEN CAST(MAX(x.rn) AS nvarchar(20)) END AS 来料检验单行号,
           COUNT(DISTINCT NULLIF(x.采购单号,N'''')) AS 订单数,MAX(NULLIF(x.采购单号,N'''')) AS 采购单号,
           CASE WHEN COUNT(DISTINCT x.采购订单行号)=1 THEN MAX(x.采购订单行号) END AS 采购订单行号,
           CASE WHEN COUNT(DISTINCT x.规格型号)=1 THEN MAX(x.规格型号) END AS 规格型号,
           CASE WHEN COUNT(DISTINCT NULLIF(x.入库单号,N''''))=1 THEN MAX(x.入库单号) END AS 入库单号
    FROM insp x WHERE x.单据编号=i.单据编号 AND x.物料编码=r.物料编码
      AND COALESCE(NULLIF(LTRIM(RTRIM(x.批次号)),N''''),i.批次号,N'''')=ISNULL(c.批次号,N'''')
) dd
OUTER APPLY (
    SELECT CASE WHEN COUNT(*)=1 THEN CAST(MAX(y.rn) AS nvarchar(20)) END AS 送料暂收单行号,
           COUNT(DISTINCT NULLIF(y.采购单号,N'''')) AS 订单数,MAX(NULLIF(y.采购单号,N'''')) AS 采购单号,
           CASE WHEN COUNT(DISTINCT y.采购订单行号)=1 THEN MAX(y.采购订单行号) END AS 采购订单行号
    FROM recv y WHERE y.单据编号=a.单据编号 AND y.物料编码=r.物料编码
      AND COALESCE(NULLIF(LTRIM(RTRIM(y.批次号)),N''''),a.批次号,N'''')=ISNULL(c.批次号,N'''')
) sv
LEFT JOIN dbo.bd_purchase_in pi ON pi.单据编号=COALESCE(NULLIF(r.入库单号,N''''),dd.入库单号)
    AND pi.来源单号=c.检验单号 AND ISNULL(pi.asp_cancel,''N'')<>''Y''
OUTER APPLY (
    SELECT CASE WHEN COUNT(*)=1 THEN MAX(COALESCE(NULLIF(LTRIM(RTRIM(z.行号)),N''''),CAST(z.rn AS nvarchar(20)))) END AS 采购入库单行号
    FROM pin z WHERE z.单据编号=pi.单据编号 AND z.存货编码=r.物料编码 AND COALESCE(NULLIF(z.批次号,N''''),z.批号,N'''')=ISNULL(c.批次号,N'''')
) pl
WHERE ISNULL(r.asp_cancel,''N'')<>''Y'' AND ISNULL(s.canceled,''N'')<>''Y''
  AND (ISNULL(r.来源单号,N'''') NOT LIKE N''IJ-%'' OR c.id IS NOT NULL);';

-- 从外购面板复制字段定义，保留相同物理列、位置的原字段 id。
-- 旧制程来源和子批次留在视图中，不登记为列表和查询项。
SELECT CASE panel_code WHEN 'QC_CATALOG' THEN 'QC_SELF_CATALOG' ELSE 'QC_SELF_INSP_REC_DETAIL' END AS panel_code,
       col_name,label,data_type,dict_sql,ref_panel,ref_field,display_field,place,seq,width,
       editable,required,hidden,alias,visible,label_en,col_group,ref_filter,tab_key
INTO #self_fields
FROM dbo.yj_field WHERE panel_code IN ('QC_CATALOG','QC_INSP_REC_DETAIL');

UPDATE #self_fields SET col_name=N'检验单号',label=N'检验单号',label_en=N'Inspection No.'
WHERE panel_code='QC_SELF_INSP_REC_DETAIL' AND col_name=N'来料检验单号';
IF NOT EXISTS (SELECT 1 FROM #self_fields WHERE panel_code='QC_SELF_INSP_REC_DETAIL' AND col_name=N'规格型号')
    INSERT #self_fields(panel_code,col_name,label,data_type,dict_sql,ref_panel,ref_field,display_field,
        place,seq,width,editable,required,hidden,alias,visible,label_en,col_group,ref_filter,tab_key)
    SELECT 'QC_SELF_INSP_REC_DETAIL',col_name,label,data_type,dict_sql,ref_panel,ref_field,display_field,
        'query,detail',25,140,editable,required,hidden,alias,visible,label_en,col_group,ref_filter,tab_key
    FROM dbo.yj_field WHERE panel_code='QC_CATALOG' AND col_name=N'规格型号' AND place='detail';
-- 外购旧面板把相同字段分别登记在 query 和 detail。新配置合并用途，避免一个数据键重复登记。
UPDATE d SET place='query,detail'
FROM #self_fields d JOIN #self_fields q ON d.panel_code=q.panel_code AND d.col_name=q.col_name
    AND d.label=q.label AND d.data_type=q.data_type AND ISNULL(d.dict_sql,N'')=ISNULL(q.dict_sql,N'')
WHERE d.panel_code='QC_SELF_CATALOG' AND d.place='detail' AND q.place='query';
IF @@ROWCOUNT<>9 RAISERROR(N'待检目录查询字段与明细定义不一致',16,1);
DELETE q FROM #self_fields q WHERE q.panel_code='QC_SELF_CATALOG' AND q.place='query'
    AND EXISTS (SELECT 1 FROM #self_fields d WHERE d.panel_code=q.panel_code AND d.col_name=q.col_name AND d.place='query,detail');
IF (SELECT COUNT(*) FROM #self_fields WHERE panel_code='QC_SELF_CATALOG')<>14
   OR (SELECT COUNT(*) FROM #self_fields WHERE panel_code='QC_SELF_INSP_REC_DETAIL')<>24
   OR (SELECT COUNT(*) FROM #self_fields WHERE panel_code='QC_SELF_INSP_REC_DETAIL'
       AND col_name=N'检验单号' AND place='query,detail' AND visible=1 AND hidden=0)<>1
   OR EXISTS (SELECT 1 FROM #self_fields f JOIN dbo.yj_panel p ON p.panel_code=f.panel_code
       WHERE COL_LENGTH(N'dbo.'+CASE WHEN f.place='header' THEN p.head_table ELSE p.line_table END,f.col_name) IS NULL)
    RAISERROR(N'外购检验字段基线或自制视图列不匹配',16,1);

-- 只替换两张只读面板的展示配置。若有额外的未知自定义字段，停止而不删除。
IF EXISTS (SELECT 1 FROM dbo.yj_field f WHERE f.panel_code IN ('QC_SELF_CATALOG','QC_SELF_INSP_REC_DETAIL')
    AND NOT EXISTS (SELECT 1 FROM #self_fields t WHERE t.panel_code=f.panel_code AND t.col_name=f.col_name)
    AND f.col_name NOT IN (N'主批次',N'子批次',N'来源单号',N'送检数量',N'合格数量',N'不合格数量',N'单据状态',
        N'入库单号',N'不合格品处理单号',N'备注',N'处理意见',N'检验人',N'检验日期',N'检验结论',N'目录行id',N'目录单号'))
    RAISERROR(N'自制目录或汇总存在未识别字段，需核对后再迁移',16,1);

MERGE dbo.yj_field WITH (HOLDLOCK) AS y
USING #self_fields AS f
ON y.panel_code=f.panel_code AND y.col_name=f.col_name AND y.place=f.place
WHEN MATCHED AND EXISTS (
    SELECT f.label,f.data_type,f.dict_sql,f.ref_panel,f.ref_field,f.display_field,f.seq,f.width,
           f.editable,f.required,f.hidden,f.alias,f.visible,f.label_en,f.col_group,f.ref_filter,f.tab_key
    EXCEPT
    SELECT y.label,y.data_type,y.dict_sql,y.ref_panel,y.ref_field,y.display_field,y.seq,y.width,
           y.editable,y.required,y.hidden,y.alias,y.visible,y.label_en,y.col_group,y.ref_filter,y.tab_key
) THEN UPDATE SET label=f.label,data_type=f.data_type,dict_sql=f.dict_sql,ref_panel=f.ref_panel,
    ref_field=f.ref_field,display_field=f.display_field,seq=f.seq,width=f.width,editable=f.editable,
    required=f.required,hidden=f.hidden,alias=f.alias,visible=f.visible,label_en=f.label_en,
    col_group=f.col_group,ref_filter=f.ref_filter,tab_key=f.tab_key
WHEN NOT MATCHED BY TARGET THEN INSERT
    (panel_code,col_name,label,data_type,dict_sql,ref_panel,ref_field,display_field,place,seq,width,
     editable,required,hidden,alias,visible,label_en,col_group,ref_filter,tab_key)
    VALUES (f.panel_code,f.col_name,f.label,f.data_type,f.dict_sql,f.ref_panel,f.ref_field,f.display_field,
     f.place,f.seq,f.width,f.editable,f.required,f.hidden,f.alias,f.visible,f.label_en,f.col_group,f.ref_filter,f.tab_key)
WHEN NOT MATCHED BY SOURCE AND y.panel_code IN ('QC_SELF_CATALOG','QC_SELF_INSP_REC_DETAIL') THEN DELETE;
IF (SELECT COUNT(*) FROM dbo.yj_field WHERE panel_code IN ('QC_SELF_CATALOG','QC_SELF_INSP_REC_DETAIL'))<>38
    RAISERROR(N'自制检验目录或汇总字段重复、遗漏',16,1);
DROP TABLE #self_fields;

IF OBJECT_ID(N'dbo.yj_menu_node',N'U') IS NOT NULL
BEGIN
    -- 兼容本地试用过的合并入口。只回正旧默认名，保留自制入口和自定义菜单。
    UPDATE dbo.yj_menu_node SET title=N'来料检验单（外部来料）'
    WHERE menu_code=N'qcInsp' AND is_new=0 AND title=N'来料检验单';
    IF @@ROWCOUNT>1 RAISERROR(N'来料检验单菜单覆盖不唯一',16,1);
END;

;WITH words AS (
    SELECT * FROM (VALUES
    ('panel',N'来料检验单',N'Incoming Inspection Sheet',N'受入検査票'),
    ('field',N'采购入库单号',N'Purchase Receipt No.',N'仕入入庫伝票番号'),
    ('field',N'检测物料类别',N'Inspection Material Category',N'検査対象品目区分'),
    ('field',N'检验人',N'Inspector',N'検査担当者'),
    ('field',N'检验数据记录单号',N'Inspection Record No.',N'検査記録番号'),
    ('field',N'检验状态',N'Inspection Status',N'検査状況'),
    ('field',N'来料数量',N'Incoming Quantity',N'受入数量'),
    ('field',N'是否合格',N'Passed',N'合否'),
    ('field',N'规格型号',N'Specification',N'規格・型式'),
    ('field',N'检验单号',N'Inspection No.',N'検査伝票番号')
    ) v(scope,ref_key,en,ja)
)
INSERT dbo.yj_translation(scope,ref_key,locale,[text],source)
SELECT w.scope,w.ref_key,t.locale,t.txt,'manual' FROM words w
CROSS APPLY (VALUES ('en',w.en),('ja',w.ja)) t(locale,txt)
WHERE NOT EXISTS(SELECT 1 FROM dbo.yj_translation x WHERE x.scope=w.scope AND x.ref_key=w.ref_key AND x.locale=t.locale);

EXEC sys.sp_updateextendedproperty N'MS_Description',N'待检验目录（自制）：仅显示自制目录中未完成的采购检验行，按目录行 id 处理完成或清理失效关联。',
    N'SCHEMA',N'dbo',N'VIEW',N'v_qc_self_catalog';
EXEC sys.sp_updateextendedproperty N'MS_Description',N'检验数据汇总表（自制）：一张报告一行，关联采购检验、送料暂收、订单和采购入库，保留旧制程与子批次。',
    N'SCHEMA',N'dbo',N'VIEW',N'v_qc_self_insp_rec_detail';
COMMIT TRANSACTION;
PRINT N'[PASS] 自制目录和自制检验汇总字段已对齐';
END TRY
BEGIN CATCH
    IF @@TRANCOUNT>0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;

-- 仅变更现有视图、字段和翻译。业务单据和目录行由生单事务写入，迁移不补造业务数据。
SET NOCOUNT ON;
SET XACT_ABORT ON;
IF OBJECT_ID('dbo.qc_self_insp_rec','U') IS NULL OR OBJECT_ID('dbo.qc_self_catalog','U') IS NULL
   OR OBJECT_ID('dbo.qc_catalog_detail','U') IS NULL
BEGIN
    PRINT N'[SKIP] 自制检验或来料目录尚未安装';
    RETURN;
END;

BEGIN TRY
BEGIN TRANSACTION;
-- QC_CATALOG 按 qc_catalog 头单的单据编号取明细，专用目录号绝不能出现在普通目录头表。
IF (SELECT COUNT(*) FROM dbo.qc_self_catalog WHERE ISNULL(asp_cancel,'N')<>'Y' AND NULLIF(单据编号,'') IS NOT NULL)<>1
   OR EXISTS (SELECT 1 FROM dbo.qc_self_catalog a JOIN dbo.qc_catalog b ON b.单据编号=a.单据编号)
    RAISERROR(N'自制目录缺失、不唯一或与普通目录重号，请先核对目录头。',16,1);

-- 保留原汇总列序。采购检验报告审批与目录完成是两步，旧制程报告仍以审核状态为准。
EXEC sys.sp_executesql N'
CREATE OR ALTER VIEW dbo.v_qc_self_insp_rec_detail AS
SELECT CAST(r.id AS bigint) AS id, ISNULL(r.单据日期,N'''') AS 单据日期,
       ISNULL(r.单据编号,N'''') AS 检验数据记录单号, ISNULL(r.来源单号,N'''') AS 来源单号,
       ISNULL(inv.所属类别,N'''') AS 检测物料类别, ISNULL(r.物料编码,N'''') AS 物料编码,
       ISNULL(r.物料名称,N'''') AS 物料名称, ISNULL(r.主批次,N'''') AS 主批次,
       ISNULL(r.物料批次,N'''') AS 物料批次, ISNULL(sb.子批次,N'''') AS 子批次,
       r.送检数量, r.合格数量, r.不合格数量,
       CASE WHEN c.id IS NOT NULL THEN ISNULL(NULLIF(c.检验状态,N''''),N''正在检验中'')
            WHEN ISNULL(s.shr,N'''')=N'''' THEN N''正在检验中'' ELSE N''已完成检验'' END AS 检验状态,
       CASE WHEN c.id IS NOT NULL THEN ISNULL(c.是否合格,N'''')
            WHEN r.检验结论=N''不合格'' THEN N''否'' WHEN r.检验结论=N''合格'' THEN N''是'' ELSE N'''' END AS 是否合格,
       ISNULL(r.检验结论,N'''') AS 检验结论, ISNULL(r.处理意见,N'''') AS 处理意见,
       ISNULL(r.检验日期,N'''') AS 检验日期, ISNULL(r.检验人,N'''') AS 检验人,
       CASE WHEN ISNULL(s.shr,N'''')<>N'''' THEN N''已审核'' WHEN s.pending=''Y'' THEN N''审批中'' ELSE N''草稿'' END AS 单据状态,
       ISNULL(r.入库单号,N'''') AS 入库单号, ISNULL(r.不合格品处理单号,N'''') AS 不合格品处理单号,
       ISNULL(r.备注,N'''') AS 备注, CAST(''N'' AS char(1)) AS asp_cancel,
       c.id AS 目录行id, c.检验单号, c.单据编号 AS 目录单号
FROM dbo.qc_self_insp_rec r
LEFT JOIN dbo.yj_doc_status s ON s.panel_code=''QC_SELF_INSP_REC'' AND s.doc_no=r.单据编号
OUTER APPLY (
    SELECT TOP 1 d.id,d.单据编号,d.检验单号,d.检验状态,d.是否合格
    FROM dbo.qc_catalog_detail d JOIN dbo.qc_self_catalog h ON h.单据编号=d.单据编号
    WHERE d.检验数据记录单号=r.单据编号 AND d.检验单号=r.来源单号
      AND ISNULL(d.asp_cancel,''N'')<>''Y'' AND ISNULL(h.asp_cancel,''N'')<>''Y''
    ORDER BY d.id DESC
) c
OUTER APPLY (
    SELECT TOP 1 b.所属类别 FROM dbo.bs_inv b
    WHERE b.存货编码=r.物料编码 AND ISNULL(b.asp_cancel,''N'')<>''Y'' ORDER BY b.id
) inv
OUTER APPLY (
    SELECT STUFF((SELECT N''、''+d.子批次 FROM dbo.rd_selfmade_detail d
                  WHERE d.单据编号=r.来源单号 AND ISNULL(d.asp_cancel,''N'')<>''Y'' AND ISNULL(d.子批次,N'''')<>N''''
                  ORDER BY d.id FOR XML PATH(''''), TYPE).value(''.'', ''nvarchar(max)''),1,1,N'''') AS 子批次
) sb
WHERE ISNULL(r.asp_cancel,''N'')<>''Y'' AND ISNULL(s.canceled,''N'')<>''Y''
  AND (ISNULL(r.来源单号,N'''') NOT LIKE N''IJ-%'' OR c.id IS NOT NULL);';

EXEC sys.sp_executesql N'
CREATE OR ALTER VIEW dbo.v_qc_self_catalog AS
SELECT r.id, h.单据编号, r.单据日期, r.检验数据记录单号, r.检测物料类别, r.物料名称, r.物料编码,
       r.主批次, r.检验日期, r.送检数量, r.合格数量, r.不合格数量, ISNULL(src.计量单位,N'''') AS 计量单位, r.检验人,
       r.检验结论, r.检验状态, r.是否合格, r.来源单号, r.备注, r.asp_cancel,
       r.目录行id, r.检验单号, r.目录单号
FROM dbo.v_qc_self_insp_rec_detail r
JOIN dbo.qc_self_insp_rec src ON src.id=r.id
JOIN dbo.qc_self_catalog h ON ISNULL(h.asp_cancel,''N'')<>''Y'' AND (r.目录单号 IS NULL OR h.单据编号=r.目录单号)
WHERE r.检验状态=N''正在检验中'';';

-- 外部汇总按 qc_insp_rec 的 JYSJ 单号关联，自制报告为 ZZJY，保留外部视图。
DECLARE @fields TABLE(col sysname,typ nvarchar(20),seq int,en nvarchar(100),ja nvarchar(100));
INSERT INTO @fields VALUES
 (N'目录行id',N'整数',910,N'Catalog Row ID',N'一覧行ID'),
 (N'检验单号',N'文本',920,N'Inspection No.',N'検査伝票番号'),
 (N'目录单号',N'文本',930,N'Catalog No.',N'一覧伝票番号');
INSERT dbo.yj_field(panel_code,col_name,label,data_type,place,seq,width,editable,required,hidden,visible)
SELECT p.panel_code,f.col,f.col,f.typ,N'detail',f.seq,160,0,0,1,0
FROM dbo.yj_panel p CROSS JOIN @fields f
WHERE p.panel_code IN ('QC_SELF_CATALOG','QC_SELF_INSP_REC_DETAIL')
AND NOT EXISTS (SELECT 1 FROM dbo.yj_field x WHERE x.panel_code=p.panel_code AND x.col_name=f.col);

;WITH words AS (
    SELECT 'field' scope,col ref_key,en,ja FROM @fields
    UNION ALL SELECT 'panel',N'来料检验单（自制）',N'Incoming Inspection (In-house)',N'受入検査票（自社製）'
)
INSERT dbo.yj_translation(scope,ref_key,locale,[text],source)
SELECT w.scope,w.ref_key,t.locale,t.txt,'manual'
FROM words w CROSS APPLY (VALUES ('en',w.en),('ja',w.ja)) t(locale,txt)
WHERE NOT EXISTS (SELECT 1 FROM dbo.yj_translation x WHERE x.scope=w.scope AND x.ref_key=w.ref_key AND x.locale=t.locale);

DECLARE @notes TABLE(obj sysname,kind varchar(8),note nvarchar(400));
INSERT INTO @notes VALUES
 ('v_qc_self_catalog','VIEW',N'待检验目录（自制）：采购来源按目录行检验状态显示，制程来源按报告审核状态显示。'),
 ('v_qc_self_insp_rec_detail','VIEW',N'检验数据汇总表（自制）：保留制程来源及子批次，采购来源关联检验单号、目录单号和目录行id。'),
 ('qc_catalog_detail','TABLE',N'检验目录明细。单据编号区分外部来料目录和自制目录，检验数据记录单号关联对应报告。'),
 ('qc_self_insp_rec','TABLE',N'自制检验数据记录头。来源单号为采购检验单号或历史制程记录单号，保留审批、数量、入库及不合格品处理单号。');
DECLARE @obj sysname,@kind varchar(8),@note nvarchar(400);
WHILE EXISTS (SELECT 1 FROM @notes)
BEGIN
    SELECT TOP 1 @obj=obj,@kind=kind,@note=note FROM @notes;
    IF EXISTS (SELECT 1 FROM sys.extended_properties WHERE class=1 AND major_id=OBJECT_ID(N'dbo.'+@obj) AND minor_id=0 AND name=N'MS_Description')
        EXEC sys.sp_updateextendedproperty N'MS_Description',@note,N'SCHEMA',N'dbo',@kind,@obj;
    ELSE
        EXEC sys.sp_addextendedproperty N'MS_Description',@note,N'SCHEMA',N'dbo',@kind,@obj;
    DELETE FROM @notes WHERE obj=@obj;
END;

IF (SELECT COUNT(*) FROM dbo.yj_panel p CROSS JOIN @fields f
    JOIN dbo.yj_field y ON y.panel_code=p.panel_code AND y.col_name=f.col AND y.label=f.col
    WHERE p.panel_code IN ('QC_SELF_CATALOG','QC_SELF_INSP_REC_DETAIL') AND y.place='detail'
      AND y.hidden=1 AND y.visible=0 AND COL_LENGTH(N'dbo.'+p.line_table,f.col) IS NOT NULL)<>6
    RAISERROR(N'自制检验目录、汇总关联字段校验失败。',16,1);
COMMIT TRANSACTION;
PRINT N'[PASS] 自制检验目录与汇总已关联采购检验，外部来料目录独立。';
END TRY
BEGIN CATCH
    IF @@TRANCOUNT>0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;

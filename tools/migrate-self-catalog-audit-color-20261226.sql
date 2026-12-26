-- 待检验目录（自制）单据链接变蓝：给视图补两个「是否已审核」标记 + 两个隐藏字段。
-- 依赖 migrate-self-purchase-inspection-20261224.sql（v_qc_self_insp_rec_detail 已有 目录行id/检验单号/目录单号）。
SET NOCOUNT ON;
SET XACT_ABORT ON;

IF OBJECT_ID(N'dbo.v_qc_self_catalog', N'V') IS NULL
   OR OBJECT_ID(N'dbo.v_qc_self_insp_rec_detail', N'V') IS NULL
   OR COL_LENGTH(N'dbo.v_qc_self_insp_rec_detail', N'目录行id') IS NULL
BEGIN
    RAISERROR(N'[SKIP] 缺少 v_qc_self_catalog 或 v_qc_self_insp_rec_detail.目录行id，请先执行 migrate-self-purchase-inspection-20261224.sql', 16, 1);
    RETURN;
END;

BEGIN TRY
BEGIN TRANSACTION;

EXEC sys.sp_executesql N'
CREATE OR ALTER VIEW dbo.v_qc_self_catalog AS
SELECT r.id, h.单据编号, r.单据日期, r.检验数据记录单号, r.检测物料类别, r.物料名称, r.物料编码,
       r.主批次, r.检验日期, r.送检数量, r.合格数量, r.不合格数量, ISNULL(src.计量单位,N'''') AS 计量单位, r.检验人,
       r.检验结论, r.检验状态, r.是否合格, r.来源单号, r.备注, r.asp_cancel,
       r.目录行id, r.检验单号, r.目录单号,
       CASE WHEN r.单据状态 = N''已审核'' THEN N''是'' ELSE N'''' END AS 检验数据记录已审核,
       CASE
         WHEN r.来源单号 LIKE N''IJ-%'' THEN
           CASE
             WHEN EXISTS (SELECT 1 FROM dbo.yj_doc_status s
                           WHERE s.panel_code = N''QC_INSP'' AND s.doc_no = r.来源单号
                             AND ISNULL(s.canceled,''N'') <> ''Y'')
               THEN CASE WHEN EXISTS (SELECT 1 FROM dbo.yj_doc_status s
                                       WHERE s.panel_code = N''QC_INSP'' AND s.doc_no = r.来源单号
                                         AND ISNULL(s.canceled,''N'') <> ''Y''
                                         AND ISNULL(s.shr,N'''') <> N'''') THEN N''是'' ELSE N'''' END
             ELSE CASE WHEN EXISTS (SELECT 1 FROM dbo.qc_insp i
                                     WHERE i.单据编号 = r.来源单号
                                       AND ISNULL(i.asp_cancel,''N'') <> ''Y''
                                       AND (i.审核时间 IS NOT NULL OR i.单据状态 = N''已审核''))
                       THEN N''是'' ELSE N'''' END
           END
         ELSE
           CASE WHEN EXISTS (SELECT 1 FROM dbo.yj_doc_status s
                              WHERE s.panel_code = N''RD_SELFMADE'' AND s.doc_no = r.来源单号
                                AND ISNULL(s.canceled,''N'') <> ''Y''
                                AND ISNULL(s.shr,N'''') <> N'''') THEN N''是'' ELSE N'''' END
       END AS 来源单已审核
FROM dbo.v_qc_self_insp_rec_detail r
JOIN dbo.qc_self_insp_rec src ON src.id=r.id
JOIN dbo.qc_self_catalog h ON ISNULL(h.asp_cancel,''N'')<>''Y'' AND (r.目录单号 IS NULL OR h.单据编号=r.目录单号)
WHERE r.检验状态=N''正在检验中'';';

-- 两个标记字段只供前端上色，不进纸面列（hidden=1/visible=0）；已有则确保隐藏。
IF NOT EXISTS (SELECT 1 FROM dbo.yj_field WHERE panel_code = N'QC_SELF_CATALOG' AND col_name = N'检验数据记录已审核')
    INSERT INTO dbo.yj_field(panel_code,col_name,label,data_type,place,seq,width,editable,required,hidden,visible)
    VALUES (N'QC_SELF_CATALOG', N'检验数据记录已审核', N'检验数据记录已审核', N'文本', N'detail', 940, 100, 0, 0, 1, 0);
IF NOT EXISTS (SELECT 1 FROM dbo.yj_field WHERE panel_code = N'QC_SELF_CATALOG' AND col_name = N'来源单已审核')
    INSERT INTO dbo.yj_field(panel_code,col_name,label,data_type,place,seq,width,editable,required,hidden,visible)
    VALUES (N'QC_SELF_CATALOG', N'来源单已审核', N'来源单已审核', N'文本', N'detail', 950, 100, 0, 0, 1, 0);
UPDATE dbo.yj_field SET hidden = 1, visible = 0, editable = 0, required = 0
 WHERE panel_code = N'QC_SELF_CATALOG' AND col_name IN (N'检验数据记录已审核', N'来源单已审核');

;WITH words AS (
    SELECT N'检验数据记录已审核' AS ref_key, N'Inspection Record Audited' AS en, N'検査記録承認済' AS ja
    UNION ALL SELECT N'来源单已审核', N'Source Document Audited', N'転送元伝票承認済'
)
INSERT dbo.yj_translation(scope,ref_key,locale,[text],source)
SELECT N'field', w.ref_key, t.locale, t.txt, N'manual'
FROM words w CROSS APPLY (VALUES (N'en',w.en),(N'ja',w.ja)) t(locale,txt)
WHERE NOT EXISTS (SELECT 1 FROM dbo.yj_translation x
                   WHERE x.scope=N'field' AND x.ref_key=w.ref_key AND x.locale=t.locale);

-- 自检：视图两列存在 + 两字段存在且已隐藏。
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.v_qc_self_catalog') AND name = N'检验数据记录已审核')
   OR NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.v_qc_self_catalog') AND name = N'来源单已审核')
   OR (SELECT COUNT(*) FROM dbo.yj_field WHERE panel_code = N'QC_SELF_CATALOG'
        AND col_name IN (N'检验数据记录已审核', N'来源单已审核') AND hidden = 1 AND visible = 0) <> 2
    RAISERROR(N'[FAIL] 待检验目录（自制）审核标记视图/字段自检失败', 16, 1);

COMMIT TRANSACTION;
PRINT N'[PASS] 待检验目录（自制）已补 检验数据记录已审核 / 来源单已审核 两列与隐藏字段';
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;

-- 自制检验报告的数量由来源检验单维护。保留物理值及查询列，移除纸面上的两格与必填校验。
SET XACT_ABORT ON;
IF NOT EXISTS (SELECT 1 FROM dbo.yj_panel WHERE panel_code='QC_SELF_INSP_REC')
BEGIN
    PRINT N'未安装自制检验报告，跳过';
    RETURN;
END;
BEGIN TRANSACTION;
IF (SELECT COUNT(DISTINCT label) FROM dbo.yj_field WITH (UPDLOCK,HOLDLOCK)
    WHERE panel_code='QC_SELF_INSP_REC' AND place='header'
      AND label IN (N'合格数量', N'不合格数量') AND col_name=label) <> 2
    THROW 51000, N'自制检验报告数量字段不完整，请核对表头映射', 1;

UPDATE dbo.yj_field SET hidden=1, visible=0, required=0, editable=0
WHERE panel_code='QC_SELF_INSP_REC' AND place='header'
  AND label IN (N'合格数量', N'不合格数量') AND col_name=label
  AND (hidden<>1 OR visible<>0 OR required<>0 OR editable<>0);
IF @@ROWCOUNT > 2 THROW 51001, N'自制检验报告数量字段更新越界', 1;
IF (SELECT COUNT(*) FROM dbo.yj_field WHERE panel_code='QC_SELF_INSP_REC' AND place='header'
    AND label IN (N'合格数量', N'不合格数量') AND col_name=label
    AND hidden=1 AND visible=0 AND required=0 AND editable=0) <> 2
    THROW 51002, N'自制检验报告数量字段校验失败', 1;
COMMIT TRANSACTION;
PRINT N'自制检验报告两项表头数量已隐藏，无必填限制';

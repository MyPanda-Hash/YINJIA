-- 自制报告独立维护结论，外部来料沿用原库。历史报告和审批记录保持原值。
SET XACT_ABORT ON;
SET NOCOUNT ON;
IF NOT EXISTS (SELECT 1 FROM dbo.yj_panel WHERE panel_code=N'QC_SELF_INSP_REC')
BEGIN
    PRINT N'未启用检验数据记录（自制），跳过';
    RETURN;
END;
BEGIN TRANSACTION;
DECLARE @lib nvarchar(60)=N'qc.self_insp_verdict';
IF NOT EXISTS (SELECT 1 FROM dbo.yj_std_lib WITH (UPDLOCK,HOLDLOCK) WHERE lib_code=@lib)
BEGIN
    -- 只在首次拆分时复制现有候选，保留仓库已维护的其他内容、排序和启停设置。
    INSERT dbo.yj_std_lib(lib_code,item_code,content,seq,enabled,asp_user1)
    SELECT @lib,item_code,content,seq,enabled,N'migration'
    FROM dbo.yj_std_lib
    WHERE lib_code=N'qc.insp_verdict' AND ISNULL(asp_cancel,'N')<>'Y'
      AND LTRIM(RTRIM(content)) NOT IN (N'试采',N'试产');
    INSERT dbo.yj_std_lib(lib_code,item_code,content,seq,enabled,asp_user1)
    VALUES (@lib,N'默认',N'试产',30,1,N'migration');
END;
UPDATE dbo.yj_field SET dict_sql=@lib
WHERE panel_code=N'QC_SELF_INSP_REC' AND label=N'检验结论' AND data_type=N'标准库'
  AND dict_sql=N'qc.insp_verdict' AND place IN (N'header',N'query');
IF @@ROWCOUNT>2 THROW 51000,N'自制检验结论字段超出预期范围',1;
IF (SELECT COUNT(DISTINCT place) FROM dbo.yj_field
    WHERE panel_code=N'QC_SELF_INSP_REC' AND label=N'检验结论' AND data_type=N'标准库'
      AND dict_sql=@lib AND place IN (N'header',N'query'))<>2
    THROW 51001,N'自制检验结论未正确绑定独立标准库',1;
IF (SELECT COUNT(DISTINCT content) FROM dbo.yj_std_lib WHERE lib_code=@lib
    AND content IN (N'合格',N'不合格',N'试产') AND enabled=1 AND ISNULL(asp_cancel,'N')<>'Y')<>3
    THROW 51002,N'自制检验结论缺少合格、不合格或试产',1;
COMMIT;
PRINT N'自制报告检验结论已绑定独立标准库，外部来料未变';

-- 两张检验数据记录明细表只改显示名，沿用原面板、视图、字段、权限和菜单顺序。
SET NOCOUNT ON;
SET XACT_ABORT ON;
BEGIN TRY
  BEGIN TRANSACTION;
  DECLARE @names TABLE (
    panel_code varchar(64) PRIMARY KEY, menu_code nvarchar(80), old_name nvarchar(100),
    new_name nvarchar(100), en nvarchar(100), ja nvarchar(100)
  );
  INSERT @names VALUES
    ('QC_INSP_REC_DETAIL','qcInspRecDetail',N'检验数据记录明细表',N'检验数据汇总表（外部来料）',
     N'Inspection Summary (External)',N'検査データ集計表（外部調達）'),
    ('QC_SELF_INSP_REC_DETAIL','qcSelfInspRecDetail',N'检验数据记录明细表（自制）',N'检验数据汇总表（自制）',
     N'Inspection Summary (In-house)',N'検査データ集計表（内製）');

  IF EXISTS (SELECT 1 FROM @names n WHERE NOT EXISTS
             (SELECT 1 FROM dbo.yj_panel p WHERE p.panel_code=n.panel_code))
    PRINT N'[跳过] 未登记的明细表不新建';
  UPDATE p SET panel_name=n.new_name,panel_name_en=n.en
  FROM dbo.yj_panel p JOIN @names n ON n.panel_code=p.panel_code
  WHERE p.panel_name=n.old_name OR (p.panel_name=n.new_name AND ISNULL(p.panel_name_en,N'')<>n.en);
  IF @@ROWCOUNT>2 THROW 51000,N'检验数据汇总表改名范围异常',1;
  IF EXISTS (SELECT 1 FROM dbo.yj_panel p JOIN @names n ON n.panel_code=p.panel_code
             WHERE ISNULL(p.panel_name,N'')<>n.new_name)
    THROW 51001,N'检验数据面板存在非默认名称，请先核对',1;

  INSERT dbo.yj_translation(scope,ref_key,locale,text,source)
  SELECT 'panel',n.new_name,t.locale,t.txt,'manual'
  FROM @names n JOIN dbo.yj_panel p ON p.panel_code=n.panel_code
  CROSS APPLY (VALUES ('en',n.en),('ja',n.ja)) t(locale,txt)
  WHERE NOT EXISTS (SELECT 1 FROM dbo.yj_translation y WITH (UPDLOCK,HOLDLOCK)
                    WHERE y.scope='panel' AND y.ref_key=n.new_name AND y.locale=t.locale);

  IF OBJECT_ID(N'dbo.yj_menu_node',N'U') IS NOT NULL
  BEGIN
    -- 只清理已撤销的两个统计路由的覆盖行，保留原明细入口的自定义设置。
    DELETE FROM dbo.yj_menu_node WHERE is_new=0 AND menu_code IN ('qcIncomingSummary','qcSelfSummary');
    IF @@ROWCOUNT>2 THROW 51002,N'独立统计入口清理范围异常',1;
    UPDATE m SET title=n.new_name
    FROM dbo.yj_menu_node m JOIN @names n ON m.menu_code=n.menu_code
    WHERE m.is_new=0 AND m.title=n.old_name;
    IF @@ROWCOUNT>2 THROW 51003,N'检验数据菜单改名范围异常',1;
    IF EXISTS (SELECT 1 FROM dbo.yj_menu_node m JOIN @names n ON m.menu_code=n.menu_code
               WHERE m.is_new=0 AND m.title=n.old_name)
      THROW 51004,N'检验数据菜单仍有旧默认名',1;
  END ELSE PRINT N'[跳过] 本账套未启用菜单覆盖';
  COMMIT TRANSACTION;
  PRINT N'[PASS] 检验数据汇总表（外部来料、自制）沿用原明细面板';
END TRY
BEGIN CATCH
  IF @@TRANCOUNT>0 ROLLBACK TRANSACTION;
  THROW;
END CATCH;
GO

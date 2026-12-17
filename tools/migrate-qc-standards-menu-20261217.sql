-- 原检验要求面板改名，保留面板码、业务数据、权限以及菜单位置和显隐。
SET NOCOUNT ON;
SET XACT_ABORT ON;
BEGIN TRY
  BEGIN TRANSACTION;
  DECLARE @names TABLE (
    panel_code varchar(64) PRIMARY KEY, menu_code nvarchar(80), old_name nvarchar(100),
    new_name nvarchar(100), en nvarchar(100), ja nvarchar(100), folder_seq int
  );
  INSERT @names VALUES
    ('QC_INSP_REQ','qcInspReq',N'来料检验要求',N'来料检验规范（组装）',
     N'Incoming Inspection Standards (Assembly)',N'受入検査規格（組立）',40),
    ('QC_INSP_REQ_SERIES','qcInspReqSeries',N'来料检验要求(系列)',N'来料检验规范（材料）',
     N'Incoming Inspection Standards (Materials)',N'受入検査規格（材料）',50);

  UPDATE p SET panel_name=n.new_name, panel_name_en=n.en
  FROM dbo.yj_panel p JOIN @names n ON p.panel_code=n.panel_code
  WHERE p.panel_name IN (n.old_name, REPLACE(REPLACE(n.old_name,N'(',N'（'),N')',N'）'));
  IF @@ROWCOUNT>2 THROW 51000,N'检验规范面板改名行数异常',1;
  IF EXISTS (SELECT 1 FROM @names n WHERE NOT EXISTS
             (SELECT 1 FROM dbo.yj_panel p WHERE p.panel_code=n.panel_code))
    PRINT N'[跳过] 未登记的检验规范面板不新建';
  IF EXISTS (SELECT 1 FROM dbo.yj_panel p JOIN @names n ON p.panel_code=n.panel_code
             WHERE p.panel_name<>n.new_name)
    THROW 51001,N'检验规范面板名与原名不符，请核对自定义名称',1;

  INSERT dbo.yj_translation(scope,ref_key,locale,text,source)
  SELECT 'panel',n.new_name,t.locale,t.txt,'manual'
  FROM @names n JOIN dbo.yj_panel p ON p.panel_code=n.panel_code
  CROSS APPLY (VALUES ('en',n.en),('ja',n.ja)) t(locale,txt)
  WHERE NOT EXISTS (SELECT 1 FROM dbo.yj_translation y WITH (UPDLOCK,HOLDLOCK)
                    WHERE y.scope='panel' AND y.ref_key=n.new_name AND y.locale=t.locale);

  -- 只改旧默认名称，不重置菜单设计器中其他节点或管理员自定义标题。
  IF OBJECT_ID(N'dbo.yj_menu_node',N'U') IS NOT NULL
  BEGIN
    UPDATE m SET title=n.new_name
    FROM dbo.yj_menu_node m JOIN @names n ON m.menu_code=n.menu_code
    WHERE m.is_new=0 AND m.title IN (n.old_name,REPLACE(REPLACE(n.old_name,N'(',N'（'),N')',N'）'));
    IF @@ROWCOUNT>2 THROW 51002,N'检验规范菜单改名行数异常',1;

    DELETE FROM dbo.yj_menu_node
    WHERE is_new=0 AND menu_code IN ('qcAssemblySpec','qcMaterialSpec');
    IF @@ROWCOUNT>2 THROW 51003,N'重复文件菜单行数异常',1;
  END ELSE PRINT N'[跳过] 未启用菜单覆盖';

  -- 仅回收 20261216 新页创建的原样空目录。已有资料、子分类或人工维护过的目录继续由共享文件库管理。
  IF OBJECT_ID(N'dbo.yj_share_file_cat',N'U') IS NOT NULL AND OBJECT_ID(N'dbo.yj_share_file',N'U') IS NOT NULL
  BEGIN
    DELETE c FROM dbo.yj_share_file_cat c JOIN @names n ON c.cat_name=n.new_name AND c.seq=n.folder_seq
    WHERE c.parent_id IS NULL AND c.asp_user1=N'system' AND c.asp_user2 IS NULL AND c.asp_time2 IS NULL
      AND NOT EXISTS (SELECT 1 FROM dbo.yj_share_file_cat child WITH (UPDLOCK,HOLDLOCK) WHERE child.parent_id=c.id)
      AND NOT EXISTS (SELECT 1 FROM dbo.yj_share_file f WITH (UPDLOCK,HOLDLOCK) WHERE f.[分类]=c.id);
    IF @@ROWCOUNT>2 THROW 51004,N'规范共享空目录行数异常',1;
  END ELSE PRINT N'[跳过] 未启用共享文件库';
  COMMIT TRANSACTION;
  PRINT N'[PASS] 来料检验规范（组装、材料）沿用原检验要求面板';
END TRY
BEGIN CATCH
  IF @@TRANCOUNT>0 ROLLBACK TRANSACTION;
  THROW;
END CATCH;
GO

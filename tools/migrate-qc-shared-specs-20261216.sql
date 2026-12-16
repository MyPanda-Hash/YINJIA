-- 质量资料入口复用共享文件库的菜单权限、附件与版本维护，不生成虚构规范文件。
-- 按根分类中文名定位，各账套 ID 独立；若存在歧义，拒绝绑定错误的目录。
SET XACT_ABORT ON;
SET NOCOUNT ON;
IF OBJECT_ID(N'dbo.yj_share_file_cat', N'U') IS NULL
  PRINT N'[跳过] 本账套没有共享文件分类表';
ELSE
BEGIN TRY
  BEGIN TRANSACTION;
  DECLARE @specs TABLE (cat_name nvarchar(100) PRIMARY KEY, seq int);
  INSERT @specs VALUES (N'来料检验规范（组装）',40), (N'来料检验规范（材料）',50);
  INSERT dbo.yj_share_file_cat (parent_id,cat_name,seq,asp_user1,asp_time1)
  SELECT NULL,s.cat_name,s.seq,N'system',SYSDATETIME()
  FROM @specs s
  WHERE NOT EXISTS (SELECT 1 FROM dbo.yj_share_file_cat c WITH (UPDLOCK,HOLDLOCK)
                    WHERE c.parent_id IS NULL AND c.cat_name=s.cat_name);
  IF EXISTS (SELECT 1 FROM @specs s WHERE
             (SELECT COUNT(*) FROM dbo.yj_share_file_cat c
              WHERE c.parent_id IS NULL AND c.cat_name=s.cat_name)<>1)
    RAISERROR(N'来料检验规范的一级分类缺失或重名，请先核实分类。',16,1);
  COMMIT TRANSACTION;
  PRINT N'[PASS] 组装、材料来料检验规范共享文件夹各一项';
END TRY
BEGIN CATCH
  IF @@TRANCOUNT>0 ROLLBACK TRANSACTION;
  DECLARE @error nvarchar(2000)=ERROR_MESSAGE();
  RAISERROR(N'%s',16,1,@error);
END CATCH;
GO

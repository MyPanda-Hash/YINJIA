-- 2026-12-16 只清理本轮测试账套 ego 录入的一个样本。禁止列入 DbSync。
SET XACT_ABORT ON;
SET NOCOUNT ON;
IF DB_NAME() <> 'HSDZ_MES_TEST' THROW 51000,N'仅限测试账套',1;
BEGIN TRANSACTION;
IF NOT EXISTS (
    SELECT 1 FROM dbo.bs_mix_substitute WITH (UPDLOCK, HOLDLOCK)
    WHERE id=20 AND 备注=N'TEST-MIX-20261216-8191' AND asp_user1='admin' AND asp_cancel=N'N'
      AND 原物料编号=N'YJ-ZX-003' AND 替代物料编号=N'YJ-ZX-001' AND 是否启用替代规则=1
      AND 可替代产品=N'T042,A-54-08' AND 不可替代产品=N'A-54-08'
) THROW 51001,N'找不到指定样本或已被修改',1;
IF EXISTS(SELECT 1 FROM dbo.wo_mixing_list WITH (HOLDLOCK) WHERE 替代规则ID=20)
   OR EXISTS(SELECT 1 FROM dbo.wo_pick_line WITH (HOLDLOCK) WHERE 替代规则ID=20)
   OR EXISTS(SELECT 1 FROM dbo.bl_material_out WITH (HOLDLOCK) WHERE 替代规则ID=20)
    THROW 51002,N'样本已有业务引用',1;
DELETE FROM dbo.yj_archive_change_log
WHERE id=20064 AND panel_code='MIX_SUBSTITUTE' AND doc_no=N'成型配方物料替代表'
  AND user_name=N'admin' AND saved_at>='2026-12-16T14:30:38' AND saved_at<'2026-12-16T14:30:39'
  AND change_meta=N'{"addedRows":1,"removedRows":0,"changedRows":0,"addedSamples":["YJ-ZX-003 YJ-ZX-001"],"removedSamples":[],"changedSamples":[]}';
IF @@ROWCOUNT<>1 THROW 51003,N'测试留痕不匹配',1;
DELETE FROM dbo.bs_mix_substitute WHERE id=20 AND 备注=N'TEST-MIX-20261216-8191';
IF @@ROWCOUNT<>1 THROW 51004,N'测试样本不匹配',1;
COMMIT;
SELECT DB_NAME() AS db,1 AS removedDemo,1 AS removedDemoLog,
  (SELECT COUNT(*) FROM dbo.bs_mix_substitute WHERE 备注=N'TEST-MIX-20261216-8191') AS remaining;

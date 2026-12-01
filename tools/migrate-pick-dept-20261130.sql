/* ============================================================
   生产领料(生成工单领料单)台账加「领料部门」两列(2026-11-30)

   用户口径(2026-11-30,附打印件照片):
     「而且没有带领料部门,需要带入领料部门,领料部门默认是账号的所在部门,可以修改。
       部门的下拉带入组织架构里面的部门就可以。」

   背景:生成阶段打印的《生产领料单(组装/混料)》纸面抬头有「领料部门」这一栏,
   但 `MobilePickController.printPayload` 从来没往载荷里放部门 ⇒ 纸面永远空白。
   领料单本体(`bd_material_out`)要到**提交**才生成,所以"生成时就打出来的这张纸"
   需要一个能落库、能改、且提交时沿用的部门 ⇒ 记在台账 `wo_pick_doc` 上:

     · 生成时默认 = 当前账号所属部门(`yj_user.dept_id → bs_dept`);
     · 手机端单据页可改(下拉源 = 组织架构部门 `bs_dept`);
     · 打印载荷与提交生成的生产领料单头都用这一份。

   幂等:两列都已存在则只补注释。
   ============================================================ */
SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;

IF OBJECT_ID(N'dbo.wo_pick_doc', N'U') IS NULL
BEGIN
    /* 台账表还没建(极旧环境):不拦,后续 migrate-wo-pick-doc 会建表后再跑本脚本 */
    PRINT N'[SKIP] dbo.wo_pick_doc 不存在,本脚本跳过(先跑 migrate-wo-pick-doc-20261030.sql)';
    RETURN;
END

/* ── ① 领料部门编码(bs_dept.部门编码,如 D05;转ERP 时是金蝶侧的键) ── */
IF COL_LENGTH(N'dbo.wo_pick_doc', N'领料部门编码') IS NULL
BEGIN
    ALTER TABLE dbo.wo_pick_doc ADD 领料部门编码 nvarchar(60) NULL;
    PRINT N'[ADD] wo_pick_doc.领料部门编码';
END

/* ── ② 领料部门名称(纸面/页面显示用,避免每次再回查部门档案) ── */
IF COL_LENGTH(N'dbo.wo_pick_doc', N'领料部门名称') IS NULL
BEGIN
    ALTER TABLE dbo.wo_pick_doc ADD 领料部门名称 nvarchar(200) NULL;
    PRINT N'[ADD] wo_pick_doc.领料部门名称';
END

/* ── ③ 中文注释(数据库规范:新增列必须有 MS_Description) ── */
IF NOT EXISTS (SELECT 1 FROM sys.extended_properties
               WHERE major_id = OBJECT_ID(N'dbo.wo_pick_doc') AND minor_id = 0 AND name = N'MS_Description')
    EXEC sp_addextendedproperty N'MS_Description',
        N'工单领料台账(一行=一个工单行的一种领料:组装/混料)。生成即记领料单号,提交后才生成生产领料单本体。',
        N'SCHEMA', N'dbo', N'TABLE', N'wo_pick_doc', NULL, NULL;

IF NOT EXISTS (SELECT 1 FROM sys.extended_properties
               WHERE major_id = OBJECT_ID(N'dbo.wo_pick_doc') AND minor_id = COLUMNPROPERTY(OBJECT_ID(N'dbo.wo_pick_doc'), N'领料部门编码', 'ColumnId')
                 AND name = N'MS_Description')
    EXEC sp_addextendedproperty N'MS_Description',
        N'领料部门编码(参照组织架构部门 bs_dept.部门编码)。生成时默认=创建人账号所属部门,手机端可改;提交生成生产领料单时写进单头部门',
        N'SCHEMA', N'dbo', N'TABLE', N'wo_pick_doc', N'COLUMN', N'领料部门编码';

IF NOT EXISTS (SELECT 1 FROM sys.extended_properties
               WHERE major_id = OBJECT_ID(N'dbo.wo_pick_doc') AND minor_id = COLUMNPROPERTY(OBJECT_ID(N'dbo.wo_pick_doc'), N'领料部门名称', 'ColumnId')
                 AND name = N'MS_Description')
    EXEC sp_addextendedproperty N'MS_Description',
        N'领料部门名称(bs_dept.部门名称)。《生产领料单》纸面抬头「领料部门」印这一格',
        N'SCHEMA', N'dbo', N'TABLE', N'wo_pick_doc', N'COLUMN', N'领料部门名称';

/* ── 自检 ── */
IF COL_LENGTH(N'dbo.wo_pick_doc', N'领料部门编码') IS NULL OR COL_LENGTH(N'dbo.wo_pick_doc', N'领料部门名称') IS NULL
    THROW 51000, N'wo_pick_doc 的「领料部门编码/名称」没有加全。', 1;

PRINT N'[PASS] wo_pick_doc 领料部门两列就位';

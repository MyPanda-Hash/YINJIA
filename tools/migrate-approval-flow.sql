/* 审批流迁移(照搬 light-mes 审批逻辑):
   1) yj_form_approval 审批记录表(提交/通过/驳回/弃审全留痕,结构对齐 light-mes form_approval)
   2) yj_doc_status 增加 审批中 标记(pending/pending_by/pending_at) */
IF DB_NAME() = N'master' USE HSDZ_MES;   -- 仅在未选定库时切正式库(选定测试库/克隆库时不得被切走)
SET NOCOUNT ON;
GO
/* 🔴 2026-12-09 事故后改成「只在不存在时建表」:
   本节原来是 `IF OBJECT_ID(...) IS NOT NULL DROP TABLE yj_form_approval;` —— **无条件 DROP**。
   2026-12-09 13:32 有人在生产服务器上跑了一次裸 `DbSync`(sync),按清单从头重放本脚本,
   正式库 5608 行 / 测试库 5611 行**审批留痕被整表删除**,且重建出来的表是旧结构(没有
   `self_audit`),后端 `INSERT ... self_audit ...` 全线 207「列名 'self_audit' 无效」,
   界面表现是「建议/审批/弃审一点就 500」。
   审批留痕是**只增不改的业务事实**,任何迁移都不许删它 ⇒ 改成幂等建表(同 deploy-all.sql 的写法)。
   想要重建请手工 DROP(见 docs/development/数据库规范.md)。 */
IF OBJECT_ID('yj_form_approval') IS NULL
BEGIN
    CREATE TABLE yj_form_approval (
        id          int IDENTITY(1,1) PRIMARY KEY,
        panel_code  nvarchar(40)  NOT NULL,
        form_no     nvarchar(60)  NOT NULL,
        action      nvarchar(20)  NOT NULL,     -- SUBMIT / APPROVE / REJECT / UNAUDIT
        result      nvarchar(10)  NULL,         -- PENDING / APPROVED / REJECTED
        node_no     int           NOT NULL CONSTRAINT df_yjfa_node DEFAULT (1),  -- 审批节点(预留多级)
        operator    nvarchar(40)  NULL,
        opinion     nvarchar(max) NULL,
        create_time datetime2(3)  NOT NULL CONSTRAINT df_yjfa_time DEFAULT (SYSDATETIME())
    );
    CREATE INDEX ix_yjfa_doc ON yj_form_approval (panel_code, form_no, id);
END
GO
IF COL_LENGTH('yj_doc_status', 'pending') IS NULL
    ALTER TABLE yj_doc_status ADD
        pending     char(1)      NULL CONSTRAINT df_yjd_pending DEFAULT ('N'),  -- Y=审批中
        pending_by  nvarchar(40) NULL,
        pending_at  datetime2(3) NULL;
GO
UPDATE yj_doc_status SET pending = 'N' WHERE pending IS NULL;
GO
IF USER_NAME() <> 'yinjia' GRANT SELECT, INSERT, UPDATE, DELETE ON yj_form_approval TO yinjia;
GO
DECLARE @c int = (SELECT COUNT(*) FROM yj_form_approval);
PRINT N'审批流迁移完成: yj_form_approval 就绪(行数 ' + CAST(@c AS nvarchar(10)) + N'), yj_doc_status 已加审批中标记';
GO

/* migrate-op-schedule-flag-20261208.sql
 *
 * 工序档案「参与排产」标识 + 投料不排产(2026-12-08 用户口径)。
 *
 * ── 用户口径(原话) ─────────────────────────────────────────────
 * 「这个我们需要对这个工序处理一下,能增加一个特殊标识,实现这个工序不需要排产,
 *   只需要实现报工和选择初始的排产线。而不会实际出现在这个工单排产的排产路线中。」
 * 后续确认(2026-12-08):
 *   ① 排产弹窗跳过投料,直接从成型开始排;投料仍要报工;
 *   ② 投料报工量仍按量流转流入成型(成型可报量 = 投料已审报工量);
 *   ③ 工单排产看板里工单直接显示在成型工序;生产工单列表/工序进度/工序任务仍显示投料;
 *   ④ 「初始排产线」= 投料工序自己的产线(投料1/投料2),只给投料报工用。
 *
 * ── 本脚本做什么 ───────────────────────────────────────────────
 * ① bs_op 加列 [参与排产] bit NOT NULL DEFAULT 1(1=进排产路线;0=不排产、只报工);
 * ② OP 面板加字段 + 中文注释 + 英文译名;
 * ③ 把「投料」工序置 0(只改这一条;其余工序保持 1)。
 *
 * ⚠ 批编译期列名:ALTER 与「引用新列」的 UPDATE/自检必须分到不同批(GO),
 *   否则整个批在编译时新列还不存在 ⇒ Invalid column name(AGENTS §5 ⑤)。
 *
 * 幂等:列/字段/译名/值 都存在性判断,重跑 0 行。
 * 两账套都执行(先正式 HSDZ_MES、后 HSDZ_MES_TEST;测试库没有「投料」工序时 ③ 自动 0 行)。
 */

PRINT N'== migrate-op-schedule-flag-20261208 ==';

/* ① 列 + 默认约束 ----------------------------------------------------------- */
IF COL_LENGTH('dbo.bs_op', N'参与排产') IS NULL
BEGIN
    ALTER TABLE dbo.bs_op ADD [参与排产] bit NOT NULL
        CONSTRAINT DF_bs_op_参与排产 DEFAULT (1);
    PRINT N'  已加列 bs_op.参与排产(默认 1)';
END
ELSE PRINT N'  bs_op.参与排产 已存在,跳过';
GO

/* ① 中文注释 --------------------------------------------------------------- */
IF NOT EXISTS (SELECT 1 FROM sys.extended_properties
                WHERE major_id = OBJECT_ID('dbo.bs_op')
                  AND minor_id = COLUMNPROPERTY(OBJECT_ID('dbo.bs_op'), N'参与排产', 'ColumnId')
                  AND name = N'MS_Description')
    EXEC sp_addextendedproperty
        @name = N'MS_Description',
        @value = N'参与排产(1=进工单排产路线;0=不排产,只报工+选初始排产线,如投料)',
        @level0type = N'SCHEMA', @level0name = N'dbo',
        @level1type = N'TABLE', @level1name = N'bs_op',
        @level2type = N'COLUMN', @level2name = N'参与排产';

/* ② OP 面板字段 + 译名 ------------------------------------------------------ */
IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = 'OP' AND col_name = N'参与排产')
    INSERT INTO yj_field (panel_code, col_name, label, data_type, dict_sql, ref_panel, ref_field, display_field,
                          place, seq, width, editable, required, hidden, visible)
    VALUES ('OP', N'参与排产', N'参与排产', N'是否', NULL, NULL, NULL, NULL, N'detail', 130, 140, 1, 0, 0, 1);
ELSE
    PRINT N'  yj_field OP.参与排产 已存在,跳过';

IF NOT EXISTS (SELECT 1 FROM yj_translation WHERE scope = 'field' AND ref_key = N'参与排产' AND locale = 'en')
    INSERT INTO yj_translation (scope, ref_key, locale, text, source)
    VALUES ('field', N'参与排产', 'en', N'In Scheduling', 'manual');

/* ③ 投料工序 → 不参与排产(只改这一条) -------------------------------------- */
UPDATE dbo.bs_op
   SET 参与排产 = 0,
       asp_user2 = N'migrate-op-schedule-flag-20261208',
       asp_time2 = SYSDATETIME()
 WHERE 工序名称 = N'投料'
   AND ISNULL(asp_cancel, 'N') <> 'Y'
   AND ISNULL(参与排产, 1) = 1;
PRINT N'  投料工序置不排产 = ' + CAST(@@ROWCOUNT AS NVARCHAR(10)) + N' 行(0=无待改/已改过)';

/* 自检 --------------------------------------------------------------------- */
DECLARE @unsched INT = (SELECT COUNT(*) FROM dbo.bs_op
                         WHERE ISNULL(asp_cancel, 'N') <> 'Y' AND ISNULL(参与排产, 1) = 0);
DECLARE @feed INT = (SELECT COUNT(*) FROM dbo.bs_op
                      WHERE 工序名称 = N'投料' AND ISNULL(asp_cancel, 'N') <> 'Y' AND ISNULL(参与排产, 1) = 0);
IF @feed = 0
    PRINT N'  自检:本库没有「投料」工序,或有同名工序未置 0 —— 请到工序档案手动把「参与排产」改成「否」';
PRINT N'  自检:参与排产=否 的工序共 ' + CAST(@unsched AS NVARCHAR(10)) + N' 个';

SELECT 工序编码, 工序名称, 默认车间, 参与排产, 是否停用
  FROM dbo.bs_op
 WHERE ISNULL(asp_cancel, 'N') <> 'Y'
 ORDER BY id;

PRINT N'migrate-op-schedule-flag-20261208 就绪(幂等)';
GO

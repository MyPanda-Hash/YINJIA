-- migrate-rd-filter-eff-conclusion-20261222.sql
-- 功能性滤效(RD_FILTER_EFF)「4.数据结论」保存不了(2026-12-22 客户反馈)
--
-- 【根因】纸面 DataRecordSheet.vue 的「4.数据结论」绑定 head['数据结论'],
--   但 yj_field 里从来没有 RD_FILTER_EFF 的「数据结论」字段:
--     · 保存:ButtonService.save -> labelsToCols(def.fieldsAt("header"), head) 只认 yj_field 登记过的 label,
--       「数据结论」被静默丢弃 => 点保存后库里没写;
--     · 读取:QueryService.selectCols(def.fieldsAt("header")) 同样不取这一列 => 重开永远空白。
--   (物理列 rd_filter_eff_head.数据结论 早由 migrate-server-parity-20260928.sql 加过,缺的只是元数据登记。)
--   其余 7 张数据记录表的结论字段(数据结论/测试结论/实验结论)都有 yj_field,唯独本面板没有。
--
-- 【本次】① 补物理列(幂等,已有则跳过) + 中文注明;② 补 yj_field(header, seq 320, 可编辑可见);
--   ③ 把已存在的英文译名从中文占位改成 Data Conclusion。幂等;两账套都执行。
SET NOCOUNT ON;
GO

-- ① 物理列(可能早在 server-parity 就加过)
IF COL_LENGTH(N'dbo.rd_filter_eff_head', N'数据结论') IS NULL
BEGIN
    ALTER TABLE dbo.rd_filter_eff_head ADD [数据结论] nvarchar(2000) NULL;
END
GO

IF COL_LENGTH(N'dbo.rd_filter_eff_head', N'数据结论') IS NULL
BEGIN
    RAISERROR(N'rd_filter_eff_head.数据结论 列不存在(补齐失败)', 16, 1);
END
GO

-- 列中文注明(幂等:存在则更新,不存在则添加)
IF NOT EXISTS (
    SELECT 1 FROM sys.extended_properties ep
    JOIN sys.columns c ON c.object_id = ep.major_id AND c.column_id = ep.minor_id
    WHERE ep.class = 1 AND ep.name = N'MS_Description'
      AND ep.major_id = OBJECT_ID(N'dbo.rd_filter_eff_head') AND c.name = N'数据结论')
BEGIN
    EXEC sys.sp_addextendedproperty @name = N'MS_Description',
        @value = N'功能性滤效数据结论(纸面「4.数据结论」)',
        @level0type = N'SCHEMA', @level0name = N'dbo',
        @level1type = N'TABLE', @level1name = N'rd_filter_eff_head',
        @level2type = N'COLUMN', @level2name = N'数据结论';
END
ELSE
BEGIN
    EXEC sys.sp_updateextendedproperty @name = N'MS_Description',
        @value = N'功能性滤效数据结论(纸面「4.数据结论」)',
        @level0type = N'SCHEMA', @level0name = N'dbo',
        @level1type = N'TABLE', @level1name = N'rd_filter_eff_head',
        @level2type = N'COLUMN', @level2name = N'数据结论';
END
GO

-- ② yj_field 登记(与 RD_ANTIBACT 的「数据结论」同口径:header / 文本 / 可编辑 / 可见 / 非必填)
IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = N'RD_FILTER_EFF' AND label = N'数据结论')
BEGIN
    INSERT INTO yj_field (panel_code, col_name, label, data_type, dict_sql, ref_panel, ref_field, display_field, place, seq, width, editable, required, hidden, visible)
    VALUES (N'RD_FILTER_EFF', N'数据结论', N'数据结论', N'文本', NULL, NULL, NULL, NULL, N'header', 320, 220, 1, 0, 0, 1);
END
GO

-- ③ 英文译名:原表里已有一行但 text 还是中文(数据结论),改成真正的英文;不存在则插入
IF EXISTS (SELECT 1 FROM yj_translation WHERE scope = N'field' AND ref_key = N'数据结论' AND locale = 'en')
BEGIN
    UPDATE yj_translation SET text = N'Data Conclusion', source = N'manual'
    WHERE scope = N'field' AND ref_key = N'数据结论' AND locale = 'en';
END
ELSE
BEGIN
    INSERT INTO yj_translation (scope, ref_key, locale, text, source)
    VALUES (N'field', N'数据结论', 'en', N'Data Conclusion', N'manual');
END
GO

-- 自检:未登记成功一律报错
IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = N'RD_FILTER_EFF' AND label = N'数据结论' AND col_name = N'数据结论' AND place = N'header' AND editable = 1 AND visible = 1)
BEGIN
    RAISERROR(N'RD_FILTER_EFF 的「数据结论」字段未登记成功', 16, 1);
END
ELSE
BEGIN
    PRINT N'[PASS] RD_FILTER_EFF 数据结论: 物理列 + yj_field(header 可编辑可见) + en 译名 已就绪';
END
GO

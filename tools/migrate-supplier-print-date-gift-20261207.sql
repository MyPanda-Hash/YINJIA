/* ============================================================================
 * migrate-supplier-print-date-gift-20261207.sql
 *   供应商采购打印:① 日期过滤(默认 2026-01-01 至今,供应商配置可设全局默认、每家供应商可覆盖并记忆)
 *                  ② 送货单合单打印的「赠品数量」留痕
 * ----------------------------------------------------------------------------
 * 用户口径(2026-12-07,附现场截图):
 *   ① 「供应商打印:做个过滤,可以只看某个时间段的单据,并且固定下来,现在先固定下来为今年
 *      2026-1-1到现在。供应商配置那可以统一设置默认配置。每个供应商可以在这个基础上再单独修改,
 *      并且保存记忆。」
 *   ② 「采购订单的无金额打印(送货单)也需要有和合单生单一样的功能,也需要考虑赠品数量。
 *      (并且可选择单据要考虑上一条的时间过滤、已完成过滤、供应商过滤【供应商过滤是必须的,
 *      不能够打开,每个供应商只能看自己的】)」
 *
 * 本脚本负责「库里的那一半」:
 *   A. yj_supplier_account 加两列 `print_date_from` / `print_date_to`(date NULL)
 *      —— 「每家供应商在此基础上再单独修改并保存记忆」的落点(空 = 跟随全局默认);
 *   B. bl_pu_print 加列 `赠品数量` decimal(18,4) NULL
 *      —— 送货单按行手工填的赠品数量;重打/作废要能原样还原,不落库就只剩纸面;
 *   C. 全局默认日期范围写进 yj_app_setting(缺省 2026-01-01 ~ 至今;已存在则不动,不覆盖现场设的值);
 *   D. 列中文注明 + 自检(两列/一列/两条参数都在)。
 *
 * 全局默认参数的键(与 BuyerContacts 同表同风格,不建新表):
 *   supplier_portal.print_date_from = 2026-01-01
 *   supplier_portal.print_date_to   = (空串 = 至今)
 *
 * 幂等:IF COL_LENGTH / NOT EXISTS / 只在缺省时插入;两账套都要跑(HSDZ_MES → HSDZ_MES_TEST)。
 * ========================================================================== */
SET NOCOUNT ON;
PRINT N'== migrate-supplier-print-date-gift-20261207 ==';

/* ═════════ A. 供应商账号:单独覆盖的打印日期范围 ═════════ */
IF COL_LENGTH(N'dbo.yj_supplier_account', N'print_date_from') IS NULL
BEGIN
    ALTER TABLE dbo.yj_supplier_account ADD [print_date_from] date NULL;
    PRINT N'[加列] yj_supplier_account.print_date_from';
END
ELSE PRINT N'[已有] yj_supplier_account.print_date_from';
GO
IF COL_LENGTH(N'dbo.yj_supplier_account', N'print_date_to') IS NULL
BEGIN
    ALTER TABLE dbo.yj_supplier_account ADD [print_date_to] date NULL;
    PRINT N'[加列] yj_supplier_account.print_date_to';
END
ELSE PRINT N'[已有] yj_supplier_account.print_date_to';
GO

/* 列中文注明(有则更新、无则新建) */
IF NOT EXISTS (SELECT 1 FROM sys.extended_properties ep
               WHERE ep.major_id = OBJECT_ID(N'dbo.yj_supplier_account')
                 AND ep.minor_id = COLUMNPROPERTY(OBJECT_ID(N'dbo.yj_supplier_account'), N'print_date_from', 'ColumnId')
                 AND ep.name = N'MS_Description')
    EXEC sp_addextendedproperty N'MS_Description',
        N'供应商采购打印的起始日期(2026-12-07 用户口径「每个供应商可以在这个基础上再单独修改,并且保存记忆」):为空 = 跟随全局默认 supplier_portal.print_date_from;供应商登录后在自己打印页改日期范围会自动保存到这里',
        N'SCHEMA', N'dbo', N'TABLE', N'yj_supplier_account', N'COLUMN', N'print_date_from';
ELSE
    EXEC sp_updateextendedproperty N'MS_Description',
        N'供应商采购打印的起始日期(2026-12-07 用户口径「每个供应商可以在这个基础上再单独修改,并且保存记忆」):为空 = 跟随全局默认 supplier_portal.print_date_from;供应商登录后在自己打印页改日期范围会自动保存到这里',
        N'SCHEMA', N'dbo', N'TABLE', N'yj_supplier_account', N'COLUMN', N'print_date_from';
GO
IF NOT EXISTS (SELECT 1 FROM sys.extended_properties ep
               WHERE ep.major_id = OBJECT_ID(N'dbo.yj_supplier_account')
                 AND ep.minor_id = COLUMNPROPERTY(OBJECT_ID(N'dbo.yj_supplier_account'), N'print_date_to', 'ColumnId')
                 AND ep.name = N'MS_Description')
    EXEC sp_addextendedproperty N'MS_Description',
        N'供应商采购打印的截止日期(为空 = 至今,即不设上限);其余同 print_date_from',
        N'SCHEMA', N'dbo', N'TABLE', N'yj_supplier_account', N'COLUMN', N'print_date_to';
ELSE
    EXEC sp_updateextendedproperty N'MS_Description',
        N'供应商采购打印的截止日期(为空 = 至今,即不设上限);其余同 print_date_from',
        N'SCHEMA', N'dbo', N'TABLE', N'yj_supplier_account', N'COLUMN', N'print_date_to';
GO

/* ═════════ B. 报表打印记录行:赠品数量 ═════════ */
IF COL_LENGTH(N'dbo.bl_pu_print', N'赠品数量') IS NULL
BEGIN
    ALTER TABLE dbo.bl_pu_print ADD [赠品数量] decimal(18,4) NULL;
    PRINT N'[加列] bl_pu_print.赠品数量';
END
ELSE PRINT N'[已有] bl_pu_print.赠品数量';
GO
IF NOT EXISTS (SELECT 1 FROM sys.extended_properties ep
               WHERE ep.major_id = OBJECT_ID(N'dbo.bl_pu_print')
                 AND ep.minor_id = COLUMNPROPERTY(OBJECT_ID(N'dbo.bl_pu_print'), N'赠品数量', 'ColumnId')
                 AND ep.name = N'MS_Description')
    EXEC sp_addextendedproperty N'MS_Description',
        N'赠品数量(2026-12-07 用户口径「送货单也需要考虑赠品数量」):送货单打印弹窗里按行手工填写的随货赠送数量;赠品不计价、只并入数量合计,重打时原样还原;空/0 = 没有赠品',
        N'SCHEMA', N'dbo', N'TABLE', N'bl_pu_print', N'COLUMN', N'赠品数量';
ELSE
    EXEC sp_updateextendedproperty N'MS_Description',
        N'赠品数量(2026-12-07 用户口径「送货单也需要考虑赠品数量」):送货单打印弹窗里按行手工填写的随货赠送数量;赠品不计价、只并入数量合计,重打时原样还原;空/0 = 没有赠品',
        N'SCHEMA', N'dbo', N'TABLE', N'bl_pu_print', N'COLUMN', N'赠品数量';
GO

/* ═════════ C. 全局默认日期范围(只补缺省,不覆盖现场设的值) ═════════ */
IF NOT EXISTS (SELECT 1 FROM yj_app_setting WHERE setting_key = N'supplier_portal.print_date_from')
    INSERT INTO yj_app_setting (setting_key, setting_value, remark, asp_user1, asp_time1)
    VALUES (N'supplier_portal.print_date_from', N'2026-01-01',
            N'供应商采购打印·全局默认起始日期(2026-12-07 用户口径:先固定为今年 2026-1-1 到现在;在「供应商权限配置」里可改,每家供应商可单独覆盖)', N'system', SYSDATETIME());
ELSE PRINT N'[已有] yj_app_setting.supplier_portal.print_date_from';
IF NOT EXISTS (SELECT 1 FROM yj_app_setting WHERE setting_key = N'supplier_portal.print_date_to')
    INSERT INTO yj_app_setting (setting_key, setting_value, remark, asp_user1, asp_time1)
    VALUES (N'supplier_portal.print_date_to', N'',
            N'供应商采购打印·全局默认截止日期(空串 = 至今,不设上限)', N'system', SYSDATETIME());
ELSE PRINT N'[已有] yj_app_setting.supplier_portal.print_date_to';
GO

/* ═════════ D. 自检 ═════════ */
DECLARE @bad int = 0;
IF COL_LENGTH(N'dbo.yj_supplier_account', N'print_date_from') IS NULL SET @bad = @bad + 1;
IF COL_LENGTH(N'dbo.yj_supplier_account', N'print_date_to') IS NULL SET @bad = @bad + 1;
IF COL_LENGTH(N'dbo.bl_pu_print', N'赠品数量') IS NULL SET @bad = @bad + 1;
IF NOT EXISTS (SELECT 1 FROM yj_app_setting WHERE setting_key = N'supplier_portal.print_date_from') SET @bad = @bad + 1;
IF NOT EXISTS (SELECT 1 FROM yj_app_setting WHERE setting_key = N'supplier_portal.print_date_to') SET @bad = @bad + 1;
IF @bad > 0 RAISERROR(N'供应商采购打印日期/赠品迁移自检失败(坏项 %d)', 16, 1, @bad);
ELSE PRINT N'[OK] 供应商采购打印:日期覆盖两列 + 打印记录赠品数量列 + 全局默认日期两条参数 全部就位';
GO

SELECT N'供应商账号数' AS 项, COUNT(*) AS 值 FROM dbo.yj_supplier_account
UNION ALL
SELECT N'已单独设日期范围的账号', SUM(CASE WHEN print_date_from IS NOT NULL OR print_date_to IS NOT NULL THEN 1 ELSE 0 END) FROM dbo.yj_supplier_account;
SELECT setting_key, setting_value FROM yj_app_setting
 WHERE setting_key IN (N'supplier_portal.print_date_from', N'supplier_portal.print_date_to') ORDER BY setting_key;
GO

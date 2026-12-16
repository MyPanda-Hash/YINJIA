/* ============================================================================
 * migrate-supplier-print-over-ratio-20261215.sql
 *   供应商采购订单打印送货单/材料码:最高超额比例(默认 20%,在「供应商权限配置」里设置)
 * ----------------------------------------------------------------------------
 * 用户口径(2026-12-15):
 *   「供应商采购订单打印送货单和材料码(在供应商权限配置里面设置)只能超额打20%」
 *
 * 本脚本负责「库里的那一半」:
 *   A. yj_supplier_account 加列 `print_over_ratio` decimal(9,4) NULL
 *      —— 每家供应商账号单独覆盖(空 = 跟随全局默认);
 *   B. yj_app_setting 增加全局默认 `supplier_portal.print_over_ratio` = 0.2(20%);
 *      已存在则不动,不覆盖现场设的值;
 *   C. 列中文注明 + 自检。
 *
 * 后端读取顺序(SupplierPortalService):
 *   ① 账号列 yj_supplier_account.print_over_ratio;
 *   ② 全局默认 yj_app_setting.supplier_portal.print_over_ratio;
 *   ③ 代码兜底 0.2(20%)。
 * 只对供应商会话生效;内部账号打印口径不变。幂等;两账套都要执行
 * (HSDZ_MES → HSDZ_MES_TEST)。
 * ========================================================================== */
SET NOCOUNT ON;
PRINT N'== migrate-supplier-print-over-ratio-20261215 ==';

/* ═════════ A. 供应商账号:单独覆盖的最高超额比例 ═════════ */
IF COL_LENGTH(N'dbo.yj_supplier_account', N'print_over_ratio') IS NULL
BEGIN
    ALTER TABLE dbo.yj_supplier_account ADD [print_over_ratio] decimal(9,4) NULL;
    PRINT N'[加列] yj_supplier_account.print_over_ratio';
END
ELSE PRINT N'[已有] yj_supplier_account.print_over_ratio';
GO

/* 列中文注明(有则更新、无则新建) */
IF NOT EXISTS (SELECT 1 FROM sys.extended_properties ep
               WHERE ep.major_id = OBJECT_ID(N'dbo.yj_supplier_account')
                 AND ep.minor_id = COLUMNPROPERTY(OBJECT_ID(N'dbo.yj_supplier_account'), N'print_over_ratio', 'ColumnId')
                 AND ep.name = N'MS_Description')
    EXEC sp_addextendedproperty N'MS_Description',
        N'供应商采购打印·每家账号单独覆盖的最高超额比例(0~0.5,如 0.2=20%;空=跟随全局默认 supplier_portal.print_over_ratio;2026-12-15 用户口径「供应商采购订单打印送货单和材料码(在供应商权限配置里面设置)只能超额打20%」)',
        N'SCHEMA', N'dbo', N'TABLE', N'yj_supplier_account', N'COLUMN', N'print_over_ratio';
ELSE
    EXEC sp_updateextendedproperty N'MS_Description',
        N'供应商采购打印·每家账号单独覆盖的最高超额比例(0~0.5,如 0.2=20%;空=跟随全局默认 supplier_portal.print_over_ratio;2026-12-15 用户口径「供应商采购订单打印送货单和材料码(在供应商权限配置里面设置)只能超额打20%」)',
        N'SCHEMA', N'dbo', N'TABLE', N'yj_supplier_account', N'COLUMN', N'print_over_ratio';
GO

/* ═════════ B. 全局默认最高超额比例(只补缺省,不覆盖现场设的值) ═════════ */
IF NOT EXISTS (SELECT 1 FROM yj_app_setting WHERE setting_key = N'supplier_portal.print_over_ratio')
    INSERT INTO yj_app_setting (setting_key, setting_value, remark, asp_user1, asp_time1)
    VALUES (N'supplier_portal.print_over_ratio', N'0.2',
            N'供应商采购打印·全局默认最高超额比例(0~1;默认 0.2 = 20%;打印送货单/材料码时最多可按订单数量超额该比例;在「供应商权限配置」里可改,每家供应商可单独覆盖)',
            N'system', SYSDATETIME());
ELSE PRINT N'[已有] yj_app_setting.supplier_portal.print_over_ratio';
GO

/* ═════════ C. 自检 ═════════ */
DECLARE @bad int = 0;
IF COL_LENGTH(N'dbo.yj_supplier_account', N'print_over_ratio') IS NULL SET @bad = @bad + 1;
IF NOT EXISTS (SELECT 1 FROM yj_app_setting WHERE setting_key = N'supplier_portal.print_over_ratio') SET @bad = @bad + 1;
IF @bad > 0 RAISERROR(N'供应商最高超额比例迁移自检失败(坏项 %d)', 16, 1, @bad);
ELSE PRINT N'[OK] 供应商采购打印:最高超额比例列 + 全局默认参数 全部就位';
GO

SELECT N'供应商账号数' AS 项, COUNT(*) AS 值 FROM dbo.yj_supplier_account
UNION ALL
SELECT N'已单独设最高超额比例的账号',
       SUM(CASE WHEN print_over_ratio IS NOT NULL THEN 1 ELSE 0 END) FROM dbo.yj_supplier_account;
SELECT setting_key, setting_value FROM yj_app_setting
 WHERE setting_key = N'supplier_portal.print_over_ratio';
GO

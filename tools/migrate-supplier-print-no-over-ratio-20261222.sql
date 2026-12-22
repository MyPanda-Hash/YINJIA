/* ============================================================================
 * migrate-supplier-print-no-over-ratio-20261222.sql
 *   供应商打印「不允许超送」(2026-12-22) —— 清理 2026-12-15 加的最高超额比例
 * ----------------------------------------------------------------------------
 * 用户口径(2026-12-22):
 *   「供应商打印不能设置超送,必须等于订单数量,赠品保留」
 *
 * 2026-12-15 的 migrate-supplier-print-over-ratio-20261215.sql 加了:
 *   A. yj_supplier_account.print_over_ratio(账号覆盖,默认空)
 *   B. yj_app_setting.supplier_portal.print_over_ratio(全局默认 0.2 = 20%)
 * 现在该设置整体下线,代码已固定比例为 0、不再读取/写入这两处;本脚本负责把库里残值归零:
 *   ① 全局参数 setting_value = N'0'(不存在则补一条 0,避免老代码/人工核对误读);
 *   ② 所有账号的 print_over_ratio 清成 NULL(列保留,只为兼容旧版本);
 *   ③ 更新列中文注明;④ 自检(归零后不得再有非 0 值)。
 *
 * 幂等;不删列、不删参数行。两账套都要执行(HSDZ_MES → HSDZ_MES_TEST)。
 * （注:打印上限公式已变为 订单数量 − 已送 + 已退回 − 已打印,不再乘 1+比例;
 *   赠品数量仍由 bl_pu_print.赠品数量 单独保存,不占该上限。）
 * ========================================================================== */
SET NOCOUNT ON;
PRINT N'== migrate-supplier-print-no-over-ratio-20261222 ==';

/* ═════════ A. 全局参数归 0(已存在就改值,不存在就补 0) ═════════ */
IF EXISTS (SELECT 1 FROM yj_app_setting WHERE setting_key = N'supplier_portal.print_over_ratio')
BEGIN
    UPDATE yj_app_setting
       SET setting_value = N'0',
           remark = N'供应商采购打印·最高超额比例(2026-12-22 已下线:不允许超送,打印数量上限=订单数量;保留此键=0 仅为兼容)',
           asp_time2 = SYSDATETIME()
     WHERE setting_key = N'supplier_portal.print_over_ratio';
    PRINT N'[UPDATE] yj_app_setting.supplier_portal.print_over_ratio = 0';
END
ELSE
BEGIN
    INSERT INTO yj_app_setting (setting_key, setting_value, remark, asp_user1, asp_time1)
    VALUES (N'supplier_portal.print_over_ratio', N'0',
            N'供应商采购打印·最高超额比例(2026-12-22 已下线:不允许超送,打印数量上限=订单数量;保留此键=0 仅为兼容)',
            N'system', SYSDATETIME());
    PRINT N'[INSERT] yj_app_setting.supplier_portal.print_over_ratio = 0';
END
GO

/* ═════════ B. 账号覆盖全部清空(列保留;动态 SQL 防缺列编译报错) ═════════ */
IF COL_LENGTH(N'dbo.yj_supplier_account', N'print_over_ratio') IS NOT NULL
BEGIN
    EXEC(N'UPDATE dbo.yj_supplier_account SET print_over_ratio = NULL WHERE print_over_ratio IS NOT NULL');
    PRINT N'[CLEAR] yj_supplier_account.print_over_ratio → NULL';
    IF NOT EXISTS (SELECT 1 FROM sys.extended_properties ep
                   WHERE ep.major_id = OBJECT_ID(N'dbo.yj_supplier_account')
                     AND ep.minor_id = COLUMNPROPERTY(OBJECT_ID(N'dbo.yj_supplier_account'), N'print_over_ratio', 'ColumnId')
                     AND ep.name = N'MS_Description')
        EXEC sp_addextendedproperty N'MS_Description',
            N'供应商采购打印·最高超额比例(2026-12-22 已下线:不允许超送,打印上限=订单数量;列保留仅为兼容旧版本,代码不再读取)',
            N'SCHEMA', N'dbo', N'TABLE', N'yj_supplier_account', N'COLUMN', N'print_over_ratio';
    ELSE
        EXEC sp_updateextendedproperty N'MS_Description',
            N'供应商采购打印·最高超额比例(2026-12-22 已下线:不允许超送,打印上限=订单数量;列保留仅为兼容旧版本,代码不再读取)',
            N'SCHEMA', N'dbo', N'TABLE', N'yj_supplier_account', N'COLUMN', N'print_over_ratio';
END
ELSE PRINT N'[SKIP] yj_supplier_account.print_over_ratio 不存在(旧迁移未跑,无需清理账号覆盖)';
GO

/* ═════════ C. 自检 ═════════ */
DECLARE @bad int = 0;
DECLARE @val nvarchar(400) = N'';
SELECT TOP 1 @val = ISNULL(setting_value, N'') FROM yj_app_setting
 WHERE setting_key = N'supplier_portal.print_over_ratio';
IF @val = N'' OR @val = N'0'
    PRINT N'[OK] 全局参数已是 0/缺省';
ELSE
BEGIN
    SET @bad = @bad + 1;
    PRINT N'[BAD] 全局参数仍为 ' + @val;
END
IF COL_LENGTH(N'dbo.yj_supplier_account', N'print_over_ratio') IS NOT NULL
BEGIN
    DECLARE @cnt int = 0;
    SELECT @cnt = COUNT(*) FROM dbo.yj_supplier_account WHERE print_over_ratio IS NOT NULL;
    IF @cnt > 0
    BEGIN
        SET @bad = @bad + 1;
        PRINT N'[BAD] 仍有账号残留超送比例: ' + CAST(@cnt AS nvarchar(20));
    END
    ELSE PRINT N'[OK] 账号覆盖已全部清空';
END
IF @bad > 0 RAISERROR(N'供应商打印不允许超送·清理自检失败(坏项 %d)', 16, 1, @bad);
ELSE PRINT N'[OK] 供应商打印不允许超送:旧比例已归零';
GO

SELECT setting_key, setting_value FROM yj_app_setting
 WHERE setting_key = N'supplier_portal.print_over_ratio';
GO

/* ============================================================================
   cleanup-temp-docs-20261203.sql —— 清掉本次「不合格品数量/比例」实测造的两张草稿

   【背景】2026-12-03 改「不合格品处理单(制程/成品)」的两格口径(不合格品数量 ≤ 生产量、
   不合格品比例自动计算),在 ego 浏览器里**造单实测**:
     · BHC-2026-12-0004   不合格品处理单(制程)  生产量 100 / 不合格品数量 12 / 比例 12%
     · BHCP-2026-12-0001  不合格品处理单(成品)  生产量 50  / 不合格品数量 5  / 比例 10%
   两张都是本次实测产物,测完立即删除(用户口径:测试单据不留库)。

   【闸门】(任一不满足即整段拒绝,连事务都不开)
     ① 库名必须是 **HSDZ_MES_TEST**(实测是在「YINJIA-MES·测试库」登录工厂里造的);
        ⚠ 正式库 HSDZ_MES 里没有这两张单,误跑会直接 0 行命中 —— 加库名闸门是防止"以为是测试库、
          其实连的是正式库"时把同号单误删。
     ② 两张单必须仍是**空草稿**:明细 0 行、状态行未流转(pending/archived/canceled/stopped 全 N)。
        一旦有人往这两张单里填过明细、或提交/作废过,脚本拒绝执行。

   【幂等】第二次执行:闸门通过(对象已不存在 ⇒ 明细 0、状态 NULL),删除 0 行,自检残留 0,正常提交。

   【执行】cd tools
     java -Dstdout.encoding=UTF-8 -cp lib\mssql-jdbc.jar SqlRunner.java ^
       "jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES_TEST;encrypt=false" yinjia Yinjia@2026 ^
       archive\_qc-bh-qty-ratio-20261203\cleanup-temp-docs-20261203.sql

   ⚠ 一次性任务产物:**禁止登记进 tools/db-migrations.txt**(登记 = DbSync 每次同步都重放删除)。
   ============================================================================ */
SET NOCOUNT ON;

/* ══ ⓪-A 库名闸门:只允许测试账套 ══ */
DECLARE @db sysname = DB_NAME();
IF @db <> N'HSDZ_MES_TEST'
BEGIN
    RAISERROR(N'[ABORT] 本脚本只允许在 HSDZ_MES_TEST 执行(当前库:%s)', 16, 1, @db);
    RETURN;
END

/* ══ ⓪-B 状态闸门:两张单必须仍是空草稿 ══ */
DECLARE @bhcLines  int = (SELECT COUNT(*) FROM qc_bhc_detail    WHERE [单据编号] = N'BHC-2026-12-0004');
DECLARE @bhcCpLines int = (SELECT COUNT(*) FROM qc_bhc_cp_detail WHERE [单据编号] = N'BHCP-2026-12-0001');
DECLARE @flow int = (SELECT COUNT(*) FROM yj_doc_status
                     WHERE doc_no IN (N'BHC-2026-12-0004', N'BHCP-2026-12-0001')
                       AND (ISNULL(pending, N'N') = N'Y' OR ISNULL(archived, N'N') = N'Y'
                            OR ISNULL(canceled, N'N') = N'Y' OR ISNULL(stopped, N'N') = N'Y'));
IF @bhcLines > 0 OR @bhcCpLines > 0 OR @flow > 0
BEGIN
    RAISERROR(N'[ABORT] 目标单据已不是空草稿(制程明细 %d 行 / 成品明细 %d 行 / 已流转 %d 条),拒绝删除',
              16, 1, @bhcLines, @bhcCpLines, @flow);
    RETURN;
END
RAISERROR(N'[闸门] 通过:库名 %s;两张单明细 %d / %d 行,已流转 %d 条',
          10, 1, @db, @bhcLines, @bhcCpLines, @flow);
GO

BEGIN TRANSACTION;

DECLARE @n int, @log nvarchar(max) = N'';

DELETE FROM yj_usage_log      WHERE doc_no IN (N'BHC-2026-12-0004', N'BHCP-2026-12-0001');
SET @n = @@ROWCOUNT; SET @log = @log + N'使用日志 ' + CAST(@n AS nvarchar(10)) + N'; ';

DELETE FROM yj_doc_annotation WHERE doc_no IN (N'BHC-2026-12-0004', N'BHCP-2026-12-0001');
SET @n = @@ROWCOUNT; SET @log = @log + N'批注 ' + CAST(@n AS nvarchar(10)) + N'; ';

DELETE FROM yj_doc_modify_log WHERE doc_no IN (N'BHC-2026-12-0004', N'BHCP-2026-12-0001');
SET @n = @@ROWCOUNT; SET @log = @log + N'修改记录 ' + CAST(@n AS nvarchar(10)) + N'; ';

DELETE FROM yj_plan_term      WHERE doc_no IN (N'BHC-2026-12-0004', N'BHCP-2026-12-0001');
SET @n = @@ROWCOUNT; SET @log = @log + N'终止申请 ' + CAST(@n AS nvarchar(10)) + N'; ';

DELETE FROM yj_form_approval  WHERE form_no IN (N'BHC-2026-12-0004', N'BHCP-2026-12-0001');
SET @n = @@ROWCOUNT; SET @log = @log + N'审批痕迹 ' + CAST(@n AS nvarchar(10)) + N'; ';

DELETE FROM yj_attachment     WHERE doc_no IN (N'BHC-2026-12-0004', N'BHCP-2026-12-0001');
SET @n = @@ROWCOUNT; SET @log = @log + N'附件 ' + CAST(@n AS nvarchar(10)) + N'; ';

DELETE FROM form_flow_link    WHERE source_form_no IN (N'BHC-2026-12-0004', N'BHCP-2026-12-0001')
                                 OR target_form_no IN (N'BHC-2026-12-0004', N'BHCP-2026-12-0001');
SET @n = @@ROWCOUNT; SET @log = @log + N'流转链接 ' + CAST(@n AS nvarchar(10)) + N'; ';

DELETE FROM yj_doc_status     WHERE doc_no IN (N'BHC-2026-12-0004', N'BHCP-2026-12-0001');
SET @n = @@ROWCOUNT; SET @log = @log + N'单据状态 ' + CAST(@n AS nvarchar(10)) + N'; ';

/* 明细(闸门已保证为 0,这里只作竞态兜底)与单头 */
DELETE FROM qc_bhc_detail    WHERE [单据编号] = N'BHC-2026-12-0004';
DELETE FROM qc_bhc_cp_detail WHERE [单据编号] = N'BHCP-2026-12-0001';
DELETE FROM qc_bhc            WHERE [单据编号] = N'BHC-2026-12-0004' AND ISNULL([单据状态], N'') = N'草稿';
SET @n = @@ROWCOUNT; SET @log = @log + N'制程单头 ' + CAST(@n AS nvarchar(10)) + N'; ';
DELETE FROM qc_bhc_cp         WHERE [单据编号] = N'BHCP-2026-12-0001' AND ISNULL([单据状态], N'') IN (N'草稿', N'');
SET @n = @@ROWCOUNT; SET @log = @log + N'成品单头 ' + CAST(@n AS nvarchar(10)) + N'; ';

/* ══ 自检:两张单在头表/状态表必须清零,否则回滚 ══ */
DECLARE @left int =
      (SELECT COUNT(*) FROM qc_bhc      WHERE [单据编号] = N'BHC-2026-12-0004')
    + (SELECT COUNT(*) FROM qc_bhc_cp   WHERE [单据编号] = N'BHCP-2026-12-0001')
    + (SELECT COUNT(*) FROM yj_doc_status WHERE doc_no IN (N'BHC-2026-12-0004', N'BHCP-2026-12-0001'));
IF @left > 0
BEGIN
    ROLLBACK TRANSACTION;
    RAISERROR(N'[FAIL] 自检残留 %d 行,已回滚', 16, 1, @left);
    RETURN;
END

COMMIT TRANSACTION;
RAISERROR(N'[OK] 已清理:%s残留 0 行', 10, 1, @log);
GO

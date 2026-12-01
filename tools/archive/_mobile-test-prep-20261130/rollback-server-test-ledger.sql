/* 回滚:删掉本次为手机端测试预置的两张清单(服务器测试账套 HSDZ_MES_TEST)
   ⚠ 号池 s_allno 里的 BOM-/MIX- 行保留(删除会造成号池缺号,后续可能发重号)。
   用法:sqlcmd -S 36.140.66.163,1433 -U yinjia -P *** -d HSDZ_MES_TEST -f 65001 -I -i 本文件 */
SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;

IF DB_NAME() <> N'HSDZ_MES_TEST'
BEGIN
    RAISERROR(N'本脚本只允许在 HSDZ_MES_TEST 执行', 16, 1);
    RETURN;
END

DELETE FROM dbo.bs_asm_bom WHERE 单据编号 = N'BOM-2026-11-0005';
DELETE FROM dbo.bs_mix_bom WHERE 单据编号 = N'MIX-2026-11-0003';
PRINT N'[回滚] 组装清单 BOM-2026-11-0005、混料清单 MIX-2026-11-0003 已删除';

-- 材料码打印单(300kg/张各 3 张)也一并作废;需要保留实物流凭据就别跑这一段
UPDATE dbo.bd_pu_label SET asp_cancel = 'Y', asp_time2 = GETDATE()
WHERE 单据编号 IN (N'MQ-2026-11-0023', N'MQ-2026-11-0024', N'MQ-2026-11-0025') AND ISNULL(asp_cancel,'N') <> 'Y';
UPDATE dbo.bl_pu_label SET asp_cancel = 'Y', asp_time2 = GETDATE()
WHERE 单据编号 IN (N'MQ-2026-11-0023', N'MQ-2026-11-0024', N'MQ-2026-11-0025') AND ISNULL(asp_cancel,'N') <> 'Y';
PRINT N'[回滚] 材料码打印单 MQ-2026-11-0023/0024/0025 已作废';

SET NOCOUNT ON;
/* 撤回本机验证写入（2026-12-04 15:23 那次测「三数量能不能填/能不能存」）：
   单号 ZZJY-2026-12-0002 的三数量 + 检验结论 + 处理意见 置空，并删掉验证时带入的 1 行明细，
   还原成用户截图时（DB 里）的样子。 */
DECLARE @no nvarchar(200) = N'ZZJY-2026-12-0002';
UPDATE qc_self_insp_rec
   SET 送检数量 = NULL, 合格数量 = NULL, 不合格数量 = NULL, 检验结论 = NULL, 处理意见 = NULL,
       结果列数 = NULL
 WHERE 单据编号 = @no;
PRINT N'[head] 已置空行数 = ' + CAST(@@ROWCOUNT AS nvarchar(10));
DELETE FROM qc_self_insp_rec_detail WHERE 单据编号 = @no AND 检验项 = N'检验项目1' AND 检测标准 = N'x';
PRINT N'[detail] 已删行数 = ' + CAST(@@ROWCOUNT AS nvarchar(10));
GO
SELECT 单据编号, 送检数量, 合格数量, 不合格数量, 检验结论, 处理意见 FROM qc_self_insp_rec WHERE 单据编号=N'ZZJY-2026-12-0002';
SELECT COUNT(*) AS 明细行数 FROM qc_self_insp_rec_detail WHERE 单据编号=N'ZZJY-2026-12-0002';
GO

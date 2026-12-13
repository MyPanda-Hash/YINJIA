SET XACT_ABORT ON;
SET NOCOUNT ON;
IF DB_NAME() <> N'HSDZ_MES_TEST' THROW 51000,N'仅限测试账套',1;
DECLARE @wo nvarchar(50)=N'GD-2026-11-0018';
BEGIN TRANSACTION;
-- 仅删除本轮 UI 验证的指定原料批次。若检测到其他人使用同一张测试工单，整笔停止。
IF (SELECT COUNT(*) FROM dbo.bs_mix_bom WHERE 单据编号=N'MB-UI1214' AND asp_user1='mixUI1214')<>3
OR EXISTS(SELECT 1 FROM dbo.wo_mixing_list WHERE 工单号=@wo AND 工单行号=1
          AND (ISNULL(物料批次,'') NOT IN ('UI1214-A','UI1214-B','UI1214-C') OR asp_user1<>'admin'))
OR EXISTS(SELECT 1 FROM dbo.wo_semi_print WHERE 工单号=@wo AND 工单行号=1)
    THROW 51000,N'发现本轮以外的记录或无测试配方',1;
DECLARE @job bigint=(SELECT id FROM dbo.wo_mix_job_head WHERE 工单号=@wo AND 工单行号=1 AND asp_user1='admin');
DELETE w FROM dbo.wo_mix_weigh w JOIN dbo.wo_mixing_list l ON w.混料行id=l.id
  WHERE l.工单号=@wo AND l.工单行号=1 AND l.物料批次 IN ('UI1214-A','UI1214-B','UI1214-C');
DECLARE @weigh int=@@ROWCOUNT;
DELETE FROM dbo.wo_mix_job_detail WHERE 主单id=@job;
DECLARE @pot int=@@ROWCOUNT;
DELETE FROM dbo.wo_mix_job_head WHERE id=@job;
DECLARE @head int=@@ROWCOUNT;
DELETE FROM dbo.wo_mixing_list WHERE 工单号=@wo AND 工单行号=1 AND 物料批次 IN ('UI1214-A','UI1214-B','UI1214-C');
DECLARE @material int=@@ROWCOUNT;
DELETE FROM dbo.bs_mix_bom WHERE 单据编号=N'MB-UI1214' AND asp_user1='mixUI1214';
DECLARE @bom int=@@ROWCOUNT;
COMMIT TRANSACTION;
SELECT @head 主单,@pot 锅次,@material 物料行,@weigh 称量,@bom 清单,
 (SELECT COUNT(*) FROM dbo.wo_mix_weigh WHERE 物料批次 LIKE 'UI1214-%') +
 (SELECT COUNT(*) FROM dbo.wo_mix_job_detail WHERE 主单id=@job) +
 (SELECT COUNT(*) FROM dbo.wo_mix_job_head WHERE 工单号=@wo AND 工单行号=1) +
 (SELECT COUNT(*) FROM dbo.wo_mixing_list WHERE 工单号=@wo AND 工单行号=1) +
 (SELECT COUNT(*) FROM dbo.bs_mix_bom WHERE 单据编号=N'MB-UI1214') AS 剩余样本;

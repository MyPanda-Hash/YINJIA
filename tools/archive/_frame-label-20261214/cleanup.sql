SET XACT_ABORT ON;
IF DB_NAME()<>N'HSDZ_MES_TEST' THROW 51000,N'仅限测试库',1;
BEGIN TRANSACTION;
DECLARE @docs TABLE(no nvarchar(60) PRIMARY KEY);
INSERT @docs SELECT DISTINCT 单据编号 FROM dbo.wo_mixing_list WHERE 工单号=N'GD-2026-12-0017'
  AND 单据编号 IN (N'PL-FRAME-1214-A',N'PL-FRAME-1214-B',N'PL-FRAME-1214-C')
  AND asp_user1=N'frame-qa' AND 物料编号=N'FRAME-QA';
DECLARE @batches TABLE(no nvarchar(40));
DELETE FROM dbo.wo_frame_label OUTPUT deleted.批次号 INTO @batches
  WHERE 混料单号 IN (SELECT no FROM @docs) AND asp_user1=N'admin';
DELETE FROM dbo.wo_carb_batch WHERE 批次号 IN (SELECT no FROM @batches) AND 工单号=N'GD-2026-12-0017'
  AND NOT EXISTS(SELECT 1 FROM dbo.wo_frame_label f WHERE f.批次号=wo_carb_batch.批次号);
DELETE FROM dbo.wo_semi_print WHERE 混料单号 IN (SELECT no FROM @docs) AND asp_user1=N'admin';
DELETE FROM dbo.wo_mixing_list WHERE 单据编号 IN (SELECT no FROM @docs) AND asp_user1=N'frame-qa';
COMMIT;

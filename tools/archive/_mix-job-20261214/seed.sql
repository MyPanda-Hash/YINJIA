SET XACT_ABORT ON;
SET NOCOUNT ON;
IF DB_NAME() <> N'HSDZ_MES_TEST' THROW 51000,N'仅限测试账套',1;
DECLARE @wo nvarchar(50)=N'GD-2026-11-0018';
BEGIN TRANSACTION;
IF EXISTS(SELECT 1 FROM dbo.wo_mixing_list WHERE 工单号=@wo AND 工单行号=1)
OR EXISTS(SELECT 1 FROM dbo.wo_mix_job_head WHERE 工单号=@wo AND 工单行号=1)
OR EXISTS(SELECT 1 FROM dbo.bs_mix_bom WHERE 单据编号=N'MB-UI1214' OR (产品编号=N'C-108-01' AND asp_cancel='N'))
OR NOT EXISTS(SELECT 1 FROM dbo.plang WHERE pl_no=@wo AND pl_xc=1 AND dm=N'C-108-01' AND pl_sl=100)
    THROW 51000,N'工单已用或清单不符合预期',1;
INSERT INTO dbo.bs_mix_bom
  (单据编号, 产品编号, 产品名称, 烧结类型, 来源单号, 版本号, 状态, 行序,
   物料种类, 物料编号, 物料名称, 添加比例, 单支含量g, 设计添加量, 行备注,
   理论最高灌料重量g, 超额数量, asp_user1, asp_time1, asp_cancel)
VALUES
  (N'MB-UI1214', N'C-108-01', N'A+级烧结炭棒/滤芯(A款)', N'烧结工艺清单', N'MIX-UI-1214', N'VTEST-001', N'启用', 1,
   N'粉料', N'A-32-26', N'载银颗粒碳', '50%', '100', '0', N'', N'200', N'3', N'mixUI1214', SYSDATETIME(), 'N'),
  (N'MB-UI1214', N'C-108-01', N'A+级烧结炭棒/滤芯(A款)', N'烧结工艺清单', N'MIX-UI-1214', N'VTEST-001', N'启用', 2,
   N'粉料', N'AGC-2040', N'颗粒载银炭', '30%', '60', '0', N'', N'200', N'3', N'mixUI1214', SYSDATETIME(), 'N'),
  (N'MB-UI1214', N'C-108-01', N'A+级烧结炭棒/滤芯(A款)', N'烧结工艺清单', N'MIX-UI-1214', N'VTEST-001', N'启用', 3,
   N'粉料', N'A-57-01', N'压电抑菌陶瓷球', '20%', '40', '0', N'', N'200', N'3', N'mixUI1214', SYSDATETIME(), 'N');
COMMIT TRANSACTION;
SELECT COUNT(*) AS 样本数 FROM dbo.bs_mix_bom WHERE 单据编号=N'MB-UI1214';

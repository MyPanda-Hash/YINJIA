-- 仅回收本机测试库本次新建的两张验证草稿和对应发号。保留使用日志。
SET NOCOUNT ON;
SET XACT_ABORT ON;
IF DB_NAME()<>'HSDZ_MES_TEST' OR @@SERVERNAME<>'7e136db97189' THROW 51100,'not local test',1;
DECLARE @numbers TABLE(no nvarchar(50));
INSERT @numbers VALUES('admin-2026-12-14-01'),('admin-2026-12-14-02'),('Z-TEST-1214-OLD'),('Z-TEST-1214-NEW'),('Z-TEST-1214-END');
BEGIN TRAN;
IF EXISTS(SELECT 1 FROM yj_form_approval WHERE panel_code='RD_SAMPLE_EXT' AND form_no IN(SELECT no FROM @numbers))
 OR EXISTS(SELECT 1 FROM yj_doc_status WHERE panel_code='RD_SAMPLE_EXT' AND doc_no IN(SELECT no FROM @numbers)
           AND (pending='Y' OR shr IS NOT NULL OR saved='Y'))
 THROW 51101,'unexpected workflow',1;
DELETE FROM rd_sample_ext_detail WHERE 单据编号 IN('admin-2026-12-14-01','Z-TEST-1214-END') AND id IN (17,18,19,20)
  AND asp_user1='admin' AND 产品整体规格 IN(N'验证样品甲',N'验证样品乙') AND CONVERT(date,asp_time1)='20261214';
IF @@ROWCOUNT<>4 THROW 51102,'unexpected details',1;
DELETE FROM rd_sample_ext_head WHERE 单据编号 IN ('Z-TEST-1214-END','Z-TEST-1214-OLD')
  AND asp_user1='admin' AND CONVERT(varchar(19),asp_time1,120) IN ('2026-12-14 20:02:30','2026-12-14 20:11:45');
IF @@ROWCOUNT<>2 THROW 51103,'unexpected heads',1;
DELETE FROM yj_doc_status WHERE panel_code='RD_SAMPLE_EXT' AND doc_no IN('admin-2026-12-14-01','Z-TEST-1214-END') AND saved='N' AND pending='N';
IF @@ROWCOUNT<>2 THROW 51104,'unexpected status',1;
DELETE FROM s_allno WHERE dh IN(SELECT no FROM @numbers) AND lb='SPW' AND asp_user1='admin'
  AND CONVERT(varchar(19),asp_time1,120) IN ('2026-12-14 12:02:30','2026-12-14 12:11:45','2026-12-14 12:11:46','2026-12-14 12:18:06');
IF @@ROWCOUNT<>4 THROW 51105,'unexpected numbers',1;
COMMIT;
SELECT (SELECT COUNT(*) FROM rd_sample_ext_head WHERE 单据编号 IN(SELECT no FROM @numbers)) heads,
 (SELECT COUNT(*) FROM rd_sample_ext_detail WHERE 单据编号 IN(SELECT no FROM @numbers)) details,
 (SELECT COUNT(*) FROM yj_doc_status WHERE panel_code='RD_SAMPLE_EXT' AND doc_no IN(SELECT no FROM @numbers)) statuses,
 (SELECT COUNT(*) FROM yj_form_approval WHERE panel_code='RD_SAMPLE_EXT' AND form_no IN(SELECT no FROM @numbers)) approvals,
 (SELECT COUNT(*) FROM s_allno WHERE dh IN(SELECT no FROM @numbers)) numbers;

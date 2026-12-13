SET NOCOUNT ON;
IF DB_NAME() <> N'HSDZ_MES_TEST'
BEGIN
  RAISERROR(N'[拒绝] 造数只允许在 HSDZ_MES_TEST 清理', 16, 1);
  RETURN;
END
DELETE FROM dbo.yj_attachment WHERE doc_no LIKE N'EU-EQSUM%';
DELETE FROM dbo.rd_equip_use_detail WHERE 单据编号 LIKE N'EU-EQSUM%';
DELETE FROM dbo.rd_equip_use_head   WHERE 单据编号 LIKE N'EU-EQSUM%';
DELETE FROM dbo.yj_doc_status       WHERE doc_no LIKE N'EU-EQSUM%';
SELECT (SELECT COUNT(*) FROM dbo.rd_equip_use_head WHERE 单据编号 LIKE N'EU-EQSUM%') AS heads,
       (SELECT COUNT(*) FROM dbo.rd_equip_use_detail WHERE 单据编号 LIKE N'EU-EQSUM%') AS details,
       (SELECT COUNT(*) FROM dbo.yj_doc_status WHERE doc_no LIKE N'EU-EQSUM%') AS statuses,
       (SELECT COUNT(*) FROM dbo.yj_attachment WHERE doc_no LIKE N'EU-EQSUM%') AS attachments;

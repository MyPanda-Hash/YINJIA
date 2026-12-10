SET NOCOUNT ON;
/* 设备使用汇总表验收造数(仅 HSDZ_MES_TEST;交付前按 单据编号 LIKE 'EU-EQSUM%' 清理) */
IF EXISTS (SELECT 1 FROM dbo.rd_equip_use_head WHERE 单据编号 LIKE N'EU-EQSUM%')
BEGIN
  PRINT N'[SKIP] 已存在 EU-EQSUM 造数,先清理再跑';
  RETURN;
END

INSERT INTO dbo.rd_equip_use_head (单据编号, 单据日期, 设备名称, 备注, asp_user1, asp_time1, asp_cancel)
VALUES
 (N'EU-EQSUM-0001', N'2026-12-09', N'加标测试系统3#', N'汇总表验收', N'admin', SYSDATETIME(), 'N'),
 (N'EU-EQSUM-0002', N'2026-12-01', N'折叠棉试验机',   N'审批中样例', N'admin', SYSDATETIME(), 'N'),
 (N'EU-EQSUM-0003', N'2026-11-30', N'加标测试系统1#', N'作废样例',   N'admin', SYSDATETIME(), 'N');

INSERT INTO dbo.rd_equip_use_detail
 (单据编号, 使用日期, 测试项目, 测试标准, 使用工位, 设备状态, 使用人, 备注, 设备名称, 手机照片, asp_user1, asp_time1, asp_cancel)
VALUES
 (N'EU-EQSUM-0001', N'2026-12-09', N'领尚氟胺测试-3ppm', N'NSF 42', N'A、B', N'A工位流速显示异常', N'秦文静', N'/', N'加标测试系统3#', N'', N'admin', SYSDATETIME(), 'N'),
 (N'EU-EQSUM-0001', N'2026-12-08', N'除铅效能', N'NSF 53', N'3#', N'正常', N'冯敏', N'第二行', N'加标测试系统3#', N'photo1.jpg、photo2.jpg', N'admin', SYSDATETIME(), 'N'),
 (N'EU-EQSUM-0002', N'', N'折叠寿命', N'GB/T 1234', N'2#', N'正常', N'张三', N'使用日期留空(按单据日期筛)', N'折叠棉试验机', N'', N'admin', SYSDATETIME(), 'N'),
 (N'EU-EQSUM-0003', N'2026-11-30', N'作废单记录', N'-', N'1#', N'正常', N'李四', N'应默认不显示', N'加标测试系统1#', N'', N'admin', SYSDATETIME(), 'N');

INSERT INTO dbo.yj_doc_status (panel_code, doc_no, shr, shsj, canceled, pending, stopped)
VALUES
 (N'RD_EQUIP_USE', N'EU-EQSUM-0001', N'admin', SYSDATETIME(), 'N', 'N', 'N'),
 (N'RD_EQUIP_USE', N'EU-EQSUM-0002', NULL, NULL, 'N', 'Y', 'N'),
 (N'RD_EQUIP_USE', N'EU-EQSUM-0003', NULL, NULL, 'Y', 'N', 'N');

SELECT h.单据编号, h.单据日期, h.设备名称, d.id AS 明细id, d.使用日期, d.测试项目, d.使用人, d.手机照片
FROM dbo.rd_equip_use_head h
JOIN dbo.rd_equip_use_detail d ON d.单据编号 = h.单据编号
WHERE h.单据编号 LIKE N'EU-EQSUM%'
ORDER BY h.单据编号, d.id;
SELECT panel_code, doc_no, shr, canceled, pending FROM dbo.yj_doc_status WHERE doc_no LIKE N'EU-EQSUM%' ORDER BY doc_no;

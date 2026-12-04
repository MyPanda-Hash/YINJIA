-- 造「同产品两张清单」的验证夹具(测试账套)
DELETE FROM dbo.bs_mix_bom WHERE 单据编号 IN (N'MIX-DEDUP-OLD', N'MIX-DEDUP-NEW');
DELETE FROM dbo.yj_doc_status WHERE doc_no IN (N'MIX-DEDUP-OLD', N'MIX-DEDUP-NEW', N'FIX-SINTER-OLD', N'FIX-SINTER-NEW');

INSERT INTO dbo.bs_mix_bom (单据编号,产品编号,产品名称,烧结类型,来源单号,版本号,状态,行序,物料种类,物料编号,物料名称,添加比例,单支含量g,设计添加量,行备注,asp_user1,asp_time1,asp_cancel)
VALUES (N'MIX-DEDUP-OLD', N'ZZ-DEDUP-TEST', N'去重验证', N'烧结工艺清单', N'FIX-SINTER-OLD', N'V2026-11-01', N'启用', 1, N'粉料', N'YJ-XH-002', N'鑫恒酸洗', N'10%', N'20', N'10', N'', N'_fixture', GETDATE(), 'N'),
       (N'MIX-DEDUP-NEW', N'ZZ-DEDUP-TEST', N'去重验证', N'X烧结工艺清单', N'FIX-SINTER-NEW', N'V2026-12-01', N'启用', 1, N'粉料', N'YJ-XH-002', N'鑫恒酸洗', N'30%', N'60', N'30', N'', N'_fixture', GETDATE(), 'N');

INSERT INTO dbo.yj_doc_status (panel_code, doc_no, archived, canceled, update_at)
VALUES ('RD_MOLD_PROC', N'FIX-SINTER-OLD', 'Y', 'N', '2026-11-01 09:00:00'),
       ('RD_X_SINTER',  N'FIX-SINTER-NEW', 'Y', 'N', '2026-12-01 09:00:00');
PRINT N'夹具已造:2 张同产品清单 + 2 张源单状态';


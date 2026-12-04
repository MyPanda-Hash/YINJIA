SELECT '缺字段(FINISH_IN)' AS chk, k.label FROM (VALUES (N'单据日期'),(N'业务类型'),(N'入库类别'),(N'经手人'),(N'备注'),(N'产品编码'),(N'产品名称'),(N'规格型号'),(N'批次号'),(N'实收数量'),(N'计量单位')) AS k(label)
WHERE NOT EXISTS (SELECT 1 FROM yj_field f WHERE f.panel_code=N'FINISH_IN' AND f.label=k.label);
SELECT '缺字段(QC_BHZ)' AS chk, k.label FROM (VALUES (N'单据日期'),(N'物料名称'),(N'物料编码'),(N'物料批次'),(N'生产数量'),(N'问题来源'),(N'问题描述'),(N'备注'),(N'检验数据记录单号')) AS k(label)
WHERE NOT EXISTS (SELECT 1 FROM yj_field f WHERE f.panel_code=N'QC_BHZ' AND f.label=k.label);
SELECT '--- 残留探针行' AS x;
SELECT (SELECT COUNT(*) FROM qc_self_insp_rec WHERE 来源单号 LIKE N'ZZJY-PROBE%') AS qc,
       (SELECT COUNT(*) FROM rd_selfmade_head WHERE 单据编号 LIKE N'ZZJY-PROBE%') AS rd,
       (SELECT COUNT(*) FROM yj_doc_status WHERE panel_code=N'QC_SELF_INSP_REC') AS st,
       (SELECT COUNT(*) FROM s_allno WHERE dh LIKE N'ZZJY-2026-12-%') AS pool;

PRINT '== 1. archivedSinterDocs(RD_MOLD_PROC) ==';
SELECT s.doc_no AS no, ISNULL(h.[产品编号], N'') AS prod, ISNULL(h.[版本号], N'') AS ver,
       CONVERT(nvarchar(19), ISNULL(s.update_at, CONVERT(datetime,'19000101')), 120) AS upd
  FROM yj_doc_status s JOIN [rd_mold_proc_head] h ON h.[单据编号] = s.doc_no
 WHERE s.panel_code = N'RD_MOLD_PROC' AND ISNULL(s.archived,'N')='Y'
   AND ISNULL(s.canceled,'N') <> 'Y' AND ISNULL(h.asp_cancel,'N') <> 'Y' ORDER BY s.doc_no;
PRINT '== 2. archivedSinterDocs(RD_X_SINTER) ==';
SELECT s.doc_no AS no, ISNULL(h.[产品编号], N'') AS prod, ISNULL(h.[版本号], N'') AS ver,
       CONVERT(nvarchar(19), ISNULL(s.update_at, CONVERT(datetime,'19000101')), 120) AS upd
  FROM yj_doc_status s JOIN [rd_x_sinter_head] h ON h.[单据编号] = s.doc_no
 WHERE s.panel_code = N'RD_X_SINTER' AND ISNULL(s.archived,'N')='Y'
   AND ISNULL(s.canceled,'N') <> 'Y' AND ISNULL(h.asp_cancel,'N') <> 'Y' ORDER BY s.doc_no;
PRINT '== 3. 目标清单定位(产品编号 单键) ==';
SELECT TOP 1 b.[单据编号] AS no FROM [bs_mix_bom] b
 WHERE b.[产品编号] = N'A-48-41' AND ISNULL(b.asp_cancel,'N') <> 'Y'
   AND NOT EXISTS (SELECT 1 FROM yj_doc_status s WHERE s.panel_code = 'MIX_BOM' AND s.doc_no = b.[单据编号] AND s.canceled = 'Y')
 GROUP BY b.[单据编号] ORDER BY MAX(ISNULL(b.[版本号], N'')) DESC, b.[单据编号] DESC;
PRINT '== 4. cancelOtherMixDocs 候选 ==';
SELECT DISTINCT b.[单据编号] FROM [bs_mix_bom] b
 WHERE b.[产品编号] = N'A-48-41' AND b.[单据编号] <> N'X' AND ISNULL(b.asp_cancel,'N') <> 'Y'
   AND NOT EXISTS (SELECT 1 FROM yj_doc_status s WHERE s.panel_code = 'MIX_BOM' AND s.doc_no = b.[单据编号] AND s.canceled = 'Y');
PRINT '== 5. MixBomService.of 取数 ==';
SELECT TOP 1 b.[单据编号] AS no, b.[产品编号] AS prod, ISNULL(b.[产品名称],N'') AS pname,
       ISNULL(b.[烧结类型],N'') AS stype, ISNULL(b.[来源单号],N'') AS src, MAX(ISNULL(b.[版本号],N'')) AS ver
  FROM dbo.bs_mix_bom b
 WHERE b.[产品编号] IN (N'A-48-41')
   AND ISNULL(b.asp_cancel,'N') <> 'Y' AND ISNULL(b.[状态],N'启用') <> N'停用'
   AND NOT EXISTS (SELECT 1 FROM dbo.yj_doc_status s WHERE s.panel_code = 'MIX_BOM' AND s.doc_no = b.[单据编号] AND s.canceled = 'Y')
 GROUP BY b.[单据编号], b.[产品编号], b.[产品名称], b.[烧结类型], b.[来源单号]
 ORDER BY MAX(ISNULL(b.[版本号],N'')) DESC, b.[单据编号] DESC;
PRINT '== 6. MixBomService.linesOf ==';
SELECT ISNULL(b.[行序],0) AS seq, ISNULL(b.[物料种类],N'') AS kind, ISNULL(b.[物料编号],N'') AS code,
       ISNULL(b.[物料名称],N'') AS name, ISNULL(b.[添加比例],N'') AS ratio, ISNULL(b.[单支含量g],N'') AS content,
       ISNULL(b.[设计添加量],N'') AS design, ISNULL(b.[行备注],N'') AS memo,
       ISNULL(i.[存货名称],N'') AS invName, ISNULL(i.[规格型号],N'') AS invSpec, ISNULL(i.[计量单位],N'') AS invUnit
  FROM dbo.bs_mix_bom b LEFT JOIN dbo.bs_inv i ON i.[存货编码] = b.[物料编号] AND ISNULL(i.asp_cancel,'N') <> 'Y'
 WHERE b.[单据编号] = N'MIX-2026-11-0001' AND ISNULL(b.asp_cancel,'N') <> 'Y'
 ORDER BY ISNULL(b.[行序],999), b.id;
PRINT N'[PASS] 四条改后 SQL 语法/绑定列全部可执行';

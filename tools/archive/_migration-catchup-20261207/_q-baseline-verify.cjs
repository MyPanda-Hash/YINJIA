const mssql = require('./node_modules/mssql');
const cfg = require('./config.json');
const db = cfg.database;
(async () => {
  const pool = await mssql.connect({ server: db.server, port: db.port, database: db.database, user: db.user, password: db.password, options: { encrypt: false, trustServerCertificate: true } });
  const q = async (sql) => (await pool.request().query(sql)).recordset;
  const one = async (sql) => (await q(sql))[0];
  const out = {};
  // 1. qc-asm-unlink-finish-in
  out.asmFieldRows = await q("SELECT col_name,label,required,visible,hidden,editable FROM yj_field WHERE panel_code='QC_ASM_INSP' AND (label=N'合格数量' OR col_name=N'合格数量' OR label LIKE N'%数量%') ORDER BY seq");
  out.asmCol = await one("SELECT COUNT(*) n FROM sys.columns WHERE object_id=OBJECT_ID('dbo.qc_asm_insp_head') AND name=N'合格数量'");
  out.asmDesc = await q("SELECT CAST(ep.value AS nvarchar(400)) v FROM sys.extended_properties ep WHERE ep.major_id=OBJECT_ID('dbo.qc_asm_insp_head') AND ep.minor_id=COLUMNPROPERTY(OBJECT_ID('dbo.qc_asm_insp_head'),N'合格数量','ColumnId') AND ep.name='MS_Description'");
  // 2. detail panels
  out.detailViews = await q("SELECT name FROM sys.objects WHERE name IN ('v_qc_proc_insp_detail','v_qc_asm_insp_detail')");
  out.detailPanels = await q("SELECT panel_code,mode,page_size FROM yj_panel WHERE panel_code IN ('QC_PROC_INSP_DETAIL','QC_ASM_INSP_DETAIL')");
  out.detailFields = await q("SELECT panel_code,COUNT(*) n FROM yj_field WHERE panel_code IN ('QC_PROC_INSP_DETAIL','QC_ASM_INSP_DETAIL') GROUP BY panel_code");
  out.detailRoles = await q("SELECT panel_code,COUNT(*) n FROM yj_role_panel WHERE panel_code IN ('QC_PROC_INSP_DETAIL','QC_ASM_INSP_DETAIL') GROUP BY panel_code");
  out.detailTr = await one("SELECT COUNT(*) n FROM yj_translation WHERE scope='panel' AND ref_key IN (N'出货检验（功能）明细表',N'出货检验（表观）明细表') AND locale='en'");
  // 3. doclinks
  out.doclinkViewCols = await q("SELECT COL_LENGTH('dbo.v_qc_proc_insp_detail',N'工单行id') a, COL_LENGTH('dbo.v_qc_asm_insp_detail',N'工单行id') b");
  out.doclinkFields = await one("SELECT COUNT(*) n FROM yj_field WHERE col_name=N'工单行id' AND visible=0 AND hidden=1 AND panel_code IN ('QC_PROC_INSP_DETAIL','QC_ASM_INSP_DETAIL')");
  out.doclinkTr = await one("SELECT COUNT(*) n FROM yj_translation WHERE scope='field' AND ref_key=N'工单行id'");
  // 4. orphan catalog
  out.orphanLive = await one("SELECT COUNT(*) n FROM qc_catalog_detail d JOIN (SELECT N'IJ-2026-10-0205' no UNION ALL SELECT N'IJ-2026-10-0206' UNION ALL SELECT N'IJ-2026-10-0207' UNION ALL SELECT N'IJ-2026-10-0208' UNION ALL SELECT N'IJ-2026-10-0209' UNION ALL SELECT N'IJ-2026-10-0210' UNION ALL SELECT N'IJ-2026-10-0211' UNION ALL SELECT N'IJ-2026-10-0212') i ON i.no=d.检验单号 WHERE ISNULL(d.asp_cancel,'N')<>'Y' AND EXISTS (SELECT 1 FROM yj_doc_status s WHERE s.panel_code='QC_INSP' AND s.doc_no=d.检验单号 AND ISNULL(s.canceled,'N')='Y')");
  // 5. sample-reg
  out.sampleReg = await q("SELECT label,data_type,width FROM yj_field WHERE panel_code='SAMPLE_REG' AND place LIKE '%detail%' AND label IN (N'测试周期',N'检测标准备注')");
  // 6. menu
  out.menuCount = await one("SELECT COUNT(*) n FROM yj_menu_node");
  out.menuSample = await q("SELECT menu_code,parent_code,title,seq FROM yj_menu_node WHERE menu_code IN ('qcSample','qcSampleMgmt','qcSampleReg','qcInspSummary')");
  // 7. ship insp ng
  out.ngCols = await q("SELECT COL_LENGTH('dbo.qc_proc_insp_head',N'不合格品处理单号') a, COL_LENGTH('dbo.qc_asm_insp_head',N'不合格品处理单号') b");
  out.ngFields = await one("SELECT COUNT(*) n FROM yj_field WHERE col_name=N'不合格品处理单号' AND panel_code IN ('QC_PROC_INSP','QC_ASM_INSP')");
  out.ngTr = await one("SELECT COUNT(*) n FROM yj_translation WHERE scope='field' AND ref_key=N'不合格品处理单号'");
  // 8. sign per section
  out.signCols = await q("SELECT COL_LENGTH('dbo.qc_bhz',N'问题描述责任人') a, COL_LENGTH('dbo.qc_bhz',N'原因分析责任人') b, COL_LENGTH('dbo.qc_bhz',N'性能验证责任人') c, COL_LENGTH('dbo.qc_bhz',N'处理意见责任人') d, COL_LENGTH('dbo.qc_bhz',N'改善效果验证责任人') e, COL_LENGTH('dbo.qc_bhz',N'研发部意见结论') f, COL_LENGTH('dbo.qc_bhz',N'产品开发部意见结论') g, COL_LENGTH('dbo.qc_bhc',N'产品开发部性能意见结论') h, COL_LENGTH('dbo.qc_bhc',N'产品开发部工艺意见结论') i, COL_LENGTH('dbo.qc_bhc',N'销售部意见结论') j, COL_LENGTH('dbo.qc_jjf',N'编制人') k, COL_LENGTH('dbo.qc_jjf',N'产品开发部性能意见结论') l, COL_LENGTH('dbo.qc_jjf',N'产品开发部工艺意见结论') m, COL_LENGTH('dbo.qc_jjf',N'品质部意见结论') n, COL_LENGTH('dbo.qc_scp',N'编制人') o, COL_LENGTH('dbo.qc_scp',N'材料来源描述责任人') p, COL_LENGTH('dbo.qc_scp',N'测试结果责任人') q, COL_LENGTH('dbo.qc_scp',N'研发部意见结论') r, COL_LENGTH('dbo.qc_scp',N'产品开发部意见结论') s, COL_LENGTH('dbo.qc_scp',N'品质部意见结论') t");
  console.log(JSON.stringify(out, null, 1));
  await pool.close();
})().catch(e=>{console.error(e.message);process.exit(1)});

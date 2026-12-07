const mssql = require('./node_modules/mssql');
(async () => {
  const pool = await mssql.connect({ server: '127.0.0.1', port: 1433, database: 'HSDZ_MES_TEST', user: 'yinjia', password: 'Yinjia@2026', options: { encrypt: false, trustServerCertificate: true } });
  const q = async (sql) => (await pool.request().query(sql)).recordset;
  const out = {};
  out.views = await q("SELECT name FROM sys.objects WHERE name IN ('v_qc_proc_insp_detail','v_qc_asm_insp_detail')");
  out.panels = await q("SELECT panel_code,mode,page_size FROM yj_panel WHERE panel_code IN ('QC_PROC_INSP_DETAIL','QC_ASM_INSP_DETAIL')");
  out.fields = await q("SELECT panel_code,COUNT(*) n FROM yj_field WHERE panel_code IN ('QC_PROC_INSP_DETAIL','QC_ASM_INSP_DETAIL') GROUP BY panel_code");
  out.doclink = await q("SELECT COL_LENGTH('dbo.v_qc_proc_insp_detail',N'工单行id') a, COL_LENGTH('dbo.v_qc_asm_insp_detail',N'工单行id') b");
  out.sample = await q("SELECT label,data_type,width FROM yj_field WHERE panel_code='SAMPLE_REG' AND place LIKE '%detail%' AND label IN (N'测试周期',N'检测标准备注')");
  out.ng = await q("SELECT COL_LENGTH('dbo.qc_proc_insp_head',N'不合格品处理单号') a, COL_LENGTH('dbo.qc_asm_insp_head',N'不合格品处理单号') b");
  out.menu = await q("SELECT COUNT(*) n FROM yj_menu_node");
  out.asmField = await q("SELECT col_name,label,required FROM yj_field WHERE panel_code='QC_ASM_INSP' AND label=N'合格数量'");
  out.schemaLog = await q("SELECT COUNT(*) n FROM yj_schema_log");
  console.log(JSON.stringify(out, null, 1));
  await pool.close();
})().catch(e=>{console.error(e.message);process.exit(1)});

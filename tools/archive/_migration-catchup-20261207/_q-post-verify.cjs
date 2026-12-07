const mssql = require('./node_modules/mssql');
(async () => {
  for (const dbName of ['HSDZ_MES','HSDZ_MES_TEST']) {
    const pool = await mssql.connect({ server: '127.0.0.1', port: 1433, database: dbName, user: 'yinjia', password: 'Yinjia@2026', options: { encrypt: false, trustServerCertificate: true } });
    const q = async (sql) => (await pool.request().query(sql)).recordset;
    const one = async (sql) => (await q(sql))[0];
    const r = {};
    r.views = await q("SELECT name FROM sys.objects WHERE name IN ('v_qc_proc_insp_detail','v_qc_asm_insp_detail')");
    r.lineId = await q("SELECT COL_LENGTH('dbo.v_qc_proc_insp_detail',N'工单行id') a, COL_LENGTH('dbo.v_qc_asm_insp_detail',N'工单行id') b");
    r.panels = await q("SELECT panel_code,mode,page_size FROM yj_panel WHERE panel_code IN ('QC_PROC_INSP_DETAIL','QC_ASM_INSP_DETAIL')");
    r.fields = await q("SELECT panel_code,COUNT(*) n FROM yj_field WHERE panel_code IN ('QC_PROC_INSP_DETAIL','QC_ASM_INSP_DETAIL') GROUP BY panel_code");
    r.hidden = await one("SELECT COUNT(*) n FROM yj_field WHERE col_name=N'工单行id' AND visible=0 AND hidden=1 AND panel_code IN ('QC_PROC_INSP_DETAIL','QC_ASM_INSP_DETAIL')");
    r.roles = await q("SELECT panel_code,COUNT(*) n FROM yj_role_panel WHERE panel_code IN ('QC_PROC_INSP_DETAIL','QC_ASM_INSP_DETAIL') GROUP BY panel_code");
    r.panelTr = await one("SELECT COUNT(*) n FROM yj_translation WHERE scope='panel' AND ref_key IN (N'出货检验（功能）明细表',N'出货检验（表观）明细表') AND locale='en'");
    r.lineTr = await one("SELECT COUNT(*) n FROM yj_translation WHERE scope='field' AND ref_key=N'工单行id'");
    r.asmQualified = await one("SELECT COUNT(*) n FROM yj_field WHERE panel_code='QC_ASM_INSP' AND (label=N'合格数量' OR col_name=N'合格数量')");
    r.asmRequiredQty = await one("SELECT COUNT(*) n FROM yj_field WHERE panel_code='QC_ASM_INSP' AND required=1 AND label LIKE N'%数量%'");
    r.sample = await q("SELECT label,data_type,width FROM yj_field WHERE panel_code='SAMPLE_REG' AND place LIKE '%detail%' AND label IN (N'测试周期',N'检测标准备注')");
    r.ngCols = await q("SELECT COL_LENGTH('dbo.qc_proc_insp_head',N'不合格品处理单号') a, COL_LENGTH('dbo.qc_asm_insp_head',N'不合格品处理单号') b");
    r.signCols = await q("SELECT COL_LENGTH('dbo.qc_bhz',N'问题描述责任人') a, COL_LENGTH('dbo.qc_scp',N'编制人') b");
    console.log(dbName, JSON.stringify(r));
    await pool.close();
  }
})().catch(e=>{console.error(e.message);process.exit(1)});

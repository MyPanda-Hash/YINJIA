const mssql = require('./node_modules/mssql');
(async () => {
  const pool = await mssql.connect({ server: '127.0.0.1', port: 1433, database: 'HSDZ_MES_TEST', user: 'yinjia', password: 'Yinjia@2026', options: { encrypt: false, trustServerCertificate: true } });
  const q = async (sql) => (await pool.request().query(sql)).recordset;
  console.log('detail.内部批次', (await q("SELECT COUNT(*) n FROM sys.columns WHERE object_id=OBJECT_ID('dbo.qc_proc_insp_detail') AND name=N'内部批次'"))[0].n);
  console.log('head.内部批次清单', (await q("SELECT COUNT(*) n FROM sys.columns WHERE object_id=OBJECT_ID('dbo.qc_proc_insp_head') AND name=N'内部批次清单'"))[0].n);
  console.log('head.表单审核人', (await q("SELECT COUNT(*) n FROM sys.columns WHERE object_id=OBJECT_ID('dbo.qc_proc_insp_head') AND name=N'表单审核人'"))[0].n);
  console.log('fields', JSON.stringify(await q("SELECT col_name,place FROM yj_field WHERE panel_code='QC_PROC_INSP' AND col_name IN (N'内部批次',N'内部批次清单',N'表单审核人')")));
  console.log('panel name', JSON.stringify(await q("SELECT panel_name FROM yj_panel WHERE panel_code='QC_ASM_INSP'")));
  console.log('translations en', (await q("SELECT COUNT(*) n FROM yj_translation WHERE ref_key=N'出货检验表观' AND locale='en'"))[0].n);
  console.log('总结论 dict', JSON.stringify(await q("SELECT data_type,dict_sql FROM yj_field WHERE panel_code='QC_PROC_INSP' AND label=N'总结论'")));
  await pool.close();
})().catch(e=>{console.error(e.message);process.exit(1)});

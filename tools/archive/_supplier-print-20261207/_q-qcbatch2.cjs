const mssql = require('./node_modules/mssql');
const cfg = require('./config.json'); const db = cfg.database;
(async () => {
  const pool = await mssql.connect({ server: db.server, port: db.port, database: db.database, user: db.user, password: db.password, options: { encrypt: false, trustServerCertificate: true } });
  const q = async (sql) => (await pool.request().query(sql)).recordset;
  console.log('head.内部批次清单', (await q("SELECT COUNT(*) n FROM sys.columns WHERE object_id=OBJECT_ID('dbo.qc_proc_insp_head') AND name=N'内部批次清单'"))[0].n);
  console.log('field rows', JSON.stringify(await q("SELECT col_name, place FROM yj_field WHERE panel_code='QC_PROC_INSP' AND col_name IN (N'内部批次',N'内部批次清单',N'表单审核人')")));
  console.log('panel name', JSON.stringify(await q("SELECT panel_name FROM yj_panel WHERE panel_code='QC_ASM_INSP'")));
  console.log('translations', JSON.stringify(await q("SELECT ref_key, locale FROM yj_translation WHERE ref_key IN (N'出货检验表观',N'内部批次',N'内部批次清单',N'表单审核人')")));
  console.log('总结论 dict', JSON.stringify(await q("SELECT label, data_type, dict_sql FROM yj_field WHERE panel_code='QC_PROC_INSP' AND label=N'总结论'")));
  await pool.close();
})().catch(e=>{console.error(e.message);process.exit(1)});

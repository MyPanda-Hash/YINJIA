const mssql = require('./node_modules/mssql');
const cfg = require('./config.json'); const db = cfg.database;
(async () => {
  const pool = await mssql.connect({ server: db.server, port: db.port, database: db.database, user: db.user, password: db.password, options: { encrypt: false, trustServerCertificate: true } });
  const q = async (sql) => (await pool.request().query(sql)).recordset;
  console.log('内部批次 on qc_proc_insp_detail:', (await q("SELECT COUNT(*) n FROM sys.columns WHERE object_id=OBJECT_ID('dbo.qc_proc_insp_detail') AND name=N'内部批次'"))[0].n);
  console.log('表单审核人 on qc_proc_insp_head:', (await q("SELECT COUNT(*) n FROM sys.columns WHERE object_id=OBJECT_ID('dbo.qc_proc_insp_head') AND name=N'表单审核人'"))[0].n);
  console.log('detail 内部批次 field:', (await q("SELECT COUNT(*) n FROM yj_field WHERE panel_code='QC_PROC_INSP' AND col_name=N'内部批次'"))[0].n);
  await pool.close();
})().catch(e=>{console.error(e.message);process.exit(1)});

const mssql = require('./node_modules/mssql');
const cfg = require('./config.json'); const db = cfg.database;
(async () => {
  const pool = await mssql.connect({ server: db.server, port: db.port, database: db.database, user: db.user, password: db.password, options: { encrypt: false, trustServerCertificate: true } });
  const q = async (sql) => (await pool.request().query(sql)).recordset;
  console.log('qc_proc_insp_detail cols:', (await q("SELECT name FROM sys.columns WHERE object_id=OBJECT_ID('dbo.qc_proc_insp_detail') ORDER BY column_id")).map(r=>r.name).join(', '));
  console.log('qc_asm_insp_detail cols:', (await q("SELECT name FROM sys.columns WHERE object_id=OBJECT_ID('dbo.qc_asm_insp_detail') ORDER BY column_id")).map(r=>r.name).join(', '));
  console.log('qc_proc_insp_head cols:', (await q("SELECT name FROM sys.columns WHERE object_id=OBJECT_ID('dbo.qc_proc_insp_head') ORDER BY column_id")).map(r=>r.name).join(', '));
  console.log('qc_asm_insp_head cols:', (await q("SELECT name FROM sys.columns WHERE object_id=OBJECT_ID('dbo.qc_asm_insp_head') ORDER BY column_id")).map(r=>r.name).join(', '));
  const def = await q("SELECT OBJECT_DEFINITION(OBJECT_ID('dbo.v_qc_proc_insp_detail')) d");
  console.log('--- current view def ---'); console.log(def[0]?.d);
  await pool.close();
})().catch(e=>{console.error(e.message);process.exit(1)});

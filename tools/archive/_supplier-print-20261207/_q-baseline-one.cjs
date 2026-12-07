const fs = require('fs'); const crypto = require('crypto');
const mssql = require('./node_modules/mssql');
const cfg = require('./config.json');
(async () => {
  const script = 'migrate-qc-proc-insp-batch-table-20261111.sql';
  const file = '../tools/' + script;
  const hash = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  const db = cfg.database;
  const pool = await mssql.connect({ server: db.server, port: db.port, database: db.database, user: db.user, password: db.password, options: { encrypt: false, trustServerCertificate: true } });
  const exists = (await pool.request().query(`SELECT COUNT(*) n FROM yj_schema_log WHERE script_name = N'${script}'`)).recordset[0].n;
  if (exists) { console.log('already logged'); }
  else {
    await pool.request().query(`INSERT INTO yj_schema_log (script_name, content_hash) VALUES (N'${script}', '${hash}')`);
    console.log('logged', script, hash.slice(0,12));
  }
  await pool.close();
})().catch(e=>{console.error(e.message);process.exit(1)});

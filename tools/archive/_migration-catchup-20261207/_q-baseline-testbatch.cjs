const fs = require('fs'); const crypto = require('crypto'); const path = require('path');
const mssql = require('./node_modules/mssql');
(async () => {
  const s = 'migrate-qc-proc-insp-batch-table-20261111.sql';
  const f = path.join('../tools', s);
  const hash = crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
  const pool = await mssql.connect({ server: '127.0.0.1', port: 1433, database: 'HSDZ_MES_TEST', user: 'yinjia', password: 'Yinjia@2026', options: { encrypt: false, trustServerCertificate: true } });
  const exists = (await pool.request().query(`SELECT COUNT(*) n FROM yj_schema_log WHERE script_name = N'${s}'`)).recordset[0].n;
  if (!exists) { await pool.request().query(`INSERT INTO yj_schema_log (script_name, content_hash) VALUES (N'${s}', '${hash}')`); console.log('baselined on TEST', hash.slice(0,12)); } else console.log('already');
  await pool.close();
})().catch(e=>{console.error(e.message);process.exit(1)});

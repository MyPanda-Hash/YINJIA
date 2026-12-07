const fs = require('fs'); const crypto = require('crypto'); const path = require('path');
const mssql = require('./node_modules/mssql');
const cfg = require('./config.json');
const scripts = [
  'migrate-qc-asm-insp-unlink-finish-in-20261112.sql',
  'migrate-qc-insp-detail-panels-20261123.sql',
  'migrate-qc-insp-detail-doclinks-20261123.sql',
];
(async () => {
  for (const dbName of ['HSDZ_MES', 'HSDZ_MES_TEST']) {
    const pool = await mssql.connect({ server: '127.0.0.1', port: 1433, database: dbName, user: 'yinjia', password: 'Yinjia@2026', options: { encrypt: false, trustServerCertificate: true } });
    for (const s of scripts) {
      const f = path.join('../tools', s);
      const hash = crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
      const exists = (await pool.request().query(`SELECT COUNT(*) n FROM yj_schema_log WHERE script_name = N'${s}'`)).recordset[0].n;
      if (exists) { console.log(dbName, 'already', s); continue; }
      await pool.request().query(`INSERT INTO yj_schema_log (script_name, content_hash) VALUES (N'${s}', '${hash}')`);
      console.log(dbName, 'baselined', s, hash.slice(0, 12));
    }
    await pool.close();
  }
})().catch(e=>{console.error(e.message);process.exit(1)});

const fs = require('fs'); const crypto = require('crypto'); const path = require('path');
const mssql = require('./node_modules/mssql');
(async () => {
  const base = '../tools';
  const lines = fs.readFileSync(path.join(base,'db-migrations.txt'),'utf8').split(/\r?\n/).map(s=>s.trim()).filter(s=>s && !s.startsWith('#'));
  for (const dbName of ['HSDZ_MES','HSDZ_MES_TEST']) {
    const pool = await mssql.connect({ server: '127.0.0.1', port: 1433, database: dbName, user: 'yinjia', password: 'Yinjia@2026', options: { encrypt: false, trustServerCertificate: true } });
    const rows = (await pool.request().query('SELECT script_name, content_hash FROM yj_schema_log')).recordset;
    const log = new Map(rows.map(r=>[r.script_name, r.content_hash]));
    const pending = [];
    for (const s of lines) {
      const f = path.join(base, s);
      if (!fs.existsSync(f)) { pending.push('MISSING '+s); continue; }
      const h = crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
      if (!log.has(s)) pending.push('NEW '+s);
      else if (log.get(s) !== h) pending.push('CHANGED '+s);
    }
    console.log('=== '+dbName+' === manifest='+lines.length+' logged='+log.size+' pending='+pending.length);
    pending.forEach(p=>console.log('  '+p));
    await pool.close();
  }
})().catch(e=>{console.error(e.message);process.exit(1)});

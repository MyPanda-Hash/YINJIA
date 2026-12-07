const fs = require('fs'); const crypto = require('crypto'); const path = require('path');
const mssql = require('./node_modules/mssql');
const cfg = require('./config.json');
(async () => {
  const lines = fs.readFileSync('../tools/db-migrations.txt','utf8').split(/\r?\n/).map(s=>s.trim()).filter(s=>s && !s.startsWith('#'));
  const db = cfg.database;
  const pool = await mssql.connect({ server: db.server, port: db.port, database: db.database, user: db.user, password: db.password, options: { encrypt: false, trustServerCertificate: true } });
  const rows = (await pool.request().query('SELECT script_name, content_hash FROM yj_schema_log')).recordset;
  const log = new Map(rows.map(r=>[r.script_name, r.content_hash]));
  const missing = [], changed = [];
  for (const s of lines) {
    const f = path.join('../tools', s);
    if (!fs.existsSync(f)) { missing.push(s+' (file missing)'); continue; }
    const h = crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
    if (!log.has(s)) missing.push(s);
    else if (log.get(s) !== h) changed.push(s);
  }
  console.log('manifest count =', lines.length, 'logged =', log.size);
  console.log('UNLOGGED (' + missing.length + '):'); console.log(missing.join('\n'));
  console.log('CHANGED (' + changed.length + '):'); console.log(changed.join('\n'));
  await pool.close();
})().catch(e=>{console.error(e.message);process.exit(1)});

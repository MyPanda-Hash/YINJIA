const fs = require('fs'); const crypto = require('crypto'); const path = require('path');
const mssql = require('./node_modules/mssql');
const cfg = require('./config.json');
(async () => {
  const base = '../tools';
  const lines = fs.readFileSync(path.join(base,'db-migrations.txt'),'utf8').split(/\r?\n/).map(s=>s.trim()).filter(s=>s && !s.startsWith('#'));
  const db = cfg.database;
  const pool = await mssql.connect({ server: db.server, port: db.port, database: db.database, user: db.user, password: db.password, options: { encrypt: false, trustServerCertificate: true } });
  const rows = (await pool.request().query('SELECT script_name, content_hash FROM yj_schema_log')).recordset;
  const log = new Map(rows.map(r=>[r.script_name, r.content_hash]));
  const unlogged = [];
  for (const s of lines) {
    const f = path.join(base, s);
    if (!fs.existsSync(f)) { unlogged.push({ script: s, reason: 'file missing' }); continue; }
    const h = crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
    if (!log.has(s)) unlogged.push({ script: s, reason: 'unlogged' });
    else if (log.get(s) !== h) unlogged.push({ script: s, reason: 'hash changed' });
  }
  console.log('manifest =', lines.length, 'logged =', log.size, 'pending =', unlogged.length);
  for (const u of unlogged) console.log(u.reason, u.script);
  await pool.close();
})().catch(e=>{console.error(e.message);process.exit(1)});

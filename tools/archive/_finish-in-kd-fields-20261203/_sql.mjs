// 只读 SQL 执行器(SELECT only):node _sql.mjs <sql文件> [库名]
// 拒绝任何写语句(保守判定),输出 JSON。
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(new URL('../../../deploy/package.json', import.meta.url));
const sql = require('mssql');
const cfg = JSON.parse(readFileSync(new URL('../../../deploy/config.json', import.meta.url), 'utf8'));
const text = readFileSync(process.argv[2], 'utf8');
const bad = /(^|;)\s*(insert|update|delete|merge|drop|alter|create|truncate|exec|execute|grant|revoke|backup|restore)\b/i;
if (bad.test(text)) { console.error('拒绝:只允许 SELECT'); process.exit(2); }

const db = cfg.database;
const pool = await sql.connect({
  server: db.server, port: db.port, database: process.argv[3] || db.database,
  user: db.user, password: db.password, options: { encrypt: false, trustServerCertificate: true },
});
const batches = text.split(/^\s*GO\s*$/im).map((s) => s.trim()).filter(Boolean);
for (const b of batches) {
  const r = await pool.request().query(b);
  const sets = r.recordsets || [r.recordset];
  console.log(JSON.stringify(sets.length === 1 ? sets[0] : sets, null, 1));
}
await pool.close();

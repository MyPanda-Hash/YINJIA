// 只读:把 FINISH_IN 面板字段登记 + 物理列打成 markdown(控制台输出, 便于贴进报告)
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(new URL('../../../deploy/package.json', import.meta.url));
const sql = require('mssql');
const cfg = JSON.parse(readFileSync(new URL('../../../deploy/config.json', import.meta.url), 'utf8'));
const db = cfg.database;
const dbName = process.argv[2] || db.database;
const pool = await sql.connect({
  server: db.server, port: db.port, database: dbName,
  user: db.user, password: db.password, options: { encrypt: false, trustServerCertificate: true },
});
const q = async (s) => (await pool.request().query(s)).recordset;
const md = (rows, cols = Object.keys(rows[0] || {})) => {
  const out = ['| ' + cols.join(' | ') + ' |', '|' + cols.map(() => '---').join('|') + '|'];
  for (const r of rows) out.push('| ' + cols.map((c) => String(r[c] ?? '').replace(/\|/g, '/')).join(' | ') + ' |');
  return out.join('\n');
};

const f = await q(`SELECT place, seq, label, col_name, data_type, visible, hidden, editable, required
 FROM yj_field WHERE panel_code='FINISH_IN' ORDER BY place, seq, id`);
console.log('## yj_field 登记(' + f.length + ' 行)');
console.log(md(f));

for (const t of ['bd_finish_in', 'bl_finish_in']) {
  const c = await q(`SELECT c.name AS 列名, ty.name AS 类型, c.max_length AS 长度
   FROM sys.columns c JOIN sys.types ty ON ty.user_type_id=c.user_type_id
   WHERE c.object_id=OBJECT_ID('dbo.${t}') ORDER BY c.column_id`);
  console.log(`\n## ${t} 物理列(${c.length})`);
  console.log(c.map((x) => x.列名).join(', '));
}
await pool.close();

// 备份 + 生成回滚:把 bs_dept 里「非金蝶同步」的遗留部门行整行导出为 JSON
// 用法: node _backup-legacy-depts.mjs <host> <database> [user] [pass]
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
// mssql 装在 deploy/node_modules(定时同步用),按仓库相对位置解析,不依赖 cwd
const sql = createRequire(new URL('../../../deploy/package.json', import.meta.url))('mssql');

const [host = '127.0.0.1', db = 'HSDZ_MES', user = 'yinjia', pass = 'Yinjia@2026'] = process.argv.slice(2);
const pool = await sql.connect({ server: host, port: 1433, database: db, user, password: pass,
  options: { encrypt: false, trustServerCertificate: true } });

const meta = await pool.request().query(`
  SELECT c.name, ty.name AS type
    FROM sys.columns c JOIN sys.types ty ON ty.user_type_id = c.user_type_id
   WHERE c.object_id = OBJECT_ID('dbo.bs_dept') ORDER BY c.column_id`);
const cols = meta.recordset.map((r) => r.name);
const rows = (await pool.request().query(
  `SELECT * FROM dbo.bs_dept WHERE 外部数据ID IS NULL ORDER BY 部门编码, 部门名称`)).recordset;

const out = { database: db, host, capturedAt: new Date().toISOString(), table: 'bs_dept',
  columns: meta.recordset, rows };
const name = `legacy-depts-${host}-${db}.json`.replace(/[:]/g, '_');
writeFileSync(new URL('./' + name, import.meta.url), JSON.stringify(out, null, 2), 'utf8');
console.log(`${host}/${db}: 遗留部门 ${rows.length} 行 -> ${name}`);
for (const r of rows) console.log(`  id=${r.id} ${r.部门编码} ${r.部门名称}`);
await pool.close();

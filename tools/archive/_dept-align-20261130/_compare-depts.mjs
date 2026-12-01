// 比对:MES bs_dept(服务器/本机任意库) vs 金蝶真实账套部门 JSON
// 用法: node _compare-depts.mjs <host> <database>
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const sql = createRequire(new URL('../../../deploy/package.json', import.meta.url))('mssql');

const [host = '36.140.66.163', db = 'HSDZ_MES'] = process.argv.slice(2);
const kd = JSON.parse(readFileSync(new URL('./kingdee-depts.json', import.meta.url), 'utf8'));
const pool = await sql.connect({ server: host, port: 1433, database: db, user: 'yinjia', password: 'Yinjia@2026',
  options: { encrypt: false, trustServerCertificate: true } });
const mes = (await pool.request().query(
  `SELECT 部门编码 AS code, 部门名称 AS name, ISNULL(外部数据ID,'') AS ext FROM dbo.bs_dept`)).recordset;
await pool.close();

const kdMap = new Map(kd.map((r) => [r.number, r]));
const mesMap = new Map(mes.map((r) => [r.code, r]));
const missing = [...kdMap.keys()].filter((c) => !mesMap.has(c));
const extra = [...mesMap.keys()].filter((c) => !kdMap.has(c));
const renamed = [...kdMap.keys()].filter((c) => mesMap.has(c) && mesMap.get(c).name.trim() !== kdMap.get(c).name.trim());

console.log(`${host}/${db}: 金蝶 ${kdMap.size} 个 / MES ${mesMap.size} 个`);
console.log(`  缺(MES无)  : ${missing.length ? missing.join(',') : '无'}`);
console.log(`  多(MES独有): ${extra.length ? extra.map((c) => `${c}=${mesMap.get(c).name}`).join(',') : '无'}`);
console.log(`  名称不一致  : ${renamed.length ? renamed.map((c) => `${c}: MES「${mesMap.get(c).name}」/ 金蝶「${kdMap.get(c).name}」`).join('; ') : '无'}`);
const extNull = mes.filter((r) => !r.ext).length;
console.log(`  外部数据ID为空的行: ${extNull}`);
const ok = !missing.length && !extra.length && !renamed.length;
console.log(ok ? '[PASS] 部门档案与金蝶真实账套一致' : '[FAIL] 仍有差异');
process.exit(ok ? 0 : 1);

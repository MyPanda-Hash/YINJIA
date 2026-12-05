import mssql from 'mssql';
import { readFileSync } from 'node:fs';
const d = JSON.parse(readFileSync('./config.json', 'utf8')).database;
const S = 'migrate-erp-purchase-return-20261208.sql';
for (const db of [d.database, d.db_test || 'HSDZ_MES_TEST']) {
  const p = await mssql.connect({ server: d.server, port: d.port, database: db, user: d.user, password: d.password, options: { encrypt: false, trustServerCertificate: true } });
  const r = (await p.request().query(`SELECT COUNT(*) n, MAX(applied_at) t FROM yj_schema_log WHERE script_name=N'${S}'`)).recordset[0];
  const tot = (await p.request().query('SELECT COUNT(*) n FROM yj_schema_log')).recordset[0].n;
  console.log(`${db}: 本脚本登记 ${r.n} 行, applied_at=${r.t ? new Date(r.t).toISOString() : '-'} | yj_schema_log 总行数 ${tot}`);
  await p.close();
}


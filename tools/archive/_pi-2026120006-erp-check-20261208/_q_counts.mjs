import mssql from "mssql";
import { readFileSync } from "node:fs";
const cfg = JSON.parse(readFileSync("./config.json", "utf8"));
const d = cfg.database;
const pool = await mssql.connect({ server: d.server, port: d.port, database: d.database,
  user: d.user, password: d.password, options: { encrypt: false, trustServerCertificate: true } });
const q = async (sql) => (await pool.request().query(sql)).recordset[0];
console.log("SCHEMALOG=" + (await q("SELECT COUNT(*) n FROM yj_schema_log")).n);
console.log("PURRET=" + (await q("SELECT COUNT(*) n FROM erp_pur_ret_line")).n);
console.log("PURRET_RESOLVED=" + (await q("SELECT COUNT(*) n FROM erp_pur_ret_line WHERE 采购订单号 IS NOT NULL")).n);
console.log("PURRET_QTY=" + (await q("SELECT ISNULL(SUM(退货数量),0) n FROM erp_pur_ret_line WHERE 采购订单号 IS NOT NULL")).n);
await pool.close();

/**
 * 只读:核对「已退回」两个数据源在生产上的实际覆盖情况。
 *  A. MES 暂收退回单(QC_RETURN):总数 / 已审核 / 行上有采购订单行号的比例
 *  B. 金蝶采购退货单(erp_pur_ret_line):总数 / 已解析 / 挂不上订单的
 *  C. 两边会不会重复计(金蝶退货单号 = qc_return.ERP单号 的去重命中)
 * 用法(服务器): node _q_returned_sources.mjs
 */
import mssql from 'mssql';
import { readFileSync } from 'node:fs';

const d = JSON.parse(readFileSync('./config.json', 'utf8')).database;
const pool = await mssql.connect({
  server: d.server, port: d.port, database: d.database,
  user: d.user, password: d.password,
  options: { encrypt: false, trustServerCertificate: true },
});
const q = async (s) => (await pool.request().query(s)).recordset;
const one = async (s) => (await q(s))[0];

console.log('库 =', d.database);

console.log('\n===== A. MES 暂收退回单(QC_RETURN) =====');
const a = await one(`
  SELECT
    (SELECT COUNT(*) FROM qc_return WHERE ISNULL(asp_cancel,'N')<>'Y') AS 退回单总数,
    (SELECT COUNT(*) FROM qc_return r
       WHERE ISNULL(r.asp_cancel,'N')<>'Y'
         AND EXISTS (SELECT 1 FROM yj_doc_status s WHERE s.panel_code='QC_RETURN'
                     AND s.doc_no=r.单据编号 AND s.shr IS NOT NULL AND ISNULL(s.canceled,'N')<>'Y')) AS 已审核,
    (SELECT COUNT(*) FROM qc_return_detail x
       WHERE ISNULL(x.asp_cancel,'N')<>'Y' AND ISNULL(x.采购订单行号,'')<>'' AND ISNULL(x.采购单号,'')<>'') AS 行有订单号且有序号,
    (SELECT COUNT(*) FROM qc_return_detail x
       WHERE ISNULL(x.asp_cancel,'N')<>'Y' AND ISNULL(x.采购订单行号,'')='' ) AS 行缺订单行号`);
console.log('  退回单总数        :', a.退回单总数);
console.log('  其中已审核(可计入):', a.已审核);
console.log('  明细行 有序号+订单号:', a.行有订单号且有序号);
console.log('  明细行 缺「采购订单行号」(不计入):', a.行缺订单行号);

console.log('\n===== B. 金蝶采购退货单(erp_pur_ret_line) =====');
for (const r of await q(`
  SELECT 解析状态, COUNT(*) AS 行数, SUM(退货数量) AS 退货量
  FROM erp_pur_ret_line GROUP BY 解析状态 ORDER BY 行数 DESC`)) {
  console.log(`  ${String(r.解析状态).padEnd(6)} 行数=${String(r.行数).padStart(4)}  退货量=${r.退货量}`);
}
console.log('  (只有「已解析」才进「已退回」)');

console.log('\n===== C. 去重:MES 已推金蝶的退回单是否会被金蝶侧重复计 =====');
const c = await one(`
  SELECT
    (SELECT COUNT(*) FROM qc_return WHERE ISNULL(ERP单号,'')<>'') AS MES退回单带ERP单号,
    (SELECT COUNT(*) FROM erp_pur_ret_line e
       WHERE EXISTS (SELECT 1 FROM qc_return q WHERE LTRIM(RTRIM(ISNULL(q.ERP单号,''))) = LTRIM(RTRIM(e.退货单号)))) AS 金蝶侧被去重行数`);
console.log('  MES 退回单里带 ERP单号(即已推金蝶)的:', c.MES退回单带ERP单号);
console.log('  金蝶镜像中被去重(不计)的行数      :', c.金蝶侧被去重行数);

console.log('\n===== D. 实际能影响「已退回」的采购订单行(前 10)=====');
for (const r of await q(`
  SELECT TOP 10 采购订单号, 采购订单行号, 退货单号, 退货数量, 解析状态
  FROM erp_pur_ret_line WHERE 采购订单号 IS NOT NULL
  ORDER BY 退货数量 DESC`)) {
  console.log(`  ${r.采购订单号} 行${r.采购订单行号}  ←  ${r.退货单号}  ${r.退货数量}`);
}

await pool.close();

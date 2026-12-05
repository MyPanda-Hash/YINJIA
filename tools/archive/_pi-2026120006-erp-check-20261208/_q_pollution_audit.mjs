/**
 * 审计:本次会话(约 6 小时内)有没有在生产库产生/改动 MES 业务数据。
 * 只读。重点看:单据头表有没有新单、占用表有没有新行、库存/批次有没有被写。
 * 用法(服务器): node _q_pollution_audit.mjs
 */
import mssql from 'mssql';
import { readFileSync } from 'node:fs';

const d = JSON.parse(readFileSync('./config.json', 'utf8')).database;
const pool = await mssql.connect({
  server: d.server, port: d.port, database: d.database,
  user: d.user, password: d.password,
  options: { encrypt: false, trustServerCertificate: true },
});
const q = async (sql) => (await pool.request().query(sql)).recordset;

const SINCE = "DATEADD(hour, -6, GETDATE())";

console.log('=== 当前服务器时间 ===');
console.log((await q('SELECT GETDATE() AS now'))[0].now.toISOString());

console.log('\n=== 观察窗口:最近 6 小时创建的 MES 单据(应为 0)===');
const heads = [
  ['bd_pu_order', '采购订单', '创建时间'],
  ['bd_purchase_in', '采购入库单', '创建时间'],
  ['bd_sl_recv', '送料暂收单', '创建时间'],
  ['bd_material_out', '生产领料单', '创建时间'],
  ['bd_sale_out', '销售出库单', '创建时间'],
  ['qc_return', '暂收退回单', '创建时间'],
  ['qc_insp', '来料检验单', '创建时间'],
];
for (const [t, label, col] of heads) {
  try {
    const has = (await q(`SELECT COL_LENGTH(N'dbo.${t}', N'${col}') AS a`))[0].a;
    if (has === null) { console.log(`  ${label}(${t}): 无「${col}」列,跳过`); continue; }
    const r = (await q(`SELECT COUNT(*) n FROM dbo.${t} WHERE ${col} >= ${SINCE} AND ISNULL(asp_cancel,'N')<>'Y'`))[0].n;
    console.log(`  ${label}(${t}) 最近6小时新建: ${r} ${r === 0 ? '✅' : '⚠'}`);
  } catch (e) { console.log(`  ${label}(${t}): 查询失败 ${e.message.slice(0, 60)}`); }
}

console.log('\n=== 占用链路 form_flow_link(给这张单生单才会加行)===');
const linkTotal = (await q(`SELECT COUNT(*) n FROM form_flow_link`))[0].n;
const linkNew = (await q(`SELECT COUNT(*) n FROM form_flow_link WHERE create_time >= ${SINCE}`))[0].n;
const linkActive = (await q(`SELECT COUNT(*) n FROM form_flow_link
  WHERE source_form_no = N'YJ-20261123-05' AND link_status = 'ACTIVE'`))[0].n;
console.log(`  form_flow_link 总行数 ${linkTotal},最近6小时新增 ${linkNew} ${linkNew === 0 ? '✅' : '⚠'}`);
console.log(`  YJ-20261123-05 的 ACTIVE 占用行 ${linkActive}(应为 3,即原 3 行明细)`);

console.log('\n=== 目标订单行的占用/执行量(应与部署前一致)===');
for (const r of await q(`SELECT 行号, 存货编码, 数量, 行已执行数量, 行未执行数量, 行关闭状态
  FROM bl_pu_order WHERE 单据编号 = N'YJ-20261123-05' ORDER BY 行号`)) {
  console.log(`  行${r.行号} ${r.存货编码} 数量=${r['数量']} 行已执行=${r['行已执行数量']} 行未执行=${r['行未执行数量']} 关闭=${r['行关闭状态']}`);
}

console.log('\n=== 批次台账 / 库存(本次不应有任何写入)===');
try {
  const b = (await q(`SELECT COUNT(*) n FROM yj_doc_batch WHERE asp_time1 >= ${SINCE}`))[0].n;
  console.log(`  yj_doc_batch 最近6小时新增: ${b} ${b === 0 ? '✅' : '⚠'}`);
} catch (e) { console.log('  yj_doc_batch: ' + e.message.slice(0, 60)); }
try {
  const k = (await q(`SELECT COUNT(*) n FROM kucun WHERE 金蝶同步时间 >= ${SINCE}`))[0].n;
  console.log(`  kucun 最近6小时被同步覆盖行数: ${k}(>0 属正常:计划任务每5分钟以金蝶为准覆盖)`);
} catch (e) { console.log('  kucun: ' + e.message.slice(0, 60)); }

console.log('\n=== 我这轮唯一会写库的对象:erp_pur_ret_line(镜像表,非业务单据)===');
const m = (await q(`SELECT COUNT(*) n, MIN(同步时间) a, MAX(同步时间) b,
    SUM(CASE WHEN asp_user1 = N'jdy-sync' THEN 1 ELSE 0 END) by_sync FROM erp_pur_ret_line`))[0];
console.log(`  行数 ${m.n},写入者= jdy-sync 的 ${m.by_sync} 行,同步时间 ${m.a?.toISOString?.()} ~ ${m.b?.toISOString?.()}`);

await pool.close();

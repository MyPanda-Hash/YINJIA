/**
 * 审计 v2:确认最近 6 小时的写入是**真实业务**还是我这些操作造成的。
 * 只读。看每条新行的"谁建的",以及目标订单行占用是否与部署前一致。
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
const tryQ = async (sql) => { try { return await q(sql); } catch (e) { return [{ ERR: e.message.slice(0, 80) }]; } };

console.log('库 =', d.database, '| 服务器时间 =', (await q('SELECT GETDATE() AS n'))[0].n.toISOString());
const SINCE = "DATEADD(hour, -6, GETDATE())";

console.log('\n=== 最近 6 小时新增的占用行 form_flow_link:谁建的 ===');
for (const r of await tryQ(`SELECT TOP 10 ISNULL(create_by,N'(空)') AS 谁, source_panel_code AS 来源面板,
    COUNT(*) AS 行数 FROM form_flow_link WHERE create_time >= ${SINCE}
    GROUP BY create_by, source_panel_code ORDER BY COUNT(*) DESC`)) {
  console.log('  ', JSON.stringify(r));
}

console.log('\n=== 最近 6 小时的 form_flow_link 明细(前 5 条)===');
for (const r of await tryQ(`SELECT TOP 5 create_time, create_by, source_panel_code, source_form_no,
    target_panel_code, target_form_no, linked_quantity, batch_no
  FROM form_flow_link WHERE create_time >= ${SINCE} ORDER BY create_time DESC`)) {
  console.log('  ', JSON.stringify(r));
}

console.log('\n=== 最近 6 小时新建的销售出库单(是否 admin / 是否我造成)===');
for (const r of await tryQ(`SELECT 单据编号, 创建时间, asp_user1, 单据状态
  FROM bd_sale_out WHERE 创建时间 >= ${SINCE} ORDER BY 创建时间 DESC`)) {
  console.log('  ', JSON.stringify(r));
}

console.log('\n=== 目标订单 YJ-20261123-05:明细占用 + 执行量 ===');
const cols = (await q(`SELECT name FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.bl_pu_order')
  AND (name LIKE N'%执行%' OR name LIKE N'%数量%' OR name = N'行号') ORDER BY column_id`)).map((x) => x.name);
console.log('  可用列:', cols.join(', '));
const execCol = cols.find((c) => c.includes('已执行')) || cols.find((c) => c.includes('执行'));
for (const r of await tryQ(`SELECT 行号, ${cols.includes('存货编码') ? '存货编码' : '*'}, 数量${execCol ? ', ' + execCol + ' AS 已执行' : ''}
  FROM bl_pu_order WHERE 单据编号 = N'YJ-20261123-05' ORDER BY 行号`)) {
  console.log('  行', JSON.stringify(r));
}

console.log('\n=== 目标订单的 ACTIVE 占用(逐行)===');
for (const r of await tryQ(`SELECT source_line_key, target_form_no, linked_quantity, batch_no, link_status
  FROM form_flow_link WHERE source_form_no = N'YJ-20261123-05' AND link_status = 'ACTIVE'`)) {
  console.log('  ', JSON.stringify(r));
}

console.log('\n=== 镜像表写入者核对(应只有 jdy-sync)===');
for (const r of await tryQ(`SELECT ISNULL(asp_user1,N'(空)') AS 谁, COUNT(*) AS 行数
  FROM erp_pur_ret_line GROUP BY asp_user1`)) console.log('  ', JSON.stringify(r));

await pool.close();

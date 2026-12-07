/**
 * 只读:这批送料暂收单(sl_recv)的状态 —— 走到哪一步了。
 * 用法(服务器): node _q_slrecv_status2.mjs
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

const NOS = ['SL-2026-11-0003', 'SL-2026-11-0005', 'SL-2026-11-0022', 'SL-2026-11-0036',
  'SL-2026-12-0006', 'SL-2026-12-0039', 'SL-2026-12-0061', 'SL-2026-12-0069'];
const list = NOS.map((x) => `N'${x}'`).join(',');

try {
  console.log('=== sl_recv 可用列(前 25)===');
  const cols = (await q(`SELECT name FROM sys.columns WHERE object_id=OBJECT_ID(N'dbo.sl_recv') ORDER BY column_id`)).map((r) => r.name);
  console.log('  ' + cols.slice(0, 25).join(', '));

  const has = (c) => cols.includes(c);
  console.log('\n=== 这批暂收单状态 ===');
  const sel = [
    'h.单据编号',
    has('单据状态') ? 'h.单据状态' : `N'(无状态列)' AS 单据状态`,
    has('是否已转ERP') ? `ISNULL(h.是否已转ERP,'(空)') AS 已转ERP` : `N'(无列)' AS 已转ERP`,
    has('批次号') ? 'h.批次号' : `N'-' AS 批次号`,
    has('采购订单号') ? 'h.采购订单号' : `N'-' AS 采购订单号`,
  ].join(', ');
  for (const r of await q(`SELECT ${sel} FROM sl_recv h WHERE h.单据编号 IN (${list}) ORDER BY h.单据编号`)) {
    console.log(`  ${r.单据编号} 状态=${r.单据状态} 已转ERP=${r.已转ERP} 批次=${r.批次号} 订单=${r.采购订单号}`);
  }

  console.log('\n=== 这些暂收单有没有下游(检验/入库)占用的痕迹 ===');
  for (const r of await q(`
    SELECT source_form_no AS 暂收单, target_panel_code AS 下游面板, COUNT(*) AS 行数,
           SUM(COALESCE(TRY_CAST(linked_quantity AS decimal(18,4)),0)) AS 量
    FROM form_flow_link
    WHERE source_panel_code='QC_RECV' AND link_status='ACTIVE' AND source_form_no IN (${list})
    GROUP BY source_form_no, target_panel_code ORDER BY source_form_no`)) {
    console.log(`  ${r.暂收单} -> ${r.下游面板}  ${r.行数} 行 / 量 ${r.量}`);
  }
} catch (e) {
  console.log('ERR >>>', e.message);
} finally {
  await pool.close();
}

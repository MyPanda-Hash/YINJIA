/**
 * 只读:对「MES 已送满但金蝶未收到」的订单行,查 MES 侧对应的采购入库单是否已转ERP。
 * 用法(服务器): node _q_brow_inbounds.mjs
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

const POS = ['YJ-20261105-06', 'YJ-20261105-05', 'YJ-20261126-02', 'YJ-20261123-04', 'YJ-20261201-03', 'YJ-20261203-05'];
const list = POS.map((p) => `N'${p}'`).join(',');

try {
  console.log('=== 这些采购订单在 MES 的采购入库单(是否已转ERP)===');
  const rows = await q(`
    SELECT d.单据编号, d.源单编号, d.行号, d.存货编码, d.实收数量,
           ISNULL(h.是否已转ERP,'(空)') AS 已转ERP, ISNULL(h.ERP单号,'') AS ERP单号,
           h.单据状态, ISNULL(h.asp_cancel,'N') AS cancel
    FROM bl_purchase_in d
    JOIN bd_purchase_in h ON h.单据编号 = d.单据编号
    WHERE d.源单编号 IN (${list})
    ORDER BY d.源单编号, d.行号`);
  if (!rows.length) console.log('  (没有入库单引用这些订单)');
  for (const r of rows) {
    console.log(`  ${r.源单编号} 明细行${r.行号} ${r.存货编码} 实收=${r.实收数量} | 入库单 ${r.单据编号} 状态=${r.单据状态} 已转ERP=${r.已转ERP} ERP单号=${r.ERP单号 || '-'} 作废=${r.cancel}`);
  }

  console.log('\n=== 这些订单的占用明细(form_flow_link ACTIVE)===');
  for (const r of await q(`
    SELECT source_form_no, source_line_key, target_panel_code, target_form_no, linked_quantity, batch_no
    FROM form_flow_link
    WHERE source_panel_code='PU_ORDER' AND link_status='ACTIVE' AND source_form_no IN (${list})
    ORDER BY source_form_no, source_line_key`)) {
    console.log(`  ${r.source_form_no} ${r.source_line_key} -> ${r.target_panel_code}:${r.target_form_no} 量=${r.linked_quantity} 批次=${r.batch_no || '-'}`);
  }

  console.log('\n=== 送料暂收单的状态 ===');
  for (const r of await q(`
    SELECT 单据编号, ISNULL(是否已转ERP,'(空)') AS 已转ERP, 单据状态, 创建时间
    FROM bd_sl_recv WHERE 采购订单号 IN (${list}) ORDER BY 单据编号`)) {
    console.log(`  ${r.单据编号} 状态=${r.单据状态} 已转ERP=${r.已转ERP} 创建=${r.创建时间}`);
  }
} catch (e) {
  console.log('ERR >>>', e.message);
} finally {
  await pool.close();
}

/**
 * 只读:找「送料暂收单」的表名,并看上面那批暂收单的状态(是否已入库/转ERP)。
 * 用法(服务器): node _q_slrecv_status.mjs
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

try {
  console.log('=== 候选表名(含 recv / 暂收)===');
  for (const r of await q(`
    SELECT t.name, (SELECT COUNT(*) FROM sys.columns c WHERE c.object_id=t.object_id) AS 列数
    FROM sys.tables t
    WHERE t.name LIKE '%recv%' OR t.name LIKE '%sl%'
    ORDER BY t.name`)) {
    console.log(`  ${r.name}  ${r.列数} 列`);
  }

  console.log('\n=== 这批暂收单(SL-2026-11-0003 等)的状态 ===');
  const NOS = ['SL-2026-11-0003', 'SL-2026-11-0005', 'SL-2026-11-0022', 'SL-2026-11-0036',
    'SL-2026-12-0006', 'SL-2026-12-0039', 'SL-2026-12-0061', 'SL-2026-12-0069'];
  const list = NOS.map((x) => `N'${x}'`).join(',');

  // 先找哪张表有「单据编号」
  for (const t of await q(`
    SELECT t.name FROM sys.tables t
    JOIN sys.columns c ON c.object_id=t.object_id AND c.name=N'单据编号'
    WHERE t.name IN (N'bd_sl_recv',N'bd_qc_recv',N'bd_receive',N'sl_recv',N'bd_sl_rcv',N'bd_shou_recv')`)) {
    console.log('  表:', t.name);
    for (const r of await q(`
      SELECT h.单据编号, h.单据状态, ISNULL(h.是否已转ERP,'(空)') AS 已转ERP, h.创建时间
      FROM ${t.name} h WHERE h.单据编号 IN (${list}) ORDER BY h.单据编号`)) {
      console.log(`    ${r.单据编号} 状态=${r.单据状态} 已转ERP=${r.已转ERP} 创建=${r.创建时间}`);
    }
  }
} catch (e) {
  console.log('ERR >>>', e.message);
} finally {
  await pool.close();
}

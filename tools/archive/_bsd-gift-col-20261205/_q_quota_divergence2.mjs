/**
 * 只读:量化「金蝶能不能收」vs「MES 能不能生单」的不一致(buckets)。
 * 用法(服务器): node _q_quota_divergence2.mjs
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
const step = (m) => console.log('\n=== ' + m + ' ===');

try {
  console.log('库 =', d.database, '| 时间 =', (await one('SELECT GETDATE() n')).n.toISOString());

  step('0. 先确认要用的列都在');
  for (const [tbl, col] of [
    ['form_flow_link', 'linked_quantity'], ['form_flow_link', 'source_line_key'],
    ['bl_pu_order', '行未执行数量'], ['bl_pu_order', '行已执行数量'],
    ['bl_pu_order', 'asp_cancel'], ['bd_pu_order', 'asp_cancel'], ['bl_pu_order', 'id'],
  ]) {
    const r = await one(`SELECT COL_LENGTH(N'dbo.${tbl}', N'${col}') AS a`);
    console.log(`  ${tbl}.${col} = ${r.a === null ? '❌ 不存在' : '✅'}`);
  }

  const CTE = `WITH sent AS (
      SELECT source_form_no AS po, source_line_key AS lk,
             SUM(COALESCE(TRY_CAST(linked_quantity AS decimal(18,4)),0)) AS used
      FROM form_flow_link
      WHERE source_panel_code = N'PU_ORDER' AND link_status = 'ACTIVE'
      GROUP BY source_form_no, source_line_key
    ),
    lines AS (
      SELECT h.单据编号 AS po, l.id AS lineId, l.行号 AS seq,
             TRY_CAST(l.数量 AS decimal(18,4)) AS qty,
             TRY_CAST(l.行未执行数量 AS decimal(18,4)) AS kdLeft,
             COALESCE(s.used, 0) AS used
      FROM bl_pu_order l
      JOIN bd_pu_order h ON h.单据编号 = l.单据编号
      LEFT JOIN sent s ON s.po = l.单据编号
           AND s.lk = l.单据编号 + N'#' + CAST(l.id AS nvarchar(50))
      WHERE ISNULL(h.asp_cancel,'N') <> 'Y' AND ISNULL(l.asp_cancel,'N') <> 'Y'
    ) `;

  step('1. 总览');
  const t = await one(`${CTE}
    SELECT COUNT(*) AS 行数,
           SUM(CASE WHEN kdLeft IS NULL THEN 1 ELSE 0 END) AS kdNull,
           SUM(CASE WHEN kdLeft <= 0 THEN 1 ELSE 0 END) AS kdFull,
           SUM(CASE WHEN kdLeft > 0 THEN 1 ELSE 0 END) AS kdLeftPos
    FROM lines`);
  console.log(`  活跃订单行 ${t.行数} 条 | 金蝶已收满 ${t.kdFull} | 金蝶还有量 ${t.kdLeftPos} | 金蝶未执行为空 ${t.kdNull}`);

  step('2. 【A】金蝶已收满 但 MES 还有未送量(会被 kdDone 归 0,不会误送)');
  const A = await one(`${CTE} SELECT COUNT(*) n FROM lines WHERE kdLeft <= 0 AND qty > used`);
  console.log(`  ${A.n} 行`);

  step('3. 【A′】金蝶未执行量为 NULL + MES 还有未送量 ⇒ 永远判不出已完成(会被金蝶拒)');
  const A2 = await one(`${CTE} SELECT COUNT(*) n, SUM(qty-used) amt FROM lines WHERE kdLeft IS NULL AND qty > used`);
  console.log(`  ${A2.n} 行,未送量合计 ${A2.amt}`);
  for (const r of await q(`${CTE} SELECT TOP 8 po, seq, qty, used FROM lines
      WHERE kdLeft IS NULL AND qty > used ORDER BY (qty-used) DESC`)) {
    console.log(`    ${r.po} 行${r.seq} 数量=${r.qty} 已生单=${r.used} 未送=${Number(r.qty)-Number(r.used)}`);
  }

  step('4. 【B】MES 已送满 但金蝶还有量(现场以为不能送,其实金蝶还能收)');
  const B = await one(`${CTE} SELECT COUNT(*) n, SUM(kdLeft) amt FROM lines WHERE qty <= used AND kdLeft > 0`);
  console.log(`  ${B.n} 行,金蝶未执行合计 ${B.amt}`);
  for (const r of await q(`${CTE} SELECT TOP 10 po, seq, qty, used, kdLeft FROM lines
      WHERE qty <= used AND kdLeft > 0 ORDER BY kdLeft DESC`)) {
    console.log(`    ${r.po} 行${r.seq} 数量=${r.qty} 已生单=${r.used} 金蝶未执行=${r.kdLeft}`);
  }
} catch (e) {
  console.log('ERR >>>', e.message);
} finally {
  await pool.close();
}

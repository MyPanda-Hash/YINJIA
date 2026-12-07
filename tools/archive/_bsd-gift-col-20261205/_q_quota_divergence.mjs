/**
 * 只读:量化「金蝶能不能收」与「MES 能不能生单」不一致的行。
 *
 * 口径:
 *   已生单占用 used   = form_flow_link ACTIVE 的 linked_quantity 合计(source_panel='PU_ORDER')
 *   MES 侧剩余        = 数量 − used (+ 已退回,这里先不加,用于看"纯占用"矛盾)
 *   金蝶侧未执行      = bl_pu_order.行未执行数量(金蝶 un_out_qty 的回填)
 *
 * 重点看两类矛盾:
 *   【A】金蝶满了、MES 还能送  → 送到金蝶会被拒(kdDone 能盖住"未执行<=0",但 NULL 盖不住)
 *   【B】MES 送满了、金蝶还有量 → 现场以为不能送,实际金蝶还能收(退货后典型)
 * 用法(服务器): node _q_quota_divergence.mjs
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

console.log('库 =', d.database, '| 时间 =', (await one('SELECT GETDATE() n')).n.toISOString());

// 建立 lineKey → 占用 的聚合
const CTE = `
WITH sent AS (
  SELECT source_form_no AS po, source_line_key AS lk,
         SUM(COALESCE(TRY_CAST(linked_quantity AS decimal(18,4)),0)) AS used
  FROM form_flow_link
  WHERE source_panel_code = N'PU_ORDER' AND link_status = 'ACTIVE'
  GROUP BY source_form_no, source_line_key
),
lines AS (
  SELECT h.单据编号 AS po, l.id AS lineId, l.行号 AS seq, l.数量 AS qty,
         l.行未执行数量 AS kdLeft,
         COALESCE(s.used, 0) AS used
  FROM bl_pu_order l
  JOIN bd_pu_order h ON h.单据编号 = l.单据编号
  LEFT JOIN sent s ON s.po = l.单据编号
       AND s.lk = l.单据编号 + N'#' + CAST(l.id AS nvarchar(50))
  WHERE ISNULL(h.asp_cancel,'N') <> 'Y' AND ISNULL(l.asp_cancel,'N') <> 'Y'
)
`;

console.log('\n===== 总览:活跃订单行 =====');
const t = await one(`${CTE}
SELECT COUNT(*) AS 行数,
       SUM(CASE WHEN kdLeft IS NULL THEN 1 ELSE 0 END) AS 金蝶未执行为空,
       SUM(CASE WHEN kdLeft IS NOT NULL AND kdLeft <= 0 THEN 1 ELSE 0 END) AS 金蝶已收满,
       SUM(CASE WHEN kdLeft > 0 THEN 1 ELSE 0 END) AS 金蝶还有量
FROM lines`);
console.log(`  活跃行 ${t.行数} 条:金蝶已收满 ${t.金蝶已收满} / 还有量 ${t.金蝶还有量} / **未执行量为空 ${t.金蝶未执行为空}**`);

console.log('\n===== 【A】金蝶已收满(kdLeft<=0)但 MES 仍有未送量 =====');
const A = await one(`${CTE}
SELECT COUNT(*) AS 行数 FROM lines WHERE kdLeft IS NOT NULL AND kdLeft <= 0 AND qty > used`);
console.log(`  ${A.行数} 行 —— 后端 kdDone() 会把它们的剩余/上限归 0(前端打「已完成」),所以**不会**被误送`);

console.log('\n===== 【A′】坑:金蝶未执行量为 NULL + MES 还有未送量 ⇒ 永远判不出"已完成" =====');
const A2 = await one(`${CTE}
SELECT COUNT(*) AS 行数, SUM(qty - used) AS 未送量合计
FROM lines WHERE kdLeft IS NULL AND qty > used`);
console.log(`  ${A2.行数} 行,未送量合计 ${A2.未送量合计} —— 这些行在选单里**一直显示「可加入」**,照它生单转ERP 会被金蝶拒`);
for (const r of await q(`${CTE}
SELECT TOP 8 po, seq, qty, used, (qty - used) AS 未送
FROM lines WHERE kdLeft IS NULL AND qty > used ORDER BY (qty - used) DESC`)) {
  console.log(`    ${r.po} 行${r.seq} 数量=${r.qty} 已生单=${r.used} 未送=${r.未送}`);
}

console.log('\n===== 【B】MES 已送满(qty<=used)但金蝶还有量(kdLeft>0) =====');
const B = await one(`${CTE}
SELECT COUNT(*) AS 行数, SUM(kdLeft) AS 金蝶未执行合计 FROM lines WHERE qty <= used AND kdLeft > 0`);
console.log(`  ${B.行数} 行,金蝶未执行合计 ${B.金蝶未执行合计} —— 现场看 MES 是「已送满/剩余0」,但金蝶其实还能收`);
for (const r of await q(`${CTE}
SELECT TOP 10 po, seq, qty, used, kdLeft FROM lines WHERE qty <= used AND kdLeft > 0 ORDER BY kdLeft DESC`)) {
  console.log(`    ${r.po} 行${r.seq} 数量=${r.qty} 已生单=${r.used} 金蝶未执行=${r.kdLeft}`);
}

console.log('\n===== 【C】金蝶已收满的旧行(未被 MES 占用,仅作对照)=====');
const C = await one(`${CTE}
SELECT COUNT(*) AS 行数 FROM lines WHERE kdLeft IS NOT NULL AND kdLeft <= 0 AND used = 0`);
console.log(`  ${C.行数} 行(金蝶收满但 MES 没送过 —— 说明有人在金蝶直接收的货)`);

await pool.close();

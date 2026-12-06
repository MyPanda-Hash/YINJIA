/**
 * 服务器侧核对:migrate-erp-purchase-return-20261208.sql 是否正常落地(两账套)。
 * 只读,不改任何数据。
 * 检查项:表存在 / 列齐备 / 唯一索引 / 中文注明 / yj_schema_log 登记与哈希 / 数据行数。
 * 用法(服务器上): node _q_migcheck.mjs <本地脚本SHA256>
 */
import mssql from 'mssql';
import { readFileSync } from 'node:fs';

const EXPECT_SHA = (process.argv[2] || '').toLowerCase();
const SCRIPT = 'migrate-erp-purchase-return-20261208.sql';
const TABLE = 'erp_pur_ret_line';
const NEED_COLS = ['退货单号', '行号', '退货日期', '供应商编码', '供应商', '物料编码', '物料名称', '退货数量',
  '仓库编码', '仓库名称', '源入库单号', '源入库行号', '采购订单号', '采购订单行号', '解析状态',
  '金蝶单据状态', '审核时间', '备注', '同步时间', 'asp_user1', 'asp_time1', 'asp_user2', 'asp_time2', 'asp_cancel'];

const base = JSON.parse(readFileSync('./config.json', 'utf8')).database;
const dbs = [base.database, base.db_test || 'HSDZ_MES_TEST'].filter(Boolean);
let allOk = true;
const fail = (m) => { allOk = false; console.log('  [FAIL] ' + m); };
const ok = (m) => console.log('  [PASS] ' + m);

for (const db of dbs) {
  console.log(`\n===== ${db} =====`);
  let pool;
  try {
    pool = await mssql.connect({
      server: base.server, port: base.port, database: db,
      user: base.user, password: base.password,
      options: { encrypt: false, trustServerCertificate: true },
    });
  } catch (e) {
    fail(`连不上:${e.message}`);
    continue;
  }
  const q = async (sql) => (await pool.request().query(sql)).recordset;

  // 1) 表
  const t = await q(`SELECT OBJECT_ID(N'dbo.${TABLE}', N'U') AS oid`);
  if (t[0].oid === null) { fail(`表 ${TABLE} 不存在`); await pool.close(); continue; }
  ok(`表 ${TABLE} 存在 (object_id=${t[0].oid})`);

  // 2) 列
  const cols = (await q(`SELECT name FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.${TABLE}')`)).map((r) => r.name);
  const missing = NEED_COLS.filter((c) => !cols.includes(c));
  if (missing.length) fail(`缺列:${missing.join(', ')}`);
  else ok(`关键列齐备(${NEED_COLS.length} 个),实际列数 ${cols.length}`);

  // 3) 索引
  const idx = await q(`SELECT i.name, i.is_unique FROM sys.indexes i
                        WHERE i.object_id = OBJECT_ID(N'dbo.${TABLE}') AND i.name IS NOT NULL
                        ORDER BY i.name`);
  const uniq = idx.find((r) => r.name === 'ux_erp_pur_ret_line_no_seq');
  const poIdx = idx.find((r) => r.name === 'ix_erp_pur_ret_line_po');
  if (!uniq) fail('缺唯一索引 ux_erp_pur_ret_line_no_seq'); else ok(`唯一索引 ${uniq.name} (is_unique=${uniq.is_unique})`);
  if (!poIdx) fail('缺索引 ix_erp_pur_ret_line_po'); else ok(`索引 ${poIdx.name}`);

  // 4) 中文注明
  const desc = await q(`SELECT
      (SELECT COUNT(*) FROM sys.extended_properties
        WHERE major_id = OBJECT_ID(N'dbo.${TABLE}') AND minor_id = 0 AND name = N'MS_Description') AS tbl,
      (SELECT COUNT(*) FROM sys.extended_properties
        WHERE major_id = OBJECT_ID(N'dbo.${TABLE}') AND minor_id > 0 AND name = N'MS_Description') AS col`);
  if (!Number(desc[0].tbl)) fail('缺表级 MS_Description'); else ok('表级中文注明 1 条');
  ok(`列级中文注明 ${desc[0].col} 条`);

  // 5) yj_schema_log 登记(实际列名:script_name / content_hash / applied_at)
  const logRows = await q(`SELECT TOP 3 script_name, content_hash, applied_at
                             FROM yj_schema_log WHERE script_name = N'${SCRIPT}' ORDER BY applied_at DESC`);
  if (!logRows.length) fail('yj_schema_log 无登记');
  else {
    const h = String(logRows[0].content_hash || '').toLowerCase();
    ok(`yj_schema_log 已登记,applied_at=${logRows[0].applied_at}`);
    if (EXPECT_SHA) {
      if (h === EXPECT_SHA) ok(`content_hash 与本地脚本字节一致(${h.slice(0, 16)}…)`);
      else fail(`content_hash 不一致:库内=${h || '(空)'} 本地=${EXPECT_SHA}`);
    }
  }

  // 6) 数据
  const cnt = await q(`SELECT COUNT(*) AS n,
      SUM(CASE WHEN 采购订单号 IS NOT NULL THEN 1 ELSE 0 END) AS resolved,
      SUM(CASE WHEN 采购订单号 IS NOT NULL THEN 退货数量 ELSE 0 END) AS qty,
      MIN(同步时间) AS first_sync, MAX(同步时间) AS last_sync
    FROM dbo.${TABLE}`);
  ok(`数据 ${cnt[0].n} 行(其中已解析 ${cnt[0].resolved} 行,回冲量合计 ${cnt[0].qty})`);
  console.log(`         同步时间 ${cnt[0].first_sync?.toISOString?.() || '-'} ~ ${cnt[0].last_sync?.toISOString?.() || '-'}`);

  await pool.close();
}
console.log(`\n=== 结论:${allOk ? '全部 PASS' : '有 FAIL,见上'} ===`);

/**
 * 只读:核对采购入库单 PI-2026-12-0006 在 MES 的转ERP 状态 + 它在金蝶侧的真实状态
 * (单据是否审核、行是否落库、关联的采购订单行可收量)。
 * 用法:node tools/archive/_pi-2026120006-erp-check-20261208/_q-doc-and-kd.mjs [PI-2026-12-0006]
 * 不写任何数据。金蝶侧只发 GET。
 */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..', '..');
const DOC = process.argv[2] || 'PI-2026-12-0006';
const BASE = process.env.YJ_MES_BASE || 'http://36.140.66.163:8090';
const n = (v) => (v === undefined || v === null ? '' : String(v));

// ── ① MES(线上正式实例,只读 GET/POST 查询) ──────────────────────────────
const login = await (await fetch(BASE + '/api/auth/login', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ userName: 'admin', password: '123456', factory: 'YJ' }),
})).json();
const token = login?.data?.token;
if (!token) { console.log('[login] FAILED', JSON.stringify(login).slice(0, 300)); process.exit(1); }

const list = await (await fetch(BASE + '/api/px/queryFormDataList', {
  method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
  body: JSON.stringify({ panelCode: 'PURCHASE_IN', keyword: DOC, condition: {}, pageNo: 1, pageSize: 20 }),
})).json();
const row = (list?.data?.list || []).find((r) => n(r['单据编号'] || r['编号']) === DOC);
console.log(`== [1] MES 列表里的 ${DOC} ==`);
if (!row) {
  console.log('  未命中,样例键:', Object.keys(list?.data?.list?.[0] || {}).slice(0, 40).join(', '));
} else {
  for (const k of ['单据日期', '单据状态', '供应商', '采购订单号', '批次号',
    '是否已转ERP', 'ERP单号', '转ERP操作人', '转ERP时间']) {
    console.log(`  ${k} = ${row[k] === undefined ? '(无此列)' : n(row[k])}`);
  }
}

const fd = await (await fetch(
  `${BASE}/api/px/getFormDescriptor?panelCode=PURCHASE_IN&code=${encodeURIComponent(DOC)}`,
  { headers: { Authorization: 'Bearer ' + token } })).json();
const items = fd?.data?.detailData?.items || [];
console.log(`\n== [2] MES 明细 ${items.length} 行 ==`);
for (const it of items) {
  console.log(`  行${n(it['行号'])} ${n(it['存货编码'])} ${n(it['存货名称'])} 实收=${n(it['实收数量'])}`
    + ` 源单=${n(it['源单编号'])} 行号=${n(it['采购订单行号'])} 批号=${n(it['批次号']) || n(it['批号']) || '-'}`);
}

// ── ② 金蝶(真实账套,只读) ────────────────────────────────────────────────
const cfg = JSON.parse(readFileSync(join(ROOT, 'deploy', 'config.json'), 'utf8').replace(/^\uFEFF/, '')).kingdee;
const { fetchAppToken, kingdeeGet } = await import('file://' + join(ROOT, 'deploy', 'kingdee-client.mjs').replace(/\\/g, '/'));
const tk = await fetchAppToken(cfg);
cfg.domain = tk.domain || cfg.domain;
const kToken = tk.token;

const erpNo = n(row?.['ERP单号']);
console.log(`\n== [3] 金蝶采购入库单 ${erpNo || '(MES 表头没有 ERP单号)'} ==`);
if (erpNo) {
  const r = (await kingdeeGet(cfg, kToken, '/jdy/v2/scm/pur_inbound',
    { bill_no: erpNo, page: '1', page_size: '20' })).rows || [];
  console.log(`  列表命中 ${r.length} 条`);
  for (const h of r) {
    console.log(`  bill_no=${n(h.bill_no)} 单据日期=${n(h.bill_date)} bill_status=${n(h.bill_status)}`
      + ` 作废=${n(h.bill_cancel_state) || '-'} 关闭=${n(h.bill_close_state) || '-'}`
      + ` 制单人=${n(h.creator_name) || n(h.creator_number)} 制单时间=${n(h.create_time)}`
      + ` 审核人=${n(h.auditor_name) || '-'} 审核时间=${n(h.audit_time) || '-'}`
      + ` 供应商=${n(h.supplier_name)} 总数量=${n(h.total_qty)}`);
    const d = await kingdeeGet(cfg, kToken, '/jdy/v2/scm/pur_inbound_detail', { id: String(h.id) });
    for (const e of d.material_entity || []) {
      console.log(`   行 seq=${n(e.seq)} 物料=${n(e.material_number)} 数量=${n(e.qty)}`
        + ` 批号=${n(e.batch_no) || '-'} 仓库=${n(e.stock_name) || n(e.stock_number) || '-'}`
        + ` 源单=${n(e.src_bill_no) || '-'} 源单行号=${n(e.src_seq) || '-'}`);
      // ③ 该行挂的采购订单行当前可收量
      if (e.src_bill_no) {
        const po = (await kingdeeGet(cfg, kToken, '/jdy/v2/scm/pur_order',
          { bill_no: n(e.src_bill_no), page: '1', page_size: '5' })).rows?.[0];
        if (po) {
          const pd = await kingdeeGet(cfg, kToken, '/jdy/v2/scm/pur_order_detail', { id: String(po.id) });
          const line = (pd.material_entity || []).find((m) => n(m.seq) === n(e.src_seq))
            || (pd.material_entity || []).find((m) => n(m.material_number) === n(e.material_number));
          console.log(`      ↳ 订单 ${n(e.src_bill_no)} bill_close_state=${n(po.bill_close_state)} io=${n(po.io_status)}`
            + ` | 行 seq=${n(line?.seq)} 订单量=${n(line?.qty)} 已入库=${n(line?.in_qty)}`
            + ` 未执行=${n(line?.un_out_qty)} 行关闭=${n(line?.close_state)}`);
        }
      }
    }
  }
}

/**
 * 只读(线上正式实例):查 PI-2026-12-0006 表头 + 明细 + 全链路痕迹,
 * 以及 MES 里有没有对应这张金蝶退货单 CGTH-20261203-00129 的记录。
 * 用法:node .../_q-mes-api.mjs PI-2026-12-0006
 */
const BASE = process.env.YJ_MES_BASE || 'http://36.140.66.163:8090';
const DOC = process.argv[2] || 'PI-2026-12-0006';
const n = (v) => (v === undefined || v === null ? '' : String(v));

const login = await (await fetch(BASE + '/api/auth/login', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ userName: 'admin', password: '123456', factory: 'YJ' }),
})).json();
const token = login?.data?.token;
if (!token) { console.log('[login] FAILED', JSON.stringify(login).slice(0, 300)); process.exit(1); }
const auth = { Authorization: 'Bearer ' + token };

const list = await (await fetch(BASE + '/api/px/queryFormDataList', {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...auth },
  body: JSON.stringify({ panelCode: 'PURCHASE_IN', keyword: DOC, condition: {}, pageNo: 1, pageSize: 20 }),
})).json();
const row = (list?.data?.list || []).find((r) => n(r['单据编号']) === DOC) || {};
console.log(`== [1] ${DOC} 列表行(全部非空字段) ==`);
for (const [k, v] of Object.entries(row)) {
  if (v === null || v === undefined || String(v).trim() === '') continue;
  console.log(`  ${k} = ${String(v).slice(0, 100)}`);
}

const fd = await (await fetch(
  `${BASE}/api/px/getFormDescriptor?panelCode=PURCHASE_IN&code=${encodeURIComponent(DOC)}`,
  { headers: auth })).json();
const items = fd?.data?.detailData?.items || [];
console.log(`\n== [2] 明细 ${items.length} 行 ==`);
for (const it of items) {
  const keys = ['行号', '存货编码', '存货名称', '实收数量', '源单编号', '采购订单行号', '批次号'];
  console.log('  ' + keys.map((k) => `${k}=${n(it[k])}`).join(' | '));
  if (!items.indexOf(it) && items.length) {
    console.log('  (明细可用键: ' + Object.keys(it).filter((k) => n(it[k])).join(', ') + ')');
  }
}

// MES 采购退货单面板里找这张金蝶退货单的痕迹
for (const panel of ['PURCHASE_RET', 'QC_RETURN']) {
  const r = await (await fetch(BASE + '/api/px/queryFormDataList', {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...auth },
    body: JSON.stringify({ panelCode: panel, keyword: '', condition: {}, pageNo: 1, pageSize: 200 }),
  })).json();
  const rows = r?.data?.list || [];
  const hit = rows.filter((x) => Object.values(x).some((v) => n(v).includes('CGTH-20261203-00129')
    || n(v).includes('PI-2026-12-0006')));
  console.log(`\n== [3] 面板 ${panel}: 共 ${rows.length} 行,命中本单 ${hit.length} 行 ==`);
  for (const h of hit) {
    console.log('  ' + Object.entries(h).filter(([, v]) => n(v)).map(([k, v]) => `${k}=${n(v).slice(0, 40)}`).join(' | '));
  }
}

// 一次性探针:验证销售出库单「销售订单号」列 + 模糊搜索(关键字命中**行级**源单编号)
// 用法:node t.mjs [base]
const BASE = process.argv[2] || 'http://127.0.0.1:8090';

const jar = new Map();
const jpost = async (path, body, token) => {
  const r = await fetch(BASE + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify(body),
  });
  const cookies = r.headers.getSetCookie?.() || [];
  return { status: r.status, body: await r.json().catch(() => null), cookies };
};

const login = await jpost('/api/auth/login', { userName: 'admin', password: '123456', factory: 'YJ' });
const token = login.body?.data?.token;
console.log('login', login.status, token ? 'ok' : JSON.stringify(login.body).slice(0, 200));
if (!token) process.exit(1);

const q = async (keyword, pageNo = 1, pageSize = 10) => {
  const r = await jpost('/api/px/queryFormDataList', { panelCode: 'SALE_OUT', keyword, condition: {}, pageNo, pageSize }, token);
  const d = r.body?.data || {};
  return { status: r.status, total: d.totalSize ?? d.total ?? null, rows: d.rows || d.list || [] };
};

// ① 表头列当前值(前 5 张)
const all = await q('', 1, 5);
console.log('\n== 全量首页 total =', all.total);
for (const row of all.rows) {
  console.log('  ', row['单据编号'], '| 销售订单号 =', JSON.stringify(row['销售订单号']));
}

// ② 只存在于**行级**源单编号上的订单号,表头为空时,模糊搜索是否命中
for (const kw of ['XQ-20260807-01', 'ZXL-20261028-02', 'LZW-20261118-04']) {
  const r = await q(kw, 1, 5);
  console.log(`\n== keyword=${kw} → total=${r.total}`);
  for (const row of r.rows) console.log('   ', row['单据编号'], '| 销售订单号 =', JSON.stringify(row['销售订单号']));
}

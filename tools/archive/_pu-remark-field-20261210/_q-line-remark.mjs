/* 一次性探针:采购订单明细「备注」字段是否已下发到 getFormDescriptor(2026-12-10)
   用法:node tools/archive/_pu-remark-field-20261210/_q-line-remark.mjs [端口,默认8090] */
const PORT = process.argv[2] || '8090'
const BASE = `http://127.0.0.1:${PORT}/api`
const login = await (await fetch(`${BASE}/auth/login`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ userName: 'admin', password: '123456' }),
})).json()
const token = login?.data?.token
if (!token) { console.log('登录失败 =', JSON.stringify(login).slice(0, 300)); process.exit(1) }
const H = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }

const no = 'YJ-20261119-01'
const res = await (await fetch(
  `${BASE}/px/getFormDescriptor?panelCode=PU_ORDER&code=${encodeURIComponent(no)}`,
  { headers: H })).json()
console.log('code/msg =', res?.code, res?.msg)
const d = res?.data || {}
console.log('表头键含「备注」? =', Object.prototype.hasOwnProperty.call(d, '备注'),
  '值 =', JSON.stringify(d['备注'] ?? '').slice(0, 40))
const items = Object.values(res?.detailData || {})[0] || []
console.log('明细行数 =', items.length)
const withRemark = items.filter((r) => r && Object.prototype.hasOwnProperty.call(r, '备注'))
console.log('明细行里带「备注」键的行数 =', withRemark.length)
for (const r of items.slice(0, 4)) {
  console.log(`  行${r['行号']} ${r['物料编码']} 数量=${r['数量']} 备注=${JSON.stringify(r['备注'])}`)
}
console.log('明细第 0 行的键 =', items[0] ? Object.keys(items[0]).slice(0, 30).join(',') : '(空)')

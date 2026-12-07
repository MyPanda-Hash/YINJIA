const BASE = 'http://127.0.0.1:8090/api'
const login = await (await fetch(`${BASE}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ userName: 'admin', password: '123456' }) })).json()
const token = login?.data?.token
const H = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }
const r = await (await fetch(`${BASE}/px/getFormDescriptor?panelCode=PU_ORDER&code=YJ-20261121-09`, { headers: H })).json()
const d = r?.data || {}
console.log('data.data 键 =', Object.keys(d.data || {}).join(','))
console.log('data.detailData 键 =', Object.keys(d.detailData || {}).join(','))
const items = Object.values(d.detailData || {})[0] || []
console.log('明细行数 =', items.length, '带备注键 =', items.filter(x => x && '备注' in x).length)
for (const x of items.slice(0, 5)) console.log('  行' + x['行号'], x['物料编码'], '备注=' + JSON.stringify(x['备注']))

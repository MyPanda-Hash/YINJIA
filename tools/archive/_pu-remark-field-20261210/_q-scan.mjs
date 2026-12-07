const BASE = 'http://127.0.0.1:8090/api'
const login = await (await fetch(`${BASE}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ userName: 'admin', password: '123456' }) })).json()
const token = login?.data?.token
const H = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }
const nos = ['YJ-20261119-01','YJ-20261121-08','YJ-20261121-03','YJ-20261116-01','YJ-20261121-10']
for (const no of nos) {
  const r = await (await fetch(`${BASE}/px/getFormDescriptor?panelCode=PU_ORDER&code=${encodeURIComponent(no)}`, { headers: H })).json()
  const items = Object.values(r?.data?.detailData || {})[0] || []
  const withKey = items.filter(x => x && '备注' in x).length
  const withVal = items.filter(x => x && String(x['备注'] ?? '').trim()).length
  console.log(`${no}: 明细 ${items.length} 行 / 带备注键 ${withKey} / 有值 ${withVal}`)
  for (const x of items.filter(y => String(y['备注'] ?? '').trim()).slice(0,2)) {
    console.log(`    行${x['行号']} ${x['物料编码']} → ${JSON.stringify(x['备注'])}`)
  }
}

const BASE = 'http://36.140.66.163:8090/api'
const login = await (await fetch(`${BASE}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ userName: 'admin', password: '123456' }) })).json()
const token = login?.data?.token
if (!token) { console.log('登录失败 =', JSON.stringify(login).slice(0, 300)); process.exit(1) }
const H = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }
const nos = ['YJ-20261119-01','YJ-20261121-08','YJ-20261116-01']
for (const no of nos) {
  const r = await (await fetch(`${BASE}/px/getFormDescriptor?panelCode=PU_ORDER&code=${encodeURIComponent(no)}`, { headers: H })).json()
  const items = Object.values(r?.data?.detailData || {})[0] || []
  const withKey = items.filter(x => x && '备注' in x).length
  console.log(`${no}: 明细 ${items.length} 行 / 带备注键 ${withKey}`)
  for (const x of items.slice(0,2)) console.log(`    行${x['行号']} ${x['物料编码']} → ${JSON.stringify(x['备注'] ?? null)}`)
}

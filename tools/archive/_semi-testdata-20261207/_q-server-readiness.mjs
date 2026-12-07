/**
 * _q-server-readiness.mjs — 看服务器(36.140.66.163:8090)测试账套能不能直接造混料/半成品数据
 *
 * 只读:登录(YJ_TEST) → 打印站点状态 → 扫码混料「未完成」工单行 → 已保存混料单(最近) →
 *       半成品打印单(未打印/已打印)。
 */
const BASE = process.env.BASE || 'http://36.140.66.163:8090'
const j = async (r) => r.json().catch(() => ({}))

const login = await fetch(BASE + '/api/auth/login', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ userName: 'admin', password: '123456', factory: 'YJ_TEST' }),
})
const lj = await j(login)
const token = (lj.data || lj).token
const H = { Authorization: 'Bearer ' + token }
console.log(`[登录] ${login.status} 工厂=${(lj.data || lj).user?.factory} token=${!!token}`)
if (!token) process.exit(1)

const station = await fetch(BASE + '/api/px/print/station', { headers: H })
const sj = await j(station)
console.log('[打印站点] ' + JSON.stringify(sj.data ?? sj))

const open = await fetch(BASE + '/api/px/mix/open', { headers: H })
const oj = await j(open)
const openList = oj.list || []
console.log(`[扫码混料·未完成] ${openList.length} 行`)
for (const d of openList.slice(0, 8)) {
  console.log(`  ${d['工单号']}#${d['工单行号']} ${d['产品编码']} ${d['产品名称']} 排产=${d['排产数量']} 已确认=${d['已确认项数']}/${d['明细数']} 实投=${d['实投合计']}`)
}

const docs = await fetch(BASE + '/api/px/mix/docs', { headers: H })
const dj = await j(docs)
const docList = dj.list || dj.data?.list || []
console.log(`[已保存混料单] ${docList.length} 张`)
for (const d of docList.slice(0, 6)) {
  console.log(`  ${d['单据编号']} ${d['工单号']}#${d['工单行号']} 行数=${d['行数']} 实投=${d['实际用量合计']} 打印=${d['打印次数']}`)
}

for (const [path, label] of [['/api/px/semi/print/open?days=90', '未打印'], ['/api/px/semi/print/docs?days=90', '已打印']]) {
  const r = await fetch(BASE + path, { headers: H })
  const rj = await j(r)
  const list = rj.list || []
  console.log(`[半成品·${label}] ${list.length} 张`)
  for (const d of list.slice(0, 5)) {
    console.log(`  ${d['混料单号']} ${d['工单号']}#${d['工单行号']} 件数=${d['件数']} 待打=${d['未打印件数']} 状态=${d['状态']}`)
  }
}

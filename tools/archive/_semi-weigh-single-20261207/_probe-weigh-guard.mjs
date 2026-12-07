/**
 * _probe-weigh-guard.mjs — 验证「一张混料单只有一件成品」(2026-12-07 用户口径)
 *
 * 只打**本地 8091**(从 target/classes 起的临时实例,跑的是改过的代码),账套 = YJ_TEST(HSDZ_MES_TEST):
 *   ① 重量 ≤ 0 → 400,提示写明「不接受手工填写重量」;
 *   ② 第一次称重 → 200,序号 1;
 *   ③ 第二次称重(同一张混料单)→ 400,提示「这一单只有一件成品…要重新过秤请先撤回」;
 *   ④ 重新过秤(撤回)→ 200,件数回到 0。
 *
 * 跑完不留痕:③ 之后的件在 ④ 被删掉;脚本最后再查一次件数必须 = 0。
 */
const BASE = process.env.BASE || 'http://127.0.0.1:8091'
const DOC = process.env.DOC || 'PL2611170001'

const post = async (p, body, token) => {
  const r = await fetch(BASE + p, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify(body),
  })
  return { status: r.status, j: await r.json().catch(() => ({})) }
}
const get = async (p, token) => {
  const r = await fetch(BASE + p, { headers: token ? { Authorization: 'Bearer ' + token } : {} })
  return { status: r.status, j: await r.json().catch(() => ({})) }
}
const line = (t) => console.log('  ' + t)

const login = await post('/api/auth/login', { userName: 'admin', password: '123456', factory: 'YJ_TEST' })
const token = (login.j.data || login.j).token
console.log(`[登录] ${login.status} 工厂=${(login.j.data || login.j).user?.factory}`)
if (!token) process.exit(1)

const before = await get('/api/px/semi/print/doc?docNo=' + DOC, token)
const d0 = before.j.data || before.j
console.log(`[初始] ${DOC} 件数=${d0.件数} 产品=${d0.产品编码 || '—'}`)

console.log('[①] 重量 0:')
const zero = await post('/api/px/semi/print/weigh', { 混料单号: DOC, 重量: 0 }, token)
line(`status=${zero.status} message=${zero.j.message || ''}`)

console.log('[②] 第一次称重 107.2:')
const w1 = await post('/api/px/semi/print/weigh', { 混料单号: DOC, 重量: 107.2, 来源: 'MIX' }, token)
const s1 = w1.j.data || w1.j
line(`status=${w1.status} 行id=${s1.行id} 序号=${s1.序号} 重量=${s1.重量} 码=${s1.二维码内容}`)

console.log('[③] 第二次称重(应被拒):')
const w2 = await post('/api/px/semi/print/weigh', { 混料单号: DOC, 重量: 50, 来源: 'MIX' }, token)
line(`status=${w2.status} message=${w2.j.message || w2.j.data?.message || ''}`)

const mid = await get('/api/px/semi/print/doc?docNo=' + DOC, token)
const d1 = mid.j.data || mid.j
console.log(`[③后] 件数=${d1.件数}(必须 = 1)`)

console.log('[④] 重新过秤(撤回那一件):')
const undo = await post('/api/px/semi/print/undo', { 行id: s1.行id }, token)
line(`status=${undo.status} 删除行数=${(undo.j.data || undo.j).删除行数}`)

const after = await get('/api/px/semi/print/doc?docNo=' + DOC, token)
const d2 = after.j.data || after.j
console.log(`[收尾] 件数=${d2.件数}(必须 = 0)`)

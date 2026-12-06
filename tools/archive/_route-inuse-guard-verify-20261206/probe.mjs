// probe.mjs —— 复验 d64da4e7c「工艺路线在用不许改工序」(2026-12-06)
// 登录测试账套 YJ_TEST;被拦的请求在落库前就 409,不产生数据变化。
const BASE = 'http://127.0.0.1:8090'

const login = await (await fetch(BASE + '/api/auth/login', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify({ userName: 'admin', password: '123456', factory: 'YJ_TEST' }),
})).json()
const token = login?.data?.token
console.log('工厂:', login?.data?.user?.factory, ' 登录:', login?.code)

async function call(panelCode, buttonName, formData) {
  const res = await fetch(BASE + '/api/px/callButton', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8', Authorization: 'Bearer ' + token },
    body: JSON.stringify({ panelCode, buttonName, formData }),
  })
  const text = await res.text()
  let message = text
  try { message = JSON.parse(text).message ?? text } catch {}
  return { status: res.status, message: String(message) }
}

let failed = 0
function check(name, expect, got) {
  const ok = expect === 409 ? got.status === 409 : got.status === 200
  if (!ok) failed++
  console.log(`\n${ok ? '[PASS]' : '[FAIL]'} ${name}\n   HTTP ${got.status}\n   ${got.message}`)
}

const head = { '编号': 'GY-CB-STD', '工艺路线编码': 'GY-CB-STD', '工艺路线名称': '炭棒标准路线', '生效日期': '2026-10-05', '失效日期': '2030-11-30' }
const base = [
  { '工序编码': 'OP-CX', '工序名称': '成型', '计划数量换算率': 1, '工序序列': 1 },
  { '工序编码': 'OP-QT', '工序名称': '切炭', '计划数量换算率': 1, '工序序列': 2 },
  { '工序编码': 'OP-ZZ', '工序名称': '组装', '计划数量换算率': 1, '工序序列': 3 },
]

check('① 弃审 在用路线 GY-CB-STD(21 张在制)', 409, await call('ROUTE', '弃审', { '编号': 'GY-CB-STD' }))
const unchanged = await call('ROUTE', '保存', { ...head, detail: { items: base } })
console.log(`\n[INFO] ② 保存 在用路线 + 工序原样 -> HTTP ${unchanged.status}\n   ${unchanged.message}`)
if (/不能修改工序/.test(unchanged.message)) { failed++; console.log('   [FAIL] 误判成"改了工序"') }
check('③ 保存 在用路线 + 加一道「投料」', 409,
  await call('ROUTE', '保存', { ...head, detail: { items: [{ '工序编码': 'OP-TL', '工序名称': '投料', '计划数量换算率': 1, '工序序列': 0 }, ...base] } }))
check('④ 保存 在用路线 + 改换算率 1→1.5', 409,
  await call('ROUTE', '保存', { ...head, detail: { items: [base[0], { ...base[1], '计划数量换算率': 1.5 }, base[2]] } }))
check('⑤ 保存 在用路线 + 改工序名 切炭→切炭X', 409,
  await call('ROUTE', '保存', { ...head, detail: { items: [base[0], { ...base[1], '工序名称': '切炭X' }, base[2]] } }))
check('⑥ 审核 没用过的路线 GY-001', 200, await call('ROUTE', '审核', { '编号': 'GY-001' }))
check('⑦ 弃审 没用过的路线 GY-001(恢复草稿)', 200, await call('ROUTE', '弃审', { '编号': 'GY-001' }))
check('⑧ 作废 在用路线 GY-CB-STD', 409, await call('ROUTE', '作废', { '编号': 'GY-CB-STD' }))

console.log(failed ? `\nRESULT: FAIL (${failed} 项)` : '\nRESULT: PASS')
process.exit(failed ? 1 : 0)

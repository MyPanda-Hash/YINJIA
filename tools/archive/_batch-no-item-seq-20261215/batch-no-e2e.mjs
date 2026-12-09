/**
 * 批次号「日期-01 按物料取号」端到端探针(2026-12-15)
 * 打 8091(新代码)的测试账套 YJ_TEST:
 *   ① 打印弹窗:每行的预告号
 *   ② 打印 A 物料 → -01;打印 B 物料(另一种)→ 也是 -01;再打印 A → -02
 *   ③ 收尾:把这几张打印单作废,别留业务数据
 */
const BASE = 'http://127.0.0.1:8091/api'
const ORDER = process.env.YJ_ORDER || 'YJ-20260901-03'

const j = async (path, init) => {
  const r = await fetch(BASE + path, init)
  const t = await r.text()
  try { return JSON.parse(t) } catch { return { raw: t, status: r.status } }
}

const main = async () => {
  const login = await j('/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userName: 'admin', password: '123456', factory: 'YJ_TEST' }),
  })
  const token = login?.data?.token
  if (!token) throw new Error('登录失败: ' + JSON.stringify(login).slice(0, 300))
  const H = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }

  const dlg = await j(`/px/puLabel/dialog?orderNo=${encodeURIComponent(ORDER)}`, { headers: H })
  const d = dlg?.data || {}
  const rows = (d.lines || []).map((l) => ({
    id: l.id, 行号: l.行号, 物料编码: l.物料编码, 剩余可打: l.剩余可打, 每箱数量: l.每箱数量, 批次号: l['批次号'],
  }))
  console.log('【打印弹窗】prefBatchNo=', JSON.stringify(d.prefBatchNo), ' 行数=', rows.length)
  console.table(rows.slice(0, 8))

  const pick = rows.filter((r) => Number(r.剩余可打) > 0)
  if (pick.length < 2) throw new Error('该订单没有可打印的行')
  const [a, b] = pick
  console.log('A 行 =', a.行号, a.物料编码, ' B 行 =', b.行号, b.物料编码)

  const print = async (row, qty, tag) => {
    const res = await j('/px/puLabel/print', {
      method: 'POST', headers: H,
      body: JSON.stringify({ orderNo: ORDER, batchNo: '', prodDate: '', lines: [{ 采购订单行id: row.id, 打印数量: qty, 每箱数量: qty }] }),
    })
    const dd = res?.data || {}
    const got = dd['批次号'] || (dd.lines || [])[0]?.['批次号']
    console.log(`【${tag}】${row.物料编码} → 批次号=${got}  单号=${dd['单据编号']}`)
    return { docNo: dd['单据编号'], batchNo: got }
  }

  const r1 = await print(a, 10, '第1次·A物料')
  const r2 = await print(b, 10, '第2次·B物料(不同物料)')
  const r3 = await print(a, 10, '第3次·A物料再加一车')

  const ok = (cond, msg) => console.log((cond ? '[PASS] ' : '[FAIL] ') + msg)
  const today = new Date().toISOString().slice(0, 10).replace(/-/g, '')
  ok(String(r1.batchNo || '').endsWith('-01'), `A 当天第一车应为 ${today}-01,实际 ${r1.batchNo}`)
  ok(r2.batchNo === r1.batchNo, `不同物料可以是同一个号(用户口径):B=${r2.batchNo} A=${r1.batchNo}`)
  ok(String(r3.batchNo || '').endsWith('-02'), `A 当天第二车应为 -02,实际 ${r3.batchNo}`)

  for (const r of [r1, r2, r3]) {
    if (!r.docNo) continue
    const v = await j('/px/puLabel/void', { method: 'POST', headers: H, body: JSON.stringify({ docNo: r.docNo }) })
    console.log('作废', r.docNo, '→', v?.code === 0 || v?.success ? 'OK' : JSON.stringify(v).slice(0, 160))
  }
}

main().catch((e) => { console.error('[ERR]', e.message); process.exit(1) })

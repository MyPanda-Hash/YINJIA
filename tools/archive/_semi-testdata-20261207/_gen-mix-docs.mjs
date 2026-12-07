/**
 * _gen-mix-docs.mjs — 在**服务器测试账套**(36.140.66.163:8090,登录工厂 YJ_TEST)造混料单
 *
 * 走的就是手机端同一套接口(不是直接写库):
 *   GET  /api/px/mix/task        取这一工单行的混料物料清单(应投)
 *   POST /api/px/mix/scan        逐行「扫物料 + 取秤」→ 落草稿行(标记 N)
 *   POST /api/px/mix/save        整单保存 → 生成混料单号(标记 Y)
 *
 * 用法:node _gen-mix-docs.mjs [工单号 行号 重量倍数]
 *   默认 GD-2026-11-0036#1,实投 = 应投 × 1.0
 */
const BASE = process.env.BASE || 'http://36.140.66.163:8090'
const ORDER = process.env.ORDER || 'GD-2026-11-0036'
const LINE = Number(process.env.LINE || 1)
const RATIO = Number(process.env.RATIO || 1)

const jpost = async (path, body, token) => {
  const r = await fetch(BASE + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify(body),
  })
  return { status: r.status, j: await r.json().catch(() => ({})) }
}
const jget = async (path, token) => {
  const r = await fetch(BASE + path, { headers: token ? { Authorization: 'Bearer ' + token } : {} })
  return { status: r.status, j: await r.json().catch(() => ({})) }
}
const num = (v) => Math.round(Number(v) * 10000) / 10000

const lr = await jpost('/api/auth/login', { userName: 'admin', password: '123456', factory: 'YJ_TEST' })
const token = (lr.j.data || lr.j).token
console.log(`[登录] ${lr.status} 工厂=${(lr.j.data || lr.j).user?.factory}`)
if (!token) process.exit(1)

const t = await jget(`/api/px/mix/task?orderNo=${ORDER}&lineNo=${LINE}`, token)
const task = t.j.data || t.j
console.log(`[取单] ${ORDER}#${LINE} ${task['产品编码']} ${task['产品名称']} 应投合计=${task['应投合计']}`)
const rows = task['明细'] || []
if (!rows.length) { console.log('!! 该工单行没有混料物料清单明细,换一行'); process.exit(2) }

for (const row of rows) {
  const qty = num(row['应投'] * RATIO)
  const r = await jpost('/api/px/mix/scan', {
    工单号: ORDER,
    工单行号: LINE,
    工单行id: task['工单行id'],
    物料编号: row['物料编号'],
    物料名称: row['物料名称'],
    计划用量: row['应投'],
    实际用量: qty,
  }, token)
  const d = r.j.data || r.j
  console.log(`  扫料 ${row['物料编号']} 实投=${qty} → ${r.status} ${r.status === 200 ? '行id=' + d['行id'] : (r.j.message || '')}`)
}

const now = new Date()
const pad = (n) => String(n).padStart(2, '0')
const ts = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
const start = new Date(now.getTime() - 25 * 60 * 1000)

const s = await jpost('/api/px/mix/save', {
  工单号: ORDER,
  工单行号: LINE,
  开始时间: ts(start),
  结束时间: ts(now),
  转速: '1200',
  物料水分: '8.5%',
}, token)
const saved = s.j.data || s.j
console.log(`[保存] ${s.status} 单号=${saved['单据编号'] || ''} 行数=${saved['行数'] ?? ''} ${s.status === 200 ? '' : (s.j.message || '')}`)
if (s.status === 200) console.log(`DOCNO=${saved['单据编号']}`)

/**
 * _gen-semi-labels.mjs — 给服务器测试账套的混料单称重 + 生成**半成品标签**数据
 *
 * ① POST /api/px/semi/print/weigh  称重提交(落 wo_semi_print 一行 = 一件)
 * ② GET  /api/px/semi/print/doc    取这张单的抬头 + 件(标签上要印的全部字段)
 * ③ 产出 labels.json:每张标签 7 行 + 二维码内容(物料编码|批次号|重量)
 *
 * 用法:node _gen-semi-labels.mjs PL2612070001:128.0 PL2612070002:479.6 ...
 *   不传 = 只对「未称重的已保存混料单」各称一件(重量按该单投料合计)
 */
import { writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const BASE = process.env.BASE || 'http://36.140.66.163:8090'
const here = dirname(fileURLToPath(import.meta.url))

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
if (!token) { console.log('登录失败'); process.exit(1) }

/** 要称重的单:命令行给了就按给的,没给就取「已保存、还没称过」的 */
let plan = []
if (process.argv.length > 2) {
  plan = process.argv.slice(2).map((s) => {
    const [docNo, w] = s.split(':')
    return { docNo, weight: Number(w) || 0 }
  })
} else {
  const open = await jget('/api/px/semi/print/open?days=90', token)
  for (const d of (open.j.list || [])) {
    if (Number(d['件数']) === 0) plan.push({ docNo: d['混料单号'], weight: Number(d['投料合计']) })
  }
}

const labels = []
for (const p of plan) {
  const doc = (await jget('/api/px/semi/print/doc?docNo=' + p.docNo, token)).j.data
  if (!doc) { console.log(`!! 取不到单据 ${p.docNo}`); continue }
  const already = Number(doc['件数']) || 0
  if (already === 0) {
    const w = p.weight > 0 ? p.weight : Number(doc['投料合计'])
    const r = await jpost('/api/px/semi/print/weigh', { 混料单号: p.docNo, 重量: num(w), 来源: 'MIX' }, token)
    const s = r.j.data || r.j
    console.log(`[称重] ${p.docNo} ${r.status} 重量=${s['重量'] ?? ''} 序号=${s['序号'] ?? ''} 码=${s['二维码内容'] ?? (r.j.message || '')}`)
    if (r.status !== 200) continue
  } else {
    console.log(`[跳过称重] ${p.docNo} 已有 ${already} 件`)
  }
  const full = (await jget('/api/px/semi/print/doc?docNo=' + p.docNo, token)).j.data
  for (const piece of (full['明细'] || [])) {
    labels.push({
      混料单号: full['混料单号'],
      工单号: full['工单号'],
      工单行号: full['工单行号'],
      产品编码: full['产品编码'],
      产品名称: full['产品名称'],
      规格型号: full['规格型号'],
      计量单位: full['计量单位'],
      序号: piece['序号'],
      重量: piece['重量'],
      批次号: piece['批次号'],
      生产日期: piece['生产日期'],
      二维码内容: piece['二维码内容'],
      件id: piece['行id'],
    })
  }
}

writeFileSync(join(here, 'labels.json'), JSON.stringify(labels, null, 2), 'utf8')
console.log(`\n[标签] 共 ${labels.length} 张 → labels.json`)
for (const l of labels) {
  console.log(`  ${l.混料单号} #${l.序号} ${l.产品编码} ${l.重量}${l.计量单位} 批次=${l.批次号} 码=${l.二维码内容}`)
}

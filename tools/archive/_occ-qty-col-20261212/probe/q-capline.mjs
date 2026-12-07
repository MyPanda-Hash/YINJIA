/**
 * 只读:找一张「金蝶还欠(未入库>0)、但已被在途单占满(占用满)」的订单行,
 * 以及一张「可用数量 > 0 且 < 超送算法算出来的上限」的行 —— 用来验证
 *   ① 全部占用仍照样拦(状态列 + 可送上限 0)
 *   ② 可送上限不再被可用量封顶(revert 后的口径)
 * 用法:node q-capline.mjs [base] [订单号...]
 */
const BASE = process.argv[2] || 'http://36.140.66.163:8090'
const POS = process.argv.slice(3)

const login = await (await fetch(BASE + '/api/auth/login', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ userName: 'admin', password: '123456', factory: 'YJ' }),
})).json()
const token = login?.data?.token
if (!token) { console.log('[login] FAILED'); process.exit(1) }
const auth = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }

const num = (v) => (v === null || v === undefined || v === '' ? NaN : Number(v))

for (const PO of POS) {
  const r = await fetch(BASE + '/api/px/batchFlow/lines', {
    method: 'POST', headers: auth,
    body: JSON.stringify({ sourcePanel: 'PU_ORDER', targetPanel: 'QC_RECV', sourceNo: PO }),
  })
  const j = await r.json().catch(() => null)
  const lines = j?.data?.lines || []
  const hits = lines.filter((l) => num(l.在途占用数量) > 0 || num(l.可用数量) > 0)
  console.log(`\n== ${PO} HTTP ${r.status} lines=${lines.length} ==`)
  for (const l of hits) {
    const over = Math.round((num(l.数量) * 1.05 - num(l.已送数量)) * 100) / 100
    console.log('  ' + [
      `行${l.行号}`, l.物料编码,
      `金蝶未入库=${l.金蝶未入库数量}`, `占用=${l.在途占用数量}`,
      `可用=${l.可用数量}`, `占用满=${l.占用满}`, `已完成=${l.已完成}`,
      `后端可送上限=${l.可送上限}`, `超送算法=数量x1.05-已送=${over}`,
    ].join(' '))
  }
  if (!hits.length) console.log('  (本单没有占用/可用>0 的行)')
}

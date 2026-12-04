// 2026-12-05 半成品打印/领料/自制料拍照 —— 8091 临时实例上的接口冒烟(UTF-8 干净,避免 PS 传参乱码)
const BASE = 'http://127.0.0.1:8091/api'
const DOC = 'PL2612059001'

const j = async (r) => {
  const t = await r.text()
  try { return JSON.parse(t) } catch { return { raw: t.slice(0, 400) } }
}
const login = await j(await fetch(BASE + '/auth/login', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ userName: 'admin', password: '123456' }),
}))
console.log('login.code =', login.code)
const H = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + login.data.token }
const get = async (p) => j(await fetch(BASE + p, { headers: H }))
const post = async (p, body) => j(await fetch(BASE + p, { method: 'POST', headers: H, body: JSON.stringify(body) }))

// ① 称重两件
const w1 = await post('/px/semi/print/weigh', { 混料单号: DOC, 重量: 1.5, 来源: 'MIX' })
const w2 = await post('/px/semi/print/weigh', { 混料单号: DOC, 重量: 2.25, 来源: 'MIX' })
console.log('weigh1 =', JSON.stringify(w1.data || w1))
console.log('weigh2 =', JSON.stringify(w2.data || w2))

// ② 单据口径
const doc = await get('/px/semi/print/doc?docNo=' + DOC)
const d = doc.data || {}
console.log('doc =', JSON.stringify({
  件数: d.件数, 件重合计: d.件重合计, 已打印件数: d.已打印件数, 二维码内容: d.二维码内容,
  明细: (d.明细 || []).map((p) => ({ 序号: p.序号, 重量: p.重量, 码: p.二维码内容, 打印次数: p.打印次数 })),
}))

// ③ 未打印组 / 已打印组
const open = await get('/px/semi/print/open?days=90')
console.log('open =', JSON.stringify((open.list || []).filter((x) => x.混料单号 === DOC)))
const done = await get('/px/semi/print/docs?days=90')
console.log('done.count =', (done.list || []).length)

// ④ 打标签次数留痕(件级)
const pieceId = (d.明细 || [])[0]?.行id
const printed = await post('/px/semi/print/printed', { 行id: pieceId })
console.log('printed =', JSON.stringify(printed.data || printed))

// ⑤ 半成品领料:扫码 → 提交 → 今日记录
const scan = await post('/px/semi/pick/scan', { 编码: d.产品编码, 批次号: d.批次号 || '', 二维码内容: d.二维码内容 || '' })
const s = scan.data || {}
console.log('pick.scan =', JSON.stringify({ 匹配: s.匹配, 打印记录id: s.打印记录id, 重量: s.重量, 混料单号: s.混料单号, 名称: s.半成品名称, 提示: s.提示 }))
const sub = await post('/px/semi/pick/submit', {
  明细: [{
    打印记录id: s.打印记录id, 半成品编码: d.产品编码, 半成品名称: s.半成品名称,
    规格型号: s.规格型号, 计量单位: s.计量单位, 批次号: s.批次号 || '', 重量: s.重量,
    二维码内容: s.二维码内容, 混料单号: s.混料单号, 工单号: s.工单号, 工单行号: s.工单行号,
  }],
})
console.log('pick.submit =', JSON.stringify(sub.data || sub))
const today = await get('/px/semi/pick/today')
console.log('pick.today =', JSON.stringify((today.list || []).map((x) => ({ 单号: x.单据编号, 行数: x.行数, 件重: x.件重合计 }))))

// ⑥ 件上回填了领料单号(半成品打印侧能看出这件已被领走)
const doc2 = await get('/px/semi/print/doc?docNo=' + DOC)
console.log('doc.after.pick =', JSON.stringify((doc2.data.明细 || []).map((p) => ({ 序号: p.序号, 领料单号: p.领料单号 }))))

// ⑦ 自制料拍照:单据清单 + 一张单的两面锚点
const sm = await get('/px/selfmade/docs')
console.log('selfmade.docs =', (sm.list || []).length, '照片字段 =', JSON.stringify(sm.照片字段))
if ((sm.list || []).length) {
  const one = await get('/px/selfmade/doc?no=' + encodeURIComponent(sm.list[0].单据编号))
  console.log('selfmade.doc =', JSON.stringify({
    单号: one.data.单据编号, 行数: one.data.行数,
    行: (one.data.明细 || []).slice(0, 3).map((r) => ({ 序号: r.序号, 子批次: r.子批次, 正锚点: r.正面锚点, 反锚点: r.反面锚点, 已拍完: r.已拍完 })),
  }))
}

// ⑧ 半成品领料记录(电脑端报表面板的口径)
const rec = await post('/px/queryFormDataList', { panelCode: 'SEMI_PICK_LIST', keyword: '', pageNo: 1, pageSize: 20, condition: {} })
console.log('SEMI_PICK_LIST 查询 =', JSON.stringify({ totalSize: rec.data?.totalSize, 首行: (rec.data?.list || [])[0] }))

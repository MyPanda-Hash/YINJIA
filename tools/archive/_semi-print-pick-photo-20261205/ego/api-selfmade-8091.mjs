// 2026-12-05 自制料制程拍照 —— 接口冒烟(8091):单据清单 / 两面锚点 / 按行上传并回填
const BASE = 'http://127.0.0.1:8091/api'
const NO = 'ZLVERIFY2601'

const j = async (r) => { const t = await r.text(); try { return JSON.parse(t) } catch { return { raw: t.slice(0, 300) } } }
const login = await j(await fetch(BASE + '/auth/login', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ userName: 'admin', password: '123456' }),
}))
const H = { Authorization: 'Bearer ' + login.data.token }
const get = async (p) => j(await fetch(BASE + p, { headers: H }))

const docs = await get('/px/selfmade/docs')
console.log('docs =', JSON.stringify((docs.list || []).map((d) => ({ 单号: d.单据编号, 材料: d.材料名, 行数: d.行数, 完成: d.完成行数, 状态: d.状态 }))))

const doc = await get('/px/selfmade/doc?no=' + NO)
const d = doc.data || {}
console.log('doc =', JSON.stringify({
  单号: d.单据编号, 材料名: d.材料名, 主批次: d.主批次, 行数: d.行数, 完成行数: d.完成行数,
  行: (d.明细 || []).map((r) => ({ 序号: r.序号, 子批次: r.子批次, 正锚点: r.正面锚点, 反锚点: r.反面锚点, 有正面: r.有正面, 有反面: r.有反面 })),
}))

const first = (d.明细 || [])[0]
if (!first) { console.log('no detail rows'); process.exit(0) }

// 1x1 PNG(验证"按行附件"链路:上传 → yj_attachment → 回填 rd_selfmade_detail.正面照片)
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)
async function upload(field, name) {
  const fd = new FormData()
  fd.append('file', new Blob([png], { type: 'image/png' }), name)
  fd.append('panelCode', 'RD_SELFMADE')
  fd.append('docNo', NO)
  fd.append('field', field)
  return j(await fetch(BASE + '/attachment/upload', { method: 'POST', headers: H, body: fd }))
}
const up1 = await upload(first.正面锚点, 'verify-front.png')
console.log('upload.front =', JSON.stringify({ names: up1.data?.names, files: (up1.data?.files || []).map((f) => f.fileName) }))
const up2 = await upload(first.反面锚点, 'verify-back.png')
console.log('upload.back  =', JSON.stringify({ names: up2.data?.names }))

const doc2 = await get('/px/selfmade/doc?no=' + NO)
const r0 = (doc2.data.明细 || [])[0]
console.log('detail.after =', JSON.stringify({ 序号: r0.序号, 正面照片: r0.正面照片, 反面照片: r0.反面照片, 有正面: r0.有正面, 有反面: r0.有反面, 已拍完: r0.已拍完 }))
const docs2 = await get('/px/selfmade/docs')
console.log('docs.after =', JSON.stringify((docs2.list || []).filter((x) => x.单据编号 === NO)))

// 重拍 = 删掉该面再传(验证"拍错修改"通道)
const listFront = await get('/attachment/list?panelCode=RD_SELFMADE&docNo=' + NO + '&field=' + encodeURIComponent(first.正面锚点))
const ids = (listFront.data || []).map((f) => f.id)
console.log('front.attachments =', JSON.stringify(ids))
for (const id of ids) {
  const del = await j(await fetch(BASE + '/attachment/delete', {
    method: 'POST', headers: { ...H, 'Content-Type': 'application/json' }, body: JSON.stringify({ id }),
  }))
  console.log('delete', id, '=', JSON.stringify(del.data?.names ?? del))
}
const doc3 = await get('/px/selfmade/doc?no=' + NO)
const r1 = (doc3.data.明细 || [])[0]
console.log('detail.after.delete =', JSON.stringify({ 正面照片: r1.正面照片, 有正面: r1.有正面, 已拍完: r1.已拍完 }))

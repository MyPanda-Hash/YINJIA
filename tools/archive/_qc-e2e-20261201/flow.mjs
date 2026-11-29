// 2026-12-01 全链路复跑(服务器 · 测试库 YJ_TEST)
// 采购订单 → 送料暂收单 → 来料检验单 → 检验数据记录(不合格) → 不合格品处理单(来料) → 回填特采 → 采购入库单
// 用法: node flow.mjs <step>
//   step1 po       造采购订单并审核
//   step2 recv     由采购订单生送料暂收单并审核
//   step3 insp     由暂收单生来料检验单,填合格/不合格数量
//   step4 rec      造检验数据记录(结论=不合格)+ 提交/审批通过 → 自动生成处理单
//   step5 tc       处理单提交 + 两级审批通过(回填检验单特采)
//   step6 audit    检验单审核 → 按特采分流入库
//   clean          删除本次造的全部单据
import { readFileSync, writeFileSync, existsSync } from 'node:fs'

const BASE = 'http://36.140.66.163:8090'
const STATE = new URL('./flow-state.json', import.meta.url)
const st = existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : {}
const save = () => writeFileSync(STATE, JSON.stringify(st, null, 2), 'utf8')

const login = await (await fetch(BASE + '/api/auth/login', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ userName: 'admin', password: '123456', factory: 'YJ_TEST' }),
})).json()
const token = login.data.token
const post = async (u, b) => (await fetch(BASE + u, {
  method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
  body: JSON.stringify(b || {}),
})).json()
const get = async (u) => (await fetch(BASE + u, { headers: { Authorization: `Bearer ${token}` } })).json()
const btn = async (panel, name, formData, buttonParam = {}) =>
  post('/api/px/callButton', { panelCode: panel, buttonName: name, formData, buttonParam })
const rowsOf = (r) => r?.data?.list || []

const SUPPLIER = '福建鑫恒碳业有限公司'
const MAT = { code: 'YJ-XH-002', name: '鑫恒酸洗（80-250）', unit: 'kg', wh: '恒亿仓' }

const step = process.argv[2]

if (step === 'step1') {
  const SUPPLIER_CODE = 'YJ-XH'

  const form = {
    单据日期: '2026-11-29',
    供应商: SUPPLIER,
    供应商编码: SUPPLIER_CODE,
    币种: '人民币',
    汇率: 1,
    交货日期: '2026-11-29',
    数据来源: 'MES',
    备注: '【造数】全链路验证 2026-12-01 待删',
    detail: {
      items: [{
        行号: '1.0000', 物料编码: MAT.code, 物料名称: MAT.name, 规格型号: '', 单位: MAT.unit,
        数量: 100, 单价: 1, 仓库: MAT.wh,
      }],
    },
  }
  const r = await btn('PU_ORDER', '保存', form)
  console.log('保存采购订单: ' + JSON.stringify(r).slice(0, 400))
  const no = r?.data?.['编号'] || r?.data?.['单据编号']
  if (!no) throw new Error('采购订单未返回单号')
  st.po = no
  save()
  const a1 = await btn('PU_ORDER', '提交审批', { 编号: no, 单据编号: no })
  const a2 = await btn('PU_ORDER', '审批通过', { 编号: no, 单据编号: no })
  console.log(`审核: 提交=${a1.code}/${a1.message} 通过=${a2.code}/${a2.message}`)
  console.log('PO=' + no)
}

if (step === 'step2') {
  const ln = await post('/api/px/batchFlow/lines', { sourcePanel: 'PU_ORDER', targetPanel: 'QC_RECV', sourceNo: st.po })
  const lines = (ln?.data?.lines || []).map((x) => ({ lineKey: x._lineKey || x.lineKey, qty: Number(x['剩余数量']) }))
  console.log('可送行: ' + JSON.stringify(ln?.data?.lines || [], null, 1).slice(0, 900))
  if (!lines.length) throw new Error('采购订单没有可送行')
  const g = await post('/api/px/batchFlow/generate', { sourcePanel: 'PU_ORDER', targetPanel: 'QC_RECV', sourceNo: st.po, lines })
  console.log('生暂收单: ' + JSON.stringify(g).slice(0, 300))
  const sl = g?.data?.['编号']
  if (!sl) throw new Error('生暂收单失败')
  st.recv = sl
  save()
  const a1 = await btn('QC_RECV', '提交审批', { 编号: sl, 单据编号: sl })
  const a2 = await btn('QC_RECV', '审批通过', { 编号: sl, 单据编号: sl })
  console.log(`暂收单审核: 提交=${a1.code}/${a1.message} 通过=${a2.code}/${a2.message}`)
  console.log('QC_RECV=' + sl)
}

if (step === 'step3') {
  const g = await btn('QC_RECV', '生成检验或入库单', { 编号: st.recv, 单据编号: st.recv })
  console.log('生检验/入库: ' + JSON.stringify(g).slice(0, 500))
  const list = (g?.data?.['生成清单']) || []
  const insp = list.find((x) => x['面板'] === 'QC_INSP')
  const inDoc = list.find((x) => x['面板'] === 'PURCHASE_IN')
  console.log('生成清单: ' + JSON.stringify(list))
  if (!insp) throw new Error('暂收单没有生成来料检验单(可能物料免检)')
  st.insp = insp['编号']
  if (inDoc) st.in = inDoc['编号']
  save()
  // 检验单:把这一行填成 合格 60 / 不合格 40
  const q = await post('/api/px/queryFormDataList', { panelCode: 'QC_INSP', condition: {}, keyword: st.insp, pageNo: 1, pageSize: 5 })
  const doc = rowsOf(q).find((x) => x['单据编号'] === st.insp)
  console.log('检验单头: ' + JSON.stringify({ 单号: doc?.['单据编号'], 状态: doc?.['单据状态'], 供应商: doc?.['供应商'] }))
  const items = (doc?.detail?.items || []).map((it) => ({ ...it, 合格数量: 60, 不合格数量: 40 }))
  console.log('检验行: ' + JSON.stringify(items).slice(0, 700))
  const sv = await btn('QC_INSP', '保存', { ...doc, detail: { items } })
  console.log('保存检验数量: ' + JSON.stringify(sv).slice(0, 300))
  console.log('QC_INSP=' + st.insp)
}

const print = (label, r) => console.log(label + ' => code=' + r?.code + ' msg=' + r?.message + ' data=' + JSON.stringify(r?.data || {}).slice(0, 300))
if (step === 'step4') {
  const today = '2026-11-29'
  const q = await post('/api/px/queryFormDataList', { panelCode: 'QC_INSP', condition: {}, keyword: st.insp, pageNo: 1, pageSize: 5 })
  const doc = rowsOf(q).find((x) => x['单据编号'] === st.insp)
  const it = (doc?.detail?.items || [])[0] || {}
  const form = {
    单据日期: today,
    物料编码: it['物料编码'] || MAT.code,
    物料名称: it['物料名称'] || MAT.name,
    物料批次: it['批次号'] || '',
    来料数量: String(it['送检数量'] || 100) + (it['计量单位'] || MAT.unit),
    计量单位: it['计量单位'] || MAT.unit,
    检验日期: today,
    检验依据: 'YJ-Q-30',
    文件编码: 'YJ-QR-96',
    来料检验单号: st.insp,
    检验结论: '不合格',
    处理意见: '【造数】让步接收(验证用)',
    detail: { items: [{ 检验项: '外观', 检测标准: '无异常', 检验方法: '目视', 结果1: '不合格', 单项判定: '不合格' }] },
  }
  const r = await btn('QC_INSP_REC', '保存', form)
  print('保存检验数据记录', r)
  const recNo = r?.data?.['编号'] || r?.data?.['单据编号']
  if (!recNo) throw new Error('检验数据记录未返回单号')
  st.rec = recNo
  save()
  const s1 = await btn('QC_INSP_REC', '提交审批', { 编号: recNo, 单据编号: recNo })
  print('记录提交审批', s1)
  const s2 = await btn('QC_INSP_REC', '审批通过', { 编号: recNo, 单据编号: recNo, 审批意见: '【造数】判不合格' })
  print('记录审批通过', s2)
  console.log('QC_INSP_REC=' + recNo)
}

if (step === 'step5') {
  const rec = rowsOf(await post('/api/px/queryFormDataList', { panelCode: 'QC_INSP_REC', condition: {}, keyword: st.rec, pageNo: 1, pageSize: 5 }))
    .find((x) => x['单据编号'] === st.rec)
  const tcNo = rec?.['不合格品处理单号']
  console.log('记录回填的处理单号 = ' + tcNo)
  if (!tcNo) throw new Error('记录上没有回填处理单号')
  st.tc = tcNo
  save()
  const tc = { 编号: tcNo, 单据编号: tcNo }
  print('处理单提交审批', await btn('QC_TC_IN', '提交审批', tc))
  print('处理单一级通过', await btn('QC_TC_IN', '审批通过', { ...tc, 审批意见: '【造数】一级同意让步接收' }))
  print('处理单二级批准', await btn('QC_TC_IN', '审批通过', { ...tc, 审批意见: '【造数】二级批准' }))
  const q = await post('/api/px/queryFormDataList', { panelCode: 'QC_INSP', condition: {}, keyword: st.insp, pageNo: 1, pageSize: 5 })
  const doc = rowsOf(q).find((x) => x['单据编号'] === st.insp)
  console.log('检验单回填: ' + JSON.stringify((doc?.detail?.items || []).map((it) => ({ 物料: it['物料编码'], 送检: it['送检数量'], 合格: it['合格数量'], 不合格: it['不合格数量'], 特采: it['特采'] }))))
}

if (step === 'step6') {
  print('检验单审核', await btn('QC_INSP', '审核', { 编号: st.insp, 单据编号: st.insp }))
  const q = await post('/api/px/queryFormDataList', { panelCode: 'PURCHASE_IN', condition: {}, pageNo: 1, pageSize: 20 })
  const ins = rowsOf(q).filter((x) => String(x['源单编号'] || '').includes(st.insp) || String(x['备注'] || '').includes(st.insp) || String(x['供应商'] || '') === '福建鑫恒碳业有限公司').slice(0, 5)
  console.log('入库单候选: ' + JSON.stringify(ins.map((x) => ({ 单号: x['单据编号'], 状态: x['单据状态'], 供应商: x['供应商'] }))))
  // 找出本次链路生成的入库单:按 来源单号/来源单据 精确匹配
  const all = rowsOf(await post('/api/px/queryFormDataList', { panelCode: 'PURCHASE_IN', condition: {}, keyword: st.tc, pageNo: 1, pageSize: 20 }))
  const byTc = all.filter((x) => JSON.stringify(x).includes(st.tc))
  console.log('按处理单号命中的入库单: ' + JSON.stringify(byTc.map((x) => ({ 单号: x['单据编号'], 状态: x['单据状态'], 来源单号: x['来源单号'], 来源单据: x['来源单据'] }))))
  const byInsp = all.filter((x) => JSON.stringify(x).includes(st.insp))
  console.log('按检验单号命中的入库单: ' + JSON.stringify(byInsp.map((x) => ({ 单号: x['单据编号'], 状态: x['单据状态'], 来源单号: x['来源单号'], 来源单据: x['来源单据'] }))))
  st.inDocs = [...new Set([...byTc, ...byInsp].map((x) => x['单据编号']))]
  save()
  console.log('PURCHASE_IN=' + JSON.stringify(st.inDocs))
}

if (step === 'clean') {
  // 顺序很重要:先拆下游(入库单),再处理单(弃审会补生暂收退回单),最后检验/记录/暂收/采购
  const un = async (panel, no) => {
    const u = await btn(panel, '弃审', { 编号: no, 单据编号: no })
    console.log(`  弃审 ${panel} ${no} => ${u.code}/${u.message}`)
    return u
  }
  const rm = async (panel, no) => {
    const d = await btn(panel, '删除', { 编号: no, 单据编号: no })
    console.log(`  删除 ${panel} ${no} => ${d.code}/${d.message}`)
    return d
  }
  const findNew = async (panel, kw) => {
    const r = await post('/api/px/queryFormDataList', { panelCode: panel, condition: {}, keyword: kw, pageNo: 1, pageSize: 20 })
    return rowsOf(r).map((x) => x['单据编号'])
  }

  console.log('[1] 采购入库单(合格/特采各一张):弃审+删除')
  for (const no of ['PI-2026-11-0178', 'PI-2026-11-0179']) { await un('PURCHASE_IN', no); await rm('PURCHASE_IN', no) }

  console.log('[2] 不合格品处理单:弃审(会清特采/作废入库草稿/可能补生暂收退回单)+删除')
  await un('QC_TC_IN', st.tc)
  const rets = await findNew('QC_RETURN', st.tc)
  for (const no of rets) { console.log('  补生的暂收退回单: ' + no); await rm('QC_RETURN', no) }
  await rm('QC_TC_IN', st.tc)

  console.log('[3] 来料检验单:弃审+删除')
  await un('QC_INSP', st.insp)
  await rm('QC_INSP', st.insp)

  console.log('[4] 检验数据记录:弃审+删除')
  await un('QC_INSP_REC', st.rec)
  await rm('QC_INSP_REC', st.rec)

  console.log('[5] 送料暂收单 / 采购订单:弃审+删除')
  await un('QC_RECV', st.recv)
  await rm('QC_RECV', st.recv)
  await un('PU_ORDER', st.po)
  await rm('PU_ORDER', st.po)

  console.log('[6] 复核:各面板按本次单号/批次反查')
  for (const [panel, kw] of [['PU_ORDER', st.po], ['QC_RECV', st.recv], ['QC_INSP', st.insp], ['QC_INSP_REC', st.rec], ['QC_TC_IN', st.tc], ['PURCHASE_IN', '20261129'], ['QC_RETURN', st.tc]]) {
    console.log(`  ${panel} 残留(按 ${kw}) = ` + JSON.stringify(await findNew(panel, kw)))
  }
}



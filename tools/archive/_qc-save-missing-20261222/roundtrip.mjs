// 功能性滤效(RD_FILTER_EFF)「数据结论」保存回读验证 —— 只在测试账套(YJ_TEST => HSDZ_MES_TEST)造一张单并在结束时删除。
// 用法: node tools/archive/_qc-save-missing-20261222/roundtrip.mjs
const BASE = 'http://127.0.0.1:8090'
const MARK = 'EGO-数据结论-20261222-保存回读验证'

async function api(path, method = 'GET', body, token) {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const json = await res.json().catch(() => ({}))
  return { http: res.status, ...json }
}

const login = await api('/api/auth/login', 'POST', { userName: 'admin', password: '123456', factory: 'YJ_TEST' })
const token = login?.data?.token
if (!token) throw new Error('登录失败: ' + JSON.stringify(login).slice(0, 400))
console.log('[login] factory=YJ_TEST ok')

// 1) 新建空草稿(与前端「新增」一致:callButton 保存 formData {})
const created = await api('/api/px/callButton', 'POST', {
  panelCode: 'RD_FILTER_EFF', buttonName: '保存', formData: {}, buttonParam: {},
}, token)
console.log('[create] code=' + created.code + ' message=' + created.message + ' data=' + JSON.stringify(created.data).slice(0, 300))
const no = created?.data?.['编号'] || created?.data?.['单据编号'] || created?.data?.formNo
if (created.code !== 200 || !no) throw new Error('新建失败,无单号')
console.log('[create] docNo=' + no)

try {
  // 2) 保存:带「数据结论」(修复前 yj_field 无此字段 => labelsToCols 丢弃)
  const payload = {
    编号: no, 单据编号: no, 单据日期: '2026-12-22', 文档编号: 'YJ-PD-01', 测试主题: 'EGO-数据结论保存回读验证',
    测试负责人: 'admin', 样品数: '2', 数据结论: MARK,
    detail: { items: [] },
  }
  const saved = await api('/api/px/callButton', 'POST', {
    panelCode: 'RD_FILTER_EFF', buttonName: '保存', formData: payload, buttonParam: {},
  }, token)
  console.log('[save] code=' + saved.code + ' message=' + saved.message + ' data=' + JSON.stringify(saved.data).slice(0, 300))
  if (saved.code !== 200) throw new Error('保存失败: ' + saved.message)

  // 3) 走前端同一条读取通道回读
  const list = await api('/api/px/queryFormDataList', 'POST', {
    panelCode: 'RD_FILTER_EFF', keyword: '', condition: {}, pageNo: 1, pageSize: 200,
  }, token)
  const docs = list?.data?.list || []
  const doc = docs.find((d) => String(d['编号'] || '') === String(no))
  console.log('[read] code=' + list.code + ' total=' + (list?.data?.totalSize ?? '?') + ' found=' + !!doc)
  console.log('[read] 数据结论=' + JSON.stringify(doc ? doc['数据结论'] : null))
  const pass = !!doc && String(doc['数据结论'] || '') === MARK
  console.log('判定 = ' + (pass ? 'PASS' : 'FAIL'))
  if (!pass) process.exitCode = 2
} finally {
  // 4) 清理(仅本单)
  const del = await api('/api/px/callButton', 'POST', {
    panelCode: 'RD_FILTER_EFF', buttonName: '删除', formData: { 编号: no }, buttonParam: {},
  }, token)
  console.log('[delete] code=' + del.code + ' message=' + del.message)
}

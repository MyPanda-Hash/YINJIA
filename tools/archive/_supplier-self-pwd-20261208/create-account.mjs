/**
 * 建一个临时供应商账号(测试账套 YJ_TEST)给界面取密流程用,并把账号名打印出来。
 * 用法: node _scratch/_supplier-pwd-20261208/create-account.mjs [用户名后缀]
 */
const BASE = 'http://127.0.0.1:8090'
const suffix = process.argv[2] || String(Date.now()).slice(-6)
const USER = 'supui' + suffix
const P1 = 'Sup@123456'

async function call(path, { method = 'GET', body, token } = {}) {
  const headers = { 'Content-Type': 'application/json' }
  if (token) headers.Authorization = 'Bearer ' + token
  const r = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined })
  let json = null
  try { json = await r.json() } catch { /* ignore */ }
  return { http: r.status, body: json }
}

const adm = await call('/api/auth/login', { method: 'POST', body: { userName: 'admin', password: '123456', factory: 'YJ_TEST' } })
const at = adm.body?.data?.token
if (!at) throw new Error('admin 登录失败: ' + JSON.stringify(adm.body))
const sup = await call('/api/supplier/portal/suppliers?keyword=', { token: at })
const code = sup.body?.data?.[0]?.code
if (!code) throw new Error('测试账套没有供应商档案')
const created = await call('/api/supplier/portal/accounts/save', {
  method: 'POST', token: at,
  body: { userName: USER, supplierCode: code, realName: '界面改密探针', phone: '13900000001', password: P1, enabled: true, remark: 'ui-probe' },
})
if (created.body?.code !== 200) throw new Error('建账号失败: ' + JSON.stringify(created.body))
const list = await call('/api/supplier/portal/accounts?keyword=' + encodeURIComponent(USER), { token: at })
const acc = (list.body?.data || []).find((a) => a.userName === USER)
console.log(JSON.stringify({ user: USER, p1: P1, p2: 'Sup@654321', id: acc?.id, supplierCode: code, supplierName: acc?.supplierName }, null, 1))

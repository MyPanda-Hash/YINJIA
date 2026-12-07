/**
 * 探针:供应商账号「自己登录 + 自己改密」闭环(只用测试账套 YJ_TEST,不碰正式库)。
 * 1) admin 登录测试账套 → 建一个临时供应商账号(密码 P1)
 * 2) 供应商登录 → 错原密码改密被拒 / 新密码太短被拒 / 新旧相同被拒
 * 3) 正确改密(P1→P2) → 旧密码登录失败 / 新密码登录成功
 * 4) 供应商会话调 /api/auth/perms、/api/supplier/portal/orders 正常;调别的面板仍 403
 * 5) 删除临时账号(不留垃圾)
 * 用法: node _scratch/_supplier-pwd-20261208/api-e2e.mjs
 */
const BASE = 'http://127.0.0.1:8090'
const USER = process.env.YJ_ADMIN || 'admin'
const PASS = process.env.YJ_ADMIN_PWD || '123456'
const SUP_USER = 'sup_pwd_probe_' + Date.now().toString().slice(-6)
const P1 = 'Sup@123456'
const P2 = 'Sup@654321'

const out = {}
async function call(path, { method = 'GET', body, token } = {}) {
  const headers = { 'Content-Type': 'application/json' }
  if (token) headers.Authorization = 'Bearer ' + token
  const r = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined })
  let json = null
  try { json = await r.json() } catch { /* ignore */ }
  return { http: r.status, body: json }
}
function brief(r) { return { http: r.http, code: r.body?.code, message: r.body?.message } }
function must(cond, msg) { if (!cond) throw new Error('FAIL: ' + msg) }

async function main() {
  // 1) admin(测试账套)
  const adm = await call('/api/auth/login', { method: 'POST', body: { userName: USER, password: PASS, factory: 'YJ_TEST' } })
  out.adminLogin = brief(adm)
  const at = adm.body?.data?.token
  must(at, 'admin 登录测试账套失败')
  must(adm.body?.data?.user?.canConfigSupplierAccount, 'admin 应能配置供应商账号')

  // 选一个测试账套里真实存在的供应商编码(供应商档案 dm_gf)
  const sup = await call('/api/supplier/portal/suppliers?keyword=', { token: at })
  const code = sup.body?.data?.[0]?.code
  out.supplierSample = { count: sup.body?.data?.length, code }
  must(code, '测试账套没有供应商档案,无法建账号')

  // 2) 建临时供应商账号
  const created = await call('/api/supplier/portal/accounts/save', {
    method: 'POST', token: at,
    body: { userName: SUP_USER, supplierCode: code, realName: '改密探针', phone: '13900000000', password: P1, enabled: true, remark: 'probe' },
  })
  out.createAccount = brief(created)
  must(created.body?.code === 200, '新建供应商账号失败')

  let list = await call('/api/supplier/portal/accounts?keyword=' + encodeURIComponent(SUP_USER), { token: at })
  const acc = (list.body?.data || []).find((a) => a.userName === SUP_USER)
  must(acc, '新账号未出现在供应商账号列表')
  out.accountRow = { id: acc.id, userName: acc.userName, supplierCode: acc.supplierCode, enabled: acc.enabled, hasRealName: !!acc.realName }

  try {
    // 3) 供应商自己登录
    const login1 = await call('/api/auth/login', { method: 'POST', body: { userName: SUP_USER, password: P1, factory: 'YJ_TEST' } })
    out.supplierLogin = brief(login1)
    const st = login1.body?.data?.token
    must(st, '供应商用初始密码登录失败')
    const u = login1.body?.data?.user || {}
    out.supplierSession = { roleCode: u.roleCode, supplierCode: u.supplierCode, visiblePanels: u.visiblePanels, isAdmin: u.isAdmin }
    must(u.supplierCode === code, '登录响应没有带出绑定的供应商编码')

    // 4) 改密:三种非法输入必须被拒
    out.rejectWrongOld = brief(await call('/api/auth/changePassword', { method: 'POST', token: st, body: { old: 'wrong-old', next: P2 } }))
    out.rejectShort = brief(await call('/api/auth/changePassword', { method: 'POST', token: st, body: { old: P1, next: '123' } }))
    out.rejectSame = brief(await call('/api/auth/changePassword', { method: 'POST', token: st, body: { old: P1, next: P1 } }))
    must(out.rejectWrongOld.code !== 200, '错原密码应被拒')
    must(out.rejectShort.code !== 200, '太短的新密码应被拒')
    must(out.rejectSame.code !== 200, '新旧相同应被拒')

    // 5) 正确改密
    const changed = await call('/api/auth/changePassword', { method: 'POST', token: st, body: { old: P1, next: P2 } })
    out.changeOk = brief(changed)
    must(changed.body?.code === 200, '供应商自助改密失败')

    // 6) 旧密码失效 / 新密码可登录
    out.oldPasswordAfterChange = brief(await call('/api/auth/login', { method: 'POST', body: { userName: SUP_USER, password: P1, factory: 'YJ_TEST' } }))
    const login2 = await call('/api/auth/login', { method: 'POST', body: { userName: SUP_USER, password: P2, factory: 'YJ_TEST' } })
    out.newPasswordAfterChange = brief(login2)
    must(out.oldPasswordAfterChange.code !== 200, '改密后旧密码仍可登录')
    must(login2.body?.code === 200, '改密后新密码登录失败')

    // 7) 改密后新会话:门户接口可用、其它面板仍 403
    const st2 = login2.body?.data?.token
    const me = await call('/api/supplier/portal/me', { token: st2 })
    out.portalMe = { http: me.http, code: me.body?.code, supplierCode: me.body?.data?.supplierCode }
    const orders = await call('/api/supplier/portal/orders?pageSize=1', { token: st2 })
    out.portalOrders = { http: orders.http, code: orders.body?.code, total: orders.body?.data?.total }
    const other = await call('/api/sys/menu/tree', { token: st2 })
    out.otherApiBlocked = brief(other)
    must(other.body?.code === 403, '供应商会话仍能调其它接口(应为 403)')
  } finally {
    // 8) 清理临时账号
    if (acc?.id) {
      const del = await call('/api/supplier/portal/accounts/' + acc.id, { method: 'DELETE', token: at })
      out.cleanup = brief(del)
      list = await call('/api/supplier/portal/accounts?keyword=' + encodeURIComponent(SUP_USER), { token: at })
      out.accountGone = (list.body?.data || []).length === 0
    }
  }
  out.RESULT = 'PASS'
}

main().then(() => console.log(JSON.stringify(out, null, 1)))
  .catch((e) => { out.RESULT = 'FAIL'; out.error = String(e.message || e); console.log(JSON.stringify(out, null, 1)); process.exitCode = 1 })

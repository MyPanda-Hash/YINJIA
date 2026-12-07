const BASE = 'http://127.0.0.1:8090'
const call = async (p, o = {}) => { const h = { 'Content-Type': 'application/json' }; if (o.token) h.Authorization = 'Bearer ' + o.token; const r = await fetch(BASE + p, { method: o.method || 'GET', headers: h, body: o.body ? JSON.stringify(o.body) : undefined }); return { http: r.status, body: await r.json().catch(() => null) } }
const adm = await call('/api/auth/login', { method: 'POST', body: { userName: 'admin', password: '123456', factory: 'YJ_TEST' } })
const at = adm.body?.data?.token
const list = await call('/api/supplier/portal/accounts?keyword=supui0101', { token: at })
const acc = (list.body?.data || [])[0]
if (!acc) { console.log(JSON.stringify({ cleaned: true, note: '账号已不存在' })); process.exit(0) }
const del = await call('/api/supplier/portal/accounts/' + acc.id, { method: 'DELETE', token: at })
const after = await call('/api/supplier/portal/accounts?keyword=supui0101', { token: at })
console.log(JSON.stringify({ deleted: del.body, remain: (after.body?.data || []).length }, null, 1))

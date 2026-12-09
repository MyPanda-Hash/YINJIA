// round-03:查为什么 0 行 —— 看登录工厂 + 直接打接口
const task = await taskSpace('supplier-delivery-note-20261215')
const page = task.page('p1')
const out = await page.evaluate(async () => {
  const tk = localStorage.getItem('mes_token')
  const headers = { Authorization: 'Bearer ' + tk }
  const r = await fetch('/api/supplier/portal/deliveryNotes?pageNo=1&pageSize=20', { headers })
  const text = await r.text()
  let j = null
  try { j = JSON.parse(text) } catch (e) { /* html */ }
  const r2 = await fetch('/api/auth/userinfo', { headers })
  const u = await r2.text()
  const r3 = await fetch('/api/supplier/portal/me', { headers })
  const me = await r3.text()
  return {
    factory: (document.querySelector('.topbar .factory, .tb-factory, [class*="factory"]') || {}).textContent || '',
    bodyHead: (document.body.innerText || '').slice(0, 160).replace(/\s+/g, ' '),
    apiStatus: r.status,
    apiBody: j ? JSON.stringify(j).slice(0, 600) : text.slice(0, 200),
    userinfo: u.slice(0, 200),
    me: me.slice(0, 200),
  }
})
console.log(JSON.stringify(out, null, 2))

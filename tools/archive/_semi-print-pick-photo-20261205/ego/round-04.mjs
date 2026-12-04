// round-04:查「半成品打印列表页显示 0」—— 在页面上下文里直接打接口,看后端到底给了什么
const HOST = 'http://127.0.0.1:8091'
const task = await taskSpace('semi-print-pick-photo-20261205')
const page = task.page('p1')

await page.goto(HOST + '/#/panelx/list/MOBILE_SEMI_PRINT', { timeout: 60000 })
await page.waitForTimeout(3000)

const probe = await page.evaluate(async () => {
  const token = localStorage.getItem('mes_token')
  const h = token ? { Authorization: 'Bearer ' + token } : {}
  const out = { hasToken: !!token }
  for (const p of ['/api/px/semi/print/open?keyword=&days=90', '/api/px/semi/print/open', '/api/px/semi/print/docs?keyword=&days=90']) {
    try {
      const r = await fetch(p, { headers: h })
      const t = await r.text()
      out[p] = { status: r.status, body: t.slice(0, 500) }
    } catch (e) { out[p] = 'ERR ' + e.message }
  }
  // 页面里的 Vue 实例状态(失败提示条)
  out.errText = (document.querySelector('.ms-err') || {}).textContent?.trim() || ''
  return out
})
console.log('probe =', JSON.stringify(probe, null, 1))
await task.finish({ keep: [] })

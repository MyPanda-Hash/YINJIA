// round-15: 直接打一次列表接口,看是 500 还是空数据(判断"列表 0 条"是谁的锅)
const task = await taskSpace('qc-tcin-paper-20261203')
const page = task.page('p1')
const sleep = (ms) => page.waitForTimeout(ms)

console.log('API:', JSON.stringify(await page.evaluate(async () => {
  const token = localStorage.getItem('mes_token') || ''
  const tryFetch = async (url, opts) => {
    try {
      const r = await fetch(url, { headers: { Accept: 'application/json', Authorization: 'Bearer ' + token, ...(opts || {}) } })
      const text = await r.text()
      return { url, status: r.status, body: text.slice(0, 300) }
    } catch (e) { return { url, err: String(e) } }
  }
  return {
    docs: await tryFetch('/api/px/queryDocs?panelCode=QC_TC_IN&page=1&pageSize=5'),
    meta: await tryFetch('/api/px/meta?panelCode=QC_TC_IN'),
  }
}, null), null, 1))
console.log('DONE')

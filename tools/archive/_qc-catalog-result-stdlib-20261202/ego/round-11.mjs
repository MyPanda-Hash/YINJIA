const task = await taskSpace('qc-catalog-result-20261202')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/QC_CATALOG', { timeout: 40000 })
await page.waitForTimeout(3000)
const out = await page.evaluate(async () => {
  const token = localStorage.getItem('mes_token')
  const call = async (qualified) => {
    const r = await fetch('/api/px/callButton', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ panelCode: 'QC_CATALOG', buttonName: '完成', formData: { id: 3, 是否合格: qualified }, buttonParam: {}, view: 'role' }),
    })
    return { http: r.status, text: (await r.text()).slice(0, 400) }
  }
  return { blank: await call(''), filled: await call('合格') }
})
console.log(JSON.stringify(out, null, 2))
await task.finish({ keep: [] })

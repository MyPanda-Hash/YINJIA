// 轮 10:给了判定后必须越过「必填」闸、停在下一道校验(挂靠单据未审批) —— 证明必填不是"永远拒绝"
// 选 id=3 这行:检验单 IJ-2026-09-0134 无 yj_doc_status 行、JYSJ-2026-09-0024 shr 为空 ⇒ 两道挂靠校验都不过,不会写库
const task = await taskSpace('qc-catalog-result-20261202')
const page = task.page('p1')
const out = {}
await page.goto('http://localhost:5173/#/panelx/list/QC_CATALOG', { timeout: 40000 })
await page.waitForTimeout(3000)

out.filledPath = await page.evaluate(async () => {
  const token = localStorage.getItem('mes_token')
  const call = async (qualified) => {
    const r = await fetch('/api/px/callButton', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        panelCode: 'QC_CATALOG', buttonName: '完成',
        formData: { id: 3, 是否合格: qualified }, buttonParam: {}, view: 'role',
      }),
    })
    const j = await r.json()
    return { http: r.status, code: j.code, msg: j.msg }
  }
  return {
    blank: await call(''),
    filled: await call('合格'),
  }
})
console.log(JSON.stringify(out, null, 2))
await task.finish({ keep: [] })

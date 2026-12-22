const task = await useTaskSpace('supplier-label-by-delivery-20261222')
const page = task.page('p1')
const info = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].filter((d) => d.offsetParent !== null).pop()
  const root = dlg?.querySelector('.mlq') || dlg
  let comp = root?.__vueParentComponent || root?.__vue__ || null
  const out = { hasComp: !!comp, keys: comp ? Object.keys(comp.setupState || {}).slice(0, 80) : [] }
  if (comp?.setupState) {
    const s = comp.setupState
    out.sourcePrintNo = s.sourcePrintNo
    out.sourceFormat = s.sourceFormat
    out.supplierMode = s.supplierMode
    out.qtyOf = JSON.parse(JSON.stringify(s.qtyOf || {}))
    out.boxOf = JSON.parse(JSON.stringify(s.boxOf || {}))
    out.picked = (s.picked || []).map((r) => r.id)
    out.poPrints = (s.poPrints || []).map((r) => r['单据编号'])
  }
  return out
})
console.log(JSON.stringify(info, null, 2).slice(0, 12000))

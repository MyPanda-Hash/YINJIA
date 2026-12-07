// round-27: 单行格悬停全文(title)实测 —— 出厂检验报告 规格型号/检验结论
const task = await taskSpace('qc-paper-audit-20261204')
const page = task.page('p1')
const SPEC = '规格型号：32*112.2*250mm，外径32±0.5，内径12±0.3，长度112.2±0.5，端盖PP，密封圈硅胶 END'

await page.goto('http://localhost:5173/', { timeout: 60000 })
await page.waitForTimeout(1200)
await page.evaluate(async () => {
  const r = await fetch('/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userName: 'admin', password: '123456', factory: 'YJ_TEST' }),
  })
  const j = await r.json()
  localStorage.setItem('mes_token', j.data.token)
  localStorage.setItem('mes_user', JSON.stringify(j.data.user))
  localStorage.setItem('mes_factory', JSON.stringify({ code: 'YJ_TEST', name: 'YINJIA-MES·测试库' }))
})
await page.goto('http://localhost:5173/#/dashboard', { timeout: 60000 })
await page.waitForTimeout(600)
await page.reload()
await page.waitForTimeout(4500)
await page.goto('http://localhost:5173/#/panelx/list/QC_OQC_REPORT', { timeout: 60000 })
await page.waitForTimeout(6500)
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.approval-side .as-side-btn')].find((el) => (el.textContent || '').trim() === '新增')
  if (btn) btn.click()
})
await page.waitForTimeout(4500)

await page.evaluate((SPEC) => {
  const inst = document.querySelector('.oqc-sheet').__vueParentComponent
  const head = inst.props.head
  head['规格型号'] = SPEC
  head['检验结论'] = SPEC
  inst.emit && inst.emit('dirty')
}, SPEC)
await page.waitForTimeout(900)

const out = await page.evaluate(() => {
  const res = []
  for (const tr of document.querySelectorAll('.oqc-head tr')) {
    for (const td of tr.children) {
      const inp = td.querySelector('input')
      if (!inp) continue
      const wrap = td.querySelector('.el-input')
      res.push({
        td: (td.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 8),
        value: (inp.value || '').slice(0, 30),
        title: (inp.getAttribute('title') || '').slice(0, 40),
        wrapperTitle: wrap ? (wrap.getAttribute('title') || '').slice(0, 40) : null,
        hasTitle: !!inp.getAttribute('title'),
      })
    }
  }
  const v = document.querySelector('.oqc-sum-row .el-input')
  return { head: res, verdictTitle: v ? (v.getAttribute('title') || '').slice(0, 40) : null }
})
console.log(JSON.stringify(out, null, 2))

// 清理
await page.waitForTimeout(300)
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.approval-side .as-side-btn')].find((el) => (el.textContent || '').trim() === '删除')
  if (btn) btn.click()
})
await page.waitForTimeout(900)
await page.evaluate(() => {
  const box = document.querySelector('.el-message-box')
  const b = box && [...box.querySelectorAll('button')].find((x) => /确定|删除|确认/.test((x.textContent || '').trim()))
  if (b) b.click()
})
await page.waitForTimeout(2200)
await task.finish({ keep: [] })


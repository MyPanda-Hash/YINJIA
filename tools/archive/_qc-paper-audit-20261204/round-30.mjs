// round-30: BHC 产品规格 title 为空的原因(强制 re-render 后再看)
const task = await taskSpace('qc-paper-audit-20261204')
const page = task.page('p1')

await page.goto('http://localhost:5173/', { timeout: 60000 })
await page.waitForTimeout(1200)
await page.evaluate(async () => {
  const r = await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ userName: 'admin', password: '123456', factory: 'YJ_TEST' }) })
  const j = await r.json()
  localStorage.setItem('mes_token', j.data.token)
  localStorage.setItem('mes_user', JSON.stringify(j.data.user))
  localStorage.setItem('mes_factory', JSON.stringify({ code: 'YJ_TEST', name: 'YINJIA-MES·测试库' }))
})
await page.goto('http://localhost:5173/#/dashboard', { timeout: 60000 })
await page.waitForTimeout(500)
await page.reload()
await page.waitForTimeout(4500)
await page.goto('http://localhost:5173/#/panelx/list/QC_BHC', { timeout: 60000 })
await page.waitForTimeout(6500)
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.approval-side .as-side-btn')].find((el) => (el.textContent || '').trim() === '新增')
  if (btn) btn.click()
})
await page.waitForTimeout(4500)

const step1 = await page.evaluate(() => {
  const inst = document.querySelector('.approval-sheet').__vueParentComponent
  inst.props.head['产品规格'] = 'SPEC-LONG-32*112.2*250mm-END'
  inst.emit && inst.emit('dirty')
  return { headSpec: inst.props.head['产品规格'] }
})
await page.waitForTimeout(800)
const step2 = await page.evaluate(() => {
  const els = [...document.querySelectorAll('.approval-sheet input')]
  const hit = els.find((x) => (x.value || '').includes('SPEC-LONG'))
  const qv = hit && hit.closest('.q-value')
  return { title: hit?.getAttribute('title'), qvTitle: qv?.getAttribute('title'), html: qv ? qv.innerHTML.slice(0, 160) : null }
})
// 强制重渲染
await page.evaluate(() => {
  const inst = document.querySelector('.approval-sheet').__vueParentComponent
  inst.proxy && inst.proxy.$forceUpdate && inst.proxy.$forceUpdate()
})
await page.waitForTimeout(800)
const step3 = await page.evaluate(() => {
  const els = [...document.querySelectorAll('.approval-sheet input')]
  const hit = els.find((x) => (x.value || '').includes('SPEC-LONG'))
  return { title: hit?.getAttribute('title'), headSpec: document.querySelector('.approval-sheet')?.__vueParentComponent?.props?.head?.['产品规格'] }
})
console.log(JSON.stringify({ step1, step2, step3 }, null, 2))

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

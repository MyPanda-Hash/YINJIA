// round-26: 检验委托单 备注/检验项目及要求(固定 rows 文本域)打印复测
import fs from 'node:fs'

const OUT = 'D:/workspace/yinjia/_scratch/ego-qc-paper-audit-20261204'
const task = await taskSpace('qc-paper-audit-20261204')
const page = task.page('p1')
const TEXT = ('委托单位要求按 GB/T 5750-2023 全项检测，样品为家用净水器复合滤芯，需做浸泡试验与卫生安全项目；'
  + '请优先安排浑浊度、臭和味、肉眼可见物、pH、耗氧量、砷、铬、铝、铅、汞、铁、锰、铜、锌 15 项，'
  + '报告需注明检测方法、检出限与判定依据。').repeat(3) + 'TAIL-COMM-600'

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
await page.goto('http://localhost:5173/#/panelx/list/INSP_COMMISSION', { timeout: 60000 })
await page.waitForTimeout(6500)
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.approval-side .as-side-btn')].find((el) => (el.textContent || '').trim() === '新增')
  if (btn) btn.click()
})
await page.waitForTimeout(4500)

await page.evaluate((TEXT) => {
  const inst = document.querySelector('.ic-sheet').__vueParentComponent
  const head = inst.props.head
  head['备注'] = TEXT
  head['检验项目及要求'] = TEXT
  inst.emit && inst.emit('dirty')
}, TEXT)
await page.waitForTimeout(800)

await page.evaluate(() => document.body.classList.add('approval-printing'))
await page.waitForTimeout(800)
const pdf = await page.cdp('Page.printToPDF', { printBackground: true, preferCSSPageSize: true })
fs.writeFileSync(OUT + '/commission-fixed.pdf', Buffer.from(pdf.data, 'base64'))
await page.evaluate(() => document.body.classList.remove('approval-printing'))
const txt = fs.readFileSync(OUT + '/commission-fixed.pdf').toString('latin1')
console.log('pages', (txt.match(/\/Type\s*\/Page[^s]/g) || []).length)

await page.waitForTimeout(400)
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

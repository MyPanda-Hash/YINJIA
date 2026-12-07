// round-21: 不合格品处理单 长正文(600 字、约 10 行)在草稿态打印时是否被 3 行文本域截断
import fs from 'node:fs'

const OUT = 'D:/workspace/yinjia/_scratch/ego-qc-paper-audit-20261204'
const task = await taskSpace('qc-paper-audit-20261204')
const page = task.page('p1')

const BODY = ('注塑工序连续出现端盖压装不到位，拆检 120 支发现 9 支端盖轴向间隙超差（0.8~1.2mm，标准≤0.5mm），'
  + '集中在 2# 机台模腔 3/4，初步判断为模温波动与压装气缸压力不足叠加所致。已停线复测模温、校准压装压力并更换密封圈，'
  + '返工 9 支后复检合格；对同批次其余 300 支全检，未再发现同类问题。').repeat(3) + 'TAIL-MARK-600'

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
await page.goto('http://localhost:5173/#/panelx/list/QC_BHC', { timeout: 60000 })
await page.waitForTimeout(6500)

await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.approval-side .as-side-btn')].find((el) => (el.textContent || '').trim() === '新增')
  if (btn) btn.click()
})
await page.waitForTimeout(4500)

const set = await page.evaluate((BODY) => {
  const el = document.querySelector('.approval-sheet')
  const inst = el.__vueParentComponent
  const head = inst.props.head
  head['问题描述'] = BODY
  head['客户名称'] = '华实创新（惠州）科技有限公司深圳分公司龙岗办事处'
  inst.emit && inst.emit('dirty')
  const areas = [...document.querySelectorAll('.approval-sheet textarea')]
  const ta = areas.find((x) => (x.value || '').includes('TAIL-MARK-600'))
  return {
    len: BODY.length,
    areas: areas.length,
    rows: ta ? ta.rows : null,
    clientH: ta ? ta.clientHeight : null,
    scrollH: ta ? ta.scrollHeight : null,
    clipped: ta ? ta.scrollHeight > ta.clientHeight : null,
  }
}, BODY)
await page.waitForTimeout(800)
console.log('SET', JSON.stringify(set))

await page.evaluate(() => document.body.classList.add('approval-printing'))
await page.waitForTimeout(800)
const pdf = await page.cdp('Page.printToPDF', { printBackground: true, preferCSSPageSize: true })
fs.writeFileSync(OUT + '/bhc-long.pdf', Buffer.from(pdf.data, 'base64'))
await page.evaluate(() => document.body.classList.remove('approval-printing'))

// 删除草稿
await page.waitForTimeout(400)
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.approval-side .as-side-btn')].find((el) => (el.textContent || '').trim() === '删除')
  if (btn) btn.click()
})
await page.waitForTimeout(1000)
await page.evaluate(() => {
  const box = document.querySelector('.el-message-box')
  const b = box && [...box.querySelectorAll('button')].find((x) => /确定|删除|确认/.test((x.textContent || '').trim()))
  if (b) b.click()
})
await page.waitForTimeout(2500)
await task.finish({ keep: [] })

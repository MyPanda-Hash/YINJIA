// round-22: 出厂检验报告 草稿态到底是「输入框」还是「只读文本」,长文本在哪一步被截
import fs from 'node:fs'

const OUT = 'D:/workspace/yinjia/_scratch/ego-qc-paper-audit-20261204'
const task = await taskSpace('qc-paper-audit-20261204')
const page = task.page('p1')

async function login() {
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
}

await login()

const before = await page.evaluate(() => {
  const el = document.querySelector('.oqc-sheet')
  const inst = el.__vueParentComponent
  const tds = [...document.querySelectorAll('.oqc-head tr')].map((tr) => [...tr.children].map((td) => ({
    t: (td.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 12),
    ctl: td.querySelector('input') ? 'INPUT' : (td.querySelector('textarea') ? 'TEXTAREA' : (td.querySelector('.oqc-ro') ? 'SPAN(oqc-ro)' : '?')),
    roWS: (() => { const s = td.querySelector('.oqc-ro'); return s ? getComputedStyle(s).whiteSpace : null })(),
    roOverflow: (() => { const s = td.querySelector('.oqc-ro'); return s ? getComputedStyle(s).overflow : null })(),
  })))
  return { editable: inst.props.editable, status: (document.querySelector('.approval-side')?.innerText || '').replace(/\s+/g, ' ').slice(0, 30), tds }
})
console.log('BEFORE', JSON.stringify(before, null, 2))

const SPEC = '规格型号：32*112.2*250mm，外径32±0.5，内径12±0.3，长度112.2±0.5，端盖PP，密封圈硅胶 END'
const VERDICT = ('经检验，本批产品外观、尺寸、性能均符合《出货检验计划》要求，判定合格，准予出厂。'
  + '检验依据：GB/T 5750-2023；抽样方案：GB/T 2828.1 一般检验水平 II；END-VERDICT').repeat(2)
const CUST = '华实创新（惠州）科技有限公司深圳分公司龙岗办事处'
const set = await page.evaluate(({ SPEC, VERDICT, CUST }) => {
  const el = document.querySelector('.oqc-sheet')
  const inst = el.__vueParentComponent
  const head = inst.props.head
  head['规格型号'] = SPEC
  head['检验结论'] = VERDICT
  head['客户名称'] = CUST
  inst.emit && inst.emit('dirty')
  return { editable: inst.props.editable }
}, { SPEC, VERDICT, CUST })
await page.waitForTimeout(1200)

const after = await page.evaluate(() => {
  const tds = [...document.querySelectorAll('.oqc-head tr')].map((tr) => [...tr.children].map((td) => {
    const inp = td.querySelector('input')
    const span = td.querySelector('.oqc-ro')
    const ctl = inp || span
    return {
      t: (td.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 10),
      tag: inp ? 'INPUT' : (span ? 'SPAN' : (td.querySelector('textarea') ? 'TEXTAREA' : '?')),
      ctlW: ctl ? Math.round(ctl.getBoundingClientRect().width) : null,
      scrollW: inp ? inp.scrollWidth : null,
      clientW: inp ? inp.clientWidth : null,
      ws: ctl ? getComputedStyle(ctl).whiteSpace : null,
      tdH: Math.round(td.getBoundingClientRect().height),
    }
  }))
  const verdictTd = [...document.querySelectorAll('.oqc-sum-row td')][0]
  const vi = verdictTd?.querySelector('input')
  return {
    tds,
    verdict: vi ? { tag: 'INPUT', clientW: vi.clientWidth, scrollW: vi.scrollWidth } : { tag: verdictTd?.querySelector('.oqc-ro') ? 'SPAN' : '?' },
  }
})
console.log('AFTER', JSON.stringify({ set, after }, null, 2))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) {}
await page.screenshot({ path: OUT + '/oqc-screen-long.png', fullPage: true })

await page.evaluate(() => document.body.classList.add('approval-printing'))
await page.waitForTimeout(800)
const pdf = await page.cdp('Page.printToPDF', { printBackground: true, preferCSSPageSize: true })
fs.writeFileSync(OUT + '/oqc-long.pdf', Buffer.from(pdf.data, 'base64'))
await page.evaluate(() => document.body.classList.remove('approval-printing'))

// 清理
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

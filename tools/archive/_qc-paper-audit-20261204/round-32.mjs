// round-32: 单行长文本改多行后,打印是否完整(OQC / 委托单 / BHC 产品规格)
import fs from 'node:fs'

const OUT = 'D:/workspace/yinjia/_scratch/ego-qc-paper-audit-20261204'
const task = await taskSpace('qc-paper-audit-20261204')
const page = task.page('p1')
const LONG = '规格型号：32*112.2*250mm，外径32±0.5，内径12±0.3，长度112.2±0.5，端盖PP，密封圈硅胶，END-LONG'

async function login() {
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
  await page.waitForTimeout(600)
  await page.reload()
  await page.waitForTimeout(4500)
}
async function add(code) {
  await page.goto(`http://localhost:5173/#/panelx/list/${code}`, { timeout: 60000 })
  await page.waitForTimeout(6500)
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('.approval-side .as-side-btn')].find((el) => (el.textContent || '').trim() === '新增')
    if (btn) btn.click()
  })
  await page.waitForTimeout(4500)
}
async function printPdf(name) {
  await page.evaluate(() => document.body.classList.add('approval-printing'))
  await page.waitForTimeout(900)
  const pdf = await page.cdp('Page.printToPDF', { printBackground: true, preferCSSPageSize: true })
  fs.writeFileSync(`${OUT}/${name}.pdf`, Buffer.from(pdf.data, 'base64'))
  await page.evaluate(() => document.body.classList.remove('approval-printing'))
  const txt = fs.readFileSync(`${OUT}/${name}.pdf`).toString('latin1')
  return (txt.match(/\/Type\s*\/Page[^s]/g) || []).length
}
async function del() {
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
}

await login()

// OQC
await add('QC_OQC_REPORT')
await page.evaluate((LONG) => {
  const inst = document.querySelector('.oqc-sheet').__vueParentComponent
  const h = inst.props.head
  h['客户名称'] = '华实创新（惠州）科技有限公司深圳分公司龙岗办事处-END-CUST'
  h['规格型号'] = LONG
  h['检验结论'] = LONG + LONG
  inst.emit && inst.emit('dirty')
}, LONG)
await page.waitForTimeout(800)
console.log('oqc pages', await printPdf('oqc-fixed2'))
await del()

// 委托单
await add('INSP_COMMISSION')
await page.evaluate((LONG) => {
  const inst = document.querySelector('.ic-sheet').__vueParentComponent
  const h = inst.props.head
  h['委托单位地址'] = '广东省惠州市惠阳区淡水街道白云五路88号银嘉工业园A栋3楼（END-ADDR）'
  h['检验依据'] = LONG + LONG
  inst.emit && inst.emit('dirty')
}, LONG)
await page.waitForTimeout(800)
console.log('comm pages', await printPdf('commission-fixed2'))
await del()

// BHC 产品规格(配置改成 textarea)
await add('QC_BHC')
await page.evaluate((LONG) => {
  const inst = document.querySelector('.approval-sheet').__vueParentComponent
  inst.props.head['产品规格'] = LONG
  inst.emit && inst.emit('dirty')
}, LONG)
await page.waitForTimeout(800)
console.log('bhc pages', await printPdf('bhc-spec'))
await del()

await task.finish({ keep: [] })

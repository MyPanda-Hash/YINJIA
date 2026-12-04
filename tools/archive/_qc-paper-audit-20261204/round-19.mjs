// round-19: 实测两张代表性质量单据的「长文本打印是否截断」
//   ① 出厂检验报告 QC_OQC_REPORT:抬头 规格型号 / 检验结论 是单行 input
//   ② 不合格品处理单(制程) QC_BHC:章节正文是可编辑 3 行 textarea
// 在测试账套各建一张草稿、注入带 END-MARK 的长文本 → printToPDF → 看 PDF 里有没有整段
import fs from 'node:fs'

const OUT = 'D:/workspace/yinjia/_scratch/ego-qc-paper-audit-20261204'
const SPEC = '规格型号：32*112.2*250mm，外径32±0.5，内径12±0.3，长度112.2±0.5，端盖PP，密封圈硅胶，END-MARK'
const VERDICT = '经检验，本批产品外观、尺寸、性能均符合《出货检验计划》要求，判定合格，准予出厂。END-MARK'
const DESC = '注塑工序连续出现端盖压装不到位，拆检 120 支发现 9 支端盖轴向间隙超差（0.8~1.2mm，标准≤0.5mm），集中在 2# 机台模腔 3/4，初步判断为模温波动与压装气缸压力不足叠加所致。已停线复测模温、校准压装压力并更换密封圈，返工 9 支后复检合格；后续连续三批抽检无异常，问题关闭。END-MARK'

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
}

async function openPanel(code) {
  await page.goto(`http://localhost:5173/#/panelx/list/${code}`, { timeout: 60000 })
  await page.waitForTimeout(6500)
}

async function clickAdd() {
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('.approval-side .as-side-btn')].find((el) => (el.textContent || '').trim() === '新增')
    if (btn) btn.click()
  })
  await page.waitForTimeout(4500)
}

async function printPdf(path) {
  await page.evaluate(() => document.body.classList.add('approval-printing'))
  await page.waitForTimeout(800)
  const pdf = await page.cdp('Page.printToPDF', { printBackground: true, preferCSSPageSize: true })
  fs.writeFileSync(path, Buffer.from(pdf.data, 'base64'))
  await page.evaluate(() => document.body.classList.remove('approval-printing'))
  const txt = fs.readFileSync(path).toString('latin1')
  return (txt.match(/\/Type\s*\/Page[^s]/g) || []).length
}

async function deleteDraft() {
  await page.waitForTimeout(400)
  const clicked = await page.evaluate(() => {
    const btn = [...document.querySelectorAll('.approval-side .as-side-btn')].find((el) => (el.textContent || '').trim() === '删除')
    if (btn) { btn.click(); return true }
    return false
  })
  if (!clicked) return { clicked: false }
  await page.waitForTimeout(1000)
  const ok = await page.evaluate(() => {
    const box = document.querySelector('.el-message-box')
    if (!box) return false
    const b = [...box.querySelectorAll('button')].find((x) => /确定|删除|确认/.test((x.textContent || '').trim()))
    if (b) { b.click(); return true }
    return false
  })
  await page.waitForTimeout(2500)
  return { clicked, ok }
}

await login()

// ① 出厂检验报告
await openPanel('QC_OQC_REPORT')
await clickAdd()
const oqcSet = await page.evaluate(({ SPEC, VERDICT }) => {
  const el = document.querySelector('.oqc-sheet')
  const inst = el && el.__vueParentComponent
  if (!inst) return { ok: false }
  const head = inst.props.head
  head['规格型号'] = SPEC
  head['检验结论'] = VERDICT
  head['客户名称'] = '华实创新（惠州）科技有限公司'
  head['产品名称'] = '复合阻垢炭棒滤芯（大流量型）'
  inst.emit && inst.emit('dirty')
  return { ok: true, keys: Object.keys(head).length }
}, { SPEC, VERDICT })
await page.waitForTimeout(1000)
const oqcPages = await printPdf(OUT + '/oqc-draft.pdf')
const oqcShot = OUT + '/oqc-draft.png'
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) {}
await page.screenshot({ path: oqcShot, fullPage: true })
const oqcDel = await deleteDraft()
console.log('OQC', JSON.stringify({ set: oqcSet, pages: oqcPages, del: oqcDel }))

// ② 不合格品处理单（制程）
await openPanel('QC_BHC')
await clickAdd()
const bhcSet = await page.evaluate((DESC) => {
  const el = document.querySelector('.approval-sheet')
  const inst = el && el.__vueParentComponent
  if (!inst) return { ok: false }
  const head = inst.props.head
  head['问题描述'] = DESC
  inst.emit && inst.emit('dirty')
  const ta = document.querySelector('.approval-sheet textarea')
  return { ok: true, rows: ta ? ta.rows : null, taH: ta ? Math.round(ta.getBoundingClientRect().height) : null, scrollH: ta ? ta.scrollHeight : null }
}, DESC)
await page.waitForTimeout(1000)
const bhcPages = await printPdf(OUT + '/bhc-draft.pdf')
await page.screenshot({ path: OUT + '/bhc-draft.png', fullPage: true })
const bhcDel = await deleteDraft()
console.log('BHC', JSON.stringify({ set: bhcSet, pages: bhcPages, del: bhcDel }))

await task.finish({ keep: [] })

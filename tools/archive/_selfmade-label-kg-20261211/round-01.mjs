/**
 * round-01 — 自制料标识卡「物料重量加 kg」的界面/出纸复核（2026-12-11）
 *
 * ① 录入页填 材料名 HP-12 / 主批次 261111111111 / 数量 175（照片上那张单的数）——
 *    只填不保存，右侧标识卡预览必须显示「物料重量：175 kg」；
 * ② 同一份模块出纸（printSelfmadeLabel → printInPage，window.print 打桩不弹对话框）——
 *    打印层三行里的重量行必须是「175 kg」，卡盒仍是 75×99.6mm；
 * ③ Page.printToPDF（media=print）落一份 75×100 的 PDF，供 python 抽文本/页数复核。
 */
import { mkdir, writeFile } from 'node:fs/promises'

const OUT = 'D:/workspace/yinjia/_scratch/ego-selfmade-label-kg-20261211'
await mkdir(OUT, { recursive: true })

const task = await taskSpace('selfmade-label-kg-20261211')
const page = task.page('p1')

const shot = async (name) => {
  try {
    const w = await page.cdp('Browser.getWindowForTarget', {})
    if (w && w.windowId) {
      await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
      await page.waitForTimeout(400)
    }
  } catch (e) { console.log('restore window skip: ' + e.message) }
  await page.screenshot({ path: `${OUT}/${name}` })
}

const login = async () => {
  await page.evaluate(() => {
    const setVal = (el, v) => {
      const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      s.call(el, v)
      el.dispatchEvent(new Event('input', { bubbles: true }))
      el.dispatchEvent(new Event('change', { bubbles: true }))
    }
    const ins = [...document.querySelectorAll('input')]
    const acc = ins.find((i) => (i.placeholder || '').includes('账号'))
    const pwd = ins.find((i) => (i.placeholder || '').includes('密码'))
    if (acc) setVal(acc, 'admin')
    if (pwd) setVal(pwd, '123456')
    const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
    if (btn) btn.click()
  })
  await page.waitForTimeout(4500)
}

await page.goto('http://localhost:5173/#/rd/selfmadeEntry', { timeout: 30000 })
await page.waitForTimeout(2500)
let mounted = await page.evaluate(() => !!document.querySelector('.sme-page'))
if (!mounted) {
  await login()
  await page.goto('http://localhost:5173/#/rd/selfmadeEntry', { timeout: 30000 })
  await page.waitForTimeout(3000)
  mounted = await page.evaluate(() => !!document.querySelector('.sme-page'))
}
console.log(JSON.stringify({ hash: await page.evaluate(() => location.hash), mounted }, null, 2))
if (!mounted) throw new Error('录入页没挂载(登录/路由问题)')

const filled = await page.evaluate(() => {
  const setVal = (el, v) => {
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  }
  const merges = [...document.querySelectorAll('.sme-merge')]
  const nameIn = merges[0]?.querySelector('input')
  const batchIn = merges[1]?.querySelector('input')
  const qty = document.querySelector('.sme-qty input')
  if (!nameIn || !batchIn || !qty) return { ok: false, mergeCount: merges.length }
  setVal(nameIn, 'HP-12')
  setVal(batchIn, '261111111111')
  setVal(qty, '175')
  qty.dispatchEvent(new Event('blur', { bubbles: true }))
  return { ok: true }
})
await page.waitForTimeout(1200)

const preview = await page.evaluate(() => ({
  rows: [...document.querySelectorAll('.sme-card-row')].map((el) => (el.textContent || '').replace(/\s+/g, ' ').trim()),
  weightWithUnit: (document.querySelectorAll('.sme-card-row .v')[2]?.textContent || '').trim(),
  hasKg: [...document.querySelectorAll('.sme-card-row .v')].some((el) => (el.textContent || '').includes('kg')),
  qrImgReady: (() => { const img = document.querySelector('.sme-qr-cell img'); return !!img && img.naturalWidth > 0 })(),
}))
await shot('round-01-entry-preview.png')

// 出纸：同一份模块 + 同一份 printInPage；window.print 打桩，避免真弹打印对话框
const print = await page.evaluate(async () => {
  const lib = await import('/src/business/selfmadeLabel.js')
  const printer = await import('/src/business/selfmadeLabelPrint.js')
  const label = lib.selfmadeLabelOf({ 材料名: 'HP-12', 主批次: '261111111111', 总数量: 175 })
  window.print = () => { window.__stubPrint = true }
  const ok = await printer.printSelfmadeLabel(label, { no: 'ZL-2026-12-0014' })
  const card = document.querySelector('#yj-print-host .lbl')
  const mm = (px) => +(px * 25.4 / 96).toFixed(2)
  const box = card.getBoundingClientRect()
  return {
    ok,
    stubPrint: window.__stubPrint === true,
    dataRows: lib.labelRows(label),
    qrText: label.二维码内容,
    weightRowText: (card.querySelectorAll('.row')[2]?.textContent || '').replace(/\s+/g, ' ').trim(),
    rows: [...card.querySelectorAll('.row')].map((el) => (el.textContent || '').replace(/\s+/g, ' ').trim()),
    cardMillimeters: [mm(box.width), mm(box.height)],
    qrReady: card.querySelector('img').naturalWidth > 0,
    pageRule: card.previousElementSibling.sheet.cssRules[0].cssText,
  }
})
console.log(JSON.stringify({ filled, preview, print }, null, 2))

await page.cdp('Emulation.setEmulatedMedia', { media: 'print' })
const pdf = await page.cdp('Page.printToPDF', {
  preferCSSPageSize: true, paperWidth: 75 / 25.4, paperHeight: 100 / 25.4,
  marginLeft: 0, marginRight: 0, marginTop: 0, marginBottom: 0, displayHeaderFooter: false,
})
const bytes = Buffer.from(pdf.data, 'base64')
await writeFile(`${OUT}/round-01-label-75x100.pdf`, bytes)
console.log(JSON.stringify({ pdfBytes: bytes.length }))

// 收拾打印层（window.print 被打桩，afterprint 不会来）
await page.evaluate(() => {
  document.getElementById('yj-print-host')?.remove()
  document.getElementById('yj-print-host-css')?.remove()
})
await page.cdp('Emulation.setEmulatedMedia', { media: '' })

if (!preview.hasKg) throw new Error('录入页预览没有 kg')
if (!print.weightRowText.includes('175 kg')) throw new Error('出纸重量行没有 175 kg: ' + print.weightRowText)
if (print.cardMillimeters[0] !== 75) throw new Error('卡宽不是 75mm: ' + print.cardMillimeters)

await task.finish({ keep: [] })
console.log('RESULT: OK')

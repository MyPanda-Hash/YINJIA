/**
 * round-02 — 把标识卡预览滚进视野后截一张"看得清"的图（2026-12-11）
 *
 * round-01 已验数值（物料重量：175 kg / 码内容 HP-12#261111111111#175 / 卡盒 75×99.6mm）,
 * 但整窗截图里二维码那一列被横向裁在视口外。这里把卡滚到中间，按元素矩形截一张局部图，
 * 顺带量「物料重量：175 kg」那一行有没有折行/溢出（kg 加进去后行宽仍要在 260px 列里放得下）。
 */
import { mkdir } from 'node:fs/promises'

const OUT = 'D:/workspace/yinjia/_scratch/ego-selfmade-label-kg-20261211'
await mkdir(OUT, { recursive: true })

const task = await taskSpace('selfmade-label-kg-20261211')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/rd/selfmadeEntry', { timeout: 30000 })
await page.waitForTimeout(2500)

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
  if (!nameIn || !batchIn || !qty) return false
  setVal(nameIn, 'HP-12')
  setVal(batchIn, '261111111111')
  setVal(qty, '175')
  return true
})
await page.waitForTimeout(1200)

const info = await page.evaluate(() => {
  const card = document.querySelector('.sme-card')
  if (!card) return null
  card.scrollIntoView({ block: 'center', inline: 'center' })
  const rows = [...card.querySelectorAll('.sme-card-row')].map((el) => {
    const v = el.querySelector('.v')
    return {
      text: (el.textContent || '').replace(/\s+/g, ' ').trim(),
      valueWidth: +v.getBoundingClientRect().width.toFixed(1),
      valueHeight: +v.getBoundingClientRect().height.toFixed(1),
      lineHeight: getComputedStyle(v).lineHeight,
    }
  })
  const box = card.getBoundingClientRect()
  return {
    rows,
    cardWidth: +box.width.toFixed(1),
    cardHeight: +box.height.toFixed(1),
    scrollX: window.scrollX, scrollY: window.scrollY,
  }
})
console.log(JSON.stringify({ filled, info }, null, 2))

await page.waitForTimeout(500)
const rect = await page.evaluate(() => {
  const box = document.querySelector('.sme-card').getBoundingClientRect()
  return {
    x: box.left + window.scrollX, y: box.top + window.scrollY,
    width: box.width, height: box.height,
  }
})
try {
  const shot = await page.cdp('Page.captureScreenshot', {
    format: 'png',
    clip: { x: rect.x - 12, y: rect.y - 12, width: rect.width + 24, height: rect.height + 24, scale: 2 },
    captureBeyondViewport: true,
  })
  const { writeFile } = await import('node:fs/promises')
  await writeFile(`${OUT}/round-02-card-closeup.png`, Buffer.from(shot.data, 'base64'))
} catch (e) {
  console.log('clip screenshot failed: ' + e.message)
}

const focused = await page.evaluate(() => {
  const v = document.querySelectorAll('.sme-card-row .v')
  return [...v].map((el) => ({ text: (el.textContent || '').trim(), wrapped: el.getBoundingClientRect().height > parseFloat(getComputedStyle(el).lineHeight || '18') * 1.6 }))
})
console.log(JSON.stringify({ focused }))

await task.finish({ keep: [] })
console.log('RESULT: OK')

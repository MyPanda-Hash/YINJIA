// round-07: 8090（打包版 static）验证自制料标识卡；未登录则自动登录（优先测试库 YJ_TEST）。
const DIR = 'C:/Users/vigna/ego/selfmade-label-20261210'
const task = await taskSpace('selfmade-label-20261210')
const page = task.page('p1')

await page.goto('http://127.0.0.1:8090/#/rd/selfmadeEntry', { timeout: 60000 })
await page.waitForTimeout(4000)

let need = await page.evaluate(() => !!document.querySelector('input[placeholder*="账号"]'))
if (need) {
  // 选登录工厂（有下拉就选测试库 YJ_TEST）
  const picked = await page.evaluate(() => {
    const sel = document.querySelector('.el-select')
    if (sel) sel.click()
    return !!sel
  })
  await page.waitForTimeout(800)
  const opt = await page.evaluate(() => {
    const items = [...document.querySelectorAll('.el-select-dropdown__item')].map((el) => el.textContent.trim())
    const el = [...document.querySelectorAll('.el-select-dropdown__item')].find((x) => (x.textContent || '').includes('测试'))
    if (el) el.click()
    return items
  })
  console.log('factory options: ' + JSON.stringify(opt))
  await page.waitForTimeout(500)
  await page.evaluate(() => {
    const setVal = (el, v) => {
      const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      s.call(el, v)
      el.dispatchEvent(new Event('input', { bubbles: true }))
      el.dispatchEvent(new Event('change', { bubbles: true }))
    }
    const ins = [...document.querySelectorAll('input')]
    setVal(ins.find((i) => (i.placeholder || '').includes('账号')), 'admin')
    setVal(ins.find((i) => (i.placeholder || '').includes('密码')), '123456')
    const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
    if (btn) btn.click()
    return { picked: !!btn }
  })
  await page.waitForTimeout(5000)
}

await page.goto('http://127.0.0.1:8090/#/rd/selfmadeEntry', { timeout: 60000 })
await page.waitForTimeout(4000)

await page.evaluate(() => {
  const setVal = (el, v) => {
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  }
  const ins = [...document.querySelectorAll('input')]
  const byPh = (kw) => ins.find((i) => (i.placeholder || '').includes(kw))
  setVal(byPh('BK1-D/10'), 'BK1-D/10')
  setVal(byPh('261025'), '261025')
  setVal(byPh('25.5'), '12.5')
})
await page.waitForTimeout(2000)
const info = await page.evaluate(() => {
  let el = document.querySelector('.sme-page')
  while (el) {
    if (el.scrollWidth > el.clientWidth + 4) el.scrollLeft = el.scrollWidth
    el = el.parentElement
  }
  const card = document.querySelector('.sme-card')
  return {
    hash: location.hash,
    servedChunk: [...document.querySelectorAll('script[src]')].map((s) => s.src).filter((s) => s.includes('index-')).slice(0, 2),
    card: card ? [...card.querySelectorAll('.sme-card-row')].map((r) => (r.textContent || '').replace(/\s+/g, ' ').trim()) : null,
    hasImg: !!(card && card.querySelector('img')),
    printBtn: [...document.querySelectorAll('button')].map((b) => (b.textContent || '').trim()).filter((t) => t.includes('打印')),
  }
})
console.log(JSON.stringify(info, null, 2))
await page.waitForTimeout(400)
await page.screenshot({ path: DIR + '/round-07-8090-card.png' })

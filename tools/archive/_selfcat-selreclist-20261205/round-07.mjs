// round-07: 查询定位 + 单号跳转 + 侧栏只读按钮
const task = await taskSpace('selfcat-selreclist-20261205')
const page = task.page('p1')
const out = (o) => console.log(JSON.stringify(o, null, 2))

await page.goto('http://localhost:5173/#/panelx/list/QC_SELF_CATALOG', { timeout: 60000 })
await page.waitForTimeout(4500)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }

const side = await page.evaluate(() => [...document.querySelectorAll('.as-side-btn')].map((b) => (b.textContent || '').replace(/\s+/g, ' ').trim()))
out({ side })

// ① 打开「查询定位」
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.as-side-btn')].find((x) => (x.textContent || '').trim() === '查询定位')
  if (b) b.click()
})
await page.waitForTimeout(1200)
const dlg = await page.evaluate(() => {
  const d = document.querySelector('.header-query-dialog') || document.querySelector('.el-dialog')
  if (!d) return { open: false }
  return {
    open: true,
    items: [...d.querySelectorAll('.el-form-item')].map((it) => ({
      label: (it.querySelector('.el-form-item__label')?.innerText || '').trim(),
      ph: [...it.querySelectorAll('input')].map((i) => i.placeholder),
    })),
    buttons: [...d.querySelectorAll('button')].map((b) => (b.textContent || '').trim()),
  }
})
out({ dlg })

// ② 填 主批次=20261204 → 点查询
const filled = await page.evaluate(() => {
  const d = document.querySelector('.header-query-dialog') || document.querySelector('.el-dialog')
  if (!d) return false
  const setVal = (el, v) => {
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  }
  const item = [...d.querySelectorAll('.el-form-item')].find((it) =>
    (it.querySelector('.el-form-item__label')?.innerText || '').includes('主批次'))
  const inp = item && item.querySelector('input')
  if (!inp) return false
  setVal(inp, '20261204')
  return true
})
out({ filled })
await page.evaluate(() => {
  const d = document.querySelector('.header-query-dialog') || document.querySelector('.el-dialog')
  const b = [...(d || document).querySelectorAll('button')].find((x) => (x.textContent || '').trim() === '查询')
  if (b) b.click()
})
await page.waitForTimeout(2000)
const afterQuery = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  return {
    locateBar: document.querySelector('.cs-locate') ? txt(document.querySelector('.cs-locate')) : '',
    rows: [...document.querySelectorAll('.catalog-sheet tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map(txt)),
    toast: [...document.querySelectorAll('.el-message')].map(txt),
  }
})
out({ afterQuery })
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfcat-selreclist-20261205/round-07-locate.png', fullPage: false })

// ③ 清除定位
await page.evaluate(() => {
  const b = document.querySelector('.cs-locate-clear')
  if (b) b.click()
})
await page.waitForTimeout(800)
out({ afterClear: await page.evaluate(() => ({
  locateBar: !!document.querySelector('.cs-locate'),
  rowCount: document.querySelectorAll('.catalog-sheet tbody tr').length,
})) })

// ④ 点 检验数据记录单号 的 ↗
const clicked = await page.evaluate(() => {
  const links = [...document.querySelectorAll('.catalog-sheet .cs-link')]
  const target = links.find((l) => (l.getAttribute('title') || '').includes('跳转到该检验数据记录'))
  if (target) { target.click(); return true }
  return links.map((l) => l.getAttribute('title'))
})
out({ clicked, clickedResult: clicked })
await page.waitForTimeout(2500)
out({ afterRecordJump: await page.evaluate(() => ({ hash: location.hash })) })
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfcat-selreclist-20261205/round-07-record-jump.png', fullPage: false })
task.finish({ keep: [] })

// round-10: 查询定位（命中/未命中/清除）+ 来源单号跳转
const task = await taskSpace('selfcat-selreclist-20261205')
const page = task.page('p1')
const out = (o) => console.log(JSON.stringify(o, null, 2))

async function openCatalog() {
  await page.goto('http://localhost:5173/#/panelx/list/QC_SELF_CATALOG', { timeout: 60000 })
  await page.waitForTimeout(4200)
}
async function openLocate() {
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('.as-side-btn')].find((x) => (x.textContent || '').trim() === '查询定位')
    if (b) b.click()
  })
  await page.waitForTimeout(1000)
}
async function fillAndQuery(label, value) {
  const ok = await page.evaluate(({ label, value }) => {
    const d = [...document.querySelectorAll('.el-dialog')].find((x) => x.offsetParent !== null)
    if (!d) return 'no-dialog'
    const field = [...d.querySelectorAll('.query-dialog-field')].find((f) =>
      (f.querySelector('label')?.innerText || '').trim() === label)
    const inp = field && field.querySelector('input')
    if (!inp) return 'no-input'
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(inp, value)
    inp.dispatchEvent(new Event('input', { bubbles: true }))
    inp.dispatchEvent(new Event('change', { bubbles: true }))
    const btn = [...d.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === '查询')
    if (btn) btn.click()
    return 'ok'
  }, { label, value })
  await page.waitForTimeout(1600)
  return ok
}
const snap = () => page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  return {
    locateBar: document.querySelector('.cs-locate') ? txt(document.querySelector('.cs-locate')) : '',
    rowCount: document.querySelectorAll('.catalog-sheet tbody tr').length,
    rows: [...document.querySelectorAll('.catalog-sheet tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map(txt).join(' | ')),
    empty: document.querySelector('.cs-empty') ? txt(document.querySelector('.cs-empty')) : '',
    toast: [...document.querySelectorAll('.el-message')].map(txt),
  }
})

await openCatalog()
await openLocate()
out({ step: 'fill 主批次=20261204', fill: await fillAndQuery('主批次', '20261204') })
out({ hit: await snap() })
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfcat-selreclist-20261205/round-10-hit.png', fullPage: false })

// 清除定位
await page.evaluate(() => { const b = document.querySelector('.cs-locate-clear'); if (b) b.click() })
await page.waitForTimeout(700)
out({ afterClear: await snap() })

// 未命中
await openLocate()
out({ step: 'fill 主批次=ZZZ', fill: await fillAndQuery('主批次', 'ZZZ') })
out({ miss: await snap() })
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfcat-selreclist-20261205/round-10-miss.png', fullPage: false })

// 刷新(重置)后定位应清掉
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.as-side-btn')].find((x) => ['刷新', '查找'].includes((x.textContent || '').trim()))
  if (b) b.click()
})
await page.waitForTimeout(1500)

// 来源单号跳转
await openCatalog()
const clickedSrc = await page.evaluate(() => {
  const l = [...document.querySelectorAll('.catalog-sheet .cs-link')].find((x) => (x.getAttribute('title') || '').includes('制程记录'))
  if (l) { l.click(); return true }
  return [...document.querySelectorAll('.catalog-sheet .cs-link')].map((x) => x.getAttribute('title'))
})
await page.waitForTimeout(2600)
out({ clickedSrc, srcHash: await page.evaluate(() => location.hash) })
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfcat-selreclist-20261205/round-10-src-jump.png', fullPage: false })
task.finish({ keep: [] })

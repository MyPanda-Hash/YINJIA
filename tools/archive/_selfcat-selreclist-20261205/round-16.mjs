// round-16: 测试库（0 待检验行）空态 + 侧栏只读 + 英文走查
const task = await taskSpace('selfcat-selreclist-20261205')
const page = task.page('p1')
const out = (o) => console.log(JSON.stringify(o, null, 2))
const txt = () => page.evaluate(() => (document.body.innerText || '').replace(/\s+/g, ' '))

await page.goto('http://localhost:5173/#/panelx/list/QC_SELF_CATALOG', { timeout: 60000 })
await page.waitForTimeout(4500)
const zh = await page.evaluate(() => {
  const t = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  return {
    empty: document.querySelector('.cs-empty') ? t(document.querySelector('.cs-empty')) : '',
    side: [...document.querySelectorAll('.as-side-btn')].map(t),
    heads: [...document.querySelectorAll('.catalog-sheet thead th')].map(t),
  }
})
out({ zhEmptyState: zh })
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfcat-selreclist-20261205/round-16-empty.png', fullPage: false })

// 英文走查:mes_locale=en 后整页重载
await page.evaluate(() => localStorage.setItem('mes_locale', 'en'))
await page.evaluate(() => location.reload())
await page.waitForTimeout(5000)
const en = await page.evaluate(() => {
  const t = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  return {
    title: document.querySelector('.cs-title') ? t(document.querySelector('.cs-title')) : '',
    heads: [...document.querySelectorAll('.catalog-sheet thead th')].map(t),
    empty: document.querySelector('.cs-empty') ? t(document.querySelector('.cs-empty')) : '',
    side: [...document.querySelectorAll('.as-side-btn')].map(t),
    note: document.querySelector('.cs-note') ? t(document.querySelector('.cs-note')) : '',
  }
})
out({ catalogEnglish: en })
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfcat-selreclist-20261205/round-16-en-catalog.png', fullPage: false })

// 英文明细表
await page.goto('http://localhost:5173/#/panelx/list/QC_SELF_INSP_REC_DETAIL', { timeout: 60000 })
await page.waitForTimeout(4500)
const en2 = await page.evaluate(() => {
  const t = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  return {
    heads: [...document.querySelectorAll('.el-table__header th')].map(t).filter(Boolean),
    row: [...document.querySelectorAll('.el-table__body-wrapper tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map(t)),
  }
})
out({ detailEnglish: en2 })
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfcat-selreclist-20261205/round-16-en-detail.png', fullPage: false })

// 还原中文
await page.evaluate(() => localStorage.setItem('mes_locale', 'zh-CN'))
task.finish({ keep: [] })

const task = await taskSpace('selfmade-insp-20261204')
const page = task.page('p1')

async function pickLang(name) {
  await page.click('loc=role:button[name="切换语言"]')
  await page.waitForTimeout(500)
  await page.evaluate((txt) => {
    const items = [...document.querySelectorAll('.el-dropdown-menu__item, .el-select-dropdown__item')].filter((e) => e.offsetParent !== null)
    const it = items.find((e) => (e.textContent || '').includes(txt))
    if (it) it.click()
    return !!it
  }, name)
  await page.waitForTimeout(1800)
}

await pickLang('English')
await page.goto('http://localhost:5173/#/panelx/list/QC_SELF_INSP_REC', { timeout: 60000 })
await page.waitForTimeout(3500)
const en = await page.evaluate(() => {
  const sheet = document.querySelector('.qc-rec-sheet')
  const toolbar = document.querySelector('.px-side, .panel-side, aside')
  return {
    title: document.title,
    sheetText: sheet ? (sheet.innerText || '').replace(/\s+/g, ' ').slice(0, 900) : '(no sheet)',
    bodyTail: (document.body.innerText || '').slice(-500),
  }
})
console.log(JSON.stringify(en, null, 2))
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfmade-insp-20261204/round-20-en.png', fullPage: false })

// 切回中文
await pickLang('简体中文')
console.log(JSON.stringify({ back: await page.evaluate(() => (document.body.innerText || '').slice(0, 120)) }))

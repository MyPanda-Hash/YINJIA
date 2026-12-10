// round-09:关键复现场景 —— 再加 1 个空行(序号 3),点它当落点,同时勾「除铅寿命」+「出货重量」
const task = await taskSpace('spec-lib-placement-20261210')
const page = task.page('p1')

const clickText = (sel, text) => page.evaluate(({ sel, text }) => {
  const t = (el) => (el?.textContent || '').replace(/\s+/g, '')
  const hit = [...document.querySelectorAll(sel)].find((e) => t(e).includes(text))
  if (hit) hit.click()
  return !!hit
}, { sel, text })

const touch = {
  addRow: async () => { await clickText('.rs-add', '新增数据记录行'); await page.waitForTimeout(500) },
  clickLastRow: () => page.evaluate(() => {
    const t = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim()
    const bar = [...document.querySelectorAll('.rs-sectionbar, td')].find((el) => t(el).includes('产品性能检验项目及检验标准'))
    const rows = [...bar.closest('table').querySelectorAll('tr.rsp-design')].slice(1)
    const last = rows[rows.length - 1]
    last.click()
    return rows.length - 1
  }),
  pick: (groupName, idxs) => page.evaluate(({ groupName, idxs }) => {
    const t = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim()
    const g = [...document.querySelectorAll('.lib-group')].find((x) => t(x.querySelector('.lib-group-name')) === groupName)
    if (!g) return { ok: false }
    const items = [...g.querySelectorAll('.lib-sub-item')]
    const out = []
    for (const i of idxs) {
      const cb = items[i]?.querySelector('.el-checkbox')
      if (cb) { cb.click(); out.push(t(items[i].querySelector('.lib-sub-name'))) }
    }
    return { ok: true, out }
  }, { groupName, idxs }),
  confirm: () => page.evaluate(() => {
    const t = (el) => (el?.textContent || '').trim()
    const btn = [...document.querySelectorAll('.el-dialog__footer button')].find((b) => t(b).includes('追加选中项'))
    const label = t(btn)
    btn?.click()
    return label
  }),
  rows: () => page.evaluate(() => {
    const t = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim()
    const bar = [...document.querySelectorAll('.rs-sectionbar, td')].find((el) => t(el).includes('产品性能检验项目及检验标准'))
    return [...bar.closest('table').querySelectorAll('tr.rsp-design')].slice(1).map((tr) => {
      const tds = [...tr.querySelectorAll('td')]
      const vals = [...tr.querySelectorAll('textarea, input')].map((x) => (x.value || '').trim())
      return { seq: tds[0] ? t(tds[0]) : '', sel: tr.className.includes('rsp-row-sel') ? 'SEL' : '', vals: vals.filter(Boolean).slice(0, 3) }
    })
  }),
}

await touch.addRow()
const anchor = await touch.clickLastRow()
console.log('落点行(rows 下标) =', anchor)
await page.waitForTimeout(300)
const selInfo = await page.evaluate(() => [...document.querySelectorAll('tr.rsp-row-sel')].length)
console.log('高亮落点行数 =', selInfo)
await clickText('.rs-lib-btn', '从标准库勾选')
await page.waitForTimeout(1500)
console.log('pick 除铅:', JSON.stringify(await touch.pick('除铅性能测试（PH8.5&6.5)', [1])))
console.log('pick 重量:', JSON.stringify(await touch.pick('重量', [0])))
await page.waitForTimeout(300)
console.log('confirm:', await touch.confirm())
await page.waitForTimeout(1500)
console.log(JSON.stringify(await touch.rows(), null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/spec-lib-placement-20261210/round-09.png' })

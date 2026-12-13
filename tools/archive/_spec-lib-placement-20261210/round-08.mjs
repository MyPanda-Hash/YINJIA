// round-08:加 1 个空行 → 点它当落点 → 从标准库勾「重量·炭棒重量」→ 追加
const task = await taskSpace('spec-lib-placement-20261210')
const page = task.page('p1')

const helpers = {
  rows: () => page.evaluate(() => {
    const txt = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim()
    const bar = [...document.querySelectorAll('.rs-sectionbar, td')].find((el) => txt(el).includes('产品性能检验项目及检验标准'))
    const table = bar?.closest('table')
    return [...table.querySelectorAll('tr.rsp-design')].slice(1).map((tr) => {
      const tds = [...tr.querySelectorAll('td')]
      const vals = [...tr.querySelectorAll('textarea, input')].map((t) => (t.value || '').trim())
      return { seq: tds[0] ? txt(tds[0]) : '', vals: vals.filter(Boolean).slice(0, 3) }
    })
  }),
  clickText: (sel, text) => page.evaluate(({ sel, text }) => {
    const t = (el) => (el?.textContent || '').replace(/\s+/g, '')
    const hit = [...document.querySelectorAll(sel)].find((e) => t(e).includes(text))
    if (hit) hit.click()
    return !!hit
  }, { sel, text }),
  addRow: async () => { await helpers.clickText('.rs-add', '新增数据记录行'); await page.waitForTimeout(500) },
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
}

await helpers.addRow()
const anchor = await helpers.clickLastRow()
console.log('anchor idx =', anchor)
await page.waitForTimeout(300)
await helpers.clickText('.rs-lib-btn', '从标准库勾选')
await page.waitForTimeout(1500)
console.log('pick:', JSON.stringify(await helpers.pick('重量', [2])))
await page.waitForTimeout(400)
console.log('confirm:', await helpers.confirm())
await page.waitForTimeout(1200)
console.log(JSON.stringify(await helpers.rows(), null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/spec-lib-placement-20261210/round-08.png' })

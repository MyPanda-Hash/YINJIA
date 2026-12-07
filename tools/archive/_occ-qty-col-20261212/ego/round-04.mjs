const task = await taskSpace('yj-occ-col-20261212')
const page = task.page('p1')
const out = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const hits = []
  for (const el of document.querySelectorAll('button, a, .el-dropdown, [class*="tb-"], [class*="tool-"]')) {
    const t = txt(el)
    if (!t || t.length > 40) continue
    if (/生单|分批|送料|更多|操作/.test(t)) hits.push({ tag: el.tagName, cls: String(el.className).slice(0, 70), text: t })
  }
  const toolbar = document.querySelector('[class*="toolbar"], .pl-tools, .panel-tools')
  return { hits: hits.slice(0, 40), toolbarCls: toolbar ? String(toolbar.className) : '', toolbarText: toolbar ? txt(toolbar).slice(0, 300) : '' }
})
console.log(JSON.stringify(out, null, 2))
